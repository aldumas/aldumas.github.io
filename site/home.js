// The home page's one page of a real journal: the first encounter the journal service lists (a journal its
// player agreed to show), drawn as the encounters page draws it. Nothing here is ever made up: with no
// journal to show, or no answer from the service, the section stays hidden.
import { call } from "./mods/night-warden/api.js";
import { bookOf, drawBook, isFrame, look } from "./mods/night-warden/book.js";

try {
	const { encounters } = await call("/api/encounters");
	const book = bookOf(encounters[0].journal);
	// The first page with more on it than the journal's opening italic line; failing that, the first with any text
	const page = book.pages.find((paragraphs) => paragraphs.some((paragraph) => !isFrame(paragraph)))
		?? book.pages.find((paragraphs) => paragraphs.length > 0);
	if (page) {
		// The reader's font and paper, as they chose them on the encounters page
		const { font, paper } = look();
		document.documentElement.dataset.bookFont = font;
		document.documentElement.dataset.bookPaper = paper;
		const container = document.getElementById("sample-book");
		// A one-page book: the journal's title over that page, under the section's heading
		drawBook(container, { title: book.title, pages: [page] }, 3);
		// "Page 1 of 1" would be wrong for one page out of a longer book
		container.querySelector(".page-number")?.remove();
		document.getElementById("sample").hidden = false;
	}
} catch {
	// No journal to show: the section stays hidden
}
