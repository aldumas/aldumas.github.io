// The encounters page: the journals the owner featured, each with its player's permission. The journal
// service gives only the journal and its night, nothing that leads back to the player.
import { call } from "./api.js";

const $ = (id) => document.getElementById(id);
const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

function card(encounter, i) {
	const section = document.createElement("section");
	section.className = "card encounter";
	const heading = document.createElement("h2");
	heading.id = `journal-${i + 1}`;
	heading.textContent = encounter.night === null ? "A night" : `Night ${encounter.night}`;
	section.setAttribute("aria-labelledby", heading.id);
	const when = document.createElement("p");
	when.className = "when";
	when.textContent = `Shared ${day(encounter.featuredAt)}`;
	const journal = document.createElement("div");
	journal.className = "journal";
	journal.textContent = encounter.journal;
	section.append(heading, when, journal);
	return section;
}

try {
	const { encounters } = await call("/api/encounters");
	$("list").replaceChildren(...encounters.map(card));
	$("status").textContent = encounters.length === 0 ? "No journals are shown here yet. Yours could be the first." : "";
} catch (e) {
	$("status").textContent = e.message;
	$("status").classList.add("problem");
}
