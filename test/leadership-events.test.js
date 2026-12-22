import test from "node:test";
import assert from "node:assert/strict";
import { events } from "../src/content/leadership.js";
import { events as journey, activities } from "../src/content/exploration.js";
import { library } from "../src/content/index.js";
import { DEGREES } from "../src/engine/degree.js";
import { resolveDC } from "../src/engine/dc.js";
import { ORGANIZATION } from "../src/campaign/leadership.js";

test("leadership prompts fit the journey contract and have distinct, stable ids", () => {
    const ids = new Set([...library,...journey,...activities].map(x => x.id));
    for (const e of events) {
        assert.deepEqual(Object.keys(e).sort(), Object.keys(journey[0]).sort());
        assert.match(e.id, /^[a-z0-9-]+$/);
        assert.ok(!ids.has(e.id), e.id);
        ids.add(e.id);
        assert.ok(e.title.trim() && e.read.trim() && e.gm.trim());
        assert.ok(!e.read.includes(e.gm));
        assert.deepEqual(e.terrains, []);
        assert.deepEqual(Object.keys(e.outcomes).sort(), [...DEGREES].sort());
        assert.ok(DEGREES.every(d => e.outcomes[d].trim()));
        assert.ok(new Set(e.approaches.map(a => a.stat)).size >= 3);
        for (const a of e.approaches) {
            assert.deepEqual(Object.keys(a).sort(), ["adjust","label","stat"]);
            assert.ok(a.label.trim());
            for (const level of [1,20]) assert.ok(Number.isInteger(resolveDC({type:"level",adjust:a.adjust},{level})));
        }
    }
    assert.deepEqual(JSON.parse(JSON.stringify(events)), events);
});

test("every organization level offers a general and a stage-specific event of each kind", () => {
    for (const {level} of ORGANIZATION) for (const kind of ["opportunity","trouble","windfall"]) {
        const eligible = events.filter(e => e.kind === kind && e.levels[0] <= level && level <= e.levels[1]);
        assert.ok(eligible.some(e => e.levels[0] === 1 && e.levels[1] === 20), kind);
        assert.ok(eligible.some(e => e.levels[0] > 1 || e.levels[1] < 20), kind + level);
    }
});
