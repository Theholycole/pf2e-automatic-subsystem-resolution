// Casting a ritual (Player Core p. 389), rebuilt from its events. The dice, the coins and what the ritual does stay with PF2e and the GM.
import { readLog } from "../engine/log.js";
import { DEGREES, isDegree } from "../engine/degree.js";
import { resolveDC } from "../engine/dc.js";

const refuse = (why) => { throw new RangeError(why); };
const whole = (n, min) => Number.isInteger(n) && n >= min;
const UNITS = ["minutes", "hours", "days"];
export const count = (n, unit) => `${n} ${n === 1 ? unit.slice(0, -1) : unit}`;
// A Lore needs its subject.
const isStat = (s) => typeof s === "string" && !!s.replace(/^lore:/, "").trim();

function validate(s) {
    if (!String(s?.name ?? "").trim()) refuse("Choose a ritual.");
    if (!whole(s.baseRank, 1) || s.baseRank > 10) refuse("The ritual's own rank runs from 1 to 10.");
    if (!whole(s.rank, s.baseRank) || s.rank > 10) refuse(`Choose a rank from ${s.baseRank} to 10.`);
    if (!s.primary?.actor) refuse("Choose who leads the ritual.");
    if (!isStat(s.primary.stat)) refuse("Choose the primary check.");
    if (!Array.isArray(s.checks) || new Set(s.checks.map((c) => c.id)).size !== s.checks.length || s.checks.some((c) => typeof c.id !== "string" || !c.id)) refuse("Each secondary check needs its own id.");
    for (const c of s.checks) if (!c.stats?.length || !c.stats.every(isStat)) refuse("Each secondary check needs a statistic.");
    const people = [s.primary.actor, ...s.checks.map((c) => c.actor).filter(Boolean), ...(s.helpers ?? [])];
    if (new Set(people).size !== people.length) refuse("Each caster has one part in the ritual: leading it, one secondary check, or helping.");
    for (const dc of [s.primary.dc, ...s.checks.map((c) => c.dc)]) try { if (!Number.isFinite(resolveDC(dc))) refuse(""); } catch { refuse("Each check needs a DC."); }
    if (!UNITS.includes(s.time?.unit) || !whole(s.time.amount, 1)) refuse("Enter how long the casting takes.");
    if (s.cost?.cp != null && !whole(s.cost.cp, 0)) refuse("Enter the cost as an amount in gp, or leave it blank.");
    if (!whole(s.needed, 0)) refuse("Enter how many secondary casters the ritual needs.");
    if (s.target?.level != null && !Number.isInteger(s.target.level)) refuse("Enter the target's level as a whole number, or leave it blank.");
}

const sameCost = (a, b) => a.text === (b?.text ?? "") && a.cp === (b?.cp ?? null);
// What each step was for, kept with it, so a later change to the ritual can't give it another meaning.
export function stampOf(s, e) {
    if (e.type === "time") return { unit: s.time.unit };
    if (e.type === "cost") return { cost: { text: s.cost?.text ?? "", cp: s.cost?.cp ?? null } };
    if (e.type === "check") return { actor: s.checks.find((c) => c.id === e.check)?.actor ?? null };
    return e.type === "primary" ? { actor: s.primary.actor, stat: s.primary.stat } : {};
}
export const hasCost = (s) => !!(s.cost?.text || s.cost?.cp);
const open = (s) => { if (s.result) refuse("The ritual is done."); if (s.ended) refuse("The ritual was stopped."); };
const checkOf = (s, id) => s.checks.find((c) => c.id === id) ?? refuse("That secondary check is gone.");
const undecided = (c) => !c.result && !c.waived;

const APPLY = {
    time(s, e) { open(s); if (!whole(e.amount, 1)) refuse("Enter how much time passes."); if (e.unit && e.unit !== s.time.unit) refuse("The casting time was counted in other units. Undo that time first."); if (!s.left) refuse("The casting time is over."); s.elapsed = Math.min(s.time.amount, s.elapsed + e.amount); s.left = s.time.amount - s.elapsed; },
    assign(s, e) {
        open(s); const c = checkOf(s, e.check); if (!undecided(c)) refuse("That check is already settled.");
        const actor = e.actor || null;
        if (actor && (actor === s.primary.actor || s.checks.some((x) => x !== c && x.actor === actor))) refuse("That caster already has a part in the ritual.");
        s.helpers = s.helpers.filter((h) => h !== actor); c.actor = actor;
    },
    waive(s, e) { open(s); const c = checkOf(s, e.check); if (!undecided(c)) refuse("That check is already settled."); c.waived = true; },
    check(s, e) {
        open(s); const c = checkOf(s, e.check); if (c.waived || c.result) refuse("That check is already settled.");
        if (!c.actor) refuse("Choose who attempts that check first.");
        // The roll belongs to whoever held the check when it was made.
        if (e.actor && e.actor !== c.actor) refuse("Someone else has that check now. Undo the result first.");
        if (!c.stats.includes(e.stat)) refuse("That check doesn't use that statistic.");
        if (!isDegree(e.degree)) refuse("That isn't a degree of success.");
        c.result = { stat: e.stat, degree: e.degree };
    },
    cost(s, e) { open(s); if (!hasCost(s)) refuse("This ritual has no cost."); if (s.costReady) refuse("The components are already ready."); if (e.cost && !sameCost(e.cost, s.cost)) refuse("The components changed after they were confirmed. Undo that confirmation first."); s.costReady = true; },
    primary(s, e) {
        open(s); const waits = waitsOf(s); if (waits.length) refuse(waits[0]);
        if ((e.actor && e.actor !== s.primary.actor) || (e.stat && e.stat !== s.primary.stat)) refuse("The primary check changed.");
        if (!isDegree(e.degree)) refuse("That isn't a degree of success.");
        s.result = { rolled: e.degree, final: DEGREES[Math.max(0, DEGREES.indexOf(e.degree) + s.modifier.steps)] }; s.primaryId = e.id;
    },
    // Another module is putting this result on the characters: reserved before it starts, for this very primary check, and settled once it's done.
    send(s, e) {
        if (!s.result) refuse("The ritual has no result yet."); if (s.send) refuse(s.send.done ? "That result was already sent." : "That result is already being sent.");
        if (!e.key || e.primary !== s.primaryId || e.degree !== s.result.final) refuse("The result changed.");
        s.send = { id: e.id, key: e.key, mode: e.mode === "note" ? "note" : "result", by: e.by ?? null, done: false, hand: false };
    },
    sent(s, e) { if (!s.send || s.send.key !== e.key) refuse("That result was cleared in the meantime. Check the characters."); if (s.send.done) refuse("That result was already sent."); s.send.done = true; s.send.hand = !!e.hand; },
    end(s, e) { open(s); s.ended = true; if (e.read) s.told.push(String(e.read)); },
    tell(s, e) { const read = String(e.read ?? "").trim(); if (!read) refuse("Write something first."); s.told.push(read); }
};

function waitsOf(s) {
    const waits = [];
    if (s.left) waits.push(`${count(s.left, s.time.unit)} of casting left.`);
    const checks = s.checks.filter(undecided).length;
    if (checks) waits.push(`${count(checks, "secondary checks")} to go.`);
    if (hasCost(s) && !s.costReady) waits.push("The components aren't ready yet.");
    return waits;
}
// What the secondary checks do to the primary one. Circumstance modifiers don't add up; each critical failure lowers the result a step.
export function modifierOf(checks) {
    const got = checks.map((c) => c.result?.degree), critical = got.filter((d) => d === "criticalFailure").length;
    return { bonus: got.includes("criticalSuccess") ? 2 : 0, penalty: critical || got.includes("failure") ? -4 : 0, steps: critical ? -critical : 0 };
}

export function replay(setup, events = []) {
    validate(setup);
    const s = structuredClone(setup);
    Object.assign(s, { helpers: s.helpers ?? [], target: s.target ?? { name: "", level: null }, show: s.show ?? {}, elapsed: 0, left: s.time.amount, costReady: false, result: null, primaryId: null, send: null, ended: false, told: [] });
    s.checks = s.checks.map((c) => ({ ...c, actor: c.actor ?? null, waived: false, result: null })); s.modifier = modifierOf(s.checks);
    const { live, repeated } = readLog(events), ignored = repeated.map((e) => ({ id: e?.id, why: "That was already recorded." }));
    for (const e of live) {
        try { if (!Object.hasOwn(APPLY, e.type)) refuse(`Unknown event ${e.type}`); APPLY[e.type](s, e); s.modifier = modifierOf(s.checks); }
        catch (error) { if (!(error instanceof RangeError)) throw error; ignored.push({ id: e.id, why: error.message }); }
    }
    const waits = s.result || s.ended ? [] : waitsOf(s);
    return { ...s, waits, ready: !s.result && !s.ended && !waits.length, costUsed: !!s.result && s.costReady, status: s.result ? "done" : s.ended ? "ended" : s.left ? "casting" : "culmination", ignored };
}

// Everyone who took part beside the leader: whoever attempted a check, and the helpers.
export const secondaryCasters = (s) => [...new Set([...s.checks.filter((c) => c.result && c.actor).map((c) => c.actor), ...s.helpers])];
// What one roll needs. which: a secondary check's id, or null for the primary check.
export function rollFor(s, which, stat = null) {
    open(s);
    if (which) {
        const c = checkOf(s, which); if (!undecided(c)) refuse("That check is already settled."); if (!c.actor) refuse("Choose who attempts that check first.");
        const picked = stat ?? c.stats[0]; if (!c.stats.includes(picked)) refuse("That check doesn't use that statistic.");
        return { actor: c.actor, stat: picked, dc: resolveDC(c.dc), modifiers: [], steps: 0, secret: false };
    }
    const waits = waitsOf(s); if (waits.length) refuse(waits[0]);
    const { bonus, penalty } = s.modifier;
    return { actor: s.primary.actor, stat: s.primary.stat, dc: resolveDC(s.primary.dc), modifiers: [bonus && { slug: "ritual-help", label: "Secondary casters", modifier: bonus }, penalty && { slug: "ritual-hindrance", label: "Failed secondary check", modifier: penalty }].filter(Boolean), steps: s.modifier.steps, secret: !!s.secret };
}
