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
test("what the GM reads out stays on the players' card for the day", () => {
    const r = make("journey", { party, hex: { terrain: "plains" } }, { type: "share", title: "The night loom", read: "Threads." });
    assert.deepEqual(publicRecord(r, []).view.shared, [{ title: "The night loom", read: "Threads." }]); assert.deepEqual(publicRecord(addEvent(r, { id: "d", type: "day" }), []).view.shared, []);
    assert.throws(() => addEvent(r, { id: "q", type: "share", title: " " }), /title/);
});
test("the forms read back what they show", async () => {
    const F = await import("../src/ui/forms.js"), { offers } = await import("../src/content/downtime.js");
    const people = [{ id: "a", name: "Yara", on: true, speed: 25, con: 1, level: 3, missingHp: 0 }];
    for (const o of offers) { // Submitting an offer untouched, apart from a Craft price, gives a project the rules accept.
        const data = { ...structuredClone(o), actor: "a" }, html = F.projectForm({ data, roster: people }), f = {};
        for (const m of html.matchAll(/<input type="(?:text|number)" name="([^"]+)" value="([^"]*)"/g)) f[m[1]] = m[2];
        for (const m of html.matchAll(/<input type="checkbox" name="([^"]+)"( checked)?/g)) f[m[1]] = !!m[2];
        for (const m of html.matchAll(/<textarea name="([^"]+)"[^>]*>([^<]*)/g)) f[m[1]] = m[2];
        for (const m of html.matchAll(/<select name="([^"]+)">(.*?)<\/select>/gs)) f[m[1]] = /value="([^"]*)" selected/.exec(m[2])?.[1] ?? /value="([^"]*)"/.exec(m[2])[1];
        if (o.kind === "craft") Object.assign(f, { price: "4", supplied: "2" });
        const project = F.readProject(f, data, "p1"), r = make("downtime", { spanDays: 60, party: people }, { type: "project", data: project });
        assert.equal(stateOf(r).projects.length, 1, o.id); if (o.terms.dc && o.terms.dc.type === "fixed") assert.equal(stateOf(r).projects[0].targetDC, o.terms.dc.value); if (o.terms.secret) assert.equal(stateOf(r).projects[0].secret, true);
    }
});
test("a roll stays in its own round, and the same duelist can go first in two ties", () => {
    const roll = (actor, total) => ({ type: "initiative", actor, stat: "perception", total }), duel = { kind: "combat", duelists: ["a", "b"] };
    const two = make("duel", duel, roll("a", 10), roll("b", 11), { type: "next" }, roll("a", 25), roll("b", 30)), undone = stateOf(addEvent(two, { id: "u", type: "void", target: "e0" }));
    assert.equal(undone.round, 1); assert.deepEqual(Object.keys(undone.rolls), ["b"]); assert.deepEqual(undoCost(two, "e0"), ["e2", "e3", "e4"]);
    assert.equal(stateOf(make("duel", duel, roll("a", 10), roll("b", 10), { type: "tie", actor: "a" }, { type: "next" }, roll("a", 12), roll("b", 12), { type: "tie", actor: "a" })).first, "a");
    assert.throws(() => addEvent(two, { id: "late", ...roll("a", 9), round: 1 }), /another round/);
});
test("a confirmed payment can't be changed by a reroll", () => {
    const r = make("downtime", { spanDays: 7, party }, { type: "project", data: { id: "j", actor: "a", kind: "earn-income", title: "Mill", days: 7, terms: { taskLevel: 1, skill: "crafting", rank: "trained" } } }, { type: "schedule", project: "j", days: 1 }, { type: "advance", days: 1 }, { type: "result", project: "j", degree: "success" }, { type: "finish", project: "j" });
    assert.equal(stateOf(replaceRoll(r, "e3", { id: "n", degree: "failure" })).projects[0].degree, "failure"); assert.throws(() => replaceRoll(addEvent(r, { id: "s", type: "settle", item: "j" }), "e3", { id: "n", degree: "failure" }), /already confirmed/);
    const undone = replaceRoll(addEvent(addEvent(r, { id: "s", type: "settle", item: "j" }), { id: "v", type: "void", target: "s" }), "e3", { id: "n", degree: "failure" }), [paid] = stateOf(undone).settlements; assert.equal(paid.amountCp, 20); assert.equal(paid.review, true);
    const kept = addEvent(r, { id: "s", type: "settle", item: "j" }); assert.equal(stateOf(kept).settlements[0].review, false); const [changed] = stateOf({ ...kept, events: kept.events.map((e) => (e.id === "e3" ? { ...e, degree: "failure" } : e)) }).settlements; assert.equal(changed.amountCp, 20); assert.equal(changed.review, true);
    assert.deepEqual(publicRecord(r, []).members, []); assert.deepEqual(publicRecord(r, ["b"]).members, ["b"]);
});
test("undoing a day takes its tasks with it", () => {
    const r = make("journey", { party, hex: { terrain: "forest" } }, { type: "march" }, { type: "day" }, { type: "interval", minutes: 10, assignments: [{ actor: "a", activityId: "scout" }] });
    assert.equal(publicRecord(r, []).view.assignments.length, 1); assert.deepEqual(publicRecord(addEvent(r, { id: "u", type: "void", target: "e1" }), []).view.assignments, []);
});
test("a job needs its Lore named", async () => {
    const { readProject } = await import("../src/ui/forms.js"), f = { actor: "a", days: "2", rank: "trained", taskLevel: "1", "dc.stat": "lore", "dc.lore": "", "dc.own": "none" };
    assert.throws(() => readProject(f, { kind: "earn-income" }, "x"), /Name the Lore/); assert.equal(readProject({ ...f, "dc.lore": "Sailing" }, { kind: "personal-goal" }, "x").terms.skill, "lore:Sailing"); assert.deepEqual(readProject({ ...f, "dc.stat": "" }, { kind: "personal-goal" }, "x").terms, {});
});
test("a confirmation outlives a reroll that reopens the work, and never confirms an amount the GM didn't see", async () => {
    const r = make("downtime", { spanDays: 14, party }, { type: "project", data: { id: "c", actor: "a", kind: "craft", title: "Lamp", terms: { rank: "trained", itemLevel: 1, priceCp: 1000, suppliedCp: 500, formula: true } } }, { type: "schedule", project: "c", days: 4 }, { type: "advance", days: 4 }, { type: "result", project: "c", degree: "criticalFailure" });
    const before = stateOf(r); assert.equal(before.projects[0].status, "complete", JSON.stringify(before.ignored));
    const paid = addEvent(r, { id: "s", type: "settle", item: "c" }), again = replaceRoll(addEvent(paid, { id: "v", type: "void", target: "s" }), "e3", { id: "n", degree: "success" }), [kept] = stateOf(JSON.parse(JSON.stringify(again))).settlements;
    assert.equal(kept.amountCp, before.projects[0].amountCp); assert.equal(kept.review, true);
    const done = addEvent(again, { id: "f", type: "finish", project: "c" }); assert.throws(() => addEvent(done, { id: "s2", type: "settle", item: "c" }), /already been settled/);
    assert.throws(() => addEvent(r, { id: "s", type: "settle", item: "c", confirmed: { amountCp: 5 } }), /changed while/);
    const { projectForm } = await import("../src/ui/forms.js"); assert.match(projectForm({ data: { kind: "treat-disease", terms: { skill: "medicine" } }, roster: [], values: { "dc.stat": "" } }), /value="" selected/);
});
