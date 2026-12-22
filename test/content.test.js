import test from "node:test";
import assert from "node:assert/strict";
import { library, places } from "../src/content/index.js";
import { validateSetup, replay } from "../src/engine/scene.js";
import { publicView } from "../src/engine/project.js";
import { SYSTEMS } from "../src/engine/systems.js";
import { resolveDC } from "../src/engine/dc.js";

test("library includes long chases, infiltration events, contacts and sources in every setting", () => {
    assert.equal(places.length, 7);
    assert.equal(new Set(library.map(e => e.id)).size, library.length);
    for (const place of places) {
        const local = library.filter(e => e.places.includes(place));
        assert.ok(local.filter(e => e.kind === "obstacle" && e.systems.includes("chase")).length >= 10, place);
        for (const kind of ["complication", "opportunity", "npc", "source"]) assert.ok(local.some(e => e.kind === kind), place + kind);
    }
});

test("each entry offers distinct statistics, an easy route, GM prompts and legal DCs", () => {
    for (const e of library) {
        assert.match(e.id, /^[a-z-]+$/);
        assert.ok(e.systems.every(s => Object.hasOwn(SYSTEMS, s)));
        assert.ok(e.title && e.read && e.gm && e.fail && e.creative[0] && e.themes.length);
        assert.ok(e.places.every(p => places.includes(p)));
        if (e.kind === "npc") assert.ok(e.facts.every(f => f.falseText && f.text !== f.falseText));
        for (const choices of [e.approaches, e.discover].filter(Boolean)) {
            assert.ok(new Set(choices.map(a => a.stat)).size >= 3, e.id);
            assert.ok(choices.some(a => a.adjust === "easy"));
            for (const a of choices) {
                assert.ok(a.label && a.stat);
                for (const level of e.levels) assert.ok(Number.isInteger(resolveDC({ type: "level", adjust: a.adjust }, { level })));
            }
        }
    }
});

test("all entries fit engine nodes and public projections omit private suggestions", () => {
    for (const e of library) for (const system of e.systems) {
        const node = { ...e, need: system === "chase" ? 2 : null, approaches: e.approaches.map((a,i) => ({ ...a, id: String(i), dc: { type: "level", adjust: a.adjust } })), ...(e.discover ? { discover: e.discover.map((a,i) => ({ ...a, id: "d" + i, dc: { type: "level", adjust: a.adjust } })) } : {}) };
        const setup = { schema: 1, system, level: 7, party: ["a"], nodes: [node], chase: { kind: "clock" } };
        assert.deepEqual(validateSetup(setup), []);
        const events = [];
        if (e.kind === "complication") {
            assert.deepEqual(publicView({ setup, state: replay(setup) }).nodes, []);
            events.push({ type: "open", id: "trigger", node: e.id });
        }
        const [shown] = publicView({ setup, state: replay(setup, events) }).nodes;
        assert.equal(shown.read, e.read);
        for (const key of ["gm", "facts", "discover", "creative", "fail"]) assert.equal(Object.hasOwn(shown, key), false);
        assert.ok(shown.approaches.every(a => !Object.hasOwn(a, "dc")));
    }
});
