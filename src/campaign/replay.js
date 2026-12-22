// The campaign's long record: the day, groups' opinions of the party, the organization they lead and open threads. Rebuilt from its events, like a journey.
import { change, reputationAt } from "./reputation.js";
import { lieutenantsFor, needsBase, organizationFor, recruit, toNextLevel } from "./leadership.js";

const refuse = (why) => { throw new RangeError(why); };
const text = (x) => typeof x === "string" && !!x.trim();
const notes = (...list) => { if (list.some((x) => x != null && typeof x !== "string")) refuse("Notes and names are text."); };
// Only a real true shows anything to players.
const yes = (x) => (x == null || typeof x === "boolean" ? x === true : refuse("Shown is either yes or no."));
const find = (list, id, what) => list.find((x) => x.id === id) ?? refuse(`Choose ${what}.`);
const whole = (n, why) => (Number.isSafeInteger(n) ? n : refuse(why));
const isNew = (s, id) => { if (!text(id) || [...s.groups, ...s.threads].some((x) => x.id === id)) refuse("That needs an id of its own."); };

function addGroup(s, g) {
    isNew(s, g?.id); if (!text(g.name)) refuse("Name the group."); notes(g.read, g.gm);
    const points = whole(g.points ?? 0, "Reputation Points are whole numbers."); if (Math.abs(points) > 50) refuse("Reputation Points go from -50 to 50.");
    s.groups.push({ id: g.id, name: g.name, read: g.read ?? "", gm: g.gm ?? "", points, shown: yes(g.shown) });
}
function addThread(s, t) {
    isNew(s, t?.id); if (!text(t.title)) refuse("Name the thread."); notes(t.read, t.gm);
    const due = t.due == null ? null : whole(t.due, "A thread is due on a whole day.");
    s.threads.push({ id: t.id, title: t.title, read: t.read ?? "", gm: t.gm ?? "", due, shown: yes(t.shown), opened: s.day, closed: null, outcome: "" });
}
function found(s, o) {
    if (s.organization) refuse("The party already leads an organization."); if (!text(o?.name)) refuse("Name the organization."); notes(o.base);
    const followers = whole(o.followers ?? 0, "Followers are whole people."); if (followers < 0) refuse("Followers are whole people.");
    s.organization = { name: o.name, base: o.base ?? "", followers };
}
const APPLY = {
    // Time passed: a journey's days, a downtime, or a gap between adventures.
    days(s, e) { if (whole(e.days, "Days are whole numbers.") < 1) refuse("At least one day has to pass."); whole(s.day + e.days, "That's too many days."); s.day += e.days; },
    group(s, e) { addGroup(s, e.data); },
    // size and kind as in change(). A favor too small for the group to notice is still in the log, with no points.
    favor(s, e) { const g = find(s.groups, e.group, "a group"), r = change(g.points, e); g.points = r.points; return { change: r.change, counted: r.counted }; },
    // The GM's own correction, for when the points don't fit the story.
    reputation(s, e) { const g = find(s.groups, e.group, "a group"), points = whole(e.points, "Reputation Points are whole numbers."); if (Math.abs(points) > 50) refuse("Reputation Points go from -50 to 50."); const by = points - g.points; g.points = points; return { change: by, counted: true }; },
    organization(s, e) { found(s, e.data); },
    recruit(s, e) { if (!s.organization) refuse("The party doesn't lead an organization."); const r = recruit(s.organization.followers, e.delta); s.organization.followers = r.followers; return { from: r.from, to: r.to }; },
    base(s, e) { if (!s.organization) refuse("The party doesn't lead an organization."); if (!text(e.base)) refuse("Name the base."); s.organization.base = e.base; },
    thread(s, e) { addThread(s, e.data); },
    close(s, e) { const t = find(s.threads, e.thread, "a thread"); if (t.closed != null) refuse("That thread is already closed."); t.closed = s.day; t.outcome = e.read ?? ""; },
    show(s, e) { find([...s.groups, ...s.threads], e.target, "a group or a thread").shown = yes(e.on); },
    note(s, e) { if (!text(e.read) && !text(e.gm)) refuse("Write something down."); }
};
export function replay(setup, events = []) {
    notes(setup.title);
    const s = { title: setup.title ?? "", day: whole(setup.day ?? 1, "Days are whole numbers."), groups: [], organization: null, threads: [], log: [], ignored: [] };
    for (const g of setup.groups ?? []) addGroup(s, g); for (const t of setup.threads ?? []) addThread(s, t); if (setup.organization) found(s, setup.organization);
    // An id belongs to the first group or thread that asked for it, even once that's voided, so nothing meant for one ever lands on another.
    const owner = new Map([...s.groups, ...s.threads].map((x) => [x.id, null])), seen = new Set();
    for (const e of events) if ((e.type === "group" || e.type === "thread") && text(e.data?.id) && !owner.has(e.data.id)) owner.set(e.data.id, e.id);
    const voided = new Set(events.filter((e) => e.type === "void").map((e) => e.target));
    for (const e of events) {
        if (!text(e.id) || seen.has(e.id)) { s.ignored.push({ id: e.id, why: "Each event needs an id of its own." }); continue; }
        seen.add(e.id);
        if (e.type === "void" || voided.has(e.id)) continue;
        try { notes(e.reason, e.read, e.gm); if ((e.type === "group" || e.type === "thread") && owner.get(e.data?.id) !== e.id) refuse("That needs an id of its own."); if (!Object.hasOwn(APPLY, e.type)) refuse(`Unknown event ${e.type}`); const day = s.day, result = APPLY[e.type](s, e); s.log.push({ id: e.id, day, type: e.type, reason: e.reason ?? "", read: e.read ?? "", gm: e.gm ?? "", target: e.group ?? e.thread ?? e.target ?? e.data?.id ?? null, ...result }); }
        catch (error) { if (!(error instanceof RangeError)) throw error; s.ignored.push({ id: e.id, why: error.message }); }
    }
    for (const g of s.groups) g.reputation = reputationAt(g.points).id;
    for (const t of s.threads) t.late = t.closed == null && t.due != null && s.day > t.due;
    const o = s.organization;
    if (o) { o.level = organizationFor(o.followers)?.level ?? 0; o.lieutenants = lieutenantsFor(o.followers); o.toNext = toNextLevel(o.followers); o.wantsBase = needsBase(o.level) && !o.base.trim(); }
    return s;
}
// What the players may see: the day, their organization, and what the GM has shown. Points and private notes stay with the GM.
export const publicView = (s) => ({
    title: s.title, day: s.day,
    organization: s.organization && { name: s.organization.name, base: s.organization.base, followers: s.organization.followers, level: s.organization.level },
    groups: s.groups.filter((g) => g.shown).map(({ id, name, read, reputation }) => ({ id, name, read, reputation })),
    threads: s.threads.filter((t) => t.shown).map(({ id, title, read, opened, closed, outcome }) => ({ id, title, read, opened, closed, outcome })),
    log: s.log.filter((l) => l.type === "note" && text(l.read)).map(({ id, day, read }) => ({ id, day, read }))
});
