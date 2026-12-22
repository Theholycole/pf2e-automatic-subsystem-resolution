// Travel, exploration and hexploration numbers (Player Core p. 438, GM Core pp. 206-209).
import { degreeOf } from "../engine/degree.js";

export const TERRAIN = {
    aquatic: { travel: "open", encounter: 17 }, arctic: { travel: "difficult", encounter: 17 }, desert: { travel: "difficult", encounter: 17 }, forest: { travel: "difficult", encounter: 14 },
    mountain: { travel: "greater", encounter: 16 }, plains: { travel: "open", encounter: 12 }, swamp: { travel: "greater", encounter: 14 }
};
export const DIFFICULTY = ["open", "difficult", "greater"];
const step = (travel) => { const n = DIFFICULTY.indexOf(travel); if (n < 0) throw new RangeError(`Unknown terrain difficulty ${travel}`); return n; };
// Travel activities needed to cross a hex. A road counts as one step easier, except for Reconnoiter.
export const crossing = (travel, { road = false } = {}) => Math.max(0, step(travel) - (road ? 1 : 0)) + 1;

export const PACE = { stationary: 0, half: 0.5, normal: 1, double: 2 };
// Miles in an hour: a tenth of the Speed, a half of that in difficult terrain and a third in greater difficult terrain.
export const milesPerHour = (speed, { travel = "open", pace = "normal" } = {}) => speed / 10 / (step(travel) + 1) * PACE[pace];
export const slowest = (speeds) => (speeds.length ? Math.min(...speeds) : 0);
// Everyone travels together, so the slowest pace sets it.
export const partyPace = (paces) => (paces.length ? paces.reduce((a, b) => (PACE[b] < PACE[a] ? b : a)) : "normal");

// Hexploration activities in a day. 0.5: one takes two days.
export const activitiesPerDay = (speed) => (speed <= 0 ? 0 : speed <= 10 ? 0.5 : speed <= 25 ? 1 : speed <= 40 ? 2 : speed <= 55 ? 3 : 4);
export const safeMarchDays = (con) => Math.max(1, con);

// The flat check at the start of a hexploration day.
export const encounterDC = (terrain, { road = false, river = false, flying = false } = {}) => TERRAIN[terrain].encounter - (road || river ? 2 : 0) + (flying ? 3 : 0);
export const encounters = (die, dc) => ({ criticalSuccess: 2, success: 1 })[degreeOf({ total: die, die, dc })] ?? 0;
export const encounterKind = (d10) => (d10 <= 5 ? "harmless" : d10 <= 7 ? "hazard" : "creature");
