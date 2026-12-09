// Reads a story from the link older versions of the mod opened, which carried the whole story: the
// page's fragment is "v1." followed by the story as raw deflate in base64url with no padding. Newer
// versions open the share page with no story in the link, and the player pastes it. A browser never
// sends the fragment to the site, so the story stays on the player's machine until the page sends it,
// on a click of theirs. It also takes a story's source tags off its lines for the pages that show it.

export const FORMAT = "v1.";

/** Why a story couldn't be read: shown to the player as it is. */
export class StoryLinkError extends Error {}

/** The fragment's story (location.hash, with or without its "#"), or null when the link has none. */
export async function storyFromFragment(hash) {
	const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
	if (fragment === "") {
		return null;
	}
	if (!fragment.startsWith(FORMAT)) {
		throw new StoryLinkError("This link's story is in a form this page doesn't read. Copy the story in the game and paste it here instead.");
	}
	let bytes;
	try {
		bytes = base64UrlToBytes(fragment.slice(FORMAT.length));
	} catch {
		throw new StoryLinkError("This link's story is damaged. Copy the story in the game and paste it here instead.");
	}
	try {
		const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
		return await new Response(stream).text();
	} catch {
		throw new StoryLinkError("This link's story is cut short or damaged. Copy the story in the game and paste it here instead.");
	}
}

function base64UrlToBytes(text) {
	if (!/^[A-Za-z0-9_-]*$/.test(text)) {
		throw new Error("not base64url");
	}
	const base64 = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

/** A line's source tag ("[nightwarden] "): every line after a story's heading starts with one (Night Warden #588). */
const TAG = /^\[[a-z0-9_.-]{1,64}\] /;

/** A line of a story as a player reads it: without its source tag, which is for the journal service. */
export function untagged(line) {
	return line.replace(TAG, "");
}

/** A whole story as a player reads it: every line without its source tag. */
export function untaggedStory(text) {
	return text.split("\n").map(untagged).join("\n");
}

/** Whether text looks like a story from /nightwarden me story: its heading's first two lines. */
export function looksLikeStory(text) {
	return /^Night \d+\r?\nFrom server [A-Z0-9-]+, story [A-Z0-9]+/.test(text.trimStart());
}
