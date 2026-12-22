// Working a siege weapon: Load, Aim, Launch, misfires (Guns & Gears pp. 72-74 and 172-173). State is plain data; every function returns a new one.
import { levelDC } from "../engine/dc.js";
import { degreeOf } from "../engine/degree.js";

const refuse = (why) => { throw new RangeError(why); };
// loads: Load activities done. aim: what it points at ({ x, y } or { turn }), or null. fouled: used or built before today and not cleaned since.
export const newState = () => ({ loads: 0, aim: null, launched: false, jam: 0, fouled: false, used: false, destroyed: false });
// A weapon put together today counts as used, so it needs cleaning before tomorrow.
export const assembled = () => ({ ...newState(), used: true });
const feetOf = (n, what) => { if (!Number.isFinite(n) || n < 0) refuse(`${what} has to be a number of feet.`); return n; };
export const loadsMax = (w) => Math.max(w.load?.times ?? 0, ...(w.more ?? []).map((m) => m.at));
export const isLoaded = (w, s) => s.loads >= (w.load?.times ?? 0);
export const enoughCrew = (w, crew) => crew >= w.crew.min;
const working = (s) => { if (s.destroyed) refuse("The weapon is destroyed."); if (s.jam) refuse("Clear the jam first."); };

// degree: of the check to load, for a weapon that needs one.
export function load(w, s, { degree = null } = {}) {
    working(s);
    if (!w.load) refuse("This weapon doesn't need loading.");
    if (s.loads >= loadsMax(w)) refuse("The weapon is already loaded.");
    if (w.load.dc != null && !degree) refuse("Loading this weapon takes a check.");
    return w.load.dc == null || degree === "success" || degree === "criticalSuccess" ? { ...s, loads: s.loads + 1 } : { ...s };
}
// The first aim is as far as the GM allows. distance: from the weapon to the new aim. moved: from the old aim to the new one, in feet or degrees.
export function aim(w, s, { to, distance = 0, moved = 0, feet = null }) {
    if (s.destroyed) refuse("The weapon is destroyed.");
    if (w.kind !== "mounted") refuse("Only a mounted weapon is Aimed.");
    feetOf(distance, "The distance"); if (!Number.isFinite(moved)) refuse("How far the aim moves has to be a number.");
    if (w.turn && !(Number.isFinite(to?.turn) && to.turn % 45 === 0)) refuse("It's aimed in steps of 45 degrees.");
    const limit = feet ?? w.turn ?? w.aim.feet;
    if (s.aim && Math.abs(moved) > limit) refuse(w.turn ? `One Aim turns it up to ${limit} degrees.` : `One Aim moves it up to ${limit} feet.`);
    if (distance < w.aim.minimum) refuse(`It can't be aimed closer than ${w.aim.minimum} feet.`);
    return { ...s, aim: to };
}
// classDC is optional: a trained launcher can still use the weapon's own DC, so the higher one counts. Range -2 for each increment past the first, up to six; the launcher's multiple attack penalty and a moving vehicle's penalty count too.
export function launchDC(w, { classDC = null, trained = false, distance = 0, map = 0, vehicle = 0 } = {}) {
    if (!w.launch) refuse("This weapon is used to Ram, not Launched.");
    feetOf(distance, "The distance");
    const inc = w.launch.range ? Math.max(1, Math.ceil(distance / w.launch.range)) : 1;
    if (inc > 6) refuse("That's past the weapon's sixth range increment.");
    return (trained && classDC != null ? Math.max(classDC, w.launch.dc) : w.launch.dc) - (inc - 1) * 2 + Math.min(0, map) + Math.min(0, vehicle);
}
// What a launch does with what's loaded. The hwacha's area and damage grow with extra arrows.
export const payload = (w, s) => ({ ...w.launch, ...Object.assign({}, ...(w.more ?? []).filter((m) => s.loads >= m.at).map(({ at, ...rest }) => rest)) });

export const misfireRisk = (w, s) => w.powder && s.fouled;
export const MISFIRE_DC = 5;
// The book takes an explosion's damage from the Launch entry. The blasting ram has none, so its Ram damage is only a suggestion (ruling: true).
// An explosion hits everyone near the weapon with its own damage, against the standard DC for its level.
export const explosion = (w) => { const { damage, type } = w.launch ?? w.ram; return { damage, type, area: "30-foot emanation", dc: levelDC(w.level), ruling: !w.launch }; };
// die: the flat check, for a weapon at risk. { state, result: "launched" | "jammed" | "exploded", payload }. A jam also makes the attack a critical failure.
export function launch(w, s, { die = null } = {}) {
    working(s);
    if (!w.launch) refuse("This weapon is used to Ram, not Launched.");
    if (!s.aim) refuse("Aim the weapon first.");
    if (!isLoaded(w, s)) refuse("The weapon isn't loaded.");
    if (s.launched) refuse("The weapon has already been launched this round.");
    return fire(w, s, die, payload(w, s), "launched");
}
// Ram with a portable weapon. Only the blasting ram has to be loaded. Its payload is the Strike's damage, before the crew's highest Strength modifier.
export function ram(w, s, { die = null } = {}) {
    working(s);
    if (!w.ram) refuse("This weapon can't Ram.");
    if (!isLoaded(w, s)) refuse("The weapon isn't loaded.");
    return fire(w, s, die, { ...w.ram }, "rammed");
}
function fire(w, s, die, shot, done) {
    const launched = s.launched || done === "launched";
    if (misfireRisk(w, s)) {
        if (!(Number.isInteger(die) && die >= 1 && die <= 20)) refuse("This weapon needs a flat check for a misfire.");
        const degree = degreeOf({ total: die, die, dc: MISFIRE_DC });
        if (degree === "criticalFailure") return { state: { ...s, loads: 0, launched, destroyed: true }, result: "exploded", payload: explosion(w) };
        if (degree === "failure") return { state: { ...s, loads: 0, launched, jam: w.load.actions }, result: "jammed", payload: null };
    }
    return { state: { ...s, loads: 0, launched, used: true }, result: done, payload: shot };
}
export function clearJam(s, actions = 1) { if (!s.jam) refuse("The weapon isn't jammed."); if (!Number.isInteger(actions) || actions < 1) refuse("Clearing a jam takes whole actions."); return { ...s, jam: Math.max(0, s.jam - actions) }; }
export const nextRound = (s) => ({ ...s, launched: false });
// An hour of cleaning. A new day fouls a weapon that was used and not cleaned.
export const clean = (s) => ({ ...s, fouled: false, used: false });
export const nextDay = (s) => ({ ...s, launched: false, fouled: s.fouled || s.used });
// The aim goes with the weapon. A weapon with no Speed has to be taken apart instead.
// crewSpeed: the slowest crew member's.
export function moveBy(w, s, { dx, dy, crewSpeed = Infinity }) {
    if (!w.speed) refuse("This weapon has to be taken apart to move it.");
    if (feetOf(Math.hypot(dx, dy), "The move") > Math.min(w.speed, crewSpeed)) refuse(`It moves up to ${Math.min(w.speed, crewSpeed)} feet.`);
    return { ...s, aim: s.aim && "x" in s.aim ? { x: s.aim.x + dx, y: s.aim.y + dy } : s.aim };
}
