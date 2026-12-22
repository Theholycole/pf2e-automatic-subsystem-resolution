import test from "node:test";
import assert from "node:assert/strict";
import { fromLibrary, generate, reroll } from "../src/builder/index.js";
import { places, library } from "../src/content/index.js";
import { stateOf, newRecord, run, waiting } from "../src/engine/commands.js";
import { approachDC, validateSetup } from "../src/engine/scene.js";
import { SYSTEMS } from "../src/engine/systems.js";

const rng = () => .42;
const party = ["a","b","c","d"];
const build = (system, options) => generate({ system, level: 7, party, ...options }, library, rng).setup;
test("every system and setting builds and replaces any one challenge without repeat", () => {
    for (const system of Object.keys(SYSTEMS)) for (const place of places) for (const length of ["short","medium","long"]) {
        const setup = build(system, { place, length });
        assert.deepEqual(validateSetup(setup), []);
        assert.equal(stateOf(newRecord(setup,"x")).status,"running");
        assert.ok(setup.nodes.some(n => n.entryId.startsWith(place + "-")));
        const original = structuredClone(setup);
        for (const [i,n] of setup.nodes.entries()) {
            const next = reroll(setup,n.id,{},library,rng);
            assert.notEqual(next.nodes[i].id,n.id);
            assert.notEqual(next.nodes[i].entryId,n.entryId);
            assert.equal(new Set(next.nodes.map(x => x.entryId)).size,next.nodes.length);
            assert.deepEqual(next.nodes.filter((_,j) => i !== j), setup.nodes.filter((_,j) => i !== j));
        }
        assert.deepEqual(original, setup);
    }
});

test("a real influence roll crosses a named threshold and the opening fact follows the easy skill", () => {
    const setup = build("influence");
    const record = newRecord(setup,"x");
    for (const n of setup.nodes) {
        const easy = n.approaches.find(w => w.dc.adjust === "easy");
        assert.ok(n.facts[0].text.includes(easy.stat));
        assert.equal(approachDC(setup,stateOf(record),n,easy),21);
        assert.equal(new Set([...n.approaches,...n.discover].map(w=>w.id)).size,6);
        assert.ok(n.thresholds.length && n.facts.every(f=>f.id));
    }
    const after = run(record,"attempt",{id:"one",actor:"a",node:setup.nodes[0].id,degree:"criticalSuccess"},{gm:true});
    assert.equal(waiting(after).crossed[0].threshold,setup.nodes[0].thresholds[0].id);
});

test("chase starts on the first playable obstacle and the clock grants a round per obstacle", () => {
    for (const chaseKind of ["clock","flee","pursue","race"]) {
        const setup = build("chase",{chaseKind});
        const state = stateOf(newRecord(setup,"s"));
        assert.equal(state.chase.party,0);
        assert.deepEqual(setup.nodes.map(n=>n.need),[2,3,2,3,2,3,2,3]);
        if (chaseKind === "clock") assert.equal(setup.rounds,8);
    }
});

test("infiltration reserves and research capacity scale with a party", () => {
    const setup = build("infiltration");
    const comp = setup.nodes.find(n=>n.kind === "complication");
    assert.ok(comp.facts[0].id);
    assert.equal(stateOf(newRecord(setup,"s")).nodes[comp.id].open,false);
    assert.deepEqual(setup.awareness.tiers.map(t=>t.at),[5,10,15,20]);
    for (const partySize of [1,2,4,6]) {
        const {setup:s} = generate({system:"research", partySize});
        assert.ok(s.thresholds.at(-1).at <= s.nodes.reduce((a,n)=>a+n.max,0));
        assert.ok(s.thresholds.at(-1).at <= s.rounds * partySize);
    }
});

test("fixed RNG reproduces, refuses invalid drafts, and never replaces a live record", () => {
    const s = build("chase");
    assert.deepEqual(s,build("chase"));
    assert.throws(()=>reroll(s,"n1",{record:{live:true}}));
    assert.throws(()=>reroll(s,"n1",{events:[{}]}));
    assert.throws(()=>build("chase",{count:12}));
    assert.throws(()=>build("research",{level:0}));
    assert.throws(()=>build("custom",{party:["a","a"]}));
});

test("a library entry joins a scene the way a generated one does", () => {
    const { setup } = generate({ system: "influence", party: ["a","b","c","d"], length: "short", difficulty: "hard", place: "court" });
    const entry = library.find(e => e.kind === "npc" && e.places.includes("court") && !setup.nodes.some(n => n.entryId === e.id));
    const node = fromLibrary(entry, setup);
    assert.equal(node.thresholds.length, 2); assert.equal(node.approaches[0].dc.modifier, 2); assert.ok(!setup.nodes.some(n => n.id === node.id));
    assert.deepEqual(validateSetup({ ...setup, nodes: [...setup.nodes, node] }), []);
});
