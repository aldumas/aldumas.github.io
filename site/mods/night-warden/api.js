// Where the journal service's API is: a Cloudflare Worker (the private repo aldumas/night-warden-journals),
// which keeps every key and secret; these pages only call it. On a local preview it's the Worker's own
// local run (npm run dev there), whose SITE_ORIGIN must then list the preview's origin.
export const API = location.hostname === "localhost" || location.hostname === "127.0.0.1"
	? "http://localhost:8787"
	: "https://night-warden-journals.misterinevitable.workers.dev";

/** Calls the API; resolves to its JSON answer, or throws an Error whose message is for the visitor. */
export async function call(path, init = {}) {
	let response;
	try {
		response = await fetch(API + path, init);
	} catch {
		throw new Error("The journal service can't be reached right now. Try again in a few minutes.");
	}
	const reply = await response.json().catch(() => ({}));
	if (!response.ok) {
		const error = new Error(reply.error ?? `The journal service had a problem (${response.status}). Try again later.`);
		error.status = response.status;
		throw error;
	}
	return reply;
}

/** A POST of {@code body} as JSON. */
export function post(path, body, headers = {}) {
	return call(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
}
