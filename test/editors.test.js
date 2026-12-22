import test from "node:test";
import assert from "node:assert/strict";
import { addTo, checkForm, keepNew, nodeEditor, readCheck, readNode, readSetup, removeFrom, setupEditor } from "../src/ui/editors.js";
import { validateSetup } from "../src/engine/scene.js";
import { awarenessTiers } from "../src/engine/systems.js";

const un = (t) => t.replace(/&(amp|lt|gt|quot|#39);/g, (_, c) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[c]);
// What a browser would read back from a form nobody touched.
function fieldsOf(html) {
    const f = {};
    for (const [, tag] of html.matchAll(/<input ([^>]*)>/g)) { const name = un(tag.match(/name="([^"]*)"/)[1]); f[name] = tag.includes('type="checkbox"') ? / checked/.test(tag) : un(tag.match(/value="([^"]*)"/)[1]); }
    for (const [, name, text] of html.matchAll(/<textarea name="([^"]*)"[^>]*>([^<]*)</g)) f[un(name)] = un(text);
    for (const [, name, body] of html.matchAll(/<select name="([^"]*)">(.*?)<\/select>/g)) f[un(name)] = un((body.match(/value="([^"]*)" selected/) ?? body.match(/value="([^"]*)"/))[1]);
    return f;
}
const node = { id: "n1", entryId: "x", kind: "npc", title: `A "b" <i>`, read: "R", gm: "G", mode: "group", need: 3, hidden: false, locked: false, optional: false, approaches: [{ id: "a0", stat: "lore:sailing", label: "It's", dc: { type: "level", adjust: "easy", modifier: 2 }, hidden: true }, { id: "a1", stat: "will", label: "", dc: { type: "fixed", value: 17 }, hidden: false }], discover: [{ id: "d0", stat: "perception", label: "Look", dc: { type: "simple", rank: "expert", adjust: "hard" }, hidden: false }], thresholds: [{ id: "t", at: 2, title: "T", text: "X", gm: "" }], facts: [{ id: "f0", category: "bias", text: "A", falseText: "B" }] };

test("saving a challenge without touching it changes nothing", () => {
    const html = nodeEditor({ node, system: "influence" }); assert.doesNotMatch(html, /<i>/);
    assert.deepEqual(readNode(fieldsOf(html), node), node);
});
test("saving the scene's rules without touching them changes nothing", () => {
    const roster = [{ id: "a", name: "Ann" }, { id: "b", name: "Bo" }];
    const base = { schema: 1, title: "T", level: 3, party: ["a"], rounds: null, roundLength: "1 minute", start: 0, read: "", gm: "", propose: true, show: { dcs: true, progress: false, round: true, rounds: false }, thresholds: [], nodes: [] };
    for (const extra of [{ system: "infiltration", show: { ...base.show, awareness: false }, awareness: { start: 1, perRound: 1, tiers: awarenessTiers(10).map((t) => ({ complication: false, fails: false, ...t })) }, edge: [{ id: "e", title: "Map", dud: true }] },
        ...[["flee", -1], ["pursue", 1], ["race", 0], ["clock", null]].map(([kind, pursuers]) => ({ system: "chase", show: { ...base.show, pursuers: true }, chase: { kind, pace: 1, escapeLead: 3, party: 0, pursuers } }))]) {
        const setup = { ...base, ...extra }; assert.deepEqual(readSetup(fieldsOf(setupEditor({ setup, roster })), setup), setup);
    }
});
test("rows are added with a new id and removed by place", () => {
    let n = removeFrom(node, "approaches", "0"); n = addTo(n, "approaches"); assert.deepEqual(n.approaches.map((w) => w.id), ["a1", "a2"].slice(0, 1).concat(n.approaches[1].id));
    assert.notEqual(n.approaches[1].id, "a1"); assert.equal(addTo({ thresholds: [{ id: "t0", at: 4 }] }, "thresholds").thresholds[1].at, 5);
    assert.deepEqual(validateSetup({ schema: 1, system: "influence", level: 1, party: [], nodes: [n] }), []);
});
test("the group check form says what's missing", () => {
    const f = fieldsOf(checkForm({ people: [{ id: "a", name: "Ann", on: true }, { id: "b", name: "Bo", on: false }], level: 4 }));
    assert.deepEqual(readCheck(f).spec.actors, [{ id: "a", side: "a" }]); assert.deepEqual(readCheck(f).errors, []);
    assert.deepEqual(readCheck({ ...f, mode: "opposed" }).errors, ["Put someone on each side."]);
    assert.deepEqual(readCheck({ ...f, mode: "lead", "way.0.stat": "lore", "way.0.type": "fixed" }).errors.length, 3);
});
test("an unnamed Lore stays a Lore, and the successes needed fit the group", () => {
    const people = [{ id: "a", name: "A", on: true }, { id: "b", name: "B", on: true }];
    const f = { ...fieldsOf(checkForm({ people, level: 4 })), "way.0.stat": "lore", mode: "majority", needed: "3" };
    assert.deepEqual(readCheck(f).errors, ["Name the Lore.", "Successes needed must be from 1 to 2."]);
    assert.equal(fieldsOf(checkForm({ people, level: 4, values: f }))["way.0.stat"], "lore");
    const n = readNode({ ...fieldsOf(nodeEditor({ node, system: "influence" })), "discover.0.stat": "lore" }, node);
    assert.equal(validateSetup({ schema: 1, system: "influence", level: 1, party: [], nodes: [n] })[0].text, "Name the Lore");
});
test("an idea accepted while the challenge's editor was open survives the save", () => {
    const idea = { id: "idea-p", stat: "arcana", label: "", dc: { type: "level" }, for: "a" }, live = { ...node, approaches: [...node.approaches, idea] };
    const edited = removeFrom({ ...node, title: "New" }, "approaches", 0), saved = keepNew(node, edited, live);
    assert.equal(saved.title, "New"); assert.deepEqual(saved.approaches.map((w) => w.id), ["a1", "idea-p"]);
});
