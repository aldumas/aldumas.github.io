// A story's own page (journal.html#<ticket>): how its journal is getting on, the journal once it's ready,
// and the player's yes or no to having it on the encounters page. The ticket after # is the only key to
// the story, and a browser never sends that part of the address to the site.
import { call, post } from "./api.js";
import { pickupCodeOf, setPickupCode, stateWords } from "./stories.js";
import { showPickup } from "./pickup.js";
import { offerNotice } from "./notify.js";
import { untagged, untaggedStory } from "./story-link.js";
import { bindLook, bookOf, downloadEpub, drawBook } from "./book.js";

const $ = (id) => document.getElementById(id);
const ticket = location.hash.slice(1);
const when = (ms) => new Date(ms).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

let offered = false;
let noticeAllowed = false;
let shareOk = false;
let poll = null;
/** The journal last drawn, so a reload that brings the same one leaves the pages (and a screen reader's place) alone. */
let drawn = null;
let book = null;

/** Sets an element's text only when it changed, so a screen reader's place in it isn't lost on a reload. */
function put(id, text) {
	if ($(id).textContent !== text) {
		$(id).textContent = text;
	}
}

/** A note on a line: the line it's on, then what the player wrote, both as text. */
function lineNoteItem(n) {
	const item = document.createElement("li");
	const at = document.createElement("span");
	at.className = "at";
	at.textContent = untagged(n.at);
	item.append(at, n.text);
	return item;
}

/** The choices made (as the service names them: each menu's label and the option's, and the moment's line), as a term and its answer each. */
function choiceItems(choices) {
	const pairs = (choices?.menus ?? []).map((c) => [c.menu, c.option]);
	if (choices?.moment) {
		pairs.push([choices.moment.label, untagged(choices.moment.at)]);
	}
	return pairs.flatMap(([term, answer]) => [
		Object.assign(document.createElement("dt"), { textContent: term }),
		Object.assign(document.createElement("dd"), { textContent: answer }),
	]);
}

function show(view) {
	put("state", stateWords(view));
	const detail = [];
	if (view.state === "waiting" && !view.paused && view.nextRunAt) {
		detail.push(view.step === "queued" ? `It goes to the journal maker at ${when(view.nextRunAt)}.` : "The journal maker is writing it.");
	}
	if ((view.state === "declined" || view.state === "not_made") && view.reason) {
		detail.push(`The reason: ${view.reason}`);
	}
	const noted = Boolean(view.note) || (view.lineNotes ?? []).length > 0;
	if (view.state === "done" && noted && !view.noteUsed) {
		detail.push("It was made without your notes." + (view.reason ? ` The reason: ${view.reason}` : ""));
	}
	if (view.deletesAt) {
		detail.push(`This page and its story are deleted on ${day(view.deletesAt)}.`);
	}
	put("detail", detail.join(" "));
	$("journal-card").hidden = typeof view.journal !== "string";
	if (typeof view.journal === "string" && view.journal !== drawn) {
		drawn = view.journal;
		book = bookOf(view.journal);
		// The book's title sits under the card's heading
		drawBook($("journal"), book, 3);
	}
	$("note-card").hidden = !noted;
	put("note", view.note ?? "");
	$("note").hidden = !view.note;
	$("line-notes").replaceChildren(...(view.lineNotes ?? []).map(lineNoteItem));
	const choices = choiceItems(view.choices);
	$("choices-card").hidden = choices.length === 0;
	// Rebuilt only when it changed, as put() does, so a screen reader's place isn't lost on a reload
	if ($("choices").textContent !== choices.map((c) => c.textContent).join("")) {
		$("choices").replaceChildren(...choices);
	}
	$("story-card").hidden = typeof view.story !== "string";
	// Without the source tags, which are for the journal service
	put("story", typeof view.story === "string" ? untaggedStory(view.story) : "");
	// Nothing more comes once it's closed: no more reloads
	if (["done", "declined", "not_made", "deleted"].includes(view.state) && poll !== null) {
		clearInterval(poll);
		poll = null;
	}
	showPickupCard(view);
	showShare(view);
	noticeAllowed = view.noticeAllowed === true;
	if (noticeAllowed && !offered) {
		offered = true;
		offerNotice($("notice"), ticket, () => noticeAllowed);
	}
	if (!noticeAllowed) {
		$("notice").hidden = true;
	}
}

/** The pickup code (#651), while a journal is or may be coming: this browser's, or a way to make a new one. */
function showPickupCard(view) {
	const open = !["declined", "not_made", "deleted"].includes(view.state);
	$("pickup-card").hidden = !open;
	if (!open) {
		return;
	}
	const code = pickupCodeOf(ticket);
	$("pickup-none").hidden = code !== null;
	// Rebuilt only when the code changed, so a screen reader's place isn't lost on a reload
	if (code !== null && !$("pickup-code").textContent.includes(code)) {
		showPickup($("pickup-code"), code);
	}
}

$("pickup-new").addEventListener("click", async () => {
	const button = $("pickup-new");
	button.disabled = true;
	$("pickup-status").textContent = "";
	try {
		const reply = await post(`/api/stories/${encodeURIComponent(ticket)}/pickup`, {});
		setPickupCode(ticket, reply.pickupCode);
		await load();
		// Claude-generated draft, not yet Adam's: this line (#651) needs his review before it's published
		$("pickup-status").textContent = `Done: your new pickup code is ${reply.pickupCode}. The old one no longer works.`;
		$("pickup-status").classList.remove("problem");
	} catch (e) {
		$("pickup-status").textContent = e.message;
		$("pickup-status").classList.add("problem");
	} finally {
		button.disabled = false;
	}
});

function showShare(view) {
	const open = typeof view.shareOk === "boolean" && view.state !== "deleted" && view.state !== "declined" && view.state !== "not_made";
	$("share-card").hidden = !open;
	if (!open) {
		return;
	}
	shareOk = view.shareOk;
	put("share-state", view.featured
		? "Your journal is on the encounters page, for anyone to read. Only the journal is shown, never your story or note."
		: shareOk
			? "You said we may show your journal on the encounters page. We pick which journals to show, so it may not appear."
			: "Your journal isn't on the encounters page, and won't be unless you say we may show it.");
	$("share-toggle").textContent = shareOk ? "Don't show my journal" : "You may show my journal";
}

$("share-toggle").addEventListener("click", async () => {
	const button = $("share-toggle");
	button.disabled = true;
	$("share-status").textContent = "";
	try {
		const yes = !shareOk;
		await post(`/api/stories/${encodeURIComponent(ticket)}/share`, { share: yes });
		await load();
		$("share-status").textContent = yes ? "Done: we may show your journal." : "Done: your journal won't be shown.";
		$("share-status").classList.remove("problem");
	} catch (e) {
		$("share-status").textContent = e.message;
		$("share-status").classList.add("problem");
	} finally {
		button.disabled = false;
	}
});

bindLook($("book-look"));

$("epub").addEventListener("click", async () => {
	const button = $("epub");
	if (book === null) {
		return;
	}
	button.disabled = true;
	$("epub-status").textContent = "";
	$("epub-status").classList.remove("problem");
	try {
		await downloadEpub(book);
		// Claude-generated draft, not yet Adam's: this line needs his review before it's published
		$("epub-status").textContent = "Your browser is saving the EPUB file.";
	} catch (e) {
		$("epub-status").textContent = e.message;
		$("epub-status").classList.add("problem");
	} finally {
		button.disabled = false;
	}
});

async function load() {
	try {
		show(await call(`/api/stories/${encodeURIComponent(ticket)}`));
	} catch (e) {
		$("state").textContent = e.status === 404 ? "There's no story with this link." : e.message;
	}
}

if (ticket === "") {
	$("state").textContent = "This page needs the link you were given when you sent your story.";
} else {
	// Check again now and then while the page is open and something is still to come; show() stops it after
	poll = setInterval(() => {
		if (!document.hidden) {
			load();
		}
	}, 5 * 60 * 1000);
	load();
}
