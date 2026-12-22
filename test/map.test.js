import test from "node:test";
import assert from "node:assert/strict";
import { carried, covers, meet, outline, planMove } from "../src/vehicles/map.js";
import { aimMoved, gridFeet, hits, reach, shapes, snapAim } from "../src/siege/map.js";
import { WEAPONS } from "../src/siege/weapons.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} is not ${b}`), cart = { long: 20, wide: 10 }, up = { x: 0, y: 0, heading: 0 };
test("a turn follows the road there and stops when its Speed runs out", () => {
    const go = planMove(up, { x: 40, y: -40 }, { feet: 30, turn: true }, cart); near(go.feet, 30); assert.ok(go.end.heading > 0 && go.end.heading <= 90);
    const full = planMove(up, { x: 0, y: -25 }, { feet: 40, turn: true }, cart); near(full.feet, 25); near(full.end.y, -25); assert.equal(planMove(up, { x: 4, y: 0 }, { feet: 40, turn: true }, cart).ok, false);
});
test("a reckless move keeps its heading, a failed one goes the whole way and may drift", () => {
    const fast = planMove(up, { x: 30, y: -30 }, { feet: 80, turn: false }, cart); near(fast.end.x, 0); near(fast.end.y, -30);
    const lost = planMove(up, { x: 100, y: -1 }, { feet: 40, must: true, drift: 45 }, cart); near(lost.end.heading, 45); near(lost.feet, 40); assert.match(planMove(up, { x: 0, y: 50 }, { feet: 80 }, cart).why, /only go forward/);
});
test("it runs over the small, stops against the big and can't Drive through anyone", () => {
    const go = planMove(up, { x: 0, y: -60 }, { feet: 60 }, cart), rat = { id: "r", size: "sm", x: 0, y: -25, w: 5, h: 5 }, ogre = { id: "o", size: "lg", x: -5, y: -50, w: 10, h: 10 };
    const m = meet(go, cart, "huge", [rat, ogre], { collides: true }); assert.deepEqual(m.over, ["r"]); assert.equal(m.ram, "o"); near(m.end.y - 10, -40); near(m.left, 30);
    assert.equal(meet(go, cart, "huge", [rat], {}).blocked, "r"); assert.equal(meet(go, cart, "huge", [ogre], { collides: true, rammed: true }).blocked, "o"); assert.equal(meet(go, cart, "huge", [{ ...rat, x: 5 }], {}).blocked, null);
    assert.equal(covers(up, cart, { x: -2, y: 0, w: 5, h: 5 }), true); near(outline({ x: 0, y: 0, heading: 90 }, cart)[0].x, 10);
});
test("passengers keep their place on the deck", () => { const p = carried(up, { x: 20, y: 0, heading: 90 }, { x: 0, y: -5 }); near(p.x, 25); near(p.y, 0); });
test("every siege weapon has a shape, and aims snap the way the book says", () => {
    for (const w of WEAPONS.filter((x) => x.launch)) assert.ok(shapes(w.launch.area).length); assert.deepEqual(shapes("60-foot line or 30-foot cone").map((s) => s.shape), ["line", "cone"]); assert.equal(shapes("single target")[0].shape, "single");
    const box = { x: 0, y: 0, w: 10, h: 10 }; assert.deepEqual(snapAim("burst", box, { x: 51, y: 18 }), { x: 50, y: 20 }); assert.deepEqual(snapAim("single", box, { x: 51, y: 18 }), { x: 52.5, y: 17.5 }); assert.deepEqual(snapAim("cone", box, { x: 60, y: 8 }), { turn: 90 });
    assert.equal(reach(box, { x: 52.5, y: 5 }), 45); assert.equal(gridFeet(10, 10), 15); assert.equal(aimMoved({ turn: 315 }, { turn: 45 }), 90); assert.equal(aimMoved(null, { x: 1, y: 1 }), 0);
});
test("bursts, lines and cones reach the right squares", () => {
    const box = { x: 0, y: 0, w: 10, h: 10 }, at = (x, y, s = 5) => ({ x, y, w: s, h: s }), burst = { shape: "burst", feet: 10 }, aim = { x: 50, y: 50 };
    assert.equal(hits(burst, box, aim, at(55, 50)), true); assert.equal(hits(burst, box, aim, at(60, 50)), false); assert.equal(hits(burst, box, aim, at(55, 55)), false); assert.equal(hits(burst, box, aim, at(30, 30, 20)), true);
    const count = (s, a) => { let n = 0; for (let x = -100; x < 110; x += 5) for (let y = -100; y < 110; y += 5) if (hits(s, box, a, at(x, y))) n++; return n; };
    assert.equal(count({ shape: "burst", feet: 10 }, aim), 12); assert.equal(count({ shape: "burst", feet: 20 }, aim), 44);
    assert.equal(hits({ shape: "line", feet: 60 }, box, { turn: 90 }, at(40, 5)), true); assert.equal(hits({ shape: "line", feet: 60 }, box, { turn: 90 }, at(40, 15)), false); assert.equal(hits({ shape: "line", feet: 60 }, box, { turn: 90 }, at(-20, 5)), false); assert.equal(hits({ shape: "line", feet: 60 }, box, { turn: 90 }, at(75, 5)), false);
    assert.equal(hits({ shape: "cone", feet: 30 }, box, { turn: 0 }, at(0, -20)), true); assert.equal(hits({ shape: "cone", feet: 30 }, box, { turn: 0 }, at(0, 20)), false); assert.equal(hits({ shape: "cone", feet: 30 }, box, { turn: 0 }, at(40, -5)), false);
});
test("a click on the vehicle itself isn't a move", () => {
    const pose = { x: 0, y: 0, heading: 0 }, shape = { long: 10, wide: 5 };
    assert.equal(planMove(pose, { x: 1, y: 1 }, { feet: 40, turn: true }, shape).ok, false); assert.equal(planMove(pose, { x: 0, y: 30 }, { feet: 40, turn: false }, shape).ok, false); assert.equal(planMove(pose, { x: 1, y: 1 }, { feet: 40, must: true }, shape).ok, true);
});
test("cones and lines cover the squares Player Core shows", () => {
    const box = { x: 0, y: 0, w: 15, h: 15 }, count = (shape, feet, turn) => { let n = 0; for (let x = -80; x < 95; x += 5) for (let y = -80; y < 95; y += 5) if (hits({ shape, feet }, box, { turn }, { x, y, w: 5, h: 5 })) n++; return n; };
    for (const turn of [0, 90, 180, 270]) { assert.equal(count("line", 60, turn), 12); assert.equal(count("cone", 30, turn), 28); }
    for (const turn of [45, 135, 225, 315]) { assert.equal(count("line", 60, turn), 8); assert.equal(count("cone", 30, turn), 24); }
});
test("walls stop a vehicle, but not one it already touches", () => {
    const pose = { x: 0, y: 0, heading: 0 }, shape = { long: 10, wide: 5 }, plan = planMove(pose, { x: 0, y: -40 }, { feet: 40, turn: false }, shape), wall = (y) => ({ x1: -50, y1: y, x2: 50, y2: y });
    const m = meet(plan, shape, "lg", [], { walls: [wall(-20)] }); assert.equal(m.blocked, "wall"); assert.ok(m.feet >= 12.5 && m.feet <= 15, m.feet); assert.equal(meet(plan, shape, "lg", [], { walls: [wall(0)] }).blocked, null);
    assert.equal(meet(plan, shape, "lg", [], { walls: [{ x1: 0, y1: -20.2, x2: 0.3, y2: -20.2 }] }).blocked, "wall");
});
