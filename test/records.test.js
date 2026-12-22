import test from "node:test";
import assert from "node:assert/strict";
import { addEvent, newRecord, publicRecord, replaceRoll, stateOf, undoCost } from "../src/records/index.js";

const party = [{ id: "a", speed: 25, con: 1, level: 3 }, { id: "b", speed: 30, con: 2, level: 3 }];
const make = (kind, setup, ...events) => events.reduce((r, e, i) => addEvent(r, { id: `e${i}`, ...e }), { ...newRecord({ kind, title: "T", setup }), id: "r", live: true });

test("a refused step isn't stored, and says why", () => {
    const r = make("journey", { party, hex: { terrain: "plains" } });
    assert.throws(() => addEvent(r, { id: "x", type: "map" }), /Reconnoiter the hex/); assert.throws(() => newRecord({ kind: "duel", setup: { kind: "combat", duelists: ["a"] } }), /two duelists/); assert.throws(() => newRecord({ kind: "toString", setup: {} }), /Unknown kind/);
});
test("a duel's initiative stays with its duelist, and a reroll keeps its place", () => {
    const r = make("duel", { kind: "combat", duelists: ["a", "b"] }, { type: "initiative", actor: "a", stat: "deception", total: 20, trained: true });
    assert.equal(publicRecord(r, ["a"]).view.own.total, 20); assert.doesNotMatch(JSON.stringify(publicRecord(r, ["b"])), /deception|20/); assert.equal(publicRecord(r, []).view.own, null);
    const full = addEvent(addEvent(r, { id: "n", type: "initiative", actor: "b", stat: "perception", total: 12, trained: true }), { id: "o", type: "next" });
    const again = replaceRoll(full, "e0", { id: "z", total: 5 }); assert.equal(stateOf(again).round, 2); assert.equal(again.events[0].first, "e0"); assert.equal(replaceRoll(again, "e0", { id: "y", total: 6 }).events[0].id, "y");
    assert.deepEqual(undoCost(full, "e0"), ["o"]); assert.equal(stateOf(addEvent(full, { id: "v", type: "void", target: "o" })).round, 1);
    assert.throws(() => addEvent(full, { id: "v", type: "void", target: "nope" }), /gone/);
});
test("players get a journey's clock and tasks, and only their own downtime", () => {
    const r = make("journey", { party, hex: { terrain: "forest", road: true } }, { type: "interval", minutes: 10, assignments: [{ actor: "a", activityId: "scout" }] }), v = publicRecord(r, ["a"]).view;
    assert.equal(v.minutes, 10); assert.deepEqual(v.assignments, [{ actor: "a", activityId: "scout" }]); assert.equal("ignored" in v, false); assert.deepEqual(publicRecord(addEvent(r, { id: "d", type: "day" }), []).view.assignments, []);
    const d = make("downtime", { spanDays: 5, party }, { type: "propose", actor: "a", read: "Fix the mill" }); assert.equal(publicRecord(d, ["a"]).view.proposals.length, 1); assert.equal(publicRecord(d, ["b", "zz"]).view.proposals.length, 0);
});
