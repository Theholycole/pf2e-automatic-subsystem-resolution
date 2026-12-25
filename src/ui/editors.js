// The GM's editing forms: a challenge, the scene's rules, the library, the scene list and a group check. Each form has a reader that
// turns its fields back into data, so both can be tested without Foundry.
import { ADJUST, SIMPLE_DC } from "../engine/dc.js";
import { CHASE_KINDS, SYSTEMS } from "../engine/systems.js";
import { GROUP_MODES } from "../engine/group.js";

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const STATS = "acrobatics arcana athletics crafting deception diplomacy intimidation medicine nature occultism performance religion society stealth survival thievery perception fortitude reflex will".split(" ");
export const words = (s) => String(s).replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase());
export const btn = (action, label, data = {}, primary = false) => `<button type="button" data-do="${action}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("")}${primary ? ' class="ss-primary"' : ""}>${esc(label)}</button>`;
export const row = (...x) => `<div class="ss-row">${x.join("")}</div>`;
export const fields = (...x) => `<div class="ss-fields">${x.join("")}</div>`;
export const root = (view, body) => `<section class="pf2e-ss standard-form ss-${view}"><div data-form>${body}</div></section>`;
export const heading = (kicker, name) => `<header class="ss-heading"><h3>${esc(name)}</h3><span class="hint">${esc(kicker)}</span></header>`;
export const input = (name, label, value, type = "text", extra = "") => `<label>${esc(label)}<input type="${type}" name="${esc(name)}" value="${esc(value)}"${extra}></label>`;
export const whole = (name, label, value, min = 0) => input(name, label, value, "number", ` step="1" min="${min}"`);
export const area = (name, label, value) => `<label class="ss-wide">${esc(label)}<textarea name="${esc(name)}" rows="2">${esc(value)}</textarea></label>`;
export const check = (name, label, on) => `<label class="ss-check"><input type="checkbox" name="${esc(name)}"${on ? " checked" : ""}> ${esc(label)}</label>`;
export const pick = (name, label, value, options) => `<label>${esc(label)}<select name="${esc(name)}">${options.map(([k, v]) => `<option value="${esc(k)}"${k === value ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>`;
export const shown = (errors) => errors?.length ? `<div class="ss-panel ss-prompt" role="alert">${errors.map((e) => `<p>${esc(e)}</p>`).join("")}</div>` : "";
export const int = (v) => (v === "" || v == null ? null : Number(v));

export const statFields = (at, stat, label) => { const lore = stat?.startsWith("lore:"); return pick(`${at}.stat`, "Statistic", lore ? "lore" : stat, [...STATS.map((s) => [s, label(s)]), ["lore", "Lore"]]) + input(`${at}.lore`, "Lore subject", lore ? stat.slice(5) : ""); };
export const dcFields = (at, dc) => pick(`${at}.type`, "DC from", dc.type, [["level", "Level"], ["simple", "Proficiency"], ["fixed", "A set number"]])
    + pick(`${at}.adjust`, "Adjustment", dc.adjust ?? "standard", Object.entries(ADJUST).map(([k, n]) => [k, `${words(k)}${n ? ` (${n > 0 ? "+" : "−"}${Math.abs(n)})` : ""}`]))
    + pick(`${at}.rank`, "Proficiency", dc.rank ?? "trained", Object.entries(SIMPLE_DC).map(([k, n]) => [k, `${words(k)} (${n})`])) + whole(`${at}.value`, "Set number", dc.value ?? "");
export const readStat = (f, at) => (f[`${at}.stat`] === "lore" ? `lore:${f[`${at}.lore`]?.trim() ?? ""}` : f[`${at}.stat`]);
export function readDC(f, at, old = {}) {
    const type = f[`${at}.type`], adjust = f[`${at}.adjust`], keep = old.modifier ? { modifier: old.modifier } : {};
    if (type === "fixed") return { type, value: int(f[`${at}.value`]) };
    return type === "simple" ? { type, rank: f[`${at}.rank`], adjust, ...keep } : { type: "level", ...(old.level != null ? { level: old.level } : {}), adjust, ...keep };
}
const blankWay = (id) => ({ id, stat: "athletics", label: "", dc: { type: "level", adjust: "standard" } });
export function freshId(list, prefix) { let i = list.length; while (list.some((x) => x.id === `${prefix}${i}`)) i++; return `${prefix}${i}`; }
const ways = (list, at, name, label) => `<h3>${esc(name)}</h3>${list.map((w, i) => `<div class="ss-panel">${fields(statFields(`${at}.${i}`, w.stat, label), input(`${at}.${i}.label`, "What they do", w.label), dcFields(`${at}.${i}`, w.dc))}${row(check(`${at}.${i}.hidden`, "Hide from players", w.hidden), btn("remove", "Remove", { list: at, index: i }))}</div>`).join("")}${row(btn("add", "Add an approach", { list: at }))}`;
const readWays = (f, at, list) => (list ?? []).map((w, i) => ({ ...w, stat: readStat(f, `${at}.${i}`), label: f[`${at}.${i}.label`].trim(), dc: readDC(f, `${at}.${i}`, w.dc), hidden: !!f[`${at}.${i}.hidden`] }));
const steps = (list) => `<h3>Rewards and events</h3>${(list ?? []).map((t, i) => `<div class="ss-panel">${fields(whole(`thresholds.${i}.at`, "At this many points", t.at), input(`thresholds.${i}.title`, "Title", t.title), area(`thresholds.${i}.text`, "Text you can share", t.text), area(`thresholds.${i}.gm`, "GM notes", t.gm))}${row(btn("remove", "Remove", { list: "thresholds", index: i }))}</div>`).join("")}${row(btn("add", "Add a reward or event", { list: "thresholds" }))}`;
const readSteps = (f, list) => (list ?? []).map((t, i) => ({ ...t, at: int(f[`thresholds.${i}.at`]), title: f[`thresholds.${i}.title`].trim(), text: f[`thresholds.${i}.text`].trim(), gm: f[`thresholds.${i}.gm`].trim() }));

export function nodeEditor({ node, system, errors, statLabel = words }) {
    const npc = system === "influence", source = system === "research";
    return root("node", heading("Edit challenge", node.title || "New challenge") + shown(errors)
        + fields(input("title", "Name", node.title), pick("mode", "Who must succeed", node.mode ?? "group", [["group", "The group together"], ["individual", "Each character"]]), whole("need", "Points to finish (blank for none)", node.need ?? "", 1), source ? whole("max", "Most points it can give", node.max ?? "", 1) : "",
            area("read", "Players see", node.read), area("gm", "GM notes", node.gm))
        + row(check("hidden", "Hide from players", node.hidden), check("locked", "Closed at the start", node.kind === "complication" ? node.locked !== false : node.locked), check("optional", "Optional", node.optional))
        + ways(node.approaches ?? [], "approaches", "Approaches", statLabel) + (npc ? ways(node.discover ?? [], "discover", "Discover", statLabel) : "") + (npc ? steps(node.thresholds) : "")
        + (npc ? `<h3>Facts to discover</h3>${(node.facts ?? []).map((x, i) => `<div class="ss-panel">${fields(area(`facts.${i}.text`, "Fact", x.text), area(`facts.${i}.falseText`, "False lead for a critical failure", x.falseText))}${row(btn("remove", "Remove", { list: "facts", index: i }))}</div>`).join("")}${row(btn("add", "Add a fact", { list: "facts" }))}` : "")
        + row(btn("doneNode", "Save challenge", {}, true), btn("cancel", "Cancel"), btn("deleteNode", "Remove from scene")));
}
export function readNode(f, node) {
    const next = { ...node, title: f.title.trim(), mode: f.mode, read: f.read.trim(), gm: f.gm.trim(), need: int(f.need), hidden: !!f.hidden, locked: !!f.locked, optional: !!f.optional, approaches: readWays(f, "approaches", node.approaches) };
    if ("max" in f) next.max = int(f.max);
    if (node.discover) next.discover = readWays(f, "discover", node.discover);
    if (node.thresholds?.length) next.thresholds = readSteps(f, node.thresholds);
    if (node.facts?.length) next.facts = node.facts.map((x, i) => (`facts.${i}.text` in f ? { ...x, text: f[`facts.${i}.text`].trim(), falseText: f[`facts.${i}.falseText`].trim() } : x));
    return next;
}
// Saving an editor that was open during play: an option the live challenge gained since (a player's accepted idea) stays, and one the
// GM removed here goes.
export function keepNew(opened, edited, live) {
    const had = new Set((opened.approaches ?? []).map((w) => w.id));
    let own = edited.approaches ?? [];
    const gained = (live.approaches ?? []).filter((w) => !had.has(w.id)), taken = new Set(gained.map((w) => w.id));
    own = own.map((w) => (taken.has(w.id) ? { ...w, id: freshId([...own, ...live.approaches], "a") } : w));
    return { ...edited, approaches: [...own, ...gained] };
}
export function addTo(item, list) {
    const all = item[list] ?? [], id = freshId(all, list[0]);
    const entry = list === "approaches" || list === "discover" ? blankWay(id) : list === "facts" ? { id, category: "bias", text: "", falseText: "" } : list === "edge" ? { id, title: "", dud: false } : { id, at: (all.at(-1)?.at ?? 0) + 1, title: "", text: "", gm: "" };
    return { ...item, [list]: [...all, entry] };
}
export const removeFrom = (item, list, index) => ({ ...item, [list]: (item[list] ?? []).filter((_, i) => i !== Number(index)) });

const SHOW = { dcs: "DCs", progress: "Progress", awareness: "Awareness", pursuers: "The other side's position", round: "The round", rounds: "How many rounds there are" };
export function setupEditor({ setup, roster, errors }) {
    const c = setup.chase, a = setup.awareness;
    return root("setup", heading("Scene rules", setup.title) + shown(errors)
        + fields(input("title", "Title", setup.title), whole("level", "Level", setup.level, -1), whole("rounds", "Rounds (blank for no limit)", setup.rounds ?? "", 1), input("roundLength", "One round lasts", setup.roundLength), whole("start", "Starting points", setup.start ?? 0), area("read", "Players see", setup.read), area("gm", "GM notes", setup.gm))
        + `<h3>Characters</h3>${row(...roster.map((x) => check(`party.${x.id}`, x.name, setup.party.includes(x.id))))}`
        + `<h3>Players can see</h3>${row(...Object.entries(SHOW).filter(([k]) => (k !== "awareness" || a) && (k !== "pursuers" || c)).map(([k, label]) => check(`show.${k}`, label, setup.show?.[k])))}${row(check("propose", "Players can suggest other approaches", setup.propose !== false))}`
        + (c ? `<h3>Chase</h3>${fields(pick("chase.kind", "Kind", c.kind, Object.entries(CHASE_KINDS).map(([k, v]) => [k, v.label])), whole("chase.pace", "Obstacles the other side clears each round", c.pace ?? 1), whole("chase.escapeLead", "Lead that gets away", c.escapeLead ?? 3, 1), whole("chase.lead", "The other side starts this far from the party", Math.abs((c.pursuers ?? CHASE_KINDS[c.kind].pursuers ?? 0) - (c.party ?? 0))))}` : "")
        + (a ? `<h3>Awareness</h3>${fields(whole("awareness.start", "Starts at", a.start ?? 0), whole("awareness.perRound", "Rises each round by", a.perRound ?? 1))}${(a.tiers ?? []).map((t, i) => fields(whole(`tier.${i}.at`, `Step ${i + 1} at`, t.at, 1), whole(`tier.${i}.dcShift`, "DCs go up by", t.dcShift ?? 0)) + row(check(`tier.${i}.complication`, "A complication happens", t.complication), check(`tier.${i}.fails`, "The infiltration fails", t.fails))).join("")}
            <h3>Edge Points</h3>${(setup.edge ?? []).map((e, i) => fields(input(`edge.${i}.title`, "Edge Point", e.title), check(`edge.${i}.dud`, "Secretly does nothing", e.dud)) + row(btn("remove", "Remove", { list: "edge", index: i }))).join("")}${row(btn("add", "Add an Edge Point", { list: "edge" }))}` : "")
        + steps(setup.thresholds) + row(btn("doneSetup", "Save rules", {}, true), btn("cancel", "Cancel")));
}
export function readSetup(f, setup) {
    const next = { ...setup, title: f.title.trim(), level: int(f.level), rounds: int(f.rounds), roundLength: f.roundLength.trim(), start: int(f.start) ?? 0, read: f.read.trim(), gm: f.gm.trim(), propose: !!f.propose,
        party: Object.keys(f).filter((k) => k.startsWith("party.") && f[k]).map((k) => k.slice(6)), show: { ...setup.show }, thresholds: readSteps(f, setup.thresholds) };
    for (const k of Object.keys(SHOW)) if (`show.${k}` in f) next.show[k] = !!f[`show.${k}`];
    if (setup.chase) {
        const kind = f["chase.kind"], lead = int(f["chase.lead"]) ?? 1;
        next.chase = { ...setup.chase, kind, pace: int(f["chase.pace"]) ?? 1, escapeLead: int(f["chase.escapeLead"]) ?? 3, party: 0, pursuers: kind === "clock" ? null : kind === "flee" ? -lead : lead };
    }
    if (setup.awareness) {
        next.awareness = { ...setup.awareness, start: int(f["awareness.start"]) ?? 0, perRound: int(f["awareness.perRound"]) ?? 1, tiers: (setup.awareness.tiers ?? []).map((t, i) => ({ ...t, at: int(f[`tier.${i}.at`]), dcShift: int(f[`tier.${i}.dcShift`]) ?? 0, complication: !!f[`tier.${i}.complication`], fails: !!f[`tier.${i}.fails`] })) };
        next.edge = (setup.edge ?? []).map((e, i) => ({ ...e, title: f[`edge.${i}.title`].trim(), dud: !!f[`edge.${i}.dud`] }));
    }
    return next;
}

export function libraryBrowser({ entries, place, canAdd, used = [], statLabel = words }) {
    return root("library", heading("Challenge library", words(place)) + row(btn("cancel", "Back"), canAdd ? btn("blank", "Write your own") : "") + (entries.length ? entries.map((e) => `<details class="ss-panel"><summary>${esc(e.title)}</summary><p>${esc(e.read)}</p><ul class="ss-ways">${e.approaches.map((w) => `<li><b>${esc(statLabel(w.stat))}</b> ${esc(w.label)}</li>`).join("")}</ul><p>${esc(e.gm)}</p>${canAdd ? row(used.includes(e.id) ? "Already in this scene" : btn("addEntry", "Add to scene", { entry: e.id })) : "<p>Generate a scene first to add this.</p>"}</details>`).join("") : "<p>Nothing here fits this kind of scene yet.</p>"));
}
const RECORDS = { journey: "Journey", downtime: "Downtime", duel: "Duel", ritual: "Ritual", campaign: "Campaign" };
// records: the journeys, downtimes, duels, rituals and campaigns, as [{ id, kind, title, note }]
const recordList = (records, gm) => (gm || records.length ? `<h3>Travel, downtime, duels, rituals and campaign</h3>${gm ? row(...Object.entries(RECORDS).map(([kind, name]) => btn("newRecord", `New ${name.toLowerCase()}`, { kind }))) : ""}${records.map((r) => `<article class="ss-panel"><b>${esc(r.title)}</b><p>${esc(RECORDS[r.kind])}. ${esc(r.note)}</p>${row(btn("openRecord", "Open", { record: r.id }), gm ? btn("deleteRecord", "Delete", { record: r.id }) : "")}</article>`).join("")}` : "");
export function sceneList({ scenes, gm, records = [] }) {
    return root("scenes", heading("Subsystems", "Scenes") + (gm ? row(btn("new", "Build a scene", {}, true), btn("groupCheck", "Group check")) : "") + (scenes.length ? scenes.map((s) => `<article class="ss-panel"><b>${esc(s.title)}</b><p>${esc(SYSTEMS[s.system].label)}. ${esc(s.note)}</p>${row(s.draft ? btn("editScene", "Edit", { scene: s.id }) : btn("openScene", "Open", { scene: s.id }), gm && s.draft ? btn("startScene", "Start", { scene: s.id }, true) : "", gm ? btn("copyScene", "Duplicate", { scene: s.id }) : "", gm ? btn("deleteScene", "Delete", { scene: s.id }) : "")}</article>`).join("") : `<p>${gm ? "No scenes yet. Build one, or ask for a group check." : "The GM hasn't shared a scene."}</p>`) + recordList(records, gm) + `<h3>On the map</h3><p>Select a token first${gm ? ", or none to add a new siege weapon" : ""}.</p>${row(btn("vehicle", "Drive a vehicle"), btn("siege", gm ? "Siege weapon" : "Work a siege weapon"))}`);
}

export function checkForm({ people, level, stats = 1, errors, values = {}, statLabel = words }) {
    const v = (k, d = "") => values[k] ?? d;
    return root("check", heading("Group check", "Ask for a roll") + shown(errors)
        + fields(input("title", "What are they doing?", v("title")), pick("mode", "How it's decided", v("mode", "individual"), Object.entries(GROUP_MODES).map(([k, m]) => [k, m.label])), whole("level", "Level", v("level", level), -1), whole("needed", "Successes needed (blank for half)", v("needed"), 1), pick("lead", "Leader", v("lead"), [["", "No leader"], ...people.map((p) => [p.id, p.name])]))
        + `<ul>${Object.values(GROUP_MODES).map((m) => `<li><b>${esc(m.label)}:</b> ${esc(m.hint)}</li>`).join("")}</ul>`
        + `<h3>Who rolls</h3>${people.map((p) => row(check(`who.${p.id}`, p.name, v(`who.${p.id}`, p.on)), check(`other.${p.id}`, "On the second side", v(`other.${p.id}`, false)))).join("")}`
        + `<h3>What they can roll</h3>${Array.from({ length: stats }, (_, i) => `<div class="ss-panel">${fields(statFields(`way.${i}`, readStat(values, `way.${i}`) || "perception", statLabel), dcFields(`way.${i}`, values[`way.${i}.type`] ? readDC(values, `way.${i}`) : { type: "level" }))}</div>`).join("")}${row(btn("moreStats", "Add a statistic"))}`
        + row(check("showDC", "Show the DC", v("showDC", false)), check("secret", "Roll in secret", v("secret", false))) + row(btn("post", "Ask for rolls", {}, true)));
}
export function readCheck(f) {
    const stats = [], errors = [];
    for (let i = 0; `way.${i}.stat` in f; i++) stats.push({ stat: readStat(f, `way.${i}`), dc: readDC(f, `way.${i}`) });
    const actors = Object.keys(f).filter((k) => k.startsWith("who.") && f[k]).map((k) => ({ id: k.slice(4), side: f[`other.${k.slice(4)}`] ? "b" : "a" }));
    if (!actors.length) errors.push("Choose at least one character.");
    if (stats.some((s) => !s.stat || s.stat === "lore:")) errors.push("Name the Lore.");
    if (stats.some((s) => s.dc.type === "fixed" && s.dc.value == null)) errors.push("Set the DC's number.");
    if (f.mode === "lead" && !actors.some((a) => a.id === f.lead)) errors.push("Choose a leader who is rolling.");
    const needed = int(f.needed);
    if (f.mode === "majority" && needed != null && !(Number.isInteger(needed) && needed >= 1 && needed <= actors.length)) errors.push(`Successes needed must be from 1 to ${actors.length || 1}.`);
    if (f.mode === "opposed" && new Set(actors.map((a) => a.side)).size < 2) errors.push("Put someone on each side.");
    return { errors, spec: { title: f.title.trim(), mode: f.mode, level: int(f.level) ?? 1, needed, lead: f.lead || null, secret: !!f.secret, showDC: !!f.showDC, actors, stats } };
}
