import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { CORRECTIONS, correctedRules, correctionsFor, travels } from "../src/vehicles/corrections.js";

const idOf = (name) => Object.keys(CORRECTIONS).find((id) => CORRECTIONS[id].name === name);

test("a wrong value is corrected, a value PF2e has since changed is left alone", () => {
    const id = idOf("Battery Tower"), system = (level) => ({ details: { level: { value: level } }, attributes: { immunities: [{ type: "object-immunities" }] } });
    assert.deepEqual(correctionsFor(id, system(1)), { "details.level.value": 16 });
    assert.deepEqual(correctionsFor(id, system(17)), {});
    assert.deepEqual(correctionsFor("someoneElsesActr", system(1)), {});
});
test("weaknesses, resistances and immunities", () => {
    const id = idOf("Smuggler's Speronara"), changes = correctionsFor(id, { attributes: { resistances: [{ type: "fire", value: 10 }], immunities: [{ type: "precision" }] } });
    assert.deepEqual(changes, { "attributes.weaknesses": [{ type: "fire", value: 10 }], "attributes.resistances": [], "attributes.immunities": [{ type: "precision" }, { type: "object-immunities" }] });
});
test("a fire weakness written as a resistance", () => {
    const item = (key) => ({ name: "Weakness 10 fire until broken", system: { rules: [{ key, type: "fire", value: 10 }] } });
    assert.deepEqual(correctedRules(idOf("Karakoa"), item("Resistance")), [{ key: "Weakness", type: "fire", value: 10 }]);
    assert.equal(correctedRules(idOf("Karakoa"), item("Weakness")), null);
    assert.equal(correctedRules(idOf("Cart"), item("Resistance")), null);
});
test("how a vehicle travels", () => {
    const ways = { "swim 30 feet (rowed, wind)": ["swim"], "20 feet, burrow 10 feet (clockwork)": ["land", "burrow"], "50 feet on ice (wind), swim 30 feet (wind)": ["land", "swim"], "40 fly 120 feet (clockwork, magical, wind)": ["fly", "land"],
        "the fly Speed of the slowest pulling creature (pulled by 6 Large creatures)": ["fly"], "the Speed of the slowest pulling creature (pulled by 1 Large creature)": ["land"], "swim 30 feet or 60 feet using hydrofoil (wind)": ["swim"],
        "swim 40 feet or 20 feet in heavy ice (magical)": ["swim"], "Speed 35 feet (clockwork)": ["land"], "hover 20 feet (magical)": ["land"], "Jump Jet (Alchemical)": ["land"], "15 feet, climb 15 feet (magical)": ["land", "climb"] };
    for (const [speed, expected] of Object.entries(ways)) assert.deepEqual(travels(speed).sort(), [...expected].sort(), speed);
});
test("the compendium's vehicles: ids, their items and a link to the printed entry", () => {
    const root = new URL("../packs/_source/vehicles/", import.meta.url), files = fs.readdirSync(root);
    assert.equal(files.length, 1);
    for (const file of files) {
        const actor = JSON.parse(fs.readFileSync(new URL(file, root), "utf8"));
        assert.match(actor._id, /^[A-Za-z0-9]{16}$/);
        assert.match(actor.system.details.description, /https:\/\/2e\.aonprd\.com\/Vehicles\.aspx\?ID=\d+/);
        for (const item of actor.items) assert.equal(item._key, `!actors.items!${actor._id}.${item._id}`);
        assert.equal(new Set(actor.items.map((i) => i._id)).size, actor.items.length);
    }
});
