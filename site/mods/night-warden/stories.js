// "Your stories": the tickets this browser sent, kept only in this browser, and the words for each state
// of a story, shared by the share page and the journal page.

const KEY = "nwj.stories";

/** The stories sent from this browser, newest first; empty when the browser keeps nothing. */
export function myStories() {
	try {
		const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
		return Array.isArray(list) ? list.filter((e) => typeof e?.ticket === "string" && typeof e?.label === "string") : [];
	} catch {
		return [];
	}
}

/** Remembers a sent story by its ticket, labelled by its night ("Night 712, sent 2 Dec"). */
export function rememberStory(ticket, story) {
	const night = /^Night (\d+)/.exec(story)?.[1];
	const label = `${night ? `Night ${night}` : "A story"}, sent ${new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
	try {
		localStorage.setItem(KEY, JSON.stringify([{ ticket, label }, ...myStories().filter((e) => e.ticket !== ticket)].slice(0, 50)));
	} catch {
		// A private window or blocked storage: the link is still shown to bookmark
	}
}

/** One line on how a story's journal is getting on, from the ticket's view (src/view.ts). */
export function stateWords(view) {
	switch (view.state) {
		case "note_review":
			return "A person reads every note before a journal is made.";
		case "waiting":
			return view.paused ? "Journals are paused for now; your story keeps its place." : "Waiting: usually ready within two hours.";
		case "saved_for_later":
			return "We're saving your story for a journal soon. It keeps its place in line.";
		case "journal_review":
			return "Your journal is being checked.";
		case "done":
			return "Your journal is ready.";
		case "declined":
		case "not_made":
			return "No journal was made.";
		case "deleted":
			return "Its story, notes and journal have been deleted.";
		default:
			return "There's no story with this link.";
	}
}
