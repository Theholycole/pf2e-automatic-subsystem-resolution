// Driving a vehicle in an encounter (GM Core pp. 211-213). A vehicle's state is plain data; every function returns a new one.
import { ADJUST } from "../engine/dc.js";

// moved: feet it went last round. now: feet so far this round, or null before its one move action. rolling: it's in motion until it's stopped.
// reckless and recklessBefore: a reckless action this round and last round.
export const newState = () => ({ pilot: null, crew: [], aboard: [], moved: 0, now: null, rolling: false, controlled: true, reckless: false, recklessBefore: false });

export const TERRAIN = { normal: 0, difficult: ADJUST.hard, greater: ADJUST["incredibly-hard"] };
export const pilotingDC = (base, { terrain = "normal", broken = false, adjust = "standard" } = {}) => base + TERRAIN[terrain] + ADJUST[adjust] + (broken ? 5 : 0);
// PF2e takes a broken vehicle's -2 from its AC and saves by itself, but not from its collision DC.
export const collisionDC = (base, { broken = false } = {}) => base - (broken ? 2 : 0);

export const DRIVES = {
    drive1: { label: "Drive", actions: 1, times: 1, penalty: 0 },
    drive2: { label: "Drive, twice its Speed", actions: 2, times: 2, penalty: 0, reckless: true },
    drive3: { label: "Drive, three times its Speed", actions: 3, times: 3, penalty: -5, reckless: true },
    runOver: { label: "Run Over", actions: 3, times: 2, penalty: 0, reckless: true, collides: true }
};
const passed = (degree) => degree === "success" || degree === "criticalSuccess";
// What the vehicle does after the pilot's check. turn: it may turn as it goes. must: it goes the whole way whether they like it or not.
// collides: it meets what's in its path as Run Over does, which an uncontrolled vehicle always does (GM Core p. 213).
export function driveResult(kind, degree, speed) {
    const drive = DRIVES[kind];
    if (!drive) throw new RangeError(`Unknown action ${kind}`);
    if (passed(degree)) return { feet: speed * drive.times, turn: !drive.reckless, must: false, controlled: true, collides: !!drive.collides };
    const controlled = !drive.reckless && degree !== "criticalFailure";
    return { feet: speed, turn: false, must: true, controlled, collides: !controlled };
}
// One move action a round, whoever takes it, and only while someone has control. Stopping isn't a move action.
export const canDrive = (s) => s.now == null && s.controlled;
export const canStop = (s) => s.rolling && s.controlled;
export const afterDrive = (s, kind, result, feet) => ({ ...s, now: feet, rolling: feet > 0, controlled: result.controlled, reckless: s.reckless || !!DRIVES[kind].reckless });
export const stop = (s) => ({ ...s, rolling: false });
export const takeControl = (s, pilot, degree) => (passed(degree) ? { ...s, pilot, controlled: true } : { ...s });
// The end of the pilot's turn. A moving vehicle that nobody drove or stopped gets away from them, and still has to move.
export const runsAway = (s) => s.rolling && s.now == null;
export const uncontrolledFeet = (s) => Math.max(0, s.moved - 10);
export const afterRunaway = (s, feet) => ({ ...s, now: feet, rolling: feet > 0, controlled: feet === 0 ? s.controlled : false });
export const nextRound = (s) => ({ ...s, moved: s.now ?? 0, now: null, recklessBefore: s.reckless, reckless: false });

// Attacks made from it take -2 if it moved within the last round, or -4 if it's uncontrolled or was driven recklessly. Stopping doesn't undo that.
export function attackPenalty(s) {
    if (!((s.now ?? 0) > 0 || s.moved > 0)) return 0;
    return !s.controlled || s.reckless || s.recklessBefore ? -4 : -2;
}
export const speedOf = (feet, { broken = false } = {}) => (broken ? Math.floor(feet / 2) : feet);

const SIZES = ["tiny", "sm", "med", "lg", "huge", "grg"];
// Run Over: creatures two sizes smaller are run over; one target of one size smaller or larger can be rammed.
export function meets(vehicleSize, targetSize) { const gap = SIZES.indexOf(vehicleSize) - SIZES.indexOf(targetSize); return gap >= 2 ? "over" : "ram"; }
