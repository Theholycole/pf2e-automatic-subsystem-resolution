// A journey's state, rebuilt from its events like a scene's: { hex, day, minutes, left, progress, scouted, ... }.
// setup: { party: [{ id, speed, con }], hex: { terrain, travel?, road, river } }
import { readLog } from "../engine/log.js";
import { activitiesPerDay, crossing, DIFFICULTY, safeMarchDays, slowest, TERRAIN } from "./rules.js";

const travelOf = (hex) => hex.travel ?? TERRAIN[hex.terrain].travel;
const refuse = (why) => { throw new RangeError(why); };
const checkHex = (hex) => {
    if (!Object.hasOwn(TERRAIN, hex?.terrain ?? "")) refuse("The hex needs a terrain.");
    if (hex.travel != null && !DIFFICULTY.includes(hex.travel)) refuse("The hex's travel is open, difficult or greater.");
};

const APPLY = {
    // Everyone's exploration activity happens in the same stretch of time, so the clock moves once.
    interval(s, e) { if (!Number.isInteger(e.minutes) || e.minutes <= 0) refuse("An interval needs a whole number of minutes.");
        if (s.marching && e.assignments?.length) refuse("On a forced march the party can only Travel.");
        s.minutes += e.minutes; s.tasks = (e.assignments ?? []).map(({ actor, activityId }) => ({ actor, activityId })); },
    // One of the day's hexploration activities: Travel or Reconnoiter together, or something different for each character.
    hex(s, e) {
        if (s.marching && e.activity !== "travel") refuse("On a forced march the party can only Travel.");
        if (s.left < 1) refuse("The party has no hexploration activities left today.");
        if (e.activity === "travel") {
            if (s.arrived) refuse("The party has crossed this hex. Enter the next one first.");
            s.progress += 1;
            if (s.progress >= crossing(travelOf(s.hex), s.hex)) s.arrived = true;
        } else if (e.activity === "reconnoiter") {
            if (s.scouted >= crossing(travelOf(s.hex))) refuse("The party has already Reconnoitered this hex.");
            s.scouted += 1;
        } else if (e.activity !== "individual") refuse(`Unknown hexploration activity ${e.activity}`);
        s.left -= 1;
    },
    enter(s, e) {
        if (!s.arrived && !e.force) refuse("The party hasn't crossed this hex yet.");
        checkHex(e.hex);
        s.hex = { ...e.hex }; s.hexes += 1; s.progress = 0; s.scouted = 0; s.mapped = false; s.arrived = false;
    },
    // Something the GM read to the players. Their copy keeps the day's.
    share(s, e) { if (typeof e.title !== "string" || !e.title.trim() || typeof (e.read ?? "") !== "string") refuse("Shared text needs a title."); s.shared.push({ title: e.title, read: e.read ?? "" }); },
    map(s) { if (s.scouted < crossing(travelOf(s.hex))) refuse("Reconnoiter the hex before mapping it."); s.mapped = true; },
    // Decided at the start of a day. It adds one Travel, or a full one for a party that needs two days for each.
    march(s) {
        if (s.marching || s.acted) refuse("A forced march is decided before the day's first activity.");
        if (!s.perDay) refuse("Someone in the party can't move.");
        if (s.party.some((m) => m.fatigued)) refuse("Someone in the party is fatigued.");
        s.marching = true; s.held = s.perDay < 1 ? Math.max(0, s.left - s.perDay) : 0; // the march uses up today's half
        s.left = s.perDay < 1 ? 1 : s.left + 1;
    },
    // rest: the whole day was downtime spent resting.
    day(s, e) {
        if (e.rest && (s.marching || s.acted)) refuse("The party has already traveled or explored today, so this isn't a full day of rest.");
        for (const m of s.party) {
            if (e.rest) { m.marched = 0; m.fatigued = false; continue; }
            if (s.marching && ++m.marched > safeMarchDays(m.con)) m.fatigued = true;
        }
        // Only a party that needs two days for an activity carries half of one over, and a day of rest adds nothing to it.
        const carried = s.perDay < 1 ? (s.marching ? s.held : e.rest ? Math.max(0, s.left - s.perDay) : Math.min(s.left, 0.5)) : 0;
        s.day += 1; s.minutes = 0; s.shared = []; s.tasks = []; s.left = carried + s.perDay; s.held = 0; s.marching = false;
    }
};
export function replay(setup, events = []) {
    checkHex(setup.hex);
    const perDay = activitiesPerDay(slowest(setup.party.map((m) => m.speed)));
    const s = { hex: { ...setup.hex }, party: setup.party.map((m) => ({ ...m, marched: 0, fatigued: false })), perDay, day: 1, minutes: 0, left: perDay, held: 0, hexes: 0, progress: 0, scouted: 0, mapped: false, arrived: false, marching: false, acted: false, shared: [], tasks: [], ignored: [] };
    const { live, repeated } = readLog(events);
    s.ignored.push(...repeated.map((e) => ({ id: e?.id, why: "That was already recorded." })));
    for (const e of live) {
        // Each step checks before it changes anything, so one it refuses leaves the state as it was.
        try { if (!Object.hasOwn(APPLY, e.type)) refuse(`Unknown event ${e.type}`); APPLY[e.type](s, e); s.acted = e.type === "day" ? false : s.acted || e.type === "hex" || e.type === "interval"; }
        catch (error) { if (!(error instanceof RangeError)) throw error; s.ignored.push({ id: e.id, why: error.message }); }
    }
    s.cost = crossing(travelOf(s.hex), s.hex); s.scoutCost = crossing(travelOf(s.hex));
    return s;
}
