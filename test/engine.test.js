import test from "node:test";
import assert from "node:assert/strict";
import { levelDC, resolveDC } from "../src/engine/dc.js";
import { degreeOf } from "../src/engine/degree.js";
import { groupVerdict } from "../src/engine/group.js";
import { replay, validateSetup, approachDC } from "../src/engine/scene.js";
import { awarenessTiers } from "../src/engine/systems.js";
import { publicView } from "../src/engine/project.js";

const way = (id, stat, dc = { type: "level" }) => ({ id, stat, dc });
const base = (system, extra = {}) => ({ schema: 1, system, title: "T", level: 7, party: ["a", "b", "c", "d"], nodes: [], ...extra });
let n = 0;
const act = (actor, node, degree, extra = {}) => ({ id: `e${++n}`, type: "attempt", actor, node, degree, ...extra });
const round = (extra = {}) => ({ id: `e${++n}`, type: "round", ...extra });

test("DCs by level and difficulty", () => {
    assert.deepEqual([0, 1, 7, 20, 25].map(levelDC), [14, 15, 23, 40, 50]);
    assert.equal(resolveDC({ type: "level", adjust: "very-hard" }, { level: 7 }), 28);
    assert.equal(resolveDC({ type: "simple", rank: "expert", adjust: "easy" }), 18);
    assert.throws(() => resolveDC({ type: "level", adjust: "nope" }, { level: 1 }));
});
test("natural 20 and 1 move one step", () => {
    assert.equal(degreeOf({ total: 22, die: 20, dc: 23 }), "success");
    assert.equal(degreeOf({ total: 23, die: 1, dc: 23 }), "failure");
    assert.equal(degreeOf({ total: 33, die: 15, dc: 23 }), "criticalSuccess");
    assert.equal(degreeOf({ total: 13, die: 5, dc: 23 }), "criticalFailure");
});
test("group verdicts settle as soon as they can", () => {
    const s = (a, d) => ({ actor: a, degree: d });
    assert.equal(groupVerdict("everyone", [s("a", "failure")], { pending: ["b"] }).degree, "failure");
    assert.equal(groupVerdict("majority", [s("a", "success"), s("b", "success")], { pending: ["c", "d"] }).degree, "success");
    assert.equal(groupVerdict("majority", [s("a", "success")], { pending: ["b", "c", "d"] }).done, false);
    assert.equal(groupVerdict("progress", [s("a", "criticalSuccess"), s("b", "criticalFailure")]).points, 1);
});
test("research: a source's maximum caps a critical success, once", () => {
    const setup = base("research", { nodes: [{ id: "s", title: "Sprites", max: 5, approaches: [way("w", "diplomacy")] }], thresholds: [{ id: "clue", at: 5 }] });
    const ev = [act("a", "s", "criticalSuccess"), act("b", "s", "criticalSuccess"), act("c", "s", "criticalSuccess"), act("d", "s", "success")];
    const st = replay(setup, ev);
    assert.equal(st.points, 5); assert.equal(st.nodes.s.done, true); assert.deepEqual(st.ignored, [ev[3].id]);
    assert.equal(st.crossed.filter((c) => c.threshold === "clue").length, 1);
});
test("infiltration: awareness 2 + 1 + 2 + 1 at round end is 6, one complication", () => {
    const setup = base("infiltration", { awareness: { start: 2, tiers: awarenessTiers(10) }, nodes: [{ id: "g", title: "Guards", need: 2, mode: "individual", approaches: [way("w", "stealth")] }] });
    const st = replay(setup, [act("a", "g", "failure"), act("b", "g", "criticalFailure"), round()]);
    assert.equal(st.awareness, 6); assert.equal(st.dcShift, 1); assert.equal(st.crossed.length, 1);
    assert.equal(approachDC(setup, st, setup.nodes[0], setup.nodes[0].approaches[0]), 24);
});
test("infiltration: printed tiers, and the last fails it", () => {
    assert.deepEqual(awarenessTiers(10).map((t) => [t.at, t.dcShift]), [[5, 1], [10, 1], [15, 2], [20, 2]]);
    const setup = base("infiltration", { awareness: { start: 19, tiers: awarenessTiers(10) }, nodes: [{ id: "g", title: "G", need: 9, approaches: [] }] });
    assert.equal(replay(setup, [round()]).status, "failed");
});
test("infiltration: an Edge Point turns a failure into a success once; a dud doesn't", () => {
    const setup = base("infiltration", { edge: [{ id: "x" }, { id: "y", dud: true }], nodes: [{ id: "g", title: "G", need: 5, approaches: [] }] });
    const st = replay(setup, [act("a", "g", "failure", { edge: "x" }), act("b", "g", "failure", { edge: "x" }), act("c", "g", "failure", { edge: "y" })]);
    assert.equal(st.nodes.g.points, 1); assert.equal(st.awareness, 2);
});
test("chase: excess points are lost, and those who haven't acted face the next obstacle", () => {
    const setup = base("chase", { chase: { kind: "flee" }, nodes: ["o0", "o1", "o2", "o3", "o4", "o5"].map((id) => ({ id, title: id, need: 3, approaches: [] })) });
    const st = replay(setup, [act("a", "o1", "criticalSuccess"), act("b", "o1", "criticalSuccess"), act("c", "o2", "success"), act("a", "o2", "success")]);
    assert.equal(st.nodes.o1.points, 3); assert.equal(st.nodes.o2.points, 1); assert.equal(st.chase.party, 2); assert.equal(st.ignored.length, 1);
});
test("chase: caught when the pursuers reach the same obstacle; passing costs a point, never below 0", () => {
    const setup = base("chase", { chase: { kind: "flee" }, nodes: ["o0", "o1", "o2"].map((id) => ({ id, title: id, need: 3, approaches: [] })) });
    const st = replay(setup, [{ id: "p", type: "pass", actor: "a" }, round()]);
    assert.equal(st.nodes.o1.points, 0); assert.equal(st.status, "failed");
});
test("voiding a roll replays everything after it", () => {
    const setup = base("custom", { nodes: [{ id: "x", title: "X", approaches: [] }], thresholds: [{ at: 2 }] });
    const roll = act("a", "x", "criticalSuccess");
    assert.equal(replay(setup, [roll]).crossed.length, 1);
    const st = replay(setup, [roll, { id: "v", type: "void", target: roll.id }]);
    assert.equal(st.points, 0); assert.equal(st.crossed.length, 0);
});
test("players' copy holds no DC, GM note, hidden challenge, threshold or awareness unless shared", () => {
    const setup = base("infiltration", { gm: "SECRET-1", nodes: [{ id: "g", title: "Guards", read: "Two guards", gm: "SECRET-2", need: 2, approaches: [way("w", "stealth"), { ...way("z", "thievery"), hidden: true }] }, { id: "h", title: "SECRET-3", hidden: true, approaches: [] }], thresholds: [{ at: 3, text: "SECRET-4" }] });
    const record = { id: "r", setup, state: replay(setup, []) }, text = JSON.stringify(publicView(record));
    assert.doesNotMatch(text, /SECRET|"dc"|awareness|"need"|thievery|threshold/);
    setup.show = { dcs: true }; assert.equal(publicView(record).nodes[0].approaches[0].dc, 23);
});
test("a bad setup says what to fix", () => {
    const errors = validateSetup(base("chase", { nodes: [{ id: "a", approaches: [{ id: "w", stat: "", dc: {} }] }] })).map((e) => e.path);
    assert.deepEqual(errors, ["nodes.0.title", "nodes.0.need", "nodes.0.approaches.0.stat", "nodes.0.approaches.0.dc", "chase.kind"]);
});
