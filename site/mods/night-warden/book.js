// A journal drawn as the game's written book: its pages, the reader's choice of font and paper, and the
// EPUB download. The journal comes from the journal service as markdown; it is cut into pages the way the
// mod's JournalBook and BookPages cut it, so the web and the game turn the page at the same entries. The
// game's exact breaks (14 lines of its own font) can't be matched in a browser, so a long entry here goes
// on to the next page at a paragraph instead.
import { epub } from "./epub.js";

/** The mod's title for a journal with no heading (journalBookTitle's default). */
const DEFAULT_TITLE = "A journal";
/** About where a page fills up, in characters: past it the next paragraph starts a new page. */
const PAGE_CHARS = 900;
const LOOK_KEY = "nw-book-look";
const FONTS = ["monocraft", "inter"];
const PAPERS = ["cream", "night"];

const HEADING = /^\s*#{1,6}[ \t]+([^\n]*)\n?/;
const LATER_HEADING = /^[ \t]*#{1,6}[ \t]+(.*)$/;
// A line of three or more *, _ or - marks, or of em or en dashes (aldumas/night-warden#662)
const SCENE_BREAK = /^[ \t]*(?:(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|(?:-[ \t]*){3,}|(?:\u2014[ \t]*){3,}|(?:\u2013[ \t]*){3,})$/;
const BULLET = /^[ \t]*[-*+][ \t]+(.*)$/;
const NUMBERED = /^[ \t]*(\d+)[.)][ \t]+(.*)$/;
const BREAK = "---";

/**
 * Text without § codes (a trailing § too) or control characters but line breaks and tabs, as JournalBook's
 * withoutCodes, and without U+FFFE and U+FFFF, which XML refuses, so an EPUB page always parses.
 */
function withoutCodes(text) {
	return text.replace(/§.?/gsu, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\ufffe\uffff]/g, "");
}

/** Text with every bold and italic mark taken out, as JournalBook's unmarked. */
const unmarked = (text) => text.replaceAll("*", "");

/** The body as BookPages takes it: a later heading is an entry, a scene break turns the page, a list item is a paragraph. */
function prepared(text) {
	return text.split("\n").map((line) => {
		let m;
		if (SCENE_BREAK.test(line)) {
			return `\n${BREAK}\n`;
		}
		if ((m = LATER_HEADING.exec(line))) {
			const words = unmarked(m[1]).trim();
			return words === "" ? "" : `\n\n**${words}**\n\n`;
		}
		if ((m = BULLET.exec(line))) {
			return `\n\n- ${m[1]}\n\n`;
		}
		if ((m = NUMBERED.exec(line))) {
			return `\n\n${m[1]}. ${m[2]}\n\n`;
		}
		return line;
	}).join("\n");
}

/**
 * The journal as a book: its title, and its pages, each a list of paragraphs. The first page is the title page,
 * with whatever comes before the first entry (the journal's opening lines); every entry (a paragraph that opens in
 * bold) and every scene break starts a new page.
 */
export function bookOf(markdown, defaultTitle = DEFAULT_TITLE) {
	let text = withoutCodes(markdown.replace(/\r\n/g, "\n"));
	let title = defaultTitle;
	const heading = HEADING.exec(text);
	if (heading) {
		const cleaned = unmarked(heading[1]).replace(/[ \t]+/g, " ").trim();
		title = cleaned === "" ? defaultTitle : cleaned;
		text = text.slice(heading[0].length);
	}
	const pages = [[]];
	let length = 0;
	const turn = () => {
		pages.push([]);
		length = 0;
	};
	for (const block of prepared(text).split(/\n\s*\n/)) {
		const paragraph = block.trim().replace(/\s*\n\s*/g, " ").replace(/ {2,}/g, " ");
		if (paragraph === "") {
			continue;
		}
		if (paragraph === BREAK) {
			if (pages.at(-1).length > 0) {
				turn();
			}
			continue;
		}
		const page = pages.at(-1);
		const entry = runs(paragraph)[0].bold;
		// The title page takes the opening lines; an entry, or a page that's full, starts the next
		if ((entry || length + paragraph.length > PAGE_CHARS) && (page.length > 0 || pages.length === 1)) {
			turn();
		}
		pages.at(-1).push(paragraph);
		length += paragraph.length;
	}
	return { title, pages: pages.filter((page, i) => i === 0 || page.length > 0) };
}

/**
 * A paragraph's runs of text, each bold, italic, both or neither, read as BookPages' inline reads them: ** turns
 * bold on or off and * italic. A paragraph with a mark left open is shown plain with every * taken out, as the
 * game shows it (JournalBook's plainPages).
 */
export function runs(paragraph) {
	const out = [];
	let bold = false;
	let italic = false;
	let text = "";
	const end = () => {
		if (text !== "") {
			out.push({ text, bold, italic });
			text = "";
		}
	};
	for (let i = 0; i < paragraph.length; i++) {
		if (paragraph[i] !== "*") {
			text += paragraph[i];
			continue;
		}
		end();
		if (paragraph[i + 1] === "*") {
			bold = !bold;
			i++;
		} else {
			italic = !italic;
		}
	}
	end();
	if (bold || italic || out.length === 0) {
		return [{ text: unmarked(paragraph), bold: false, italic: false }];
	}
	return out;
}

/** Whether a paragraph is all italic: a journal's opening line, framing the book, which its title page centres. */
export function isFrame(paragraph) {
	return runs(paragraph).every((run) => run.italic);
}

/** A paragraph as a <p> of text nodes: the journal is player-made, so it never becomes markup. */
function paragraphElement(paragraph) {
	const p = document.createElement("p");
	p.append(...runs(paragraph).map((run) => {
		if (!run.bold && !run.italic) {
			return run.text;
		}
		const inner = document.createElement(run.bold ? "strong" : "em");
		inner.textContent = run.text;
		if (run.bold && run.italic) {
			const outer = document.createElement("em");
			outer.append(inner);
			return outer;
		}
		return inner;
	}));
	return p;
}

/**
 * Draws the book in `container`, every page one after another. `level` is the heading level of the book's title,
 * under the heading of the section it's in.
 */
export function drawBook(container, book, level) {
	// A title page with nothing but the title isn't one of the game's pages (its book has no title page), so it
	// goes unnumbered, and the numbers match the game's
	const coverOnly = book.pages[0].length === 0;
	const count = book.pages.length - (coverOnly ? 1 : 0);
	container.replaceChildren(...book.pages.map((paragraphs, i) => {
		const page = document.createElement("div");
		page.className = i === 0 ? "book-page title-page" : "book-page";
		if (!(i === 0 && coverOnly)) {
			const number = document.createElement("p");
			number.className = "page-number";
			// Claude-generated draft, not yet Adam's: the page number's words need his review before they're published
			number.textContent = `Page ${i + (coverOnly ? 0 : 1)} of ${count}`;
			page.append(number);
		}
		if (i === 0) {
			const title = document.createElement(`h${level}`);
			title.className = "book-title";
			title.textContent = book.title;
			const ornament = document.createElement("div");
			ornament.className = "ornament";
			page.append(title, ornament);
		}
		page.append(...paragraphs.map((paragraph, j) => {
			const p = paragraphElement(paragraph);
			if (i === 0 && j === 0 && isFrame(paragraph)) {
				p.className = "frame";
			}
			return p;
		}));
		return page;
	}));
}

/** The reader's font and paper, as they chose them in this browser; Monocraft on cream until they do. */
export function look() {
	let saved = {};
	try {
		saved = JSON.parse(localStorage.getItem(LOOK_KEY) ?? "{}") ?? {};
	} catch {
		// No storage, or something else's: the default look
	}
	return {
		font: FONTS.includes(saved.font) ? saved.font : FONTS[0],
		paper: PAPERS.includes(saved.paper) ? saved.paper : PAPERS[0],
	};
}

function applyLook({ font, paper }) {
	document.documentElement.dataset.bookFont = font;
	document.documentElement.dataset.bookPaper = paper;
}

/** Ties the page's font and paper choices (radios named book-font and book-paper) to the look, and keeps it. */
export function bindLook(form) {
	const current = look();
	applyLook(current);
	form.querySelector(`[name="book-font"][value="${current.font}"]`).checked = true;
	form.querySelector(`[name="book-paper"][value="${current.paper}"]`).checked = true;
	form.addEventListener("change", () => {
		const chosen = {
			font: form.querySelector('[name="book-font"]:checked').value,
			paper: form.querySelector('[name="book-paper"]:checked').value,
		};
		applyLook(chosen);
		try {
			localStorage.setItem(LOOK_KEY, JSON.stringify(chosen));
		} catch {
			// Not kept, but this page still shows it
		}
	});
	form.addEventListener("submit", (e) => e.preventDefault());
}

/** The file name for a book: its title in lower-case words joined by dashes. */
export function fileName(title) {
	const words = title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g);
	return `${words ? words.join("-").slice(0, 60).replace(/-$/, "") : "journal"}.epub`;
}

/** Makes the book's EPUB in the reader's current look and hands it to the browser as a download. */
export async function downloadEpub(book) {
	const blob = await epub(book, look());
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName(book.title);
	document.body.append(link);
	link.click();
	link.remove();
	// Some browsers start the download after the click returns
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
