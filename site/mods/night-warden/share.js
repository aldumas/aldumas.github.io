// The share page: takes a pasted story (or one from an older mod's link), shows it, and sends it to the
// journal service only when the player presses Send.
import { call, post } from "./api.js";
import { storyFromFragment, looksLikeStory, StoryLinkError, untagged } from "./story-link.js";
import { rememberStory, myStories, stateWords } from "./stories.js";
import { offerNotice } from "./notify.js";
import { showPickup } from "./pickup.js";

const $ = (id) => document.getElementById(id);
let story = "";

function say(text, problem = false) {
	$("status").textContent = text;
	$("status").classList.toggle("problem", problem);
}

/** A line the game wrote at a time of the night, its tag taken off: those get a note button (the heading and the summary don't). */
const MOMENT = /^\d{1,2}:\d\d [ap]m: /;
const MAX_LINE_NOTES = 20;
/** The menus of fixed choices, from the journal service; null until it answers, and if it can't. */
let menus = null;

/** The Watch line (aldumas/night-warden#652): the hash of the secret the player's server keeps, after the server line. */
const WATCH_LINE = /^Watch: /;

/**
 * The index of the heading's last line, its Sources line: the third, or the fourth after a Watch line. A story too
 * damaged to have one keeps the old three-line heading.
 */
function headingEnd(lines) {
	const at = lines.slice(0, 4).findIndex((line) => line.startsWith("Sources:"));
	return at >= 0 ? at : 2;
}

/**
 * The story as a list, a note button beside each moment, and the circle that picks it as the moment the player
 * will remember (one radio group for the whole story, apart from the notes and their limit); a pressed note
 * button opens a box under its line. Each line is shown without its source tag; the story is sent as copied,
 * tags and all, and a note or the moment keeps its line's number in it.
 */
function showLines(text) {
	const list = $("story");
	list.replaceChildren();
	$("moment-0").checked = true;
	const lines = text.trimEnd().split("\n");
	const heading = headingEnd(lines);
	lines.forEach((line, i) => {
		const item = document.createElement("li");
		const words = document.createElement("span");
		words.id = `line-${i + 1}`;
		const shown = i > heading ? untagged(line) : line;
		// The Watch line keeps its place, so every line keeps its pasted number, but is shown as words: its 64
		// characters mean nothing to read, and a screen reader would spell them out. The story is sent as pasted.
		// Claude-generated draft, not yet Adam's: this line's words (#652) need his review before they're published
		words.textContent = i <= heading && WATCH_LINE.test(line)
			? "Watch line: sent with the story, so your server can tell you in game when the journal is ready."
			: shown;
		// The heading (its night, its codes, its Watch line and its sources) is no moment
		if (i > heading && MOMENT.test(shown)) {
			const add = document.createElement("button");
			add.type = "button";
			add.className = "small secondary plus";
			setPlus(add, false, shown);
			add.setAttribute("aria-describedby", words.id);
			add.addEventListener("click", () => toggleNote(item, add, i + 1, shown));
			const pick = document.createElement("input");
			pick.type = "radio";
			pick.name = "moment";
			pick.value = String(i + 1);
			pick.className = "moment-pick";
			// Named for its line, since the circle alone says nothing
			pick.setAttribute("aria-label", `The moment I'll remember: ${shown}`);
			pick.title = "The moment I'll remember";
			pick.setAttribute("aria-describedby", "moment-help");
			// Only the hunt's own lines: the service drops another mod's line, and a moment on it with it
			if (!/^\[[a-z]+\] /.test(line) || line.startsWith("[nightwarden] ")) {
				item.append(add, pick);
			} else {
				item.append(add, Object.assign(document.createElement("span"), { className: "pick-gap" }));
			}
		} else {
			// Keeps the lines lined up with the ones that have a button and a circle
			item.append(Object.assign(document.createElement("span"), { className: "plus-gap" }),
				Object.assign(document.createElement("span"), { className: "pick-gap" }));
		}
		item.append(words);
		list.append(item);
	});
}

/** A line of the hunt at a time of the night, as the journal service reads it: what follows the time. */
const TIMED = /^\[nightwarden\] (?:1[0-2]|[1-9]):[0-5]\d [ap]m: (.*)$/;

/**
 * The kinds of moment the story has ("dawn", "last"), found as the journal service finds them: a line of the
 * hunt whose first sentence, or one after it, starts with one of the kind's phrases. Null when the service
 * didn't say how, so every menu stays offered.
 */
function momentKinds(text) {
	if (menus?.moments === undefined || menus.moments === null || typeof menus.moments !== "object") {
		return null;
	}
	const sentences = text.split(/\r?\n/).flatMap((line) => {
		const rest = TIMED.exec(line)?.[1];
		return rest === undefined ? [] : [rest];
	});
	const kinds = new Set();
	for (const [kind, phrases] of Object.entries(menus.moments)) {
		if (sentences.some((s) => phrases.some((p) => s.startsWith(p) || s.includes(`. ${p}`)))) {
			kinds.add(kind);
		}
	}
	return kinds;
}

/**
 * Offers only the menus this story can hold: "How you felt as you died" on a night the player died, and so
 * on. A hidden menu goes back to "Let the journal decide", so nothing it held is sent.
 */
function fitChoices() {
	const kinds = momentKinds(story);
	for (const menu of menus?.menus ?? []) {
		const select = $(`choice-${menu.key}`);
		if (select === null) {
			continue;
		}
		const offered = kinds === null || !Array.isArray(menu.needs) || menu.needs.some((kind) => kinds.has(kind));
		select.hidden = !offered;
		select.labels.forEach((label) => { label.hidden = !offered; });
		if (!offered) {
			select.value = "";
		}
	}
}

/** Shows the menus of choices the story can hold, "Let the journal decide" the default; and the moment's circles. */
function showChoices() {
	const holder = $("choices-menus");
	holder.replaceChildren();
	for (const menu of menus.menus) {
		const label = document.createElement("label");
		label.htmlFor = `choice-${menu.key}`;
		label.textContent = menu.label;
		const select = document.createElement("select");
		select.id = `choice-${menu.key}`;
		select.dataset.menu = menu.key;
		select.append(new Option("Let the journal decide", "", true, true));
		for (const option of menu.options) {
			select.append(new Option(option.label, option.key));
		}
		holder.append(label, select);
	}
	fitChoices();
	$("choices").hidden = false;
	$("moment-none").hidden = false;
	$("story").classList.add("with-moments");
}

/** The choices to send: each menu picked, and the moment's line; none at all before the menus came. */
function chosen() {
	if (menus === null) {
		return {};
	}
	const picks = {};
	for (const select of document.querySelectorAll("select[data-menu]")) {
		if (select.value !== "") {
			picks[select.dataset.menu] = select.value;
		}
	}
	const moment = document.querySelector("input[name=moment]:checked");
	if (moment !== null && moment.value !== "") {
		picks.moment = Number(moment.value);
	}
	return picks;
}

/** The labels of the choices the service left out, as it names them (a menu's key, or "moment"). */
function droppedWords(keys) {
	const moment = keys.includes("moment") ? " The line you picked as the moment you'll remember isn't one the journal reads, so it was left out." : "";
	const labels = keys.filter((key) => key !== "moment").map((key) => menus?.menus.find((m) => m.key === key)?.label ?? key);
	if (labels.length === 0) {
		return moment;
	}
	const quoted = labels.map((l) => `"${l}"`).join(", ");
	return ` Your story has nothing for ${labels.length === 1 ? "this choice" : "these choices"}, so ${labels.length === 1 ? "it was" : "they were"} left out: ${quoted}.${moment}`;
}

/** The button's sign, and its name for a screen reader and the tooltip: the time it's on, as a sign alone says nothing. */
function setPlus(button, open, line) {
	const time = MOMENT.exec(line)[0].replace(/: $/, "");
	button.textContent = open ? "−" : "+";
	button.setAttribute("aria-label", open ? `Remove your note at ${time}` : `Add what was happening at ${time}`);
	button.title = open ? "Remove this note" : "Add what was happening";
	button.setAttribute("aria-expanded", String(open));
}

function toggleNote(item, button, number, line) {
	const open = item.querySelector(".line-note");
	if (open !== null) {
		open.remove();
		setPlus(button, false, line);
		updateSendPlain();
		return;
	}
	if (document.querySelectorAll(".line-note").length >= MAX_LINE_NOTES) {
		say(`You can add notes to ${MAX_LINE_NOTES} lines at most.`, true);
		return;
	}
	const box = document.createElement("div");
	box.className = "line-note";
	const label = document.createElement("label");
	label.htmlFor = `note-${number}`;
	label.textContent = "What was happening around then?";
	const area = document.createElement("textarea");
	area.id = `note-${number}`;
	area.className = "line";
	area.maxLength = 300;
	area.dataset.line = String(number);
	const left = document.createElement("p");
	left.id = `left-${number}`;
	left.className = "note small left";
	area.setAttribute("aria-describedby", `line-${number} left-${number}`);
	area.addEventListener("input", () => {
		grow(area);
		showLeft(area, left);
		updateSendPlain();
	});
	showLeft(area, left);
	box.append(label, area, left);
	item.append(box);
	setPlus(button, true, line);
	area.focus();
}

/** Grows a note box with its text, so the whole note shows, however narrow the window: up to 300 characters is never long. */
function grow(area) {
	area.style.height = "auto";
	area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
}

/**
 * How many characters a box has left, under it. Read with the box's description when it gets focus,
 * not on every key; near the end, the count is spoken as it changes, so a screen reader hears it run out.
 */
function showLeft(area, left) {
	const n = area.maxLength - area.value.length;
	left.textContent = `${n.toLocaleString("en")} character${n === 1 ? "" : "s"} left`;
	left.classList.toggle("problem", n <= 20);
	left.setAttribute("aria-live", n <= 20 ? "polite" : "off");
}

function lineNotes() {
	return [...document.querySelectorAll("textarea.line")]
		.map((area) => ({ line: Number(area.dataset.line), text: area.value }))
		.filter((n) => n.text.trim() !== "");
}

function updateSendPlain() {
	$("send-plain").hidden = $("note").value.trim() === "" && lineNotes().length === 0;
}

function show(text) {
	story = text;
	showLines(text);
	fitChoices();
	updateSendPlain();
	$("get").hidden = true;
	$("have").hidden = false;
	$("sent").hidden = true;
	$("have-heading").focus();
}

function take(text) {
	if (!looksLikeStory(text)) {
		say("That doesn't look like a story from /nightwarden me story: it starts with \"Night\" and its number, then \"From server\" and \"Sources\".", true);
		return;
	}
	say("");
	show(text.trim() + "\n");
}

$("note").addEventListener("input", () => {
	showLeft($("note"), $("note-left"));
	updateSendPlain();
});
// A narrower or wider window rewraps the notes: each box fits its text again
addEventListener("resize", () => document.querySelectorAll("textarea.line").forEach(grow));

async function send(withNote) {
	const note = withNote ? $("note").value : "";
	const notes = withNote ? lineNotes() : [];
	// Sent with or without the notes: no person needs to read them first
	const choices = chosen();
	if (!termsLoaded) {
		say("The page is still getting ready, or couldn't reach the journal service. Wait a moment, or reload the page, then send.", true);
		return;
	}
	if (checkFailed) {
		say("The check that a person is sending couldn't load, so your story can't be sent from here right now. Try again in a while, or email it as the note below the buttons says.", true);
		return;
	}
	if (siteKey !== null && token === null) {
		say("Do the check above first, then send.", true);
		return;
	}
	const buttons = document.querySelectorAll("button");
	buttons.forEach((b) => b.disabled = true);
	say("Sending…");
	try {
		let reply;
		try {
			reply = await post("/api/stories", { story, note, lineNotes: notes, share: $("share").checked, turnstile: token, choices });
		} catch (e) {
			// The service's own refusals already say the story is still here; a network failure doesn't
			throw new Error(e.status === undefined ? `${e.message} Your story is still here.` : e.message + watchHint(e.status));
		}
		const link = new URL(`journal.html#${reply.ticket}`, location.href).href;
		const pickupCode = typeof reply.pickupCode === "string" ? reply.pickupCode : null;
		rememberStory(reply.ticket, story, pickupCode);
		$("sent-pickup").hidden = pickupCode === null;
		if (pickupCode !== null) {
			showPickup($("sent-pickup-code"), pickupCode);
		}
		$("sent-link").href = link;
		$("sent-link").textContent = link;
		const dropped = Number.isInteger(reply.droppedLines) && reply.droppedLines > 0
			? ` ${reply.droppedLines === 1 ? "1 line another mod wrote was" : `${reply.droppedLines} lines other mods wrote were`} left out of your story, with any note on ${reply.droppedLines === 1 ? "it" : "them"}.`
			: "";
		// Claude-generated draft, not yet Adam's: this sentence (#652) needs his review before it's published
		const watched = reply.watched === true
			? " If your server checks for journals and you opened this story in the game in the last 2 days, it tells you in game when this journal is ready."
			: "";
		$("sent-what").textContent = (reply.status === "note_review"
			// Claude-generated draft, not yet Adam's: this sentence (#649) needs his review before it's published
			? "An AI model reads your notes first, and a person reads any it isn't sure of, which can take a few days. Then your journal is usually ready within two hours."
			: "Your journal is usually ready within two hours.") + dropped + droppedWords(Array.isArray(reply.droppedChoices) ? reply.droppedChoices : []) + watched;
		$("have").hidden = true;
		$("sent").hidden = false;
		say("");
		$("sent-heading").focus();
		listMine();
		offerNotice($("sent-notice"), reply.ticket);
	} catch (e) {
		say(e.message, true);
	} finally {
		// A token is good once: the next send needs a fresh check
		if (widget !== null) {
			token = null;
			window.turnstile.reset(widget);
		}
		buttons.forEach((b) => b.disabled = false);
	}
}

/**
 * More for a refused story whose third line is a Watch line (aldumas/night-warden#652): the way to send it anyway, which a
 * damaged Watch line, or a journal service that can't read one yet, needs. The 409 of a copy sent twice says it itself.
 */
function watchHint(status) {
	if (status !== 400 || !WATCH_LINE.test(story.split("\n")[2] ?? "")) {
		return "";
	}
	// Claude-generated draft, not yet Adam's: this sentence (#652) needs his review before it's published
	return " If you remove the line that starts with \"Watch:\" and send the story again, it is sent without your server watching for its journal.";
}

$("send").addEventListener("click", () => send(true));
$("send-plain").addEventListener("click", () => send(false));
$("paste").addEventListener("click", async () => {
	try {
		take(await navigator.clipboard.readText());
	} catch {
		say("This browser didn't let the page read your clipboard. Paste the story into the box instead.", true);
		$("pasted").focus();
	}
});
$("use").addEventListener("click", () => take($("pasted").value));
$("other").addEventListener("click", () => {
	$("have").hidden = true;
	$("get").hidden = false;
	say("");
	$("paste").focus();
});

/**
 * The night the game's line names (aldumas/night-warden#658): its journal won't be made, or its server stopped checking,
 * and the line opens this page with `?stories=<the night's number>`. In the query, never the fragment, which is a
 * story's old link; and only the number, never a ticket, which the game server must not learn. Null without one.
 */
function pickedNight() {
	const night = new URLSearchParams(location.search).get("stories");
	return night !== null && /^\d{1,9}$/.test(night) ? night : null;
}

function listMine(night = null) {
	const mine = myStories();
	$("mine").hidden = mine.length === 0 && night === null;
	const list = $("mine-list");
	list.replaceChildren();
	list.hidden = mine.length === 0;
	const picked = [];
	for (const entry of mine) {
		const item = document.createElement("li");
		const a = document.createElement("a");
		a.href = `journal.html#${entry.ticket}`;
		a.textContent = entry.label;
		const state = document.createElement("span");
		state.className = "note";
		item.append(a, " ", state);
		if (night !== null && entry.label.startsWith(`Night ${night},`)) {
			// Marked in words and a border, not by colour alone
			item.classList.add("picked");
			const mark = document.createElement("strong");
			// Claude-generated draft, not yet Adam's: this label (aldumas/night-warden#658) needs his review before it's published
			mark.textContent = "From the game: ";
			item.prepend(mark);
			picked.push(item);
		}
		list.append(item);
		call(`/api/stories/${entry.ticket}`).then((v) => {
			state.textContent = "· " + stateWords(v);
		}).catch(() => {});
	}
	if (night !== null) {
		showPicked(night, mine.length, picked.length);
	}
}

/** Says what the game's link found, and takes the reader to "Your stories". */
function showPicked(night, stories, found) {
	const said = $("mine-night");
	// Claude-generated draft, not yet Adam's: the three texts below (aldumas/night-warden#658) need his review before they're published
	if (stories === 0) {
		said.textContent = `This browser hasn't sent any stories. To find the story of night ${night}, open the link from the game on the device and browser you sent it from.`;
	} else if (found === 0) {
		said.textContent = `None of the stories sent from this browser is from night ${night}. Open the link from the game on the device and browser you sent it from.`;
	} else {
		said.textContent = `The story of night ${night} is marked "From the game" below. Its link shows what became of its journal.`;
	}
	said.hidden = false;
	$("mine-heading").focus();
}

listMine(pickedNight());

// The bot check (Turnstile), shown only when the service has a site key; its token goes with the story
let siteKey = null;
let token = null;
let widget = null;
// Send waits until the service has said whether a check is needed
let termsLoaded = false;
let checkFailed = false;
function showCheck() {
	const script = document.createElement("script");
	script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
	script.async = true;
	script.addEventListener("load", () => {
		$("human").hidden = false;
		$("human-help").hidden = false;
		widget = window.turnstile.render($("human"), {
			sitekey: siteKey,
			theme: "dark",
			callback: (t) => { token = t; },
			"expired-callback": () => { token = null; },
			"error-callback": () => { token = null; },
		});
	});
	script.addEventListener("error", () => {
		checkFailed = true;
		$("human-help").hidden = false;
		say("The check that a person is sending couldn't load, so your story can't be sent right now. Try again in a while.", true);
	});
	document.head.append(script);
}

// The menus of choices: shown only once the service has said what they are; without them, the page works as before
call("/api/choices").then((c) => {
	if (Array.isArray(c.menus) && typeof c.moment?.label === "string") {
		menus = c;
		showChoices();
	}
}).catch(() => {});

// The retention period is a setting: the consent text says the one in force before anything is sent
call("/api/terms").then((t) => {
	if (Number.isInteger(t.retentionDays)) {
		$("retention").textContent = String(t.retentionDays);
		$("retention-again").textContent = String(t.retentionDays);
	}
	if (typeof t.turnstileSiteKey === "string" && t.turnstileSiteKey !== "") {
		siteKey = t.turnstileSiteKey;
		showCheck();
	}
	termsLoaded = true;
}).catch(() => {
	say("The journal service can't be reached right now, so your story can't be sent yet. Try reloading the page in a few minutes.", true);
});

try {
	const fromLink = await storyFromFragment(location.hash);
	if (fromLink !== null) {
		// Out of the address bar, so a copied or bookmarked address doesn't carry the story
		history.replaceState(null, "", location.pathname + location.search);
		take(fromLink);
	}
} catch (e) {
	say(e instanceof StoryLinkError ? e.message : "This link's story couldn't be read. Copy the story in the game and paste it here instead.", true);
}
