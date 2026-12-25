// Where a vehicle in PF2e's own compendium differs from its printed statistics (Archives of Nethys, checked against PF2e 8.6.1). Each entry
// gives PF2e's value and the printed one, and changes nothing once PF2e's own value is something else.
export const CORRECTIONS = {
    "Gh28gsRNLylUAG5M": { name: "Battery Tower", set: { "details.level.value": [1, 16] } },
    "oKcDnjpe0lkqUYpV": { name: "Undersurf Boat", set: { "details.level.value": [0, 5] }, weaknesses: [[["fire", 5]], []], resistances: [[], [["fire", 5]]] },
    "ID8rh8nll6nlUBNy": { name: "Flying Fortress", set: { "details.price": [0, 210000], "attributes.collisionDamage.value": ["40", "15d10"], "attributes.collisionDC.value": [1510, 40], "details.space.wide": [80, 70], "details.space.high": [70, 80] } },
    "fQakcL9tSosZbatb": { name: "War Strider", set: { "attributes.collisionDamage.value": ["", "12d10"] } },
    "nQJbV0u3FyoaSpFX": { name: "Sky Chariot, Armored", set: { "details.price": [0, 12000] } },
    "MKC2mjfMw9c9hdce": { name: "Karakoa", set: { "saves.fortitude.value": [20, 12], "details.passengers": ["40", "20"] } },
    "SP8DFP6PSu9rl09N": { name: "Smuggler's Speronara", resistances: [[["fire", 10]], []] },
    "rqfeh2SRWXriirQP": { name: "The Dark Prince", weaknesses: [[["fire", 20]], []] },
    "QVyczO3vVL5eG3ne": { name: "Hellclad Trireme", set: { "attributes.hardness": [15, 20] } },
    "V6ZuxECTGSyHAm7h": { name: "Hillcross Glider", set: { "attributes.hardness": [0, 5] } },
    "mq8bsMnrY81gUEYb": { name: "Cart", set: { "attributes.hardness": [5, 4] } },
    "infymPTeMq64Fc8d": { name: "Atakebune", set: { "details.crew": ["1 pilot, 8 rowers", "1 pilot, 80 rowers"], "details.speed": ["30 feet (rowed)", "swim 30 feet (rowed)"] } },
    "gA7J3pIerocOcamB": { name: "Geobukseon", set: { "details.speed": ["swim 30 feet (rowed)", "swim 30 feet (rowed, wind)"] } },
    "98Yo16nZr2gktfq5": { name: "Shadow Chaser", set: { "details.speed": ["wim 40 feet (magical)", "swim 40 feet (magical)"] } },
    "fUJ1RB9l9DppWdCH": { name: "Titanic Stomper", set: { "details.pilotingCheck": ["Driving Lore (DC 34) or Crafting", "Driving Lore (DC 34) or Crafting (DC 36)"] } },
    "Xze4qaZvvOZhSj8J": { name: "Medical Wagon", set: { "details.pilotingCheck": ["", "Driving Lore (DC 23) or Nature (DC 25 to DC 33, depending on the pulling creatures)"] } },
    "ySR1Ds607BSX1tCw": { name: "Adaptable Paddleboat", set: { "traits.size.value": ["lg", "med"] } },
    "8taR31L2BcpeneA9": { name: "Armored Sleigh", set: { "traits.size.value": ["grg", "huge"], "details.space.long": [50, 60] } },
    "cahFckLD9Dz2NGhb": { name: "Necro Roamer", set: { "traits.size.value": ["lg", "huge"] } },
    "Y2XrhWFdiGcVAUsz": { name: "Sky Chariot (Heavy)", set: { "traits.size.value": ["lg", "huge"] } },
    "vbJL4dPQcXfYigwv": { name: "Sky Chariot (Medium)", set: { "traits.size.value": ["lg", "huge"] } },
    "CVauIaHzbMLSprsm": { name: "Battle Dirigible", set: { "details.space.long": [50, 100], "details.space.high": [100, 50] } },
    "qvQT9zZWpzjYMY5W": { name: "Cavern Crawler", set: { "details.space.long": [50, 100], "details.space.wide": [50, 30] } },
    "WppDzCllbxaaTgaG": { name: "Ironclad", set: { "details.space.long": [50, 100], "details.space.wide": [100, 60] } }
};

/** Printed as "until broken": [rule, type, value, the Hit Points it breaks at, whether PF2e's entry has it for good]. */
export const UNTIL_BROKEN = {
    "HGqETLD5wQCsUV3B": ["Weakness", "fire", 20, 150, true],         // Augustana's Pride
    "XU3AmKvhVWfVv5id": ["Weakness", "fire", 10, 125, false],        // Baochuan
    "cmLOaqR3qebmLA1P": ["Weakness", "electricity", 10, 60, true],   // Clockwork Bumblebee
    "pFvCkk9aAtdnpfsz": ["Weakness", "fire", 15, 140, false],        // Djong
    "NQMzCeTCpcmvoCur": ["Weakness", "fire", 15, 100, true],         // Duskwood Corvette
    "MCU4ZiNNAX7GQNJb": ["Weakness", "fire", 10, 35, true],          // Firework Pogo
    "QVyczO3vVL5eG3ne": ["Weakness", "fire", 15, 100, true],         // Hellclad Trireme
    "V6ZuxECTGSyHAm7h": ["Weakness", "fire", 5, 24, true],           // Hillcross Glider
    "pvRCMweMiLob29EA": ["Weakness", "fire", 5, 40, true],           // Iceboat
    "MKC2mjfMw9c9hdce": ["Weakness", "fire", 10, 35, false],         // Karakoa
    "SP8DFP6PSu9rl09N": ["Weakness", "fire", 10, 55, false],         // Smuggler's Speronara
    "rqfeh2SRWXriirQP": ["Resistance", "fire", 20, 160, false],      // The Dark Prince
    "TU21uHskGQm6HL3H": ["Weakness", "fire", 15, 75, true]           // Yellow-Sailed Schooner
};

/** Printed with object immunities, which PF2e's entry leaves out. */
export const OBJECT_IMMUNITIES = new Set([
    "1l6w0IdCg8v8322C", "2ehRNQ4WNQJcLY8f", "7DqoMCjdsBvuLCk8", "8taR31L2BcpeneA9", "98Yo16nZr2gktfq5", "AexJwHcCnOxnbcro",
    "CVauIaHzbMLSprsm", "CYZC9IDLMHQpZmHR", "DR5RLf4wxMXAVgai", "E1tIs729Ap60Y83P", "HGqETLD5wQCsUV3B", "ID8rh8nll6nlUBNy",
    "L6CKdeFyJcZTaRvD", "MoZX4RTMYe8HelV0", "NQMzCeTCpcmvoCur", "QIpCraPUFVS1xoRz", "QVyczO3vVL5eG3ne", "RabSnwKOTHc4lcbv",
    "SP8DFP6PSu9rl09N", "TF2xLnfpfvidQxzf", "TU21uHskGQm6HL3H", "UUN41cEHd23gbS2j", "WppDzCllbxaaTgaG", "XVJwscHyRPCReUAf",
    "Xze4qaZvvOZhSj8J", "aPoXKNy56ocr92uj", "c4wyqiRjepkHipZJ", "cahFckLD9Dz2NGhb", "fQakcL9tSosZbatb", "jDCRCjYWKTzMZCuq",
    "nQJbV0u3FyoaSpFX", "oKcDnjpe0lkqUYpV", "pvRCMweMiLob29EA", "qvQT9zZWpzjYMY5W", "rqfeh2SRWXriirQP", "vdcHXQbmnEafrEZL",
    "xRg4uwAAD0VcOY0k", "yjeApi4bSYH3KqrO",
]);

const get = (object, path) => path.split(".").reduce((o, key) => o?.[key], object);
// (An entry with exceptions of its own isn't the one known to be wrong.)
const listed = (list) => JSON.stringify((list ?? []).map((i) => (i.exceptions?.length || i.doubleVs?.length ? i : [i.type, i.value])));

/** The changes a vehicle's data needs, by path under "system"; none when nothing's wrong with it. */
export function correctionsFor(id, system, items = []) {
    const entry = CORRECTIONS[id], changes = {};
    for (const [path, [was, is]] of Object.entries(entry?.set ?? {})) if (get(system, path) === was) changes[path] = is;
    for (const kind of ["weaknesses", "resistances"]) {
        if (entry?.[kind] && listed(system.attributes?.[kind]) === JSON.stringify(entry[kind][0])) changes[`attributes.${kind}`] = entry[kind][1].map(([type, value]) => ({ type, value }));
    }
    if (UNTIL_BROKEN[id]?.[4] && correctedRules(id, system, items)) changes["attributes.weaknesses"] = [];
    const immunities = system.attributes?.immunities ?? [];
    if (OBJECT_IMMUNITIES.has(id) && !immunities.some((i) => i.type === "object-immunities")) changes["attributes.immunities"] = [...immunities, { type: "object-immunities" }];
    return changes;
}

/** A weakness or resistance that ends when the vehicle breaks, as a rule on one of its abilities: { item: its id, rules }, or null when it needs none. */
export function correctedRules(id, system, items = []) {
    if (!UNTIL_BROKEN[id] || !items.length) return null;
    const [key, type, value, broken, always] = UNTIL_BROKEN[id], rulesOf = (item) => item.system?.rules ?? [];
    // (Two ships have it as a resistance.)
    const wrong = JSON.stringify([type, value, [{ gt: ["hp-percent", 49] }]]), isWrong = (r) => r.key === "Resistance" && JSON.stringify([r.type, r.value, r.predicate]) === wrong;
    if (always && listed(system.attributes?.weaknesses) !== JSON.stringify([[type, value]])) return null;
    if (items.some((item) => rulesOf(item).some((r) => ["Weakness", "Resistance"].includes(r.key) && !isWrong(r)))) return null;
    const item = items.find((entry) => rulesOf(entry).some(isWrong)) ?? items[0];
    return { item: item._id, rules: [...rulesOf(item).filter((r) => !isWrong(r)), { key, type, value, predicate: [{ not: "self:condition:broken" }, { gt: ["hp-remaining", broken] }] }] };
}

/** How a vehicle gets about, from its printed Speed: "swim", "fly", "burrow", "climb", and "land" for a plain number of feet. */
export function travels(speed) {
    const found = new Set();
    for (const part of String(speed ?? "").toLowerCase().replace(/\([^)]*\)/g, "").split(/,| or /)) {
        const ways = part.match(/\b(?:swim|fly|burrow|climb)\b/g) ?? [];
        for (const way of ways) found.add(way);
        if (/^\s*(?:speed )?\d+/.test(part) && !found.has("swim") || (!ways.length && /speed of/.test(part))) found.add("land");
    }
    return found.size ? [...found] : ["land"];
}
