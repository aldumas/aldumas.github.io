// A journal as an EPUB 3 file, made in the browser: nothing is sent anywhere. Each of the book's pages is a
// document of its own, so an e-reader turns the page where the game does, in the font and paper the reader
// chose. Monocraft goes in the file when it's the font (its licence, the SIL OFL, allows embedding); Inter
// isn't embedded, so the e-reader's own book font stands in for it.
import { isFrame, runs } from "./book.js";

const FONT_FILES = [
	{ file: "monocraft-400.woff2", weight: 400, style: "normal" },
	{ file: "monocraft-400-italic.woff2", weight: 400, style: "italic" },
	{ file: "monocraft-700.woff2", weight: 700, style: "normal" },
];
const PAPER = {
	cream: { paper: "#f7efd9", ink: "#1a1206", rule: "#5c4426" },
	night: { paper: "#1d2130", ink: "#ece6d6", rule: "#c9b88f" },
};

const escapeXml = (text) => text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function paragraphXhtml(paragraph, frame = false) {
	return `<p${frame ? ' class="frame"' : ""}>${runs(paragraph).map((run) => {
		const text = escapeXml(run.text);
		const bold = run.bold ? `<strong>${text}</strong>` : text;
		return run.italic ? `<em>${bold}</em>` : bold;
	}).join("")}</p>`;
}

function xhtml(title, body) {
	return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="en" lang="en">
<head><meta charset="UTF-8"/><title>${escapeXml(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>
`;
}

function stylesheet({ font, paper }) {
	const colours = PAPER[paper];
	const faces = font === "monocraft"
		? FONT_FILES.map((f) => `@font-face { font-family: "Monocraft"; font-weight: ${f.weight}; font-style: ${f.style}; src: url("fonts/${f.file}") format("woff2"); }`).join("\n") + "\n"
		: "";
	const family = font === "monocraft" ? `"Monocraft", monospace` : "serif";
	return `${faces}html, body { background-color: ${colours.paper}; color: ${colours.ink}; }
body { margin: 0; padding: 1em; font-family: ${family}; line-height: 1.6; }
p { margin: 0 0 1em; text-indent: 0; text-align: left; }
strong { font-weight: 700; }
h1 { font-size: 1.5em; line-height: 1.3; text-align: center; margin: 3em 0 0.6em; font-weight: 700; }
hr.ornament { width: 4em; margin: 0 auto 1.6em; border: 0; border-top: 0.25em double ${colours.rule}; }
p.frame { text-align: center; }
`;
}

/** An entry's opening words, for the contents: the bold run it opens with, without its full stop. */
function entryName(paragraph) {
	const first = runs(paragraph)[0];
	return first?.bold ? first.text.replace(/[.:]\s*$/, "").trim() : null;
}

function packageDocument(book, pageCount, withFonts) {
	const id = `urn:uuid:${crypto.randomUUID()}`;
	const modified = new Date().toISOString().replace(/\.\d+Z$/, "Z");
	const pages = Array.from({ length: pageCount }, (_, i) => `page-${i + 1}`);
	return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="en">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="book-id">${id}</dc:identifier>
<dc:title>${escapeXml(book.title)}</dc:title>
<dc:language>en</dc:language>
<dc:publisher>Night Warden</dc:publisher>
<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="style" href="style.css" media-type="text/css"/>
${pages.map((p) => `<item id="${p}" href="${p}.xhtml" media-type="application/xhtml+xml"/>`).join("\n")}
${withFonts ? FONT_FILES.map((f, i) => `<item id="font-${i + 1}" href="fonts/${f.file}" media-type="font/woff2"/>\n`).join("") : ""}</manifest>
<spine>
${pages.map((p) => `<itemref idref="${p}"/>`).join("\n")}
</spine>
</package>
`;
}

function navDocument(book) {
	const items = [`<li><a href="page-1.xhtml">${escapeXml(book.title)}</a></li>`];
	book.pages.forEach((paragraphs, i) => {
		const name = i > 0 && paragraphs.length > 0 ? entryName(paragraphs[0]) : null;
		if (name) {
			items.push(`<li><a href="page-${i + 1}.xhtml">${escapeXml(name)}</a></li>`);
		}
	});
	// Claude-generated draft, not yet Adam's: "Contents" needs his review before it's published
	return xhtml(book.title, `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>\n${items.join("\n")}\n</ol></nav>`);
}

const CONTAINER = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`;

/** A font file of the site's, for the EPUB; offline or refused, a plain reason the visitor can act on. */
async function font(file) {
	// Claude-generated draft, not yet Adam's: this message needs his review before it's published
	const failed = "The book's font couldn't be loaded. Check your connection and try again, or choose Inter.";
	let reply;
	try {
		reply = await fetch(new URL(`../../fonts/${file}`, import.meta.url));
	} catch {
		throw new Error(failed);
	}
	if (!reply.ok) {
		throw new Error(failed);
	}
	return new Uint8Array(await reply.arrayBuffer());
}

/** The book as an EPUB file, in `look` ({ font, paper }). */
export async function epub(book, look) {
	const withFonts = look.font === "monocraft";
	const encode = (text) => new TextEncoder().encode(text);
	const files = [
		["mimetype", encode("application/epub+zip")],
		["META-INF/container.xml", encode(CONTAINER)],
		["OEBPS/content.opf", encode(packageDocument(book, book.pages.length, withFonts))],
		["OEBPS/nav.xhtml", encode(navDocument(book))],
		["OEBPS/style.css", encode(stylesheet(look))],
	];
	book.pages.forEach((paragraphs, i) => {
		const body = i === 0
			? `<section class="title-page"><h1>${escapeXml(book.title)}</h1><hr class="ornament"/>\n${paragraphs.map((p, j) => paragraphXhtml(p, j === 0 && isFrame(p))).join("\n")}</section>`
			: paragraphs.map((p) => paragraphXhtml(p)).join("\n");
		files.push([`OEBPS/page-${i + 1}.xhtml`, encode(xhtml(book.title, body))]);
	});
	if (withFonts) {
		for (const f of FONT_FILES) {
			files.push([`OEBPS/fonts/${f.file}`, await font(f.file)]);
		}
	}
	return new Blob([zip(files)], { type: "application/epub+zip" });
}

// A ZIP of stored (uncompressed) entries: what an EPUB needs, since its mimetype must be stored first, and its
// fonts are compressed already.

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) {
		c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	}
	return c >>> 0;
});

function crc32(bytes) {
	let c = 0xffffffff;
	for (const b of bytes) {
		c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
	const now = new Date();
	const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
	const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
	const parts = [];
	const central = [];
	let offset = 0;
	for (const [name, data] of files) {
		const nameBytes = new TextEncoder().encode(name);
		const crc = crc32(data);
		const local = new DataView(new ArrayBuffer(30));
		local.setUint32(0, 0x04034b50, true);
		local.setUint16(4, 20, true);
		local.setUint16(6, 0x0800, true); // names in UTF-8
		local.setUint16(8, 0, true); // stored
		local.setUint16(10, time, true);
		local.setUint16(12, date, true);
		local.setUint32(14, crc, true);
		local.setUint32(18, data.length, true);
		local.setUint32(22, data.length, true);
		local.setUint16(26, nameBytes.length, true);
		local.setUint16(28, 0, true);
		parts.push(new Uint8Array(local.buffer), nameBytes, data);
		const entry = new DataView(new ArrayBuffer(46));
		entry.setUint32(0, 0x02014b50, true);
		entry.setUint16(4, 20, true);
		entry.setUint16(6, 20, true);
		entry.setUint16(8, 0x0800, true);
		entry.setUint16(10, 0, true);
		entry.setUint16(12, time, true);
		entry.setUint16(14, date, true);
		entry.setUint32(16, crc, true);
		entry.setUint32(20, data.length, true);
		entry.setUint32(24, data.length, true);
		entry.setUint16(28, nameBytes.length, true);
		entry.setUint32(42, offset, true);
		central.push(new Uint8Array(entry.buffer), nameBytes);
		offset += 30 + nameBytes.length + data.length;
	}
	const centralSize = central.reduce((n, part) => n + part.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, files.length, true);
	end.setUint16(10, files.length, true);
	end.setUint32(12, centralSize, true);
	end.setUint32(16, offset, true);
	return new Blob([...parts, ...central, new Uint8Array(end.buffer)]);
}
