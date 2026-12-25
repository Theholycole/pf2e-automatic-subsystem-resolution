// The short forms behind the buttons of a journey, downtime, duel or campaign. Each has a reader that turns its fields into an event or a setup.
import { STATS, area, btn, check, dcFields, esc, fields, input, int, pick, readDC, readStat, row, shown, statFields, whole, words } from "./editors.js";
import { DIFFICULTY, TERRAIN } from "../journey/rules.js";
import { ENDS, KINDS as DUELS, TRADITIONS } from "../duel/rules.js";

const form = (error, ...body) => `<section class="pf2e-ss standard-form ss-form">${shown(error ? [error] : [])}${body.join("")}</section>`;
const list = (keys) => keys.map((k) => [k, words(k)]);
const text = (v) => String(v ?? "").trim();
const DUEL_ENDS = Object.keys(ENDS);
const gold = (name, label, cp) => input(name, label, cp == null ? "" : cp / 100, "number", ' step="0.01" min="0"');
const cp = (v) => (v === "" || v == null ? null : Math.round(Number(v) * 100));
// A form drawn again after a refusal shows what was typed. d is what to show the first time.
const pickFrom = (v, d) => (k) => v[k] ?? d[k] ?? "";
const who = (roster, v) => `<h3>Who takes part</h3>${row(...roster.map((a) => check(`who.${a.id}`, a.name, v[`who.${a.id}`] ?? a.on)))}`;
const chosen = (f, roster) => roster.filter((a) => f[`who.${a.id}`]);

const hexFields = (g, on) => fields(pick("terrain", "Terrain", g("terrain") || "plains", list(Object.keys(TERRAIN))), pick("travel", "Going", g("travel"), [["", "Usual for the terrain"], ...DIFFICULTY.map((d) => [d, { open: "Open", difficult: "Difficult", greater: "Greater difficult" }[d]])])) + row(check("road", "Road", on("road")), check("river", "River", on("river")));
export const readHex = (f) => ({ terrain: f.terrain, ...(f.travel ? { travel: f.travel } : {}), road: !!f.road, river: !!f.river });
export const hexForm = ({ hex = {}, values = {}, error }) => form(error, hexFields(pickFrom(values, hex), (k) => values[k] ?? hex[k]));

// roster: [{ id, name, on, speed, con, level, missingHp }]
export const journeyForm = ({ roster, values: v = {}, error }) => form(error, fields(input("title", "Name", v.title ?? "", "text", ' placeholder="Journey"')), hexFields(pickFrom(v, {}), (k) => v[k]), who(roster, v), "<h3>Travel Speeds</h3>", fields(...roster.map((a) => whole(`speed.${a.id}`, a.name, v[`speed.${a.id}`] ?? a.speed))));
export const readJourney = (f, roster) => { const party = chosen(f, roster).map((a) => ({ id: a.id, speed: int(f[`speed.${a.id}`]) ?? 0, con: a.con })); if (!party.length) throw new RangeError("Choose at least one character."); return { party, hex: readHex(f) }; };

export const downtimeForm = ({ roster, values: v = {}, error }) => form(error, fields(input("title", "Name", v.title ?? "", "text", ' placeholder="Downtime"'), whole("days", "Days", v.days ?? 7, 1)), who(roster, v));
export const readDowntime = (f, roster) => ({ spanDays: int(f.days), party: chosen(f, roster).map(({ id, level, con, missingHp }) => ({ id, level, con, missingHp })) });

// people: everyone who could fight, as [{ id, name }]
export const duelForm = ({ people, values: v = {}, error }) => { const names = people.map((p) => [p.id, p.name]); return form(error, fields(pick("kind", "Kind", v.kind ?? "combat", Object.entries(DUELS).map(([k, d]) => [k, d.label])), pick("a", "First duelist", v.a ?? names[0]?.[0], names), pick("b", "Second duelist", v.b ?? names[1]?.[0], names), whole("turns", "Rounds, for a set number of turns", v.turns ?? "", 1)), "<h3>How it ends</h3>", row(...DUEL_ENDS.map((k) => check(`end.${k}`, ENDS[k], v[`end.${k}`] ?? (k === "knockout" || k === "yield")))), fields(area("terms", "Terms and stakes, for everyone", v.terms ?? ""))); };
export const readDuel = (f) => ({ kind: f.kind, duelists: [f.a, f.b], ends: DUEL_ENDS.filter((k) => f[`end.${k}`]), turns: f["end.turns"] ? int(f.turns) : null, terms: text(f.terms) });
export const focusForm = ({ values: v = {}, error }) => form(error, fields(pick("tradition", "Tradition", v.tradition ?? "arcane", list(Object.values(TRADITIONS)))));
export const initiativeForm = ({ values: v = {}, error }) => form(error, fields(whole("total", "Initiative total", v.total ?? "", -20)), row(check("trained", "Trained or better", v.trained ?? true)));
export const titleForm = ({ values: v = {}, error }) => form(error, fields(input("title", "Name", v.title ?? "")));

const WORK = { "earn-income": "Earn Income", craft: "Craft", rest: "Rest", retrain: "Retrain", forgery: "Create a Forgery", subsist: "Subsist", "treat-disease": "Treat Disease", shopping: "Go shopping", "learn-a-spell": "Learn a Spell", "personal-goal": "A personal goal" };
export const workForm = ({ roster, actor, values: v = {}, error }) => form(error, fields(pick("actor", "Character", v.actor ?? actor, roster.map((a) => [a.id, a.name])), pick("kind", "What kind of work", v.kind, Object.entries(WORK))));
const RANKS = ["untrained", "trained", "expert", "master", "legendary"];
// data: a project so far, such as an offer from the catalog or a player's idea.
export function projectForm({ data, roster, statLabel = words, values: v = {}, error }) {
    const t = data.terms ?? {}, g = pickFrom(v, { actor: data.actor, title: data.title, days: data.days, read: data.read, gm: data.gm, taskLevel: t.taskLevel ?? 0, rank: t.rank ?? "trained", itemLevel: t.itemLevel ?? 0 });
    const kind = data.kind, income = kind === "earn-income", craft = kind === "craft", guided = !income && !craft && kind !== "rest";
    const dc = v["dc.own"] ? (v["dc.own"] === "none" ? null : readDC(v, "dc")) : t.dc ?? null, stat = v["dc.stat"] != null ? (v["dc.stat"] ? readStat(v, "dc") : "") : t.skill;
    const ranks = pick("rank", "Proficiency rank", g("rank"), RANKS.slice(1).map((r) => [r, words(r)]));
    return form(error, fields(pick("actor", "Character", g("actor"), roster.map((a) => [a.id, a.name])), input("title", "Title", g("title")), ...(craft || kind === "rest" ? [] : [whole("days", "Days", g("days") || 1, 1)])),
        craft ? fields(whole("itemLevel", "Item level", g("itemLevel")), ranks, gold("price", "Full price, in gp", v.price != null ? cp(v.price) : t.priceCp), gold("supplied", "Materials paid now, in gp", v.supplied != null ? cp(v.supplied) : t.suppliedCp)) + row(check("formula", "Has the formula", v.formula ?? t.formula)) : "",
        income ? fields(whole("taskLevel", "Task level", g("taskLevel")), ranks) : "",
        income ? fields(statFields("dc", stat || "crafting", statLabel)) : "",
        kind === "rest" ? "" : `<details${dc ? " open" : ""}><summary>${guided ? "Ask for a check" : "Your own DC"}</summary>${fields(pick("dc.own", "DC", dc ? "own" : "none", [["none", guided ? "No check" : "The usual DC"], ["own", "Set below"]]), dcFields("dc", dc ?? { type: "level" }))}</details>`,
        guided ? fields(pick("dc.stat", "Statistic", stat?.startsWith("lore:") ? "lore" : stat ?? "", [["", "None"], ...STATS.map((x) => [x, statLabel(x)]), ["lore", "Lore"]]), input("dc.lore", "Lore subject", stat?.startsWith("lore:") ? stat.slice(5) : "")) : "",
        guided ? row(check("secret", "Secret check", v.secret ?? t.secret)) : "",
        fields(area("read", "Players see", g("read")), area("gm", "GM notes", g("gm"))));
}
export function readProject(f, data, id) {
    const kind = data.kind, income = kind === "earn-income", craft = kind === "craft", guided = !income && !craft && kind !== "rest";
    const dc = f["dc.own"] === "own" ? readDC(f, "dc") : null;
    const skill = readStat(f, "dc"), rolls = income || (guided && !!skill);
    if (guided && dc && !skill) throw new RangeError("Choose the statistic for the check.");
    if (rolls && !skill.replace(/^lore:/, "").trim()) throw new RangeError("Name the Lore.");
    const terms = craft ? { rank: f.rank, itemLevel: int(f.itemLevel) ?? 0, priceCp: cp(f.price), suppliedCp: cp(f.supplied), formula: !!f.formula } : income ? { taskLevel: int(f.taskLevel) ?? 0, rank: f.rank, skill } : guided ? { ...(rolls ? { skill } : {}), ...(f.secret ? { secret: true } : {}) } : {};
    return { id, actor: f.actor, kind, title: text(f.title) || WORK[kind], ...(craft || kind === "rest" ? {} : { days: int(f.days) }), read: text(f.read), gm: text(f.gm), terms: dc ? { ...terms, dc } : terms };
}
export const billForm = ({ day, from = 1, values: v = {}, error }) => { const weeks = Math.floor((day - from) / 7); return form(error, fields(pick("standard", "Standard of living", v.standard ?? (weeks ? "comfortable" : "custom"), [...list(["subsistence", "comfortable", "fine", "extravagant"]), ["custom", "An agreed cost"]]), pick("period", "Price for", v.period ?? "week", list(["week", "month", "year"])), whole("count", "How many", v.count ?? (weeks || 1), 1), whole("start", "First day", v.start ?? from, 1), whole("end", "Last day", v.end ?? (weeks ? from + weeks * 7 - 1 : day - 1), 1), gold("price", "Agreed cost, in gp", cp(v.price)), gold("credit", "Already covered, in gp", cp(v.credit)))); };
export const readBill = (f, actor) => ({ type: "bill", actor, standard: f.standard, start: int(f.start), end: int(f.end), creditCp: cp(f.credit) ?? 0, ...(f.standard === "custom" ? { priceCp: cp(f.price) } : { period: f.period, count: int(f.count) ?? 1 }) });

const SIZES = ["minor", "moderate", "major"];
export const groupForm = ({ values: v = {}, error }) => form(error, fields(input("name", "Name", v.name ?? ""), whole("points", "Reputation Points", v.points ?? 0, -50), area("read", "Players see", v.read ?? ""), area("gm", "GM notes", v.gm ?? "")), row(check("shown", "Show to players", v.shown ?? false)));
export const readGroup = (f, id) => ({ id, name: text(f.name), points: int(f.points) ?? 0, read: text(f.read), gm: text(f.gm), shown: !!f.shown });
export const favorForm = ({ values: v = {}, error }) => form(error, fields(pick("kind", "What happened", v.kind ?? "favor", [["favor", "A favor"], ["disservice", "A disservice"]]), pick("size", "How big", v.size ?? "major", list(SIZES)), whole("points", "Points, before the group's limits", v.points ?? 5, 1), input("reason", "Reason, for you", v.reason ?? "")), row(check("ruinous", "Ruinous", v.ruinous ?? false)));
export const readFavor = (f, group) => ({ type: "favor", group, kind: f.kind, size: f.size, points: int(f.points), ...(f.ruinous ? { ruinous: true } : {}), reason: text(f.reason) });
export const pointsForm = ({ points = 0, values: v = {}, error }) => form(error, fields(whole("points", "Reputation Points", v.points ?? points, -50), input("reason", "Reason, for you", v.reason ?? "")));
export const threadForm = ({ day, values: v = {}, error }) => form(error, fields(input("title", "Title", v.title ?? ""), whole("due", `Due on day (now day ${esc(day)}, blank for none)`, v.due ?? "", 1), area("read", "Players see, once you share it", v.read ?? ""), area("gm", "GM notes", v.gm ?? "")));
export const readThread = (f, id) => ({ id, title: text(f.title), due: int(f.due), read: text(f.read), gm: text(f.gm), shown: false });
export const organizationForm = ({ values: v = {}, error }) => form(error, "<p>Players see the name, base, followers and level.</p>", fields(input("name", "Name", v.name ?? ""), whole("followers", "Followers", v.followers ?? 0), input("base", "Base of operations", v.base ?? "")));
export const readOrganization = (f) => ({ name: text(f.name), followers: int(f.followers) ?? 0, base: text(f.base) });
export const wordsForm = ({ label, name = "read", start = "", values: v = {}, error }) => form(error, fields(area(name, label, v[name] ?? start)));

// What was done, newest first, with a way to take each step back. entries: [{ id, what, note }]
export const history = ({ title, entries }) => `<section class="pf2e-ss standard-form ss-history"><header class="ss-heading"><h3>${esc(title)}</h3><span class="hint">GM only · History</span></header>${row(btn("historyBack", "Back", {}, true))}${entries.length ? [...entries].reverse().map((e) => `<article class="ss-approach"><strong>${esc(e.what)}</strong>${e.note ? `<p>${esc(e.note)}</p>` : ""}${row(btn("undo", "Undo", { event: e.id }))}</article>`).join("") : "<p>Nothing has happened yet.</p>"}</section>`;

const STEPS = { interval: "Time passed", hex: "Hexploration activity", march: "Forced march", enter: "Entered a hex", map: "Mapped the hex", share: "Shared with players", day: "Day ended", propose: "Player's idea", project: "Project added", schedule: "Days booked", pause: "Days freed", advance: "Days advanced", result: "Result recorded", finish: "Work finished", bill: "Living costs", settle: "Confirmed on the sheet", initiative: "Initiative", focus: "Focus changed", second: "Chose to act second", tie: "Tie settled", next: "Next round", end: "Duel ended", days: "Days passed", group: "Group added", favor: "Favor or disservice", reputation: "Standing corrected", organization: "Organization founded", recruit: "Followers changed", base: "Base chosen", thread: "Thread opened", close: "Thread closed", show: "Shown or hidden", note: "Note" };
// names: actor ids to names; titles: project, group and thread ids to names.
export function describe(e, names = {}, titles = {}) {
    const ritual = { time: "Casting time advanced", assign: e.actor ? "Caster assigned" : "Caster removed", waive: "Check waived", check: "Secondary check", cost: "Components ready", primary: "Primary check", tell: "Told players", send: e.mode === "note" ? "Note sent to the Spell module" : "Result sent to the Spell module", sent: e.hand ? "Marked as applied" : "Applied by the Spell module", end: "Ritual stopped" };
    if (Object.hasOwn(ritual,e.type) && !(e.type === "end" && e.why)) {
        const detail = [ritual[e.type], !e.stat && (titles[e.check] ?? e.check), names[e.actor], e.stat && words(e.stat.replace(/^lore:(.*)$/, "$1 Lore")), e.degree && words(e.degree.replace(/([A-Z])/g," $1").toLowerCase()), e.amount && "+" + e.amount];
        return { id:e.id, what:detail.filter(Boolean).join(" · "), note:e.read ?? "" };
    }
    const more = [names[e.actor ?? e.data?.actor], titles[e.project ?? e.item ?? e.group ?? e.thread ?? e.target] ?? e.data?.title ?? e.data?.name ?? e.title, e.minutes && `${e.minutes} minutes`, e.days && `${e.days} ${e.days === 1 ? "day" : "days"}`, e.degree && words(e.degree.replace(/([A-Z])/g, " $1").toLowerCase()), e.activity && words(e.activity), e.hex?.terrain && words(e.hex.terrain), e.type === "show" && (e.on ? "Shown" : "Hidden"), e.delta && `${e.delta > 0 ? "+" : "−"}${Math.abs(e.delta)}`, e.kind && words(e.kind), e.base].filter(Boolean);
    return { id: e.id, what: [STEPS[e.type] ?? words(e.type), ...more].join(" · "), note: [e.reason, e.read, e.gm].filter(Boolean).join(" ") };
}
export { ritualPickForm, readRitualPick, ritualForm, readRitual } from "./ritual-forms.js";
