// Reads a vehicle's piloting checks and Speeds, which PF2e keeps as text ("Driving Lore (DC 16) or Nature (DC 18 to DC 26, ...)").
import { levelDC } from "../engine/dc.js";

const SKILLS = ["acrobatics", "arcana", "athletics", "crafting", "deception", "diplomacy", "intimidation", "medicine", "nature", "occultism", "performance", "religion", "society", "stealth", "survival", "thievery", "perception"];
const TYPOS = { initimidation: "intimidation" };

// [{ stat, dc, max }]: max is the top of a range the GM picks from. A skill with no DC gets the vehicle's level DC.
export function readPiloting(text, level = 0) {
    const out = [], seen = new Set();
    for (const m of String(text ?? "").split(";")[0].matchAll(/(?:^|[,(]|\bor\b)\s*([A-Za-z][A-Za-z' ]*?)\s*(?:\(\s*DC\s*(\d+)(?:\s*to\s*(?:DC\s*)?(\d+))?|(?=,|$|\bor\b))/gi)) {
        const name = m[1].replace(/^or\s+/i, "").trim().toLowerCase(), slug = TYPOS[name] ?? name;
        const stat = SKILLS.includes(slug) ? slug : /\slore$/.test(slug) ? `lore:${slug.replace(/\s+lore$/, "")}` : null;
        if (!stat || seen.has(stat)) continue;
        seen.add(stat); out.push({ stat, dc: m[2] ? Number(m[2]) : levelDC(Math.max(-1, level)), max: m[3] ? Number(m[3]) : null });
    }
    // "Religion (DC 38); the ship's propulsion ..." keeps only what's before the note. Nothing readable: Driving Lore at the level's DC.
    return out.length ? out : [{ stat: "lore:driving", dc: levelDC(Math.max(-1, level)), max: null }];
}
const TYPES = { fly: "fly", swim: "swim", wim: "swim", climb: "climb", burrow: "burrow", hover: "fly", speed: "land" };
// { speeds: [{ type, feet }], borrowed: "pulling" | "pilot" | null, propulsion: [..] }. borrowed: its Speed is whatever moves it.
export function readSpeed(text) {
    const s = String(text ?? "").toLowerCase(), speeds = [];
    let end = 0;
    for (const m of s.matchAll(/(?:\b(fly|swim|wim|climb|burrow|hover|speed)\s+)?(\d+)(?=\s*(?:feet|ft|\(|$|\s(?:fly|swim|climb|burrow)))/g)) {
        // "swim 30 feet or 50 feet using spinnakers": a Speed after "or" is the same type unless it names its own.
        const type = TYPES[m[1]] ?? (speeds.length && /^\s*(?:feet|ft)?\s*or\s*$/.test(s.slice(end, m.index)) ? speeds.at(-1).type : "land"), feet = Number(m[2]);
        end = m.index + m[0].length;
        if (!speeds.some((x) => x.type === type && x.feet === feet)) speeds.push({ type, feet });
    }
    const borrowed = /speed of the (?:slowest )?pulling/.test(s) ? "pulling" : /speed of the pilot/.test(s) ? "pilot" : null;
    return { speeds, borrowed, borrowedType: borrowed && /fly speed/.test(s) ? "fly" : "land", propulsion: ["alchemical", "clockwork", "electrical", "magical", "pulled", "pushed", "rowed", "wind"].filter((p) => new RegExp(`\\b${p}\\b`).test(s)) };
}
export const damageFormula = (text) => (String(text ?? "").match(/\d+d\d+(?:\s*[+-]\s*\d+(?!d))?/g) ?? []).map((f) => f.replace(/\s/g, ""));
