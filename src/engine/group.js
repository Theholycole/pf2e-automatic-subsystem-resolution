// Group checks: one verdict from several results. "gm" marks a table tool rather than a printed rule.
import { DEGREES } from "./degree.js";
const n = (degree) => DEGREES.indexOf(degree);
export const GROUP_MODES = {
    individual: { label: "Each on their own", hint: "Everyone gets their own result." },
    progress: { label: "Shared progress", hint: "Every result adds points to one goal." },
    majority: { label: "Enough succeed", hint: "A set number must succeed. Half the group, rounded up, unless you change it.", gm: true },
    everyone: { label: "Everyone succeeds", hint: "One failure fails the group.", gm: true },
    anyone: { label: "One success is enough", hint: "The best result counts.", gm: true },
    lead: { label: "Lead and helpers", hint: "Only the leader's result counts. Helpers Aid first." },
    opposed: { label: "Two groups", hint: "Each side counts its points and the higher side wins.", gm: true }
};
const POINTS = { criticalSuccess: 2, success: 1, failure: 0, criticalFailure: -1 };

// results: [{ actor, degree, side? }]. pending: actors still to roll. Returns { done, degree?, points?, passed?, needed?, winner?, sides? }.
export function groupVerdict(mode, results, { pending = [], needed = null, lead = null, points = POINTS } = {}) {
    if (!Object.hasOwn(GROUP_MODES, mode)) throw new RangeError(`Unknown group check ${mode}`);
    const passed = results.filter((r) => n(r.degree) >= 2).length, waiting = pending.length;
    const sum = (list) => list.reduce((total, r) => total + points[r.degree], 0);
    if (mode === "individual") return { done: !waiting, passed };
    if (mode === "progress") return { done: !waiting, passed, points: sum(results) };
    if (mode === "opposed") {
        const sides = { a: sum(results.filter((r) => r.side !== "b")), b: sum(results.filter((r) => r.side === "b")) };
        return { done: !waiting, sides, winner: waiting || sides.a === sides.b ? null : sides.a > sides.b ? "a" : "b" };
    }
    if (mode === "lead") {
        const own = results.find((r) => r.actor === lead);
        return own ? { done: true, degree: own.degree, passed } : { done: false, passed };
    }
    if (mode === "anyone") {
        const best = results.reduce((top, r) => Math.max(top, n(r.degree)), -1);
        return { done: best >= 2 || !waiting, degree: DEGREES[best] ?? null, passed };
    }
    const need = mode === "everyone" ? results.length + waiting : needed ?? Math.ceil((results.length + waiting) / 2);
    const ok = passed >= need && need > 0, lost = passed + waiting < need;
    return { done: ok || lost || !waiting, degree: ok ? "success" : lost || !waiting ? "failure" : null, passed, needed: need };
}
