// Reads a PF2e ritual's own text: who rolls what, how long it takes, what it costs and what each result does. Anything unclear is left to the GM with a note.
import { DEGREES } from "../engine/degree.js";

export const TRADITION_SKILLS = { arcana: "arcane", nature: "primal", occultism: "occult", religion: "divine" };
const SKILLS = ["acrobatics", "arcana", "athletics", "crafting", "deception", "diplomacy", "intimidation", "medicine", "nature", "occultism", "performance", "religion", "society", "stealth", "survival", "thievery", "perception", "fortitude", "reflex", "will"];
const RANKS = ["trained", "expert", "master", "legendary", "mythic"];
const plain = (t) => String(t ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[’]/g, "'").replace(/\s+/g, " ").trim();

// Splits on a separator that isn't inside brackets.
function split(text, at) {
    const parts = []; let depth = 0, held = "";
    for (const c of text) { if (c === "(") depth++; if (c === ")") depth--; if (c === at && !depth) { parts.push(held); held = ""; } else held += c; }
    return [...parts, held].map((p) => p.trim()).filter(Boolean);
}
// Every statistic a phrase names, in order, each with the proficiency it asks for.
function choices(phrase) {
    const found = [];
    for (const part of split(phrase, ",").flatMap((p) => p.split(/\bor\b(?![^(]*\))|\band\b(?![^(]*\))/))) {
        const note = /\(([^)]*)\)/.exec(part)?.[1].toLowerCase() ?? "", name = part.replace(/\([^)]*\)/g, " ").replace(/\bDC \d+\b/g, " ").replace(/ matching .*/i, " ").replace(/\s+/g, " ").trim();
        const rank = RANKS.find((r) => note.includes(r)) ?? null, slug = SKILLS.find((s) => name.toLowerCase() === s);
        const lore = /^(.+?) Lore$/.exec(name)?.[1];
        if (slug) found.push({ stat: slug, rank }); else if (lore) found.push({ stat: `lore:${lore.toLowerCase()}`, rank }); else if (rank && found.length) found.at(-1).rank ??= rank;
    }
    // "Occultism or Religion (expert)" asks for expert in either.
    let last = null; for (const c of [...found].reverse()) { if (c.rank) last = c.rank; else c.rank = last; }
    return found;
}
const dcOf = (phrase) => { const all = [...phrase.matchAll(/\bDC (\d+)\b/g)].map((m) => Number(m[1])); return all.length === 1 ? all[0] : null; };

export function readPrimary(text) {
    const said = plain(text);
    return { text: said, options: choices(said), dc: dcOf(said), secret: /secret trait/i.test(said) };
}
// The separate secondary checks. Each has the statistics its caster can choose from.
export function readSecondary(text, casters = null) {
    const said = plain(text);
    if (!said) return [];
    const relation = /\((?=[^)]*primary check)([^)]*)\)/i.exec(said)?.[1] ?? "", other = /n't|not|cannot/i.test(relation);
    // "Arcana or Nature (whichever is used ...) and Warfare Lore" is two checks.
    const groups = split(said.replace(/\)\s+and\s+/g, "); "), ";").flatMap((piece) => {
        const parts = split(piece, ",");
        // "A, B, or C" is one check. "A, B, C" is three.
        const list = parts.slice(1).some((p) => /^or\b/i.test(p)) || (casters === 1 && parts.length > 1 && / or /.test(piece));
        return list ? [piece] : parts.map((p) => p.replace(/^and\b/i, "").trim());
    });
    return groups.map((g) => ({ text: g, options: choices(g), dc: dcOf(g), uses: /primary check/i.test(g) ? (other ? "other" : "same") : null }));
}

export function readTime(text) {
    const m = /^(\d+) (minute|hour|day|week)s?$/i.exec(plain(text));
    if (!m) return null;
    const unit = m[2].toLowerCase(), n = Number(m[1]);
    return unit === "week" ? { amount: n * 7, unit: "days" } : { amount: n, unit: `${unit}s` };
}

const FACTORS = [
    [/^(?:the )?(?:spell|ritual)(?:'s)? (?:rank|level)$|^(?:the )?rank of (?:the|this) (?:ritual|spell)$/, "rank"],
    [/^(?:your|the primary caster's) level$/, "caster"],
    [/^(?:the )?(?:target|settlement|node|highest target|highest-level target)(?:'s)? level$|^the level of the highest-level target$/, "target"]
];
// What the listed components are worth, in copper. cp is null when the text needs the GM's number.
export function readCost(text, { rank, casterLevel = null, targetLevel = null, helpers = 0, table = [] } = {}) {
    const said = plain(text);
    if (!said) return { text: "", cp: 0, note: null };
    const ask = (note) => ({ text: said, cp: null, note });
    if (/Creature Creation Rituals/i.test(said)) {
        const row = targetLevel == null ? null : table.find((r) => r.levels.includes(targetLevel));
        if (!row || /\d+\/\d+/.test(said)) return ask("The cost is on the Creature Creation Rituals table, by the creature's level.");
        return { text: said, cp: row.gp * 100, note: row.rank > rank ? `A creature of level ${targetLevel} needs this ritual at rank ${row.rank}.` : null };
    }
    const low = said.toLowerCase().replace(/ x /g, " × ").replace(/ \(minimum[^)]*\)/g, ""), prices = [...low.matchAll(/([\d,]+(?:\.\d+)?) gp/g)];
    const least = Number(/\(minimum ([\d,.]+) gp\)/i.exec(said)?.[1].replaceAll(",", "") ?? 0);
    if (prices.length !== 1) return ask(prices.length ? "The cost has several parts. Enter what they come to." : null);
    let gp = Number(prices[0][1].replaceAll(",", "")); const names = [];
    for (const m of low.matchAll(/(?:^|(?:worth|value of) (?:at least )?)?([^×,]*?) × /g)) if (!/gp/.test(m[1])) names.push(m[1].replace(/^.*\b(?:worth|value of)\b(?: at least)? /, ""));
    for (const m of low.matchAll(/ × ([^×,;]+?)(?= ×|,|;|$)/g)) if (!/\bgp\b/.test(m[1])) names.push(m[1]);
    if (/ per (?:spell|ritual) rank/.test(low)) names.push("spell rank");
    const each = /(?:for each|per) secondary caster/.test(low), needed = names.map((n) => FACTORS.find(([p]) => p.test(n.trim()))?.[1] ?? "unknown");
    if (needed.includes("unknown") || /for (?:each|every)(?! secondary)|each worth|from each/.test(low)) return ask("Work out this cost by hand.");
    const value = { rank, caster: casterLevel, target: targetLevel == null ? null : Math.max(1, targetLevel) };
    if (needed.some((n) => value[n] == null)) return ask("The cost goes by the target's level.");
    for (const n of new Set(needed)) gp *= value[n];
    if (each && !helpers) return ask("The cost is for each secondary caster.");
    if (each) gp *= helpers;
    return { text: said, cp: Math.round(Math.max(gp, least) * 100), note: null };
}

// PF2e prints the Creature Creation Rituals table in the rituals that use it.
export function readTable(html) {
    const rows = [];
    for (const [, row] of String(html ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/gi)) {
        const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => plain(m[1])), levels = (cells[0]?.match(/[-–−]?\d+/g) ?? []).map((n) => Number(n.replace(/[–−]/, "-")));
        const rank = Number(/^\d+/.exec(cells[1] ?? "")?.[0]), gp = Number(/^([\d,]+) gp$/.exec(cells[2] ?? "")?.[1].replaceAll(",", ""));
        if (cells.length === 3 && levels.length && rank && gp) rows.push({ levels, rank, gp });
    }
    return rows;
}

const LABELS = { criticalSuccess: "Critical Success", success: "Success", failure: "Failure", criticalFailure: "Critical Failure" };
// PF2e's text for one result. "As success, but ..." brings the result it builds on.
export function outcomeHTML(description, degree) {
    const text = String(description ?? "").replace(/<section[^>]*\bsecret\b[^>]*>[\s\S]*?<\/section>/gi, ""), marks = [];
    for (const d of DEGREES) { const m = new RegExp(`<p>\\s*<strong>\\s*${LABELS[d]}\\s*</strong>`, "i").exec(text); if (m) marks.push({ d, at: m.index }); }
    marks.sort((a, b) => a.at - b.at);
    const part = (d) => {
        const i = marks.findIndex((m) => m.d === d); if (i < 0) return null;
        const chunk = text.slice(marks[i].at, marks[i + 1]?.at ?? text.length), end = chunk.search(/<hr|<h[1-6]|<table|<p>\s*<strong>\s*Heightened/i);
        return (end < 0 ? chunk : chunk.slice(0, end)).trim();
    };
    const used = [], out = [];
    for (let d = degree; d && !used.includes(d);) {
        const own = part(d); if (!own) break;
        used.push(d); out.push(own);
        const as = /^\s*(?:Critical Success|Success|Failure|Critical Failure)\s*[.:]?\s*As (?:a |for a )?(critical success|success|critical failure|failure)\b/i.exec(plain(own))?.[1].toLowerCase();
        d = as ? DEGREES.find((x) => LABELS[x].toLowerCase() === as) : null;
    }
    return out.join("") || null;
}

// source: a PF2e spell's data. table: the creation table, when this ritual refers to one it doesn't print.
export function readRitual(source, { table = [] } = {}) {
    const s = source?.system;
    if (!s?.ritual?.primary) throw new RangeError("That spell isn't a ritual.");
    const casters = Number.isInteger(s.ritual.secondary?.casters) ? s.ritual.secondary.casters : null, own = readTable(s.description?.value);
    return {
        uuid: source.uuid ?? null, name: String(source.name ?? "Ritual"), rank: s.level?.value ?? 1, casters,
        primary: readPrimary(s.ritual.primary.check), secondary: readSecondary(s.ritual.secondary?.checks, casters), secondaryText: plain(s.ritual.secondary?.checks),
        time: readTime(s.time?.value), timeText: plain(s.time?.value), costText: plain(s.cost?.value), targetText: plain(s.target?.value), table: own.length ? own : table
    };
}

const need = (rank) => RANKS.indexOf(rank) + 1;
// A setup the GM can use as it is or change. notes: what to look at first.
export function draftSetup(ritual, { rank = ritual.rank, casterLevel = null, targetLevel = null, stat = null, actor = null, rankOf = null } = {}) {
    const notes = [], level = Math.min(25, rank * 2), options = ritual.primary.options;
    const chosen = options.find((o) => o.stat === stat) ?? options.find((o) => rankOf && rankOf(o.stat) >= Math.min(4, need(o.rank))) ?? options[0] ?? null;
    if (!chosen) notes.push(`Choose the primary check. The ritual says: ${ritual.primary.text || "nothing"}.`);
    if (/\bDC \d+.*\bDC \d+/.test(ritual.primary.text)) notes.push(`The ritual gives more than one DC: ${ritual.primary.text}.`);
    if (casterLevel != null && rank > Math.ceil(casterLevel / 2)) notes.push(`A level ${casterLevel} character can lead a ritual of rank ${Math.ceil(casterLevel / 2)} at most.`);
    if (rank < ritual.rank) throw new RangeError(`This ritual is rank ${ritual.rank}. It can't be cast at a lower one.`);
    if (chosen?.rank && chosen.rank !== "mythic" && rankOf && rankOf(chosen.stat) < Math.min(4, need(chosen.rank))) notes.push(`Leading this ritual takes ${chosen.rank} proficiency in the primary check's skill.`);
    const dc = (fixed, adjust) => (fixed ? { type: "fixed", value: fixed } : { type: "level", level, adjust });
    const checks = ritual.secondary.map((g, i) => {
        let stats = [...new Set(g.options.map((o) => o.stat))];
        if (g.uses === "same" && chosen) stats = stats.filter((x) => !options.some((o) => o.stat === x) || x === chosen.stat);
        if (g.uses === "other" && chosen && stats.length > 1) stats = stats.filter((x) => x !== chosen.stat);
        if (!stats.length && g.uses && chosen) stats = g.uses === "same" ? [chosen.stat] : options.map((o) => o.stat).filter((x) => x !== chosen.stat);
        if (!stats.length) notes.push(`Choose a statistic for this secondary check: ${g.text}.`);
        return { id: `c${i + 1}`, actor: null, stats, dc: dc(g.dc, "standard") };
    });
    if (ritual.casters == null) notes.push("The ritual doesn't give a plain number of secondary casters. Check its text.");
    for (const g of ritual.secondary) if (/\bDC \d+.*\bDC \d+/.test(g.text)) notes.push(`A secondary check gives more than one DC: ${g.text}.`);
    if (ritual.casters > 0 && !checks.length) notes.push("The ritual lists secondary casters but no secondary checks.");
    if (checks.length > 1 && ritual.casters != null && checks.length !== ritual.casters) notes.push(`Check the secondary checks. The ritual says: ${ritual.secondaryText}.`);
    const cost = readCost(ritual.costText, { rank, casterLevel, targetLevel, helpers: ritual.casters ?? 0, table: ritual.table });
    if (cost.note) notes.push(cost.note);
    if (!ritual.time) notes.push(`Enter the casting time. The ritual says: ${ritual.timeText || "nothing"}.`);
    return {
        notes,
        setup: {
            uuid: ritual.uuid, name: ritual.name, baseRank: ritual.rank, rank, needed: ritual.casters ?? checks.length,
            primary: { actor, stat: chosen?.stat ?? null, needs: chosen?.rank ?? null, dc: dc(ritual.primary.dc, "very-hard") }, checks, helpers: [],
            target: { name: "", level: targetLevel }, time: ritual.time ?? { amount: 1, unit: "days" }, cost: { text: cost.text, cp: cost.cp },
            secret: ritual.primary.secret, show: { dcs: false, target: true }, read: "", gm: ""
        }
    };
}
