import test from "node:test";
import assert from "node:assert/strict";
import { newRecord, rollFor, run, stateOf, waiting } from "../src/engine/commands.js";
import { publicView } from "../src/engine/project.js";
import { replay } from "../src/engine/scene.js";

const gm = { gm: true, owns: () => true }, ann = { gm: false, owns: (id) => id === "a" };
const setup = (system = "influence", extra = {}) => ({ schema: 1, system, title: "T", level: 3, party: ["a", "b"], thresholds: [], nodes: [{ id: "n", title: "Baron", need: 4, approaches: [{ id: "w", stat: "diplomacy", dc: { type: "level" } }, { id: "s", stat: "deception", dc: { type: "level" }, hidden: true }], discover: [{ id: "d", stat: "perception", dc: { type: "level" } }], thresholds: [{ id: "t", at: 2, title: "Warmer", text: "The baron smiles." }] }], ...extra });
const live = (s) => run(newRecord(s, "r1"), "live", {}, gm);

test("players can't run GM commands or play someone else", () => {
    const r = live(setup());
    for (const [name, args] of [["attempt", { id: "1", actor: "a", node: "n", degree: "criticalSuccess" }], ["round", { id: "1" }], ["answer", {}], ["pass", { id: "1", actor: "b" }]]) assert.throws(() => run(r, name, args, ann), /GM|your character/);
    assert.throws(() => run(r, "constructor", {}, gm), /Unknown/);
    assert.throws(() => rollFor(r, { actor: "b", node: "n", approach: "w" }, ann), /your character/);
    assert.throws(() => rollFor(r, { actor: "a", node: "n", approach: "s" }, ann), /available/);
});
test("a scene players can't see yet refuses them", () => assert.throws(() => run(newRecord(setup(), "x"), "pass", { id: "1", actor: "a" }, ann), /GM/));
test("one action a round, and a refused click leaves nothing behind", () => {
    let r = run(live(setup()), "attempt", { id: "1", actor: "a", node: "n", degree: "success" }, gm);
    assert.throws(() => run(r, "attempt", { id: "2", actor: "a", node: "n", degree: "success" }, gm), /already acted/);
    assert.throws(() => rollFor(r, { actor: "a", node: "n", approach: "w" }, ann), /already acted/);
    assert.equal(r.events.length, 1);
    r = run(r, "round", { id: "3" }, gm); assert.equal(rollFor(r, { actor: "a", node: "n", approach: "w" }, ann).dc.value, 18);
});
test("a hero point reroll replaces its roll in place, twice over", () => {
    let r = run(live(setup()), "attempt", { id: "1", actor: "a", node: "n", degree: "failure" }, gm);
    r = run(r, "round", { id: "2" }, gm);
    r = run(r, "reroll", { id: "3", was: "1", degree: "success" }, gm); assert.equal(stateOf(r).nodes.n.points, 1);
    r = run(r, "reroll", { id: "4", was: "1", degree: "criticalSuccess" }, gm); assert.equal(stateOf(r).nodes.n.points, 2); assert.equal(r.events.length, 2);
});
test("a threshold waits for the GM, then shows once", () => {
    let r = run(live(setup()), "attempt", { id: "1", actor: "a", node: "n", degree: "criticalSuccess" }, gm);
    const [c] = waiting(r).crossed; assert.equal(c.threshold, "t"); assert.doesNotMatch(JSON.stringify(publicView({ ...r, state: stateOf(r) })), /smiles/);
    r = run(r, "reveal", { id: "2", key: c.key }, gm); r = run(r, "reveal", { id: "3", key: c.key }, gm);
    assert.equal(r.shown.reveals.length, 1); assert.equal(waiting(r).crossed.length, 0);
    assert.match(JSON.stringify(publicView({ ...r, state: stateOf(r) })), /smiles/);
    assert.equal(run(r, "void", { id: "4", target: "1" }, gm).shown.reveals.length, 1);
});
test("an accepted idea is offered to its player only, and once", () => {
    let r = run(live(setup()), "propose", { id: "p", actor: "a", node: "n", text: "Sing his favourite song" }, ann);
    r = run(r, "answer", { id: "x", proposal: "p", verdict: "roll", stat: "performance", dc: { type: "level", adjust: "easy" } }, gm);
    const see = (rec, actors) => publicView({ ...rec, state: stateOf(rec) }, { actors }).nodes[0].approaches.map((w) => w.id);
    assert.deepEqual(see(r, ["a"]), ["w", "idea-p"]); assert.deepEqual(see(r, ["b"]), ["w"]);
    assert.equal(rollFor(r, { actor: "a", node: "n", approach: "idea-p" }, ann).dc.value, 16);
    assert.throws(() => run(r, "answer", { proposal: "p", verdict: "decline" }, gm), /already/);
    r = run(r, "attempt", { id: "1", actor: "a", node: "n", approach: "idea-p", degree: "success" }, gm); assert.deepEqual(see(r, ["a"]), ["w"]);
});
test("Discover is secret and uses the turn", () => {
    let r = live(setup()); assert.deepEqual(publicView({ ...r, state: stateOf(r) }).nodes[0].discovery, [{ id: "d", stat: "perception", label: "" }]); assert.equal(rollFor(r, { actor: "a", node: "n", approach: "d" }, ann).secret, true);
    r = run(r, "discover", { id: "1", actor: "a", node: "n", degree: "success" }, gm); assert.equal(stateOf(r).nodes.n.points, 0);
    assert.throws(() => run(r, "pass", { id: "2", actor: "a" }, ann), /already/);
});
test("chase down: the quarry moves first each round, so it isn't caught where it started", () => {
    const s = { schema: 1, system: "chase", title: "T", level: 1, party: ["a", "b"], chase: { kind: "pursue" }, nodes: ["0", "1", "2", "3", "4", "5"].map((id) => ({ id, title: id, need: 1 })) };
    const ev = [{ id: "1", type: "attempt", actor: "a", node: "0", degree: "success" }];
    let st = replay(s, ev); assert.deepEqual([st.chase.party, st.chase.pursuers, st.status], [1, 2, "running"]);
    st = replay(s, [...ev, { id: "2", type: "attempt", actor: "b", node: "1", degree: "success" }]); assert.equal(st.status, "won");
    st = replay(s, [{ id: "r", type: "round" }]); assert.equal(st.chase.pursuers, 3); assert.equal(st.status, "running");
    st = replay(s, [{ id: "r", type: "round" }, { id: "r2", type: "round" }]); assert.equal(st.status, "failed");
});
test("a chase takes only the current obstacle, and hides one the GM locked", () => {
    const s = { schema: 1, system: "chase", title: "T", level: 1, party: ["a", "b"], chase: { kind: "clock" }, nodes: ["0", "1", "2"].map((id) => ({ id, title: id, need: 1, approaches: [{ id: "w", stat: "stealth", dc: { type: "level" } }] })) };
    assert.throws(() => run(live(s), "attempt", { id: "1", actor: "a", node: "2", degree: "success" }, gm), /right now/);
    assert.throws(() => rollFor(live(s), { actor: "a", node: "2", approach: "w" }, gm), /isn't at/);
    s.nodes[0].locked = true; const r = live(s); assert.equal(publicView({ ...r, state: stateOf(r) }).nodes.length, 0);
    s.nodes[0].locked = false;
    const st = replay(s, [{ id: "g", type: "adjust", node: "1", delta: 1 }, { id: "1", type: "attempt", actor: "a", node: "0", degree: "success" }]);
    assert.equal(st.chase.party, 2);
});
test("an open complication comes first for whoever it affects", () => {
    const s = { schema: 1, system: "infiltration", title: "T", level: 1, party: ["a", "b"], nodes: [{ id: "o", title: "Door", need: 3 }, { id: "c", kind: "complication", title: "Guard", affects: ["a"] }] };
    let r = live(s); assert.equal(stateOf(r).nodes.c.open, false);
    r = run(r, "open", { id: "1", node: "c" }, gm);
    assert.throws(() => run(r, "attempt", { id: "2", actor: "a", node: "o", degree: "success" }, gm), /first: Guard/);
    r = run(r, "attempt", { id: "3", actor: "b", node: "o", degree: "success" }, gm);
    r = run(r, "attempt", { id: "4", actor: "a", node: "c", degree: "failure" }, gm); assert.equal(stateOf(r).awareness, 1); assert.equal(stateOf(r).nodes.c.done, true);
});
test("closed challenges take no attempts, and a hidden complication keeps its name", () => {
    const s = { schema: 1, system: "infiltration", title: "T", level: 1, party: ["a"], nodes: [{ id: "o", title: "Door", need: 3, approaches: [{ id: "w", stat: "stealth", dc: { type: "level" } }] }, { id: "c", kind: "complication", hidden: true, title: "Traitor" }] };
    let r = live(s); assert.throws(() => run(r, "attempt", { id: "1", actor: "a", node: "c", degree: "failure" }, gm), /Open/);
    assert.equal(replay(s, [{ id: "1", type: "attempt", actor: "a", node: "c", degree: "failure" }]).awareness, 0);
    r = run(r, "open", { id: "2", node: "c" }, gm);
    assert.throws(() => rollFor(r, { actor: "a", node: "o", approach: "w" }, ann), (e) => !/Traitor/.test(e.message));
});
test("a hidden Discover option stays hidden, and voiding an idea's roll gives the idea back", () => {
    const s = setup(); s.nodes[0].discover[0].hidden = true;
    let r = live(s); const see = () => publicView({ ...r, state: stateOf(r) }, { actors: ["a"] }).nodes[0]; assert.deepEqual(see().discovery, []);
    r = run(r, "propose", { id: "p", actor: "a", node: "n", text: "Sing" }, ann);
    r = run(r, "answer", { id: "x", proposal: "p", verdict: "roll", stat: "performance", dc: { type: "level" } }, gm);
    r = run(r, "attempt", { id: "1", actor: "a", node: "n", approach: "idea-p", degree: "failure" }, gm); assert.equal(see().approaches.length, 1);
    r = run(r, "void", { id: "2", target: "1" }, gm); assert.equal(see().approaches.length, 2);
});
test("odd numbers and nameless Lores are refused", () => {
    const r = run(live(setup()), "propose", { id: "p", actor: "a", node: "n", text: "x" }, ann);
    for (const [name, args] of [["attempt", { id: "1", actor: "a", node: "n", points: 1.5 }], ["attempt", { id: "1", actor: "a", node: "n", points: NaN }], ["round", { id: "1", pace: NaN }], ["answer", { id: "1", proposal: "p", verdict: "points", points: NaN }], ["answer", { id: "1", proposal: "p", verdict: "roll", stat: "lore:", dc: { type: "level" } }]]) assert.throws(() => run(r, name, args, gm), /whole number|pace|Lore/);
});
test("each character's points at a research source reach the scene, up to what the source can give", () => {
    let r = live(setup("research", { nodes: [{ id: "n", title: "Shelf", mode: "individual", max: 3, approaches: [{ id: "w", stat: "society", dc: { type: "fixed", value: 15 } }] }, { id: "m", title: "Desk", approaches: [] }] }));
    r = run(r, "attempt", { id: "1", actor: "a", node: "n", approach: "w", degree: "criticalSuccess" }, gm); assert.equal(stateOf(r).points, 2); assert.equal(stateOf(r).nodes.n.earned, 2); assert.equal(stateOf(r).nodes.n.done, false);
    r = run(r, "attempt", { id: "2", actor: "b", node: "n", approach: "w", degree: "criticalSuccess" }, gm); assert.equal(stateOf(r).points, 3); assert.deepEqual(stateOf(r).nodes.n.by, { a: 2, b: 1 }); assert.equal(stateOf(r).nodes.n.done, true);
});
test("ideas for a removed challenge stop counting against the player", () => {
    let r = live(setup("influence")); const second = { ...r.setup.nodes[0], id: "z", title: "Duke" };
    r = run(r, "edit", { setup: { ...r.setup, nodes: [...r.setup.nodes, second] } }, gm);
    for (const id of ["1", "2", "3"]) r = run(r, "propose", { id, actor: "a", node: "z", text: "Try" }, ann);
    r = run(r, "edit", { setup: { ...r.setup, nodes: r.setup.nodes.filter((n) => n.id !== "z") } }, gm); assert.ok(r.proposals.every((p) => p.status === "declined"));
    r = run(r, "propose", { id: "4", actor: "a", node: "n", text: "Another" }, ann); assert.equal(r.proposals.at(-1).status, "waiting");
});
