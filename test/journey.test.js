import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../src/journey/rules.js";
import { replay } from "../src/journey/replay.js";

let n = 0; const ev = (type, more = {}) => ({ id: `e${++n}`, type, ...more }), travel = () => ev("hex", { activity: "travel" });
const setup = (speed = 25, hex = { terrain: "plains" }, con = 1) => ({ party: [{ id: "a", speed, con }, { id: "b", speed: 60, con: 5 }], hex });
test("activities per day follow the slowest member", () => {
    assert.deepEqual([10, 15, 25, 30, 40, 45, 55, 60].map(R.activitiesPerDay), [0.5, 1, 1, 2, 2, 3, 3, 4]); assert.equal(replay(setup(30)).left, 2);
});
test("travel speed: half in difficult terrain, a third in greater, half again for a slow activity", () => {
    assert.equal(R.milesPerHour(30), 3); assert.equal(R.milesPerHour(30, { travel: "difficult" }), 1.5); assert.equal(R.milesPerHour(30, { travel: "greater", pace: "half" }), 0.5);
    assert.equal(R.partyPace(["normal", "half", "double"]), "half");
});
test("a road makes crossing one step easier but not Reconnoiter", () => {
    const s = replay(setup(60, { terrain: "mountain", road: true }), [travel(), travel()]);
    assert.equal(s.cost, 2); assert.equal(s.scoutCost, 3); assert.equal(s.arrived, true); assert.equal(s.left, 2);
});
test("a party can't act past its day, and a voided activity comes back", () => {
    const one = travel(), two = travel();
    assert.equal(replay(setup(), [one, two]).ignored.length, 1); assert.equal(replay(setup(), [one, two, ev("void", { target: one.id })]).ignored.length, 0);
});
test("a party of Speed 10 needs two days for an activity, or one on a forced march", () => {
    assert.equal(replay(setup(10), [travel()]).ignored.length, 1);
    const slow = replay(setup(10), [ev("day"), travel()]); assert.equal(slow.progress, 1); assert.equal(slow.left, 0);
    assert.equal(replay(setup(10), [ev("day"), ev("day"), ev("day")]).left, 1);
    const march = replay(setup(10), [ev("march"), travel(), ev("day")]); assert.equal(march.progress, 1); assert.equal(march.left, 0.5);
    assert.equal(replay(setup(10), [ev("day"), ev("march"), travel(), ev("day")]).left, 1);
});
test("a forced march adds one Travel, allows nothing else, and tires a character past their Constitution", () => {
    const day = replay(setup(25, { terrain: "forest" }), [ev("march"), travel(), ev("hex", { activity: "individual" }), travel(), travel()]);
    assert.equal(day.progress, 2); assert.equal(day.ignored.length, 2);
    const two = [ev("march"), ev("day"), ev("march"), ev("day")], s = replay(setup(), two);
    assert.deepEqual(s.party.map((m) => m.fatigued), [true, false]); assert.equal(replay(setup(), [...two, ev("march")]).ignored.length, 1);
    assert.equal(replay(setup(), [...two, ev("day", { rest: true }), ev("march")]).marching, true);
});
test("a hex is entered after it's crossed, and mapped after Reconnoiter", () => {
    const s = replay(setup(60, { terrain: "forest" }), [ev("enter", { hex: { terrain: "swamp" } }), ev("map"), ev("hex", { activity: "reconnoiter" }), ev("hex", { activity: "reconnoiter" }), ev("map"), travel(), travel()]);
    assert.equal(s.ignored.length, 2); assert.equal(s.mapped, true); assert.equal(s.arrived, true);
    assert.equal(replay(setup(60, { terrain: "plains" }), [travel(), ev("enter", { hex: { terrain: "swamp" } })]).cost, 3);
});
test("random encounters: roads, flying and a natural 20", () => {
    assert.equal(R.encounterDC("forest", { road: true }), 12); assert.equal(R.encounterDC("forest", { river: true, road: true }), 12); assert.equal(R.encounterDC("plains", { flying: true }), 15);
    assert.deepEqual([11, 12, 19, 20].map((d) => R.encounters(d, 12)), [0, 1, 1, 2]); assert.deepEqual([5, 6, 8].map(R.encounterKind), ["harmless", "hazard", "creature"]);
});
test("simultaneous activities move the clock once", () => {
    assert.equal(replay(setup(), [ev("interval", { minutes: 10, assignments: [{ actor: "a", activityId: "x" }, { actor: "b", activityId: "y" }] })]).minutes, 10);
});
test("a day with a march or an activity isn't a day of rest, and travel stops at the hex's edge", () => {
    for (const first of [ev("march"), travel()]) { const s = replay(setup(), [first, ev("day", { rest: true })]); assert.equal(s.day, 1); assert.equal(s.ignored.length, 1); }
    const far = replay(setup(60), [travel(), travel()]); assert.equal(far.progress, 1); assert.equal(far.left, 3);
    assert.equal(replay(setup(60), [travel(), ev("enter", { hex: { terrain: "plains" } }), travel()]).left, 2);
});
test("exploring first rules out a march and a full rest, and resting earns a slow party no travel", () => {
    const walk = () => ev("interval", { minutes: 60, assignments: [] });
    assert.equal(replay(setup(), [walk(), ev("march")]).marching, false); assert.equal(replay(setup(), [walk(), ev("day", { rest: true })]).day, 1);
    assert.equal(replay(setup(), [walk(), ev("day"), ev("march")]).marching, true);
    assert.equal(replay(setup(), [ev("march"), ev("interval", { minutes: 10, assignments: [{ actor: "a", activityId: "search" }] })]).minutes, 0); assert.equal(replay(setup(), [ev("march"), walk()]).minutes, 60);
    assert.equal(replay(setup(10), [ev("day", { rest: true })]).left, 0.5); assert.equal(replay(setup(10), [ev("day"), ev("day", { rest: true })]).left, 1);
});
test("a party that can't move can't march, and bad times and hexes are refused", () => {
    assert.equal(replay(setup(0), [ev("march")]).marching, false);
    assert.equal(replay(setup(), [ev("interval", { minutes: "10" }), ev("interval", { minutes: 20 })]).minutes, 20);
    for (const hex of [{ terrain: "plains", travel: "awful" }, { terrain: "constructor" }, undefined]) { const s = replay(setup(), [ev("enter", { hex, force: true })]); assert.equal(s.hexes, 0); assert.equal(s.ignored.length, 1); }
    assert.throws(() => replay(setup(25, { terrain: "moon" })), /terrain/);
});
test("an event recorded twice counts once", () => { const e = ev("interval", { minutes: 10 }), s = replay(setup(), [e, e]); assert.equal(s.minutes, 10); assert.equal(s.ignored.length, 1); });
