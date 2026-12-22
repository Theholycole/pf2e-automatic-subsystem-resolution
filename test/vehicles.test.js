import test from "node:test";
import assert from "node:assert/strict";
import { damageFormula, readPiloting, readSpeed } from "../src/vehicles/read.js";
import * as R from "../src/vehicles/rules.js";
import { along, routeTo, straightTo } from "../src/vehicles/steer.js";

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
test("piloting checks read from their text", () => {
    assert.deepEqual(readPiloting("Driving Lore (DC 16) or Nature (DC 18 to DC 26, depending on pulling creature)"), [{ stat: "lore:driving", dc: 16, max: null }, { stat: "nature", dc: 18, max: 26 }]);
    assert.deepEqual(readPiloting("Sailing Lore (DC 27), Diplomacy (DC 29), Or Intimidation (DC 29)").map((p) => p.stat), ["lore:sailing", "diplomacy", "intimidation"]);
    assert.deepEqual(readPiloting("Driving Lore (DC 34) or Crafting", 15).map((p) => p.dc), [34, 34]);
    assert.equal(readPiloting("", 7)[0].dc, 23);
});
test("Speeds read from their text", () => {
    assert.deepEqual(readSpeed("5 feet, swim 40 feet (clockwork, magical)"), { speeds: [{ type: "land", feet: 5 }, { type: "swim", feet: 40 }], borrowed: null, borrowedType: "land", propulsion: ["clockwork", "magical"] });
    assert.deepEqual(readSpeed("the fly Speed of the slowest pulling creature (pulled by 2 Large creatures or 1 Huge creature)"), { speeds: [], borrowed: "pulling", borrowedType: "fly", propulsion: ["pulled"] });
    assert.deepEqual(readSpeed("40 fly 120 feet (wind)").speeds, [{ type: "land", feet: 40 }, { type: "fly", feet: 120 }]);
    const read = (text) => readSpeed(text).speeds.map((x) => `${x.type} ${x.feet}`).join();
    assert.equal(read("40 feet, swim 20 feet or 40 feet"), "land 40,swim 20,swim 40"); assert.equal(read("fly 30 feet or 60 feet"), "fly 30,fly 60");
    assert.equal(read("30 swim 30 feet"), "land 30,swim 30"); assert.equal(read("30 feet or swim 30 feet"), "land 30,swim 30");
    assert.deepEqual(damageFormula("10d6 bludgeoning and 6d6 fire"), ["10d6", "6d6"]);
});
test("Drive: a failure goes straight, a critical failure also loses control", () => {
    assert.deepEqual(R.driveResult("drive1", "success", 40), { feet: 40, turn: true, must: false, controlled: true, collides: false });
    assert.deepEqual(R.driveResult("drive1", "failure", 40), { feet: 40, turn: false, must: true, controlled: true, collides: false });
    assert.equal(R.driveResult("drive1", "criticalFailure", 40).controlled, false);
    assert.equal(R.driveResult("drive3", "success", 40).feet, 120); assert.equal(R.driveResult("drive3", "success", 40).turn, false);
    assert.deepEqual(R.driveResult("runOver", "failure", 40), { feet: 40, turn: false, must: true, controlled: false, collides: true });
});
test("a moving vehicle nobody drives runs away, 10 feet less each round until it stops", () => {
    let s = R.nextRound(R.afterDrive(R.newState(), "drive1", R.driveResult("drive1", "success", 30), 30));
    const went = [];
    while (R.runsAway(s)) { const feet = R.uncontrolledFeet(s); went.push(feet); s = R.nextRound(R.afterRunaway(s, feet)); }
    assert.deepEqual(went, [20, 10, 0]); assert.equal(R.runsAway(R.nextRound(R.stop(s))), false);
});
test("piloting DC and attack penalties", () => {
    assert.equal(R.pilotingDC(16, { terrain: "difficult", broken: true }), 23); assert.equal(R.pilotingDC(16, { terrain: "greater" }), 26);
    const s = R.newState(); assert.equal(R.attackPenalty(s), 0);
    const calm = R.afterDrive(s, "drive1", R.driveResult("drive1", "success", 30), 30); assert.equal(R.attackPenalty(calm), -2);
    assert.equal(R.attackPenalty(R.nextRound(R.afterDrive(s, "drive2", R.driveResult("drive2", "success", 30), 60))), -4);
});
test("steering: a quarter turn takes one length, or two for a Sluggish vehicle", () => {
    const pose = { x: 0, y: 0, heading: 0 }, r = 10 / (Math.PI / 2);
    const right = routeTo(pose, { x: r, y: -r }, 10); near(right.turn, 90, 1e-4); near(right.feet, 10, 1e-4); near(right.heading, 90, 1e-4);
    const left = routeTo(pose, { x: -r - 20, y: -r }, 10); near(left.turn, -90, 1e-4); near(left.feet, 30, 1e-4);
    assert.equal(routeTo(pose, { x: 0, y: -25 }, 10).feet, 25);
    assert.ok(routeTo(pose, { x: 30, y: 0 }, 1000).feet > 1000); // beside a huge ship: only by a long loop
});
test("steering: every route ends at its target, turning within the limit, from any heading", () => {
    for (let heading = 0; heading < 360; heading += 35) for (let i = 0; i < 40; i++) {
        const pose = { x: 5, y: -7, heading }, target = { x: 5 + 60 * Math.cos(i), y: -7 + (20 + i) * Math.sin(i * 1.7) }, route = routeTo(pose, target, 10);
        if (!route) continue;
        const end = along(pose, route, Infinity); near(end.x, target.x, 1e-3); near(end.y, target.y, 1e-3); near(Math.cos((end.heading - route.heading) * Math.PI / 180), 1, 1e-6);
        assert.ok(Math.abs(route.turn) <= 90 * route.feet / 10 + 1e-6);
    }
});
test("a straight move may skew 45 degrees", () => {
    assert.equal(straightTo({ x: 0, y: 0, heading: 90 }, { x: 10, y: 10 }).ok, true); assert.equal(straightTo({ x: 0, y: 0, heading: 90 }, { x: 10, y: 11 }).ok, false);
});
test("Stop leaves the move action and the attack penalty alone", () => {
    const drove = R.afterDrive(R.newState(), "drive2", R.driveResult("drive2", "success", 30), 60), stopped = R.stop(drove);
    assert.equal(R.attackPenalty(stopped), -4); assert.equal(R.runsAway(R.nextRound(stopped)), false);
    const next = R.stop(R.nextRound(R.afterDrive(R.newState(), "drive1", R.driveResult("drive1", "success", 30), 30)));
    assert.equal(R.canDrive(next), true); assert.equal(R.attackPenalty(next), -2); assert.equal(R.attackPenalty(R.nextRound(next)), 0);
});
test("an uncontrolled vehicle needs Take Control before Drive or Stop, and collides as it goes", () => {
    const lost = R.driveResult("drive1", "criticalFailure", 30), s = R.nextRound(R.afterDrive(R.newState(), "drive1", lost, 30));
    assert.equal(lost.collides, true); assert.equal(R.canDrive(s), false); assert.equal(R.canStop(s), false);
    const failed = R.takeControl(s, "p", "failure"), held = R.takeControl(s, "p", "success");
    assert.equal(R.canDrive(failed), false); assert.equal(R.canDrive(held), true); assert.equal(R.canStop(held), true); assert.equal(R.collisionDC(20, { broken: true }), 18);
});
