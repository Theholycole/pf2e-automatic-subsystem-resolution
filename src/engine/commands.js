// Everything that changes a scene record goes through run(). It checks who asks, returns a new record, and never touches Foundry.
import { readLog } from "./log.js";
import { SYSTEMS } from "./systems.js";
import { SCHEMA, approachDC, blockedBy, replay, validateSetup } from "./scene.js";
import { isDegree } from "./degree.js";
import { spent } from "./project.js";

export class Refused extends Error {}
const refuse = (text) => { throw new Refused(text); };

export function newRecord(setup, id) {
    const errors = validateSetup(setup);
    if (errors.length) throw new Refused(errors.map((e) => `${e.path}: ${e.text}`).join("\n"));
    return { schema: SCHEMA, id, live: false, setup, events: [], shown: { nodes: [], approaches: [], reveals: [] }, handled: [], proposals: [] };
}
export const stateOf = (record) => replay(record.setup, record.events);
// What the GM hasn't dealt with yet: thresholds just crossed and ideas waiting for an answer.
export const waiting = (record, state = stateOf(record)) => ({ crossed: state.crossed.filter((c) => !record.handled.includes(c.key)), proposals: record.proposals.filter((p) => p.status === "waiting") });

const nodeOf = (r, id) => r.setup.nodes.find((n) => n.id === id) ?? refuse("That challenge is gone.");
const wayOf = (node, id) => [...(node.approaches ?? []), ...(node.discover ?? [])].find((w) => w.id === id) ?? refuse("That option is gone.");
// Adds an event, but only one that replay can use: a scene never fills with clicks that did nothing.
function add(r, event) {
    const state = replay(r.setup, [...r.events, event]);
    if (state.ignored.includes(event.id)) {
        const now = stateOf(r);
        if (now.status !== "running") refuse("This scene has ended.");
        if (event.actor && now.acted[event.actor]) refuse("That character has already acted this round.");
        if (event.type === "attempt" && !now.nodes[event.node].open) refuse("Open that challenge first.");
        const block = event.node && blockedBy(r.setup, now, event.actor, event.node);
        if (block) refuse(`Deal with this first: ${block.title}.`);
        refuse("That can't be done right now.");
    }
    r.events.push(event);
}
const revealThreshold = (r, key) => {
    const c = stateOf(r).crossed.find((x) => x.key === key) ?? refuse("That threshold hasn't been reached.");
    const list = c.node ? nodeOf(r, c.node).thresholds : r.setup.thresholds;
    return (list ?? []).find((t) => (t.id ?? t.at) === c.threshold) ?? null;
};

const GM = {
    live: (r, { on = true }) => { r.live = on; },
    // Once something has happened, challenges can be edited or added, but not swapped out from under their rolls.
    edit: (r, { setup }) => {
        const kept = new Set(setup?.nodes?.map((n) => n.id)), used = new Set(r.events.map((e) => e.node).filter(Boolean));
        if (r.setup.nodes.some((n) => used.has(n.id) && !kept.has(n.id))) refuse("Someone has already acted on that challenge, so it can't be removed.");
        const errors = validateSetup(setup); if (errors.length) refuse(errors[0].text);
        r.setup = setup;
        // Ideas for a removed challenge can't be answered any more, so they stop counting against the player.
        for (const p of r.proposals) if (p.status === "waiting" && !kept.has(p.node)) Object.assign(p, { status: "declined", answer: "That challenge is gone." });
    },
    attempt: (r, { id, actor, node, approach = null, degree, points, edge, messageId = null }) => {
        if (points == null ? !isDegree(degree) : !Number.isInteger(points)) refuse(points == null ? "An attempt needs a result." : "Points must be a whole number.");
        nodeOf(r, node); add(r, { id, type: "attempt", actor, node, approach, degree, points, edge, messageId });
    },
    // A reroll replaces the roll it came from, even in a later round.
    reroll: (r, { id, was, degree, messageId = null }) => {
        const { live } = readLog(r.events), old = r.events.findIndex((e) => (e.id === was || e.first === was) && live.includes(e));
        if (old < 0) refuse("The roll this replaces is gone.");
        r.events[old] = { ...r.events[old], id, first: r.events[old].first ?? was, degree, messageId };
    },
    discover: (r, { id, actor, node, approach = null, degree, messageId = null }) => { nodeOf(r, node); add(r, { id, type: "discover", actor, node, approach, degree, messageId }); },
    void: (r, { id, target }) => { if (!r.events.some((e) => e.id === target)) refuse("That entry is gone."); r.events.push({ id, type: "void", target }); },
    round: (r, { id, pace }) => { if (pace != null && !(Number.isInteger(pace) && pace >= 0)) refuse("The pace must be 0 or more."); add(r, { id, type: "round", ...(pace == null ? {} : { pace }) }); },
    adjust: (r, { id, track, node, actor, delta, reason = "" }) => { if (!Number.isInteger(delta)) refuse("Give a whole number."); add(r, { id, type: "adjust", track, node, actor, delta, reason }); },
    open: (r, { id, node, open = true }) => { nodeOf(r, node); add(r, { id, type: "open", node, open }); },
    edge: (r, { id, edge }) => add(r, { id, type: "edge", edge: { ...edge, id: edge.id ?? id } }),
    status: (r, { id, status }) => add(r, { id, type: "status", status }),
    show: (r, { node, approach, on = true }) => {
        const [list, key] = approach ? [r.shown.approaches, `${node}:${approach}`] : [r.shown.nodes, node];
        const at = list.indexOf(key); if (on && at < 0) list.push(key); if (!on && at >= 0) list.splice(at, 1);
    },
    reveal: (r, { id, key, title, text }) => {
        if (key) { const t = revealThreshold(r, key); title ??= t?.title; text ??= t?.text; if (!r.handled.includes(key)) r.handled.push(key); }
        if (!title && !text) refuse("There's nothing to show the players.");
        if (!r.shown.reveals.some((x) => key && x.key === key)) r.shown.reveals.push({ id, key: key ?? null, title: title ?? "", text: text ?? "" });
    },
    dismiss: (r, { key }) => { if (!r.handled.includes(key)) r.handled.push(key); },
    // verdict: "roll" (stat and dc), "points" (it just works), "decline". save: keep it as an option for everyone.
    answer: (r, { id, proposal, verdict, stat, dc, points = 1, label, answer = "", save = false }) => {
        const p = r.proposals.find((x) => x.id === proposal && x.status === "waiting") ?? refuse("That idea was already answered.");
        const node = nodeOf(r, p.node);
        if (verdict === "roll") {
            if (!stat || !dc || /^lore:\s*$/.test(stat)) refuse(stat && dc ? "Name the Lore." : "Choose a statistic and a DC.");
            const way = { id: `idea-${p.id}`, stat, label: label ?? p.text, dc, proposed: true, ...(save ? {} : { for: p.actor }) };
            try { approachDC(r.setup, stateOf(r), node, way); } catch { refuse("Set a DC."); }
            (node.approaches ??= []).push(way);
        } else if (verdict === "points") { if (!Number.isInteger(points)) refuse("Points must be a whole number."); add(r, { id, type: "attempt", actor: p.actor, node: p.node, approach: null, points }); }
        else if (verdict !== "decline") refuse("Choose what happens.");
        p.status = verdict === "decline" ? "declined" : "accepted"; p.answer = answer;
    }
};
const PLAYER = {
    propose: (r, { id, actor, node, text }) => {
        if (r.setup.propose === false) refuse("The GM isn't taking other ideas for this scene.");
        nodeOf(r, node); const idea = String(text ?? "").trim().slice(0, 500);
        if (!idea) refuse("Describe what you do.");
        if (stateOf(r).status !== "running") refuse("This scene has ended.");
        if (r.proposals.filter((p) => p.actor === actor && p.status === "waiting").length >= 3) refuse("The GM still has your earlier ideas to answer.");
        r.proposals.push({ id, actor, node, text: idea, status: "waiting" });
    },
    pass: (r, { id, actor }) => add(r, { id, type: "pass", actor })
};
export const PLAYER_COMMANDS = Object.keys(PLAYER);

// by: { gm: boolean, owns: (actorId) => boolean }
export function run(record, name, args, by) {
    const player = Object.hasOwn(PLAYER, name), command = player ? PLAYER[name] : Object.hasOwn(GM, name) ? GM[name] : refuse(`Unknown command ${name}`);
    if (!by.gm) {
        if (!player || !record.live) refuse("Only the GM can do that.");
        if (!record.setup.party.includes(args.actor) || !by.owns(args.actor)) refuse("That isn't your character.");
    }
    const next = structuredClone(record);
    command(next, args);
    return next;
}

// What a click on an option should roll, or why it can't. Sent to one player when they click, so it holds only that roll's DC.
export function rollFor(record, { actor, node: nodeId, approach }, by) {
    if (!by.gm && (!record.live || !record.setup.party.includes(actor) || !by.owns(actor))) refuse("That isn't your character.");
    const state = stateOf(record), node = nodeOf(record, nodeId), way = wayOf(node, approach), system = SYSTEMS[record.setup.system];
    const discover = !!node.discover?.includes(way), i = record.setup.nodes.indexOf(node);
    if (state.status !== "running") refuse("This scene has ended.");
    if (!by.gm) {
        const seen = record.shown.nodes.includes(node.id) || (state.nodes[node.id].open && !node.hidden);
        const known = way.for ? way.for === actor : !way.hidden || record.shown.approaches.includes(`${node.id}:${way.id}`);
        if (!seen || !known) refuse("That option isn't available.");
    }
    if (way.for && spent(record).has(way.id)) refuse("That idea has been used.");
    if (state.nodes[node.id].done) refuse("That's already done.");
    if (!state.nodes[node.id].open) refuse("Open that challenge first.");
    if (state.chase && i !== state.chase.party) refuse("The group isn't at that obstacle.");
    const block = discover ? null : blockedBy(record.setup, state, actor, node.id);
    // A player isn't told the name of a complication they can't see.
    if (block) refuse(by.gm || !block.hidden || record.shown.nodes.includes(block.id) ? `Deal with this first: ${block.title}.` : "Something is in the way. Ask the GM.");
    if (system.onePerRound && !node.free && state.acted[actor]) refuse("That character has already acted this round.");
    return { scene: record.id, actor, node: node.id, approach: way.id, stat: way.stat, title: node.title, label: way.label ?? "", secret: discover || !!way.secret, discover, dc: { value: approachDC(record.setup, state, node, way), visible: !!record.setup.show?.dcs } };
}
