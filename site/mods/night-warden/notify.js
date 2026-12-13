// "Notify me when it's ready": a browser notification through Web Push when a story is finished. Offered
// only where the browser can, and while the journal service has it set up.

import { call, post } from "./api.js";

/**
 * Builds the offer for {@code ticket} into {@code section} (a hidden element), and shows it if notifications
 * can work here and {@code stillWanted()} still says so once the server has answered.
 */
export async function offerNotice(section, ticket, stillWanted = () => true) {
	if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
		return;
	}
	let publicKey;
	try {
		publicKey = (await call("/api/push")).publicKey;
	} catch {
		return;
	}
	if (typeof publicKey !== "string" || !stillWanted()) {
		return;
	}

	const button = document.createElement("button");
	button.className = "secondary";
	button.textContent = "Notify me when it's ready";
	const help = document.createElement("p");
	help.className = "note";
	help.textContent = "Your browser shows one notification when your journal is ready, or if no journal is made. "
		+ "For that, your browser gives us an address at its notification service (run by Google, Mozilla, Microsoft or Apple). "
		+ "We keep it with this story until your story is finished and that notification is sent, then delete it. "
		+ "If your story waits for review or is saved for later, that can be a while.";
	const status = document.createElement("p");
	status.setAttribute("role", "status");
	// Focusable, so focus has somewhere to go when the button is hidden
	status.tabIndex = -1;
	section.replaceChildren(button, help, status);
	section.hidden = false;

	button.addEventListener("click", async () => {
		button.disabled = true;
		status.textContent = "";
		try {
			status.textContent = await subscribe(ticket, publicKey);
			button.hidden = true;
			help.hidden = true;
			status.focus();
		} catch (e) {
			status.textContent = e.message;
			button.disabled = false;
		}
	});
}

async function subscribe(ticket, publicKey) {
	if ((await Notification.requestPermission()) !== "granted") {
		throw new Error("This browser isn't allowing notifications from this page. You can allow them in its site settings, or check back on this page.");
	}
	let subscription;
	try {
		subscription = await pushSubscription(publicKey);
	} catch {
		throw new Error("This browser couldn't set up notifications. Check back on this page instead.");
	}
	await post(`/api/stories/${encodeURIComponent(ticket)}/notice`, { subscription: subscription.toJSON() });
	return "Done: this browser shows a notification when your story is finished.";
}

/**
 * This browser's push subscription for the journal service's key {@code publicKey}, made if it has none.
 * The player's notices and the owner's share it (the queue page), so neither ever unsubscribes it but to
 * replace one made with an old key.
 */
export async function pushSubscription(publicKey) {
	// Beside the pages, so it serves only Night Warden's pages and none of the rest of the site
	const registration = await navigator.serviceWorker.register("sw.js");
	await navigator.serviceWorker.ready;
	const key = fromBase64Url(publicKey);
	let subscription = await registration.pushManager.getSubscription();
	// One made with another key (the server's key pair was changed) would be refused by the push service
	if (subscription !== null && !sameBytes(subscription.options.applicationServerKey, key)) {
		await subscription.unsubscribe();
		subscription = null;
	}
	return subscription ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

function sameBytes(buffer, bytes) {
	if (buffer === null || buffer === undefined) {
		return false;
	}
	const a = new Uint8Array(buffer);
	return a.length === bytes.length && a.every((b, i) => b === bytes[i]);
}

function fromBase64Url(text) {
	const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
	return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
