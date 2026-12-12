// The queue page: the journal service's owner page. Its API needs the admin token, typed here and kept
// only in this page's memory: never in storage, which every page of the site (and the share page's
// Turnstile script) could read. Reloading signs out. Notes, stories and journals are players' text:
// shown only as text (textContent), never as markup.
import { call } from "./api.js";

const $ = (id) => document.getElementById(id);

// GitHub Pages can't send the header that stops another site framing this page, so the page refuses to run
// in a frame: nothing can be clicked through it, and its form, with no script, submits nowhere
if (window.top !== window.self) {
	document.body.replaceChildren(Object.assign(document.createElement("p"), { textContent: "This page doesn't work inside another page." }));
	throw new Error("framed");
}

let token = "";
function say(text, problem = false) {
	$("status").textContent = text;
	$("status").classList.toggle("problem", problem);
}
function el(tag, text, attrs = {}) {
	const e = document.createElement(tag);
	if (text !== undefined) e.textContent = text;
	Object.assign(e, attrs);
	return e;
}
const words = (name) => name.replace(/_/g, " ");
const time = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const when = (ms) => new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;

async function api(path, body) {
	const headers = { Authorization: `Bearer ${token}` };
	try {
		return await call(path, body === undefined ? { headers } : { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
	} catch (e) {
		if (e.status === 401) {
			signedOut();
			throw new Error("Signed out: enter the admin token.");
		}
		throw e;
	}
}

function signedOut() {
	token = "";
	$("signin").hidden = false;
	$("panel").hidden = true;
}

// What the owner can do to a story in each group, and which button is the main one
const ACTIONS = {
	note_review: [["approve", "Approve"], ["story_only", "Story only"], ["decline", "Decline"], ["save_for_later", "Save for later"]],
	journal_review: [["approve", "Approve"], ["decline", "Decline"], ["save_for_later", "Save for later"]],
	saved_for_later: [["release", "Release"]],
	queued: [["save_for_later", "Save for later"]],
};
const NEEDS_REASON = new Set(["decline", "story_only"]);

const SETTINGS = {
	monthlyBudgetCents: ["Monthly budget, in cents", "Once it's spent, stories wait in the queue until next month."],
	dailyCap: ["Journals a day", "The most stories sent to the journal maker in one day (UTC). 0 pauses it."],
	queueCap: ["Queue limit", "Past this many waiting for review or a batch, new stories are turned away."],
	submitsPerAddress: ["Stories a day from one address", "Stops one visitor flooding the queue."],
	retentionDays: ["Days kept", "How long a finished story, note and journal are kept. Featured journals stay while featured."],
	reviewStep: ["Read every journal first", "Every journal waits for you before its player sees it, not only those made with a note or with a spoiler term."],
	estimateCents: ["Cost of one journal, in cents", "What a journal (draft and check) is reckoned to cost before its real cost is known."],
};

/** The group a story is listed in. */
function groupOf(s) {
	if (["queued", "drafting", "checking"].includes(s.status)) return "waiting";
	if (s.status === "done" && s.share_ok === 1) return s.featured_at === null ? "to_feature" : "featured";
	if (["done", "declined", "not_made"].includes(s.status)) return "closed";
	return s.status;
}

function storyCard(s, group) {
	const a = el("article");
	const night = /^Night (\d+)/.exec(s.story ?? "")?.[1];
	a.append(el("h3", `${night ? `Night ${night}` : "Story"} · ${s.ticket.slice(0, 6)}`));
	const tags = el("p");
	tags.append(el("span", words(s.status), { className: "tag" }));
	if (s.return_to) tags.append(el("span", `from ${words(s.return_to)}`, { className: "tag quiet" }));
	if (s.share_ok === 1) tags.append(el("span", s.featured_at === null ? "may be shown" : "featured", { className: "tag quiet" }));
	a.append(tags);
	const waited = s.age_hours < 48 ? `${s.age_hours} h` : `${Math.floor(s.age_hours / 24)} days`;
	a.append(el("p", `Sent ${when(s.submitted_at)}, ${waited} ago${s.featured_at ? ` · featured ${when(s.featured_at)}` : ""}`, { className: "meta" }));
	if (s.spoiler_term) a.append(el("p", `Spoiler term in the journal: "${s.spoiler_term}"`, { className: "problem" }));
	if (s.note) {
		a.append(el("p", s.note_used ? "Note (approved for the journal):" : "Note:"));
		a.append(el("pre", s.note));
	}
	const lineNotes = s.line_notes ? JSON.parse(s.line_notes) : [];
	if (lineNotes.length > 0) {
		a.append(el("p", s.note_used ? "Notes on lines (approved for the journal):" : "Notes on lines:"));
		const list = el("ul", undefined, { className: "note-lines" });
		for (const n of lineNotes) {
			const item = el("li");
			item.append(el("span", `Line ${n.line}: ${n.at}`, { className: "at" }), el("span", n.text));
			list.append(item);
		}
		a.append(list);
	}
	if (s.choices) {
		// The player's fixed choices, as the service names them; the model reads only their fixed phrases
		a.append(el("p", "Choices:"));
		const list = el("dl", undefined, { className: "facts" });
		for (const c of s.choices.menus) list.append(el("dt", c.menu), el("dd", c.option));
		if (s.choices.moment) list.append(el("dt", s.choices.moment.label), el("dd", s.choices.moment.at));
		a.append(list);
	}
	if (s.reason) a.append(el("p", `Reason given: ${s.reason}`, { className: "note" }));
	if (s.journal) {
		const open = group === "journal_review" || group === "to_feature";
		const d = el("details", undefined, { open });
		d.append(el("summary", "Journal"), el("div", s.journal, { className: "journal" }));
		a.append(d);
	}
	if (s.findings) {
		const d = el("details");
		d.append(el("summary", "What the check fixed"), el("pre", s.findings));
		a.append(d);
	}
	if (s.plan) {
		// The draft's plan: what it chose to keep, sum and leave out, and the turn it built
		const d = el("details");
		d.append(el("summary", "The draft's plan"), el("pre", s.plan));
		a.append(d);
	}
	if (s.story) {
		const d = el("details");
		d.append(el("summary", "Story"), el("pre", s.story));
		a.append(d);
	}
	const actions = ACTIONS[s.status];
	if (actions && group !== "to_feature" && group !== "featured") {
		let reason = null;
		if (actions.some(([k]) => NEEDS_REASON.has(k))) {
			const id = `reason-${s.ticket}`;
			reason = el("input", undefined, { type: "text", id });
			a.append(el("label", "Reason the player sees (needed for story only and decline)", { htmlFor: id }), reason);
		}
		const row = el("div", undefined, { className: "row" });
		for (const [action, label] of actions) {
			const b = el("button", label, { type: "button", className: action === "approve" || action === "release" ? "small" : action === "decline" ? "small danger" : "small secondary" });
			b.addEventListener("click", () => act(`/api/admin/review/${s.ticket}`, { action, reason: reason?.value ?? "" }, `${label}: done.`, group));
			row.append(b);
		}
		a.append(row);
	}
	if (group === "to_feature" || group === "featured") {
		const row = el("div", undefined, { className: "row" });
		const on = group === "to_feature";
		const b = el("button", on ? "Feature it" : "Take it off", { type: "button", className: on ? "small" : "small secondary" });
		b.addEventListener("click", () => act(`/api/admin/feature/${s.ticket}`, { featured: on }, on ? "Featured: it's on the encounters page." : "Taken off the encounters page.", group));
		row.append(b);
		a.append(row);
	}
	return a;
}

async function act(path, body, done, group) {
	try {
		await api(path, body);
		await load();
		say(done);
		// The card is gone: focus goes to its section, not to the top of the page
		$(`${group}-heading`).focus();
	} catch (e) {
		say(e.message, true);
	}
}

function settingsForm(settings) {
	const form = $("settings");
	form.replaceChildren();
	for (const [key, value] of Object.entries(settings)) {
		const [label, help] = SETTINGS[key] ?? [key, ""];
		const field = el("div", undefined, { className: "field" });
		const id = `setting-${key}`;
		if (typeof value === "boolean") {
			const check = el("label", undefined, { className: "check" });
			const box = el("input", undefined, { type: "checkbox", id, name: key, checked: value });
			check.append(box, el("span", `${label}. ${help}`));
			field.append(check);
		} else {
			field.append(el("label", label, { htmlFor: id }));
			if (help) field.append(el("p", help, { id: `${id}-help` }));
			const input = el("input", undefined, { type: "number", id, name: key, value: String(value), min: "0", step: key.endsWith("Cents") ? "any" : "1", required: true });
			if (help) input.setAttribute("aria-describedby", `${id}-help`);
			field.append(input);
		}
		form.append(field);
	}
	const row = el("div", undefined, { className: "row" });
	row.append(el("button", "Save settings"));
	form.append(row);
}

async function load() {
	const state = await api("/api/admin/state");
	$("signin").hidden = true;
	$("panel").hidden = false;

	const groups = { note_review: [], journal_review: [], saved_for_later: [], waiting: [], to_feature: [], featured: [], closed: [] };
	for (const s of state.stories) {
		groups[groupOf(s)]?.push(s);
	}
	// The newest closed and featured first; the rest in the queue's order
	groups.closed.reverse();
	groups.featured.sort((x, y) => y.featured_at - x.featured_at);
	for (const [id, list] of Object.entries(groups)) {
		$(id).replaceChildren(...(list.length ? list.map((s) => storyCard(s, id)) : [el("p", "None.", { className: "note" })]));
		$(`${id}-count`).textContent = `(${list.length})`;
	}

	const month = new Date(state.now).toISOString().slice(0, 7);
	const spent = state.ledger.find((r) => r.month === month)?.spent_cents ?? 0;
	$("stat-review").textContent = String(state.toReview);
	$("stat-waiting").textContent = String(groups.waiting.length);
	$("stat-spent").textContent = dollars(spent);
	$("stat-budget").textContent = `of ${dollars(state.settings.monthlyBudgetCents)} this month`;
	$("stat-next").textContent = time(state.nextRunAt);
	$("allowance").textContent = state.allowance.count === 0
		? `Nothing more goes to the journal maker for now: ${state.allowance.why}.`
		: `Up to ${state.allowance.count} more can go to the journal maker now.`;

	settingsForm(state.settings);
	$("ledger").tBodies[0].replaceChildren(...(state.ledger.length ? state.ledger : [{ month, spent_cents: 0, journals: 0 }]).map((r) => {
		const tr = el("tr");
		tr.append(el("th", r.month, { scope: "row" }), el("td", dollars(r.spent_cents), { className: "num" }), el("td", String(r.journals), { className: "num" }));
		return tr;
	}));
	$("runs").replaceChildren(...(state.runs.length ? state.runs.map((r) => {
		const d = el("details");
		d.append(el("summary", `${when(r.at)}: ${r.log.split("\n")[0]}`), el("pre", r.log));
		return d;
	}) : [el("p", "None yet.", { className: "note" })]));
}

$("signin").addEventListener("submit", async (e) => {
	e.preventDefault();
	token = $("token").value.trim();
	$("token").value = "";
	try {
		await load();
		say("Signed in.");
		// The form that had focus is gone
		$("title").focus();
	} catch (err) {
		say(err.message, true);
	}
});
$("settings").addEventListener("submit", async (e) => {
	e.preventDefault();
	const form = $("settings");
	const values = {};
	for (const input of form.querySelectorAll("input")) {
		values[input.name] = input.type === "checkbox" ? String(input.checked) : input.value;
	}
	try {
		await api("/api/admin/settings", values);
		await load();
		say("Settings saved.");
	} catch (err) {
		say(err.message, true);
	}
});
$("run").addEventListener("click", async () => {
	try {
		const r = await api("/api/admin/run", {});
		await load();
		say(r.log.join(" · ") || "The run had nothing to do.");
	} catch (e) {
		say(e.message, true);
	}
});
$("reload").addEventListener("click", () => load().then(() => say("Reloaded.")).catch((e) => say(e.message, true)));
$("signout").addEventListener("click", () => {
	signedOut();
	say("Signed out.");
	$("token").focus();
});
