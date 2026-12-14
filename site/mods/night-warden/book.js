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
const SCENE_BREAK = /^[ \t]*(?:(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|(?:-[ \t]*){3,})$/;
const BULLET = /^[ \t]*[-*+][ \t]+(.*)$/;
const NUMBERED = /^[ \t]*(\d+)[.)][ \t]+(.*)$/;
const BREAK = "---";

/** Text without § codes or control characters but line breaks and tabs, as JournalBook's withoutCodes. */
function withoutCodes(text) {
	return text.replace(/§./gsu, "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

/** Text with its bold and italic marks taken out. */
const unmarked = (text) => text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1");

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
		const cleaned = unmarked(heading[1]).trim();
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
		const entry = paragraph.startsWith("**");
		// The title page takes the opening lines; an entry, or a page that's full, starts the next
		if ((entry || length + paragraph.length > PAGE_CHARS) && (page.length > 0 || pages.length === 1)) {
			turn();
		}
		pages.at(-1).push(paragraph);
		length += paragraph.length;
	}
	return { title, pages: pages.filter((page, i) => i === 0 || page.length > 0) };
}

/** A paragraph's runs of text, each bold, italic or neither; a mark that never closes stays as written. */
export function runs(paragraph) {
	const out = [];
	const mark = /\*\*(.+?)\*\*|\*([^*]+?)\*/g;
	let at = 0;
	for (const m of paragraph.matchAll(mark)) {
		if (m.index > at) {
			out.push({ text: paragraph.slice(at, m.index), bold: false, italic: false });
		}
		out.push(m[1] !== undefined ? { text: m[1], bold: true, italic: false } : { text: m[2], bold: false, italic: true });
		at = m.index + m[0].length;
	}
	if (at < paragraph.length) {
		out.push({ text: paragraph.slice(at), bold: false, italic: false });
	}
	return out;
}

/** A paragraph as a <p> of text nodes: the journal is player-made, so it never becomes markup. */
function paragraphElement(paragraph) {
	const p = document.createElement("p");
	p.append(...runs(paragraph).map((run) => {
		if (!run.bold && !run.italic) {
			return run.text;
		}
		const el = document.createElement(run.bold ? "strong" : "em");
		el.textContent = run.text;
		return el;
	}));
	return p;
}

/**
 * Draws the book in `container`, every page one after another. `level` is the heading level of the book's title,
 * under the heading of the section it's in.
 */
export function drawBook(container, book, level) {
	const count = book.pages.length;
	container.replaceChildren(...book.pages.map((paragraphs, i) => {
		const page = document.createElement("div");
		page.className = i === 0 ? "book-page title-page" : "book-page";
		const number = document.createElement("p");
		number.className = "page-number";
		number.textContent = `Page ${i + 1} of ${count}`;
		page.append(number);
		if (i === 0) {
			const title = document.createElement(`h${level}`);
			title.className = "book-title";
			title.textContent = book.title;
			const ornament = document.createElement("div");
			ornament.className = "ornament";
			page.append(title, ornament);
		}
		page.append(...paragraphs.map(paragraphElement));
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
	const words = title.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]+/g);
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
