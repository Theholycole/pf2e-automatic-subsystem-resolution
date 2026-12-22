// Order is a GM suggestion. The builder preserves the named adjustments when shuffling.
export const places = ["urban", "wilderness", "underground", "dungeon", "sea", "court", "haunted"];

export function approaches(choices) {
    return choices.map(([stat, label], i) => ({ stat, label, adjust: ["easy", "standard", "hard"][i] ?? "standard" }));
}

export function entry(kind, location, id, title, themes, read, choices, creative, fail, gm) {
    const systems = {
        obstacle: ["chase", "infiltration", "custom"], opportunity: ["infiltration"],
        complication: ["infiltration"], npc: ["influence"], source: ["research"]
    };
    return {
        id: location + "-" + id, kind, title, read, gm, systems: systems[kind],
        places: location === "any" ? [...places] : [location], themes: themes.split(" "),
        levels: [1, 20], approaches: approaches(choices), creative: [creative], fail
    };
}
