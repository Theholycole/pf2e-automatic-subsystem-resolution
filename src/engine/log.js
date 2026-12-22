// Every record is a list of events, rebuilt the same way: an event without an id of its own is skipped before anything else is read from it,
// so a repeated correction does nothing, and a correction only reaches back.
// A rerolled event has a new id and keeps its original one as `first`, so a copy of either stays a copy.
// { kept: every event that counts, corrections included, live: those that still apply, repeated }
export function readLog(events = []) {
    const seen = new Set(), voided = new Set(), kept = [], repeated = [];
    for (const e of events) {
        if (typeof e?.id !== "string" || !e.id.trim() || seen.has(e.id) || (e.first && seen.has(e.first))) { repeated.push(e); continue; }
        if (e.type === "void" && seen.has(e.target)) voided.add(e.target);
        seen.add(e.id); if (e.first) seen.add(e.first); kept.push(e);
    }
    return { kept, live: kept.filter((e) => e.type !== "void" && !voided.has(e.id)), repeated };
}
