import test from "node:test";
import assert from "node:assert/strict";
import { boomCard, damageTypes, shotCard, siege } from "../src/ui/siege.js";
import { vehicle } from "../src/ui/vehicle.js";
import { shapes } from "../src/siege/map.js";
import { assembled, explosion, newState as cold } from "../src/siege/rules.js";
import { WEAPONS } from "../src/siege/weapons.js";
import { newState } from "../src/vehicles/rules.js";

test("every siege weapon draws in every state, with real damage types", () => {
    const crew = [{ id: "a", name: "<Yara>" }];
    for (const w of WEAPONS) for (const s of [cold(), assembled(), { ...cold(), loads: 10, aim: { x: 1, y: 1 } }, { ...cold(), jam: 1 }, { ...cold(), destroyed: true }]) for (const people of [[], crew]) for (const gm of [true, false]) {
        const html = siege({ name: w.label, gm, weapon: w, state: s, shapes: w.launch ? shapes(w.launch.area) : [], shape: 0, crew: people, atMost: 25, vehicle: 0 });
        assert.doesNotMatch(html, /undefined|NaN|null|<Yara>|Infinity/, w.id); if (!gm) assert.doesNotMatch(html, /DC \d/);
    }
    for (const w of WEAPONS) { assert.ok(!damageTypes((w.launch ?? w.ram).type).includes("untyped"), w.id); assert.match(boomCard({ name: "x", boom: explosion(w), hits: [] }), /@Damage\[\d+d\d+\[\w+\]\] @Check\[reflex\|dc:\d+\|basic\]/); }
    assert.match(shotCard({ name: "F", shot: { damage: "8d6", area: "60-foot line" }, type: "fire", dc: 23, hits: [{ name: "Orc" }], persistent: "1d6 fire" }), /@Damage\[1d6\[persistent,fire\]\]/);
});
test("the vehicle window keeps DCs and settings to the GM", () => {
    const v = { name: "Barge", state: { ...newState(), aboard: ["a"], pilot: "a" }, pending: null, broken: false, speeds: [{ type: "land", feet: 40 }], speed: 40, pilot: "a", aboard: [{ id: "a", name: "Yara" }], checks: [{ stat: "nature", label: "Nature", dc: 24 }], front: "up", terrain: "normal", adjust: "standard", penalty: 0, drives: true };
    assert.doesNotMatch(vehicle({ ...v, gm: false, drives: false }), /data-do="(drive|stop|endTurn|round)"/); assert.match(vehicle({ ...v, gm: false, drives: false }), /data-do="control"/);
    assert.match(vehicle({ ...v, gm: true }), /DC 24/); const mine = vehicle({ ...v, gm: false }); assert.doesNotMatch(mine, /24|Settings/); assert.match(mine, /data-kind="runOver"/);
    assert.match(vehicle({ ...v, gm: false, pending: { feet: 40, must: true, gmOnly: true, why: "Lost" } }), /Waiting for the GM/); assert.match(vehicle({ ...v, gm: true, pending: { feet: 20, ram: "o", ramName: "Ogre" } }), /data-do="ramOn"/);
});
