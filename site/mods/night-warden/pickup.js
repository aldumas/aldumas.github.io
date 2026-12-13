// The pickup code (aldumas/night-warden#651): the key that gets a finished journal into Minecraft as a book, with
// /nightwarden me journal <code>. The service keeps only a hash of it, so it's shown in this browser alone: on the
// share page after sending, and on the story's page from this browser's list.

/** The command a player runs in the game for {@code code}. */
export function command(code) {
	return `/nightwarden me journal ${code}`;
}

/**
 * Fills {@code box} with the code, the command shown as text (selectable, so it can be copied by hand), and a button
 * that copies the command, whose result is announced.
 */
export function showPickup(box, code) {
	const el = (tag, props = {}, ...children) => {
		const node = Object.assign(document.createElement(tag), props);
		node.append(...children);
		return node;
	};
	const status = el("p", { className: "status" });
	status.setAttribute("role", "status");
	status.setAttribute("aria-live", "polite");
	const copy = el("button", { type: "button", className: "secondary" },
		// Claude-generated draft, not yet Adam's: the words in this function (#651) need his review before they're published
		"Copy the command for the game");
	copy.addEventListener("click", async () => {
		try {
			await navigator.clipboard.writeText(command(code));
			status.textContent = "Copied. In Minecraft, press T, paste the command and press Enter.";
		} catch {
			status.textContent = "This browser didn't let the page copy it. Select the command above and copy it yourself.";
		}
	});
	box.replaceChildren(
		el("p", {}, "Pickup code: ", el("strong", { className: "pickup-code" }, code)),
		el("p", {}, "Once your journal is ready, run this command in Minecraft to get it as a book:"),
		el("p", {}, el("code", { className: "pickup-command" }, command(code))),
		el("div", { className: "row" }, copy),
		status,
		el("p", { className: "note" }, "Anyone with this code can get your finished journal. It's shown only in this browser: on another device, make a new one on your story's page."),
	);
}
