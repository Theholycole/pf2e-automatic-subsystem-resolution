import test from "node:test";
import assert from "node:assert/strict";
import { readLog } from "../src/engine/log.js";
import { publicView, replay } from "../src/campaign/replay.js";
import { replay as journey } from "../src/journey/replay.js";

const ids = (list) => list.map((e) => e?.id);
test("a repeated or nameless event changes nothing, even when it's a correction", () => {
    const a = { id: "a", type: "note" }, b = { id: "b", type: "note" }, r = readLog([a, b, { id: "a", type: "void", target: "b" }, { type: "void", target: "b" }, null, { id: "c", type: "void", target: "a" }]);
    assert.deepEqual(ids(r.live), ["b"]); assert.equal(r.repeated.length, 3); assert.deepEqual(ids(readLog([{ id: "v", type: "void", target: "z" }, { id: "z", type: "note" }]).live), ["z"]);
});
test("an ignored correction can't undo hiding something from players", () => {
    const events = [{ id: "a", type: "group", data: { id: "g", name: "Sect", shown: true } }, { id: "b", type: "show", target: "g", on: false }, { id: "a", type: "void", target: "b" }];
    assert.equal(publicView(replay({}, events)).groups.length, 0); assert.equal(replay({}, events).ignored.length, 1);
    const walk = { id: "w", type: "interval", minutes: 10 }; assert.equal(journey({ party: [{ id: "p", speed: 25, con: 1 }], hex: { terrain: "plains" } }, [walk, { id: "w", type: "void", target: "w" }]).minutes, 10);
});
test("a reroll doesn't bring back an ignored copy of the roll it replaced", () => {
    const copy = { id: "a", type: "attempt" }, once = { id: "b", first: "a", type: "attempt" }, twice = { id: "c", first: "a", type: "attempt" };
    assert.deepEqual(ids(readLog([once, copy]).live), ["b"]); assert.deepEqual(ids(readLog([twice, copy, once]).live), ["c"]); assert.deepEqual(ids(readLog([twice, { id: "v", type: "void", target: "c" }]).live), []);
});
