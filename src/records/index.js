// The long records beside scenes: journeys, downtime, duels, rituals and the campaign. All of them are a setup and a list of events, so they are stored, shared and undone alike.
// record: { schema, id, kind, title, setup, events, live }
import { readLog } from "../engine/log.js";
import { Refused } from "../engine/commands.js";
import { replay as journey } from "../journey/replay.js";
import { publicView as journeyView } from "../journey/view.js";
import { replay as downtime, settlement } from "../downtime/replay.js";
import { publicView as downtimeView } from "../downtime/view.js";
import { replay as duel } from "../duel/replay.js";
import { duelView } from "../duel/rules.js";
import { replay as ritual, stampOf as ritualStamp } from "../ritual/replay.js";
import { publicView as ritualView } from "../ritual/view.js";
import { replay as campaign, publicView as campaignView } from "../campaign/replay.js";

// What a confirmation is for. A window that was open while the result changed confirms nothing.
function settleStamp(s, e) {
    if (e.type !== "settle") return {};
    const confirmed = JSON.parse(JSON.stringify(settlement(s, e)));
    if (e.confirmed && JSON.stringify(e.confirmed) !== JSON.stringify(confirmed)) throw new RangeError("The result changed while you were confirming it. Check the new amount first.");
    return { confirmed };
}
// members: who takes part. stamp: what every event of this kind remembers. seen: which members a player hears about.
// Whoever started with a part, and whoever has one now.
const castersOf = (setup, state) => [...new Set([setup, state].flatMap((s) => [s.primary.actor, ...s.checks.map((c) => c.actor), ...(s.helpers ?? [])]).filter(Boolean))];
const partyOf = (setup) => setup.party.map((m) => m.id);
export const KINDS = {
    journey: { label: "Journey", replay: journey, members: partyOf, view: (s, r) => journeyView(s, r) },
    downtime: { label: "Downtime", replay: downtime, members: partyOf, stamp: settleStamp, seen: (ids, owned) => ids.filter((id) => owned.includes(id)), view: (s, r, owned) => downtimeView(s, owned) },
    duel: { label: "Duel", replay: duel, stamp: (s) => ({ round: s.round }), members: (setup) => setup.duelists, view: (s, r, owned) => duelView(s, s.duelists.find((d) => owned.includes(d)) ?? null) },
    ritual: { label: "Ritual", replay: ritual, stamp: ritualStamp, titleOf: (setup) => setup.name, members: (setup, state) => castersOf(setup, state()), view: (s) => ritualView(s) },
    campaign: { label: "Campaign", replay: campaign, members: () => [], view: (s) => campaignView(s) }
};
const kindOf = (kind) => (Object.hasOwn(KINDS, kind) ? KINDS[kind] : (() => { throw new Refused("Unknown kind of record."); })());
const guard = (work) => { try { return work(); } catch (error) { throw error instanceof RangeError ? new Refused(error.message) : error; } };

export const stateOf = (record) => kindOf(record.kind).replay(record.setup, record.events);
export const membersOf = (record) => kindOf(record.kind).members(record.setup, () => stateOf(record));
export function newRecord({ kind, title, setup }) {
    guard(() => kindOf(kind).replay(setup, []));
    return { schema: 1, id: null, kind, title: String(kindOf(kind).titleOf?.(setup) ?? title ?? "").trim() || KINDS[kind].label, setup: structuredClone(setup), events: [], live: false };
}
// What a change would make the record skip that it doesn't skip now.
const skipped = (before, after) => { const old = new Set(before.ignored.map((x) => x.id)); return after.ignored.filter((x) => !old.has(x.id)); };
// Whatever an undone step carried with it is cancelled for good, so a later edit can't bring it back.
function cancelWith(record, next, event) {
    const lost = guard(() => skipped(stateOf(record), stateOf(next))).map((x) => ({ id: `${event.id}-${x.id}`, type: "void", target: x.id }));
    return { ...next, events: [...next.events, ...lost] };
}
// A result another module may still be applying stays put until that's settled. clear: the sending itself, once nothing of it is left on the characters.
function cancelRitual(record, next, event) {
    const { send } = stateOf(record), after = cancelWith(record, next, event);
    if (event.clear && (send?.id !== event.target || send.done)) throw new Refused("That was already settled.");
    if (send && !send.done && !event.clear && stateOf(after).send?.id !== send.id) throw new Refused("The Spell module may still be applying this result. Settle that in the ritual's window first.");
    return after;
}
// Adds one event, or refuses it with the rules' own sentence. The record never holds an event that did nothing when it was made.
export function addEvent(record, added) {
    const event = { ...guard(() => kindOf(record.kind).stamp?.(stateOf(record), added)), ...added };
    const next = { ...record, events: [...record.events, event] };
    if (event.type === "void") { if (!readLog(record.events).live.some((e) => e.id === event.target)) throw new Refused("That entry is gone."); return record.kind === "ritual" ? cancelRitual(record, next, event) : next; }
    const refused = guard(() => skipped(stateOf(record), stateOf(next))).find((x) => x.id === event.id);
    if (refused) throw new Refused(refused.why);
    return next;
}
// A ritual's setup with everyone in the part they have now, for editing.
export function currentSetup(record) {
    const s = stateOf(record), setup = structuredClone(record.setup);
    return { ...setup, helpers: [...s.helpers], checks: setup.checks.map((c) => ({ ...c, actor: s.checks.find((x) => x.id === c.id).actor })) };
}
// Whether an editor opened with this setup still shows the ritual as it is.
export const sameSetup = (record, opened) => JSON.stringify(currentSetup(record)) === JSON.stringify(opened);
// A new setup for the same steps, refused if any of them would stop counting. It says who has each part, so earlier assignments fold into it.
export function changeSetup(record, setup) {
    if (record.kind !== "ritual") throw new Refused("Only a ritual can be edited.");
    const s = stateOf(record); if (s.result || s.ended) throw new Refused("The ritual is over. Undo its last step first.");
    const folded = new Set(record.events.filter((e) => e.type === "assign").map((e) => e.id));
    const next = { ...record, title: String(setup.name ?? "").trim(), setup: structuredClone(setup), events: record.events.filter((e) => !folded.has(e.id) && !(e.type === "void" && folded.has(e.target))) }, lost = guard(() => skipped(stateOf(record), stateOf(next)))[0];
    if (lost) throw new Refused(`That change doesn't fit what has already happened. ${lost.why}`);
    return next;
}
// Later entries that stop counting once this one is undone, so the GM can be asked first.
export const undoCost = (record, target) => skipped(stateOf(record), stateOf({ ...record, events: [...record.events, { id: "undo-preview", type: "void", target }] })).map((x) => x.id);
// A reroll takes the place of the roll it came from, so whatever followed still follows it.
export function replaceRoll(record, was, change) {
    if (record.kind === "ritual") throw new Refused("Fortune effects can't change a ritual's checks.");
    const { live } = readLog(record.events), at = record.events.findIndex((e) => (e.id === was || e.first === was) && live.includes(e));
    if (at < 0) throw new Refused("The roll this replaces is gone.");
    if (record.kind === "downtime" && live.some((e) => e.type === "settle" && e.item === record.events[at].project)) throw new Refused("That result is already confirmed on the sheet. Undo the confirmation before rerolling.");
    return { ...record, events: record.events.map((e, i) => (i === at ? { ...e, ...change, first: e.first ?? was } : e)) };
}
// One player's copy. owned: the ids of the actors this player plays. members: the ones this player may hear about.
export const publicRecord = (record, owned) => ({ id: record.id, kind: record.kind, title: record.title, members: (kindOf(record.kind).seen ?? ((ids) => ids))(membersOf(record), owned), view: kindOf(record.kind).view(stateOf(record), record, membersOf(record).filter((id) => owned.includes(id))) });
