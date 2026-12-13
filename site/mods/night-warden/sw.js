// The service worker for the journal service's notifications: the one a player asked for, sent when their
// story is finished, which opens the story's page; and the owner's, sent when a note or a journal waits for
// him, which opens the queue page at that story. Its scope is this folder alone. It caches nothing, so the
// pages are always the site's.

self.addEventListener("push", (event) => {
	let data = {};
	try {
		data = event.data?.json() ?? {};
	} catch {
		// Not one of ours: still shown, since a push the page asked for must show something
	}
	const url = typeof data.url === "string" ? data.url : "journal.html";
	event.waitUntil(self.registration.showNotification(typeof data.title === "string" ? data.title : "News about your story", {
		body: typeof data.body === "string" ? data.body : "",
		data: { url },
		// A player's: one notification a story, however often it's sent. The owner's: one at a time, the newest
		tag: typeof data.tag === "string" ? data.tag : url,
	}));
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url = new URL(event.notification.data?.url ?? "journal.html", self.registration.scope);
	// Only this site's own pages
	if (url.origin !== self.location.origin) {
		return;
	}
	event.waitUntil((async () => {
		// An open queue page is reused, not a new one opened: its token may be only in its memory
		if (url.pathname.endsWith("/queue.html")) {
			const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
			const open = windows.find((c) => new URL(c.url).pathname === url.pathname);
			if (open !== undefined) {
				await open.focus();
				open.postMessage({ type: "queue-story", ticket: url.hash.slice(1) });
				return;
			}
		}
		await self.clients.openWindow(url.href);
	})());
});
