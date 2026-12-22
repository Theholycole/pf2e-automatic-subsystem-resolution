import test from "node:test";
import assert from "node:assert/strict";
import { publicView, replay } from "../src/campaign/replay.js";

const setup = { title: "Bell Coast", groups: [{ id: "guild", name: "Divers' Guild", points: 4, gm: "SECRET guild", shown: true }, { id: "cult", name: "SECRET cult" }], organization: { name: "The Open Hand", followers: 13 } };
const run = (...events) => replay(setup, events.map((e, i) => ({ id: `e${i}`, ...e })));
test("favors move reputation, small ones stop counting, and a voided one is undone", () => {
    const favor = { type: "favor", group: "guild", kind: "favor", size: "minor" }, s = run(favor, favor);
    assert.equal(s.groups[0].points, 5); assert.equal(s.groups[0].reputation, "liked"); assert.deepEqual(s.log.map((l) => l.counted), [true, false]);
    const undone = run(favor, { type: "void", target: "e0" }); assert.equal(undone.groups[0].reputation, "ignored"); assert.equal(undone.log.length, 0);
    assert.equal(run({ type: "reputation", group: "guild", points: -30 }).groups[0].reputation, "hunted"); assert.equal(run({ type: "reputation", group: "guild", points: 51 }).ignored.length, 1);
});
test("recruiting levels the organization, which wants a base at 6th", () => {
    const s = run({ type: "recruit", delta: 1 }); assert.equal(s.organization.level, 6); assert.equal(s.organization.wantsBase, true); assert.deepEqual([s.log[0].from, s.log[0].to], [5, 6]);
    assert.equal(run({ type: "recruit", delta: 1 }, { type: "base", base: "The old mill" }).organization.wantsBase, false); assert.equal(run({ type: "recruit", delta: "1" }).ignored.length, 1);
    assert.equal(replay({}, [{ id: "x", type: "recruit", delta: 1 }]).ignored.length, 1); assert.equal(run({ type: "organization", data: { name: "Second" } }).ignored.length, 1);
});
test("threads come due, close once, and keep the day", () => {
    const thread = { type: "thread", data: { id: "t", title: "The missing bell", due: 3 } }, wait = { type: "days", days: 4 };
    assert.equal(run(thread, wait).threads[0].late, true); const s = run(thread, wait, { type: "close", thread: "t", read: "Found it." }, { type: "close", thread: "t" });
    assert.equal(s.threads[0].late, false); assert.equal(s.threads[0].closed, 5); assert.equal(s.ignored.length, 1);
    for (const days of [0, -1, 1.5, "2"]) assert.equal(run({ type: "days", days }).day, 1);
    assert.equal(run({ type: "thread", data: { id: "guild", title: "Same id" } }).ignored.length, 1); assert.equal(run({ type: "toString" }).ignored.length, 1);
});
test("players see only what was shown, never points or private text", () => {
    const events = [{ type: "note", read: "The bell rang.", gm: "SECRET note" }, { type: "note", gm: "SECRET only" }, { type: "favor", group: "cult", kind: "favor", size: "minor", reason: "SECRET reason" }, { type: "thread", data: { id: "t", title: "SECRET thread" } }];
    const view = publicView(run(...events)); assert.doesNotMatch(JSON.stringify(view), /SECRET|points|gm|due/); assert.equal(view.groups.length, 1); assert.equal(view.log.length, 1);
    assert.equal(publicView(run({ type: "show", target: "guild", on: false })).groups.length, 0);
});
test("a bad starting record is refused outright", () => {
    assert.throws(() => replay({ groups: [{ id: "a", name: "A" }, { id: "a", name: "B" }] }), /id of its own/); assert.throws(() => replay({ groups: [{ id: "a", name: "A", points: 80 }] }), /-50 to 50/);
});
test("a voided group's id is never reused, so showing it can't reveal something else", () => {
    const events = [{ id: "a", type: "group", data: { id: "x", name: "Watch" } }, { id: "b", type: "thread", data: { id: "x", title: "SECRET plot" } }, { id: "c", type: "show", target: "x", on: true }, { id: "d", type: "group", data: { id: "x", name: "SECRET sect" } }];
    for (const more of [[], [{ id: "v", type: "void", target: "a" }]]) assert.doesNotMatch(JSON.stringify(publicView(replay({}, [...events, ...more]))), /SECRET/);
});
test("a repeated event counts once, and malformed text is refused", () => {
    const day = { id: "a", type: "days", days: 2 }, s = replay({}, [day, day]); assert.equal(s.day, 3); assert.equal(s.ignored.length, 1);
    assert.equal(run({ type: "base", base: 5 }).ignored.length, 1); assert.equal(replay({}, [{ id: "a", type: "organization", data: { name: "Hand", base: 5 } }]).organization, null);
    assert.throws(() => replay({ organization: { name: "Hand", base: {} } }), /text/); assert.equal(run({ type: "note", read: { html: 1 }, gm: "x" }).log.length, 0);
});
test("only a real yes shows something to players", () => {
    assert.equal(run({ type: "show", target: "cult", on: "false" }).ignored.length, 1); assert.equal(run({ type: "group", data: { id: "n", name: "New", shown: "false" } }).ignored.length, 1);
    assert.throws(() => replay({ groups: [{ id: "a", name: "A", shown: "false" }] }), /yes or no/); assert.throws(() => replay({ title: { gm: "SECRET" } }), /text/); assert.throws(() => replay({ threads: [{ id: "a", title: "A", read: { gm: "SECRET" } }] }), /text/);
});
