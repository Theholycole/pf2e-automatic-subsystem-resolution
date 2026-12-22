// A scene is its setup (what the GM wrote) plus an ordered list of events (what happened). State is always replayed from the two,
// so voiding a wrong roll corrects everything after it. docs/contract.md has the shapes.
import { readLog } from "./log.js";
import { CHASE_KINDS, SYSTEMS, awarenessTiers } from "./systems.js";
import { isDegree } from "./degree.js";
import { resolveDC } from "./dc.js";

export const SCHEMA = 1;

export function validateSetup(setup) {
    const errors = [], bad = (path, text) => errors.push({ path, text });
    if (setup?.schema !== SCHEMA) bad("schema", `Expected ${SCHEMA}`);
    if (!Object.hasOwn(SYSTEMS, setup?.system ?? "")) { bad("system", "Unknown subsystem"); return errors; }
    if (!Number.isInteger(setup.level)) bad("level", "The scene needs a level");
    if (!Array.isArray(setup.party)) bad("party", "The scene needs its party");
    if (!Array.isArray(setup.nodes)) { bad("nodes", "The scene needs its challenges"); return errors; }
    const ids = new Set();
    for (const [i, node] of setup.nodes.entries()) {
        const at = `nodes.${i}`;
        if (!node.id || ids.has(node.id)) bad(`${at}.id`, "Every challenge needs its own id");
        ids.add(node.id);
        if (!node.title) bad(`${at}.title`, "Name this challenge");
        if (node.need != null && !(Number.isInteger(node.need) && node.need > 0)) bad(`${at}.need`, "Points must be 1 or more");
        if (node.max != null && !(Number.isInteger(node.max) && node.max > 0)) bad(`${at}.max`, "The maximum must be 1 or more");
        if (!["group", "individual", undefined].includes(node.mode)) bad(`${at}.mode`, "Group or individual");
        if (setup.system === "chase" && !node.need) bad(`${at}.need`, "A chase obstacle needs Chase Points");
        const own = new Set();
        for (const [j, way] of [...(node.approaches ?? []), ...(node.discover ?? [])].entries()) {
            if (!way.id || own.has(way.id)) bad(`${at}.approaches.${j}.id`, "Every approach needs its own id");
            own.add(way.id);
            if (!way.stat || /^lore:\s*$/.test(way.stat)) bad(`${at}.approaches.${j}.stat`, way.stat ? "Name the Lore" : "Choose a statistic");
            try { resolveDC(way.dc ?? {}, { level: setup.level }); } catch { bad(`${at}.approaches.${j}.dc`, "Set a DC"); }
        }
    }
    if (setup.system === "chase" && !Object.hasOwn(CHASE_KINDS, setup.chase?.kind ?? "")) bad("chase.kind", "Choose the kind of chase");
    for (const [i, t] of (setup.thresholds ?? []).entries()) if (!Number.isInteger(t.at)) bad(`thresholds.${i}.at`, "Set the points for this threshold");
    return errors;
}

const needOf = (setup) => setup.nodes.filter((n) => n.kind !== "complication" && n.kind !== "opportunity" && !n.optional).reduce((sum, n) => sum + (n.need ?? 0) * (n.mode === "individual" ? setup.party.length : 1), 0);

// The complication a character must deal with before anything else (p. 198). affects: actor ids, or everyone when it's left out.
export const blockedBy = (setup, state, actor, nodeId) => setup.nodes.find((n) => n.kind === "complication" && n.id !== nodeId && !n.optional && state.nodes[n.id].open && !state.nodes[n.id].done && (n.affects ?? setup.party).includes(actor)
    && setup.nodes.find((x) => x.id === nodeId)?.kind !== "complication") ?? null;

export function replay(setup, events = []) {
    const system = SYSTEMS[setup.system], { live, repeated } = readLog(events);
    const nodes = Object.fromEntries(setup.nodes.map((n) => [n.id, { points: 0, earned: 0, by: {}, done: false, open: n.kind === "complication" ? n.locked === false : !n.locked }]));
    const state = { round: 1, points: setup.start ?? 0, nodes, acted: {}, crossed: [], awareness: setup.awareness?.start ?? 0, dcShift: 0, edge: Object.fromEntries((setup.edge ?? []).map((e) => [e.id, { ...e }])), chase: null, status: "running", notes: [], ignored: [] };
    const tiers = system.awareness ? setup.awareness?.tiers ?? awarenessTiers(needOf(setup) || 10) : [];
    if (setup.system === "chase") { const k = CHASE_KINDS[setup.chase.kind]; state.chase = { party: setup.chase.party ?? k.party, pursuers: setup.chase.pursuers ?? k.pursuers }; }
    // The pursued side acts first each round (p. 192), so a quarry the party chases moves before the party's turns, round 1 included.
    const quarryMoves = (event, pace) => {
        state.chase.pursuers += pace ?? setup.chase.pace ?? 1;
        const { party, pursuers } = state.chase;
        if (pursuers >= setup.nodes.length) { state.status = "failed"; cross("chase:lost", event, {}); }
        else if (party >= pursuers) { state.status = "won"; cross("chase:won", event, {}); }
    };
    const seen = new Set();
    const cross = (key, event, extra) => { if (!seen.has(key)) { seen.add(key); state.crossed.push({ key, event, ...extra }); } };
    const checkThresholds = (event) => {
        for (const t of setup.thresholds ?? []) if (setup.system === "diminishing" ? state.points <= t.at : state.points >= t.at) cross(`points:${t.id ?? t.at}`, event, { threshold: t.id ?? t.at });
        for (const node of setup.nodes) for (const t of node.thresholds ?? []) if (nodes[node.id].points >= t.at) cross(`node:${node.id}:${t.id ?? t.at}`, event, { node: node.id, threshold: t.id ?? t.at });
        state.dcShift = 0;
        for (const [i, tier] of tiers.entries()) if (state.awareness >= tier.at) { state.dcShift = tier.dcShift ?? state.dcShift; cross(`awareness:${i}`, event, { awareness: tier.at, complication: !!tier.complication }); if (tier.fails) state.status = "failed"; }
    };
    const credit = (id, delta, actor, event) => {
        const node = setup.nodes.find((n) => n.id === id), at = nodes[id];
        if (!node || !at) return;
        // A research source's maximum counts points gained there, whoever gains them. Losing one later doesn't reopen it.
        const gain = delta > 0 && node.max != null ? Math.min(delta, node.max - at.earned) : delta, scored = !["influence", "chase", "infiltration"].includes(setup.system);
        if (node.mode === "individual" && actor) {
            const had = at.by[actor] ?? 0; at.by[actor] = Math.max(0, Math.min(node.need ?? Infinity, had + gain));
            const change = at.by[actor] - had; if (change > 0) at.earned += change;
            at.points += change; at.done = (!!node.need && setup.party.every((p) => (at.by[p] ?? 0) >= node.need)) || (node.max != null && at.earned >= node.max);
            if (scored) state.points = Math.max(setup.floor ?? 0, state.points + (gain > 0 ? change : gain));
        } else {
            if (gain > 0) at.earned += gain;
            at.points = Math.max(0, at.points + gain); if (node.need != null) { at.points = Math.min(node.need, at.points); at.done = at.done || at.points >= node.need; }
            if (node.max != null && at.earned >= node.max) at.done = true;
            if (scored) state.points = Math.max(setup.floor ?? 0, state.points + gain);
        }
        // An obstacle the GM finished early is passed as soon as the party gets there.
        if (state.chase && at.done && setup.nodes[state.chase.party]?.id === id) { while (nodes[setup.nodes[state.chase.party]?.id]?.done) state.chase.party += 1; endOfChase(event); }
    };
    const endOfChase = (event) => {
        const { party, pursuers } = state.chase, last = setup.nodes.length, kind = setup.chase.kind;
        if (kind === "flee" && party >= last) state.status = "won";
        if (kind === "pursue" && party >= pursuers) state.status = "won";
        if (kind === "race" && party >= last) state.status = "won";
        if (kind === "clock" && party >= last) state.status = "won";
        if (state.status === "won") cross("chase:won", event, {});
    };
    checkThresholds(null);
    if (setup.system === "chase" && setup.chase.kind === "pursue") quarryMoves(null, setup.chase.firstPace);
    state.ignored.push(...repeated.map((e) => e?.id));
    for (const e of live) {
        if (state.status !== "running" && !["adjust", "status", "note"].includes(e.type)) { state.ignored.push(e.id); continue; }
        if (e.type === "attempt") {
            const node = setup.nodes.find((n) => n.id === e.node);
            const free = e.free || node?.free, key = e.actor;
            if (!node || (!e.points && e.points !== 0 && !isDegree(e.degree)) || nodes[e.node].done || !nodes[e.node].open || blockedBy(setup, state, e.actor, e.node) || (state.chase && setup.nodes[state.chase.party]?.id !== e.node) || (system.onePerRound && !free && state.acted[key])) { state.ignored.push(e.id); continue; }
            let degree = e.degree;
            if (e.edge && system.edge && state.edge[e.edge] && !state.edge[e.edge].spent && ["failure", "criticalFailure"].includes(degree)) {
                const edge = state.edge[e.edge]; edge.spent = true;
                degree = edge.dud === "criticalFailure" ? "criticalFailure" : edge.dud ? degree : "success";
            }
            const table = { ...(setup.points ?? system.points), ...(node.points ?? {}) };
            if (!free) state.acted[key] = e.id;
            if (node.kind !== "opportunity") credit(e.node, e.points ?? table[degree], e.actor, e.id);
            if (system.awareness && e.points == null) state.awareness = Math.max(0, state.awareness + ({ ...system.awareness, ...(node.awareness ?? {}) })[degree]);
            // A one-off complication is over after one try, whatever the result (p. 198).
            if (node.kind === "complication" && node.need == null) nodes[e.node].done = true;
        } else if (e.type === "discover") {
            if (!system.discover || state.acted[e.actor]) { state.ignored.push(e.id); continue; }
            state.acted[e.actor] = e.id;
        } else if (e.type === "pass") {
            if (state.acted[e.actor]) { state.ignored.push(e.id); continue; }
            state.acted[e.actor] = e.id;
            if (system.mustAct && state.chase) { const here = setup.nodes[state.chase.party]; if (here) credit(here.id, -1, e.actor, e.id); }
        } else if (e.type === "round") {
            state.round += 1; state.acted = {};
            if (system.awareness) state.awareness += setup.awareness?.perRound ?? 1;
            if (state.chase) {
                const kind = setup.chase.kind;
                if (kind === "pursue") {
                    // The lead counts at the end of the round, before the quarry moves again.
                    if (state.chase.pursuers - state.chase.party >= (setup.chase.escapeLead ?? 3)) state.status = "failed";
                    else quarryMoves(e.id, e.pace);
                } else if (state.chase.pursuers != null) state.chase.pursuers += e.pace ?? setup.chase.pace ?? 1;
                const { party, pursuers } = state.chase, lead = setup.chase.escapeLead ?? 3;
                if (kind === "flee") { if (pursuers >= party) state.status = "failed"; else if (party - pursuers >= lead) state.status = "won"; }
                if (kind === "race" && pursuers >= setup.nodes.length) state.status = "failed";
            }
            const limit = setup.rounds ?? null;
            if (state.status === "running" && limit && state.round > limit) state.status = setup.system === "chase" ? "failed" : "ended";
        } else if (e.type === "adjust") {
            if (e.track === "awareness") state.awareness = Math.max(0, state.awareness + e.delta);
            else if (e.track === "pursuers" && state.chase) state.chase.pursuers = Math.max(-1, (state.chase.pursuers ?? 0) + e.delta);
            else if (e.node) credit(e.node, e.delta, e.actor, e.id);
            else state.points = Math.max(setup.floor ?? 0, state.points + e.delta);
        } else if (e.type === "open") { if (nodes[e.node]) nodes[e.node].open = e.open !== false; }
        else if (e.type === "edge") state.edge[e.edge.id] = { ...e.edge };
        else if (e.type === "status") state.status = e.status;
        else if (e.type === "note") state.notes.push(e.text);
        checkThresholds(e.id);
        if (setup.system === "diminishing" && state.points <= (setup.floor ?? 0) && state.status === "running") state.status = "failed";
        if (setup.system === "infiltration" && state.status === "running") {
            const must = setup.nodes.filter((n) => (n.kind ?? "obstacle") === "obstacle" && !n.optional);
            if (must.length && must.every((n) => nodes[n.id].done)) state.status = "won";
        }
    }
    return state;
}

export const approachDC = (setup, state, node, way) => resolveDC(way.dc, { level: setup.level, shift: state.dcShift + (node.dcShift ?? 0) });
