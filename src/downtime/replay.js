// Day 1 is the first available day. Blocks include both endpoints. Only advance spends time.
import { resolveDC } from "../engine/dc.js";
import { isDegree } from "../engine/degree.js";
import { craftSetup, dailyIncome, livingCost, requireRule as check, whole } from "./rules.js";

const guided = ["retrain", "forgery", "subsist", "treat-disease", "shopping", "learn-a-spell", "personal-goal"];
const text = x => typeof x === "string" && !!x.trim();
const member = (s, id) => {
    const m = s.party.find(p => p.id === id);
    check(m, "Choose a member of this party.");
    return m;
};
const project = (s, id) => {
    const p = s.projects.find(p => p.id === id);
    check(p, "Choose an existing project.");
    return p;
};
function addProject(s, data) {
    check(data && text(data.id) && text(data.title), "Give the project an id and title.");
    const { id, actor, kind, terms = {} } = data;
    check(![...s.projects, ...s.bills].some(x => x.id === id), "That project or bill id is already in use.");
    const m = member(s, actor);
    check(terms && typeof terms === "object" && !Array.isArray(terms), "Provide the project terms.");
    check(guided.includes(kind) || ["earn-income", "craft", "rest"].includes(kind), "Choose a downtime activity.");
    check(!terms.secret || guided.includes(kind), "Use a guided project for a secret check.");
    const level = kind === "earn-income" ? terms.taskLevel : kind === "craft" ? terms.itemLevel ?? 0 : m.level;
    const dc = terms.dc ?? (["craft", "earn-income"].includes(kind) ? {type:"level"} : null);
    let targetDC = null;
    if (dc != null) {
        check(typeof dc === "object" && !Array.isArray(dc), "Choose a valid DC.");
        if (dc.type === "level") whole(dc.level ?? level, "DC level", -1, 25);
        targetDC = whole(resolveDC(dc, {level}), "DC");
    }
    let length = null, setupDays = 0;
    if (kind === "craft") setupDays = craftSetup(terms, m.level);
    else if (kind === "rest") length = 1;
    else {
        length = whole(data.days, "Project length", 1);
        if (kind === "earn-income") {
            check(text(terms.skill), "Choose a skill for the job.");
            dailyIncome(terms.taskLevel, terms.rank, "success");
        }
    }
    s.projects.push({ id, actor, kind, title: data.title, read: data.read ?? "", gm: data.gm ?? "",
        terms: structuredClone(terms), targetDC, secret: kind === "forgery" || !!terms.secret, length, setupDays,
        worked: 0, status: "active", amountCp: 0, hp: 0, blocks: [] });
}

function initial(setup) {
    const spanDays = whole(setup.spanDays, "Downtime length", 1, Number.MAX_SAFE_INTEGER - 1);
    check(Array.isArray(setup.party) && setup.party.length, "Choose the party.");
    const party = setup.party.map(m => {
        check(text(m?.id) && Number.isSafeInteger(m.con), "Each member needs an id and Constitution modifier.");
        return { id: m.id, level: whole(m.level, "Character level", 1, 20), con: m.con,
            missingHp: m.missingHp == null ? null : whole(m.missingHp, "Missing HP") };
    });
    check(new Set(party.map(m => m.id)).size === party.length, "List each character once.");
    const s = { day: 1, spanDays, party, projects: [], bills: [], proposals: [], ignored: [] };
    for (const p of setup.projects ?? []) addProject(s, p);
    return s;
}

const overlaps = (a, b) => a.start <= b.end && b.start <= a.end;
function schedule(s, e) {
    const p = project(s, e.project);
    check(p.status === "active", "Resolve the outstanding result or choose an active project.");
    if (p.kind === "rest") check(member(s,p.actor).missingHp != null, "Enter missing HP before scheduling a full rest.");
    const start = whole(e.start ?? s.day, "First day", s.day, s.spanDays);
    const days = whole(e.days, "Scheduled days", 1, s.spanDays - start + 1);
    const block = { start, end: start + days - 1 };
    const booked = p.blocks.reduce((n, b) => n + b.end - b.start + 1, 0);
    check(p.length == null || booked + days <= p.length, "This exceeds the remaining work on the project.");
    check(!s.projects.some(x => x.actor === p.actor && x.blocks.some(b => overlaps(b, block))),
        "That character already has a commitment on those days.");
    p.blocks.push(block);
}
function release(s, p) {
    p.blocks = p.blocks.filter(b => b.start < s.day).map(b => ({ start: b.start, end: Math.min(b.end, s.day - 1) }));
}
function complete(s, p) {
    release(s, p);
    p.status = "complete";
    p.completed = s.day - 1;
}

// Remaining work before the next roll, decision or completion.
function untilStop(p) {
    if (p.kind === "earn-income" && !p.degree) return 1;
    if (p.kind !== "craft") return p.length - p.worked;
    if (!p.degree) return p.setupDays - p.worked;
    return Math.ceil(p.balanceCp / p.dailyCp);
}
function work(s, p, days) {
    p.worked += days;
    if (p.kind === "rest") {
        const m = member(s, p.actor);
        p.hp = Math.min(m.missingHp, 2 * m.level * Math.max(1, m.con));
        m.missingHp -= p.hp;
        complete(s, p);
    } else if (p.kind === "earn-income") {
        if (!p.degree) p.status = "waiting";
        else {
            p.amountCp = p.dailyCp * p.worked;
            if (p.worked === p.length) complete(s, p);
        }
    } else if (p.kind === "craft") {
        if (!p.degree) {
            if (p.worked === p.setupDays) p.status = "waiting";
        } else {
            p.balanceCp = Math.max(0, p.balanceCp - p.dailyCp * days);
            if (!p.balanceCp) complete(s, p);
        }
    } else if (p.worked === p.length) p.status = "waiting";
}

function advance(s, e) {
    check(!s.projects.some(p => p.status === "waiting"), "Resolve the pending downtime results before advancing.");
    let end = s.day + whole(e.days, "Days to advance", 1, s.spanDays - s.day + 1) - 1;
    const workers = s.projects.filter(p => p.status === "active").map(p => ({
        p, blocks: p.blocks.filter(b => b.end >= s.day && b.start <= end).sort((a,b) => a.start - b.start)
    }));
    for (const {p, blocks} of workers) {
        let remaining = untilStop(p);
        for (const b of blocks) {
            const first = Math.max(b.start, s.day);
            if (first + remaining - 1 <= b.end) {
                end = Math.min(end, first + remaining - 1);
                break;
            }
            remaining -= b.end - first + 1;
        }
    }
    const workDone = workers.map(({p, blocks}) => ({
        p, days: blocks.reduce((n,b) => n + Math.max(0, Math.min(end,b.end) - Math.max(s.day,b.start) + 1), 0)
    })).filter(entry => entry.days);
    s.day = end + 1;
    for (const {p,days} of workDone) work(s,p,days);
}

function result(s, e) {
    const p = project(s, e.project);
    check(p.status === "waiting", "That project is not waiting for a result.");
    if (guided.includes(p.kind)) {
        check(text(e.gm) || text(e.read), "Record what happened.");
        check(e.degree == null || isDegree(e.degree), "Choose a valid degree.");
        p.result = { gm: e.gm ?? "", degree: e.degree ?? null, read: e.read ?? "" };
        complete(s,p);
        return;
    }
    const income = p.kind === "earn-income";
    const rate = dailyIncome(income ? p.terms.taskLevel : member(s,p.actor).level, p.terms.rank, e.degree);
    if (income) whole(rate * p.length, "Total earnings");
    p.degree = e.degree;
    p.status = "active";
    if (income) {
        p.dailyCp = p.amountCp = rate;
        if (e.degree === "criticalFailure" || p.worked === p.length) complete(s,p);
    } else if (e.degree === "failure" || e.degree === "criticalFailure") {
        p.amountCp = e.degree === "failure" ? 0 : -Math.floor(p.terms.suppliedCp / 10) || 0;
        p.salvageCp = p.terms.suppliedCp + p.amountCp;
        complete(s,p);
    } else {
        p.dailyCp = rate;
        p.amountCp = -p.terms.suppliedCp;
        p.balanceCp = p.terms.priceCp - p.terms.suppliedCp;
        if (!p.balanceCp) complete(s,p);
    }
}

function bill(s,e) {
    member(s,e.actor);
    check(text(e.id) && ![...s.projects,...s.bills].some(x => x.id === e.id), "Choose a unique bill id.");
    const start = whole(e.start, "First billed day", 1, s.day - 1);
    const end = whole(e.end, "Last billed day", start, s.day - 1);
    check(!s.bills.some(b => b.actor === e.actor && overlaps(b,e)), "That character has already been billed for part of this period.");
    const cost = e.standard === "custom" ? whole(e.priceCp, "Agreed living costs") : livingCost(e.standard,e.period,e.count);
    if (e.standard !== "custom" && e.period === "week") {
        check(end - start + 1 === 7 * (e.count ?? 1), "Choose seven elapsed days per week or enter an agreed cost.");
    }
    const creditCp = whole(e.creditCp ?? 0, "Covered costs", 0, cost);
    s.bills.push({ id:e.id, actor:e.actor, start, end, standard:e.standard, period:e.standard === "custom" ? null : e.period,
        count:e.standard === "custom" ? 1 : e.count ?? 1, creditCp, amountCp:creditCp - cost, status:"complete" });
}

const actions = {
    propose(s,e) {
        member(s,e.actor);
        check(text(e.read), "Describe the proposed work.");
        s.proposals.push({id:e.id, actor:e.actor, read:e.read});
    },
    project(s,e) {
        const idea = s.proposals.find(x => x.id === e.proposal);
        if (e.proposal != null) check(idea && !idea.project && idea.actor === e.data?.actor, "Choose an open proposal for that character.");
        addProject(s,e.data);
        if (idea) idea.project = e.data.id;
    },
    schedule, advance, result, bill,
    pause(s,e) {
        const p = project(s,e.project);
        check(p.status === "active" && p.blocks.some(b => b.end >= s.day), "There is no future work to release.");
        release(s,p);
    },
    finish(s,e) {
        const p = project(s,e.project);
        check(p.status === "active" && p.degree && ["earn-income","craft"].includes(p.kind), "Resolve the job or Craft check first.");
        if (p.kind === "craft") {
            p.amountCp -= p.balanceCp;
            p.balanceCp = 0;
        }
        complete(s,p);
    }
};

// A GM confirmation describes an external change. A later void can invalidate its
// basis, but must never silently reopen the same item for a second payment.
export function settlement(s, e) {
    const item = [...s.projects, ...s.bills].find(x => x.id === e.item);
    check(item?.status === "complete", "Complete that project or bill before confirming it.");
    return { item:e.item, actor:item.actor, amountCp:item.amountCp, hp:item.hp ?? 0,
        worked:item.worked ?? null, degree:item.degree ?? null, result:item.result ?? null, by:e.by ?? null };
}
function apply(s, e, confirmed) {
    if (e.type === "settle") {
        check(!confirmed.has(e.item), "That item has already been settled.");
        // e.confirmed is what the GM saw when confirming. It stands whatever later corrections make of the work,
        // even when they leave it unfinished, so the same item can't be paid twice.
        let now = null;
        try { now = settlement(s,e); } catch (error) { if (!e.confirmed || !(error instanceof RangeError)) throw error; }
        const details = e.confirmed ? {...e.confirmed, item:e.item, by:e.by ?? null} : now;
        confirmed.set(e.item, {event:e.id, details, review:JSON.stringify(details) !== JSON.stringify(now)});
    } else {
        check(Object.hasOwn(actions,e.type), "Choose a known downtime event.");
        actions[e.type](s,e);
    }
}
function attempt(s, e, confirmed) {
    try {
        check(text(e.type), "Choose an event type.");
        for (const value of [e.gm, e.read]) check(value == null || typeof value === "string", "Use text for notes.");
        apply(s,e,confirmed);
    }
    catch (error) {
        if (!(error instanceof RangeError)) throw error;
        s.ignored.push({id:e.id,why:error.message});
    }
}

export function replay(setup, events = []) {
    let s = initial(setup);
    const seen = new Set(), voided = new Set(), history = [], confirmed = new Map(), invalid = [];
    for (const e of events) {
        if (!text(e?.id) || seen.has(e.id)) {
            invalid.push({id:e?.id,why:"Give each event a unique id."});
            continue;
        }
        seen.add(e.id);
        if (e.type !== "void") {
            history.push(e);
            attempt(s,e,confirmed);
            continue;
        }
        if (!history.some(old => old.id === e.target) || voided.has(e.target)) {
            invalid.push({id:e.id,why:"Choose an earlier event that has not been voided."});
            continue;
        }
        voided.add(e.target);
        s = initial(setup);
        for (const old of history) {
            if (voided.has(old.id)) continue;
            if (old.type !== "settle") attempt(s,old,confirmed);
            else {
                const original = confirmed.get(old.item);
                if (original?.event !== old.id) {
                    s.ignored.push({id:old.id,why:"This settlement was not confirmed."});
                    continue;
                }
                const item = [...s.projects,...s.bills].find(x => x.id === old.item);
                if (item?.status !== "complete" || JSON.stringify(settlement(s,old)) !== JSON.stringify(original.details)) original.review = true;
            }
        }
        for (const c of confirmed.values()) if (voided.has(c.event)) c.review = true;
    }
    s.ignored.push(...invalid);
    s.settlements = [...confirmed.values()].map(c => ({...c.details, review:c.review}));
    return s;
}
