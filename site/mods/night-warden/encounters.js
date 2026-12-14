// The encounters page: the journals the owner featured, each with its player's permission. The journal
// service gives only the journal and its night, nothing that leads back to the player.
import { call } from "./api.js";
import { bindLook, bookOf, downloadEpub, drawBook } from "./book.js";

const $ = (id) => document.getElementById(id);
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

function card(encounter, i) {
	const section = document.createElement("section");
	section.className = "card encounter";
	// Claude-generated draft, not yet Adam's: the download button's and its status line's words need his review before they're published
	const heading = document.createElement("h2");
	heading.id = `journal-${i + 1}`;
	heading.textContent = encounter.night === null ? "A night" : `Night ${encounter.night}`;
	section.setAttribute("aria-labelledby", heading.id);
	const when = document.createElement("p");
	when.className = "when";
	when.textContent = `Shared ${day(encounter.featuredAt)}`;
	const journal = document.createElement("div");
	journal.className = "book";
	const book = bookOf(encounter.journal);
	// The book's title sits under the night's heading
	drawBook(journal, book, 3);
	const row = document.createElement("div");
	row.className = "row";
	const button = document.createElement("button");
	button.type = "button";
	button.className = "secondary";
	button.textContent = "Download as EPUB";
	// Each card's button has the same words, so it names its night too, for a screen reader's list of buttons
	button.setAttribute("aria-describedby", heading.id);
	const status = document.createElement("p");
	status.className = "status";
	status.setAttribute("role", "status");
	status.setAttribute("aria-live", "polite");
	button.addEventListener("click", async () => {
		button.disabled = true;
		status.textContent = "";
		status.classList.remove("problem");
		try {
			await downloadEpub(book);
			status.textContent = "Your browser is saving the EPUB file.";
		} catch (e) {
			status.textContent = e.message;
			status.classList.add("problem");
		} finally {
			button.disabled = false;
		}
	});
	row.append(button);
	section.append(heading, when, journal, row, status);
	return section;
}

bindLook($("book-look"));

try {
	const { encounters } = await call("/api/encounters");
	$("list").replaceChildren(...encounters.map(card));
	$("status").textContent = encounters.length === 0 ? "No journals are shown here yet. Yours could be the first." : "";
} catch (e) {
	$("status").textContent = e.message;
	$("status").classList.add("problem");
}
