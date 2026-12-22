import test from "node:test";
import assert from "node:assert/strict";
import { WEAPONS, weapon } from "../src/siege/weapons.js";
import * as S from "../src/siege/rules.js";

const cat = weapon("catapult"), at = { to: { x: 0, y: 0 }, distance: 100 };
const loaded = (w) => { let s = S.aim(w, S.newState(), { to: { x: 0, y: 0 }, distance: 500 }); while (!S.isLoaded(w, s)) s = S.load(w, s, { degree: "success" }); return s; };
test("every weapon is complete, and its dice are dice", () => {
    assert.equal(new Set(WEAPONS.map((w) => w.id)).size, 19);
    for (const w of WEAPONS) { assert.ok(w.crew.min >= 1 && w.crew.max >= w.crew.min, w.id); assert.match((w.launch ?? w.ram).damage, /^\d+d\d+$/); if (w.launch) assert.ok([w.ac, w.fort, w.ref, w.hardness, w.hp, w.launch.dc, w.aim.actions, w.load.times].every(Number.isInteger), w.id); }
});
test("a catapult loads twice with a check, then launches once a round", () => {
    let s = S.aim(cat, S.newState(), at); assert.throws(() => S.launch(cat, s), /loaded/); assert.throws(() => S.load(cat, s), /check/);
    s = S.load(cat, s, { degree: "failure" }); assert.equal(s.loads, 0); s = loaded(cat); assert.throws(() => S.load(cat, s, { degree: "success" }), /already/);
    const shot = S.launch(cat, s); assert.equal(shot.result, "launched"); assert.equal(shot.state.loads, 0); assert.ok(shot.state.aim);
    assert.throws(() => S.launch(cat, { ...shot.state, loads: 2 }), /this round/); assert.equal(S.launch(cat, { ...S.nextRound(shot.state), loads: 2 }).result, "launched");
});
test("aiming keeps to the weapon's distance and minimum", () => {
    const s = S.aim(cat, S.newState(), at); assert.throws(() => S.aim(cat, s, { ...at, moved: 55 }), /50 feet/); assert.throws(() => S.aim(cat, s, { ...at, distance: 45 }), /closer/);
    assert.throws(() => S.aim(weapon("firedrake"), { ...s }, { to: { turn: 90 }, moved: 90 }), /45 degrees/); assert.throws(() => S.aim(weapon("door-ram"), S.newState(), at), /mounted/);
});
test("launch DC: range, attack penalty, vehicle and class DC", () => {
    assert.equal(S.launchDC(cat, { distance: 150 }), 22); assert.equal(S.launchDC(cat, { distance: 151 }), 20); assert.equal(S.launchDC(cat, { distance: 300, map: -5, vehicle: -2 }), 13);
    assert.equal(S.launchDC(cat, { classDC: 30, trained: true }), 30); assert.equal(S.launchDC(cat, { classDC: 30 }), 22); assert.throws(() => S.launchDC(cat, { distance: 901 }), /sixth/);
});
test("a hwacha grows with extra arrows", () => {
    const h = weapon("hwacha"); let s = loaded(h); assert.equal(s.loads, 3); assert.equal(S.payload(h, s).area, "20-foot burst");
    while (s.loads < 7) s = S.load(h, s); assert.deepEqual([S.payload(h, s).area, S.payload(h, s).damage], ["25-foot burst", "4d8"]); while (s.loads < 10) s = S.load(h, s);
    assert.deepEqual([S.payload(h, s).area, S.payload(h, s).damage], ["30-foot burst", "5d8"]); assert.throws(() => S.load(h, s), /already/);
});
test("black powder misfires only when it wasn't cleaned since an earlier day", () => {
    const c = weapon("cannon"), used = S.nextDay(S.launch(c, loaded(c)).state), ready = { ...used, loads: 2 };
    assert.equal(S.misfireRisk(c, ready), true); assert.equal(S.misfireRisk(c, S.clean(ready)), false); assert.equal(S.misfireRisk(cat, ready), false); assert.throws(() => S.launch(c, ready), /flat check/);
    assert.equal(S.launch(c, ready, { die: 5 }).result, "launched"); assert.equal(S.launch(c, ready, { die: 1 }).state.destroyed, true);
    const jam = S.launch(c, ready, { die: 4 }); assert.equal(jam.result, "jammed"); assert.throws(() => S.load(c, jam.state, { degree: "success" }), /jam/); assert.equal(S.clearJam(S.clearJam(jam.state)).jam, 0);
});
test("moving a weapon carries its aim, unless it can't be moved", () => {
    assert.deepEqual(S.moveBy(cat, loaded(cat), { dx: 5, dy: -5 }).aim, { x: 5, y: -5 }); assert.throws(() => S.moveBy(weapon("trebuchet"), S.newState(), { dx: 5, dy: 0 }), /apart/);
});
test("an explosion uses the weapon's damage and its level's DC, not the shot's area", () => {
    const m = weapon("mortar"), s = { ...loaded(m), fouled: true };
    assert.deepEqual(S.launch(m, s, { die: 1 }).payload, { damage: "5d10", type: "slashing", area: "30-foot emanation", dc: 23, ruling: false });
});
test("rams Ram: only the blasting ram loads, and it can misfire", () => {
    const door = weapon("door-ram"), blast = weapon("blasting-ram"), ready = { ...S.newState(), loads: 2 };
    assert.throws(() => S.launch(door, S.newState()), /Ram/); assert.throws(() => S.ram(cat, loaded(cat)), /can't Ram/); assert.equal(S.ram(door, S.newState()).payload.damage, "2d8"); assert.equal(S.ram(door, S.newState()).result, "rammed");
    assert.throws(() => S.ram(blast, S.newState()), /loaded/); assert.equal(S.ram(blast, ready).state.loads, 0); assert.equal(S.ram(blast, { ...ready, fouled: true }, { die: 3 }).state.jam, 2);
    assert.equal(S.ram(blast, { ...ready, fouled: true }, { die: 1 }).payload.damage, "7d8");
});
test("bad distances, actions and moves are refused, and a new gun fouls overnight", () => {
    const b = weapon("ballista"); assert.throws(() => S.launchDC(b, { distance: NaN }), /feet/); assert.throws(() => S.launchDC(weapon("door-ram")), /Ram/); assert.throws(() => S.clearJam({ jam: 2 }, -2), /whole actions/);
    assert.throws(() => S.moveBy(b, S.newState(), { dx: 200, dy: 0 }), /20 feet/); assert.throws(() => S.moveBy(b, S.newState(), { dx: 20, dy: 0, crewSpeed: 15 }), /15 feet/); assert.throws(() => S.moveBy(b, S.newState(), { dx: NaN, dy: 0 }), /feet/);
    assert.throws(() => S.aim(weapon("firedrake"), S.newState(), { to: { turn: 30 } }), /45/); assert.equal(S.misfireRisk(weapon("cannon"), S.nextDay(S.assembled())), true); assert.equal(S.misfireRisk(weapon("cannon"), S.nextDay(S.clean(S.assembled()))), false);
    assert.equal(S.launch(weapon("cannon"), { ...loaded(weapon("cannon")), fouled: true }, { die: 3 }).payload, null);
});
