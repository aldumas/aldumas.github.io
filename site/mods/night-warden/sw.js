// The service worker for the notice a player asked for: it shows the one notification the journal service
// sends when a story is finished, and opens the story's page when it's clicked. Its scope is this folder
// alone. It caches nothing, so the pages are always the site's.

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
		// One notification a story, however often it's sent
		tag: url,
	}));
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	const url = new URL(event.notification.data?.url ?? "journal.html", self.registration.scope);
	// Only this site's own pages
	if (url.origin === self.location.origin) {
		event.waitUntil(self.clients.openWindow(url.href));
	}
});
