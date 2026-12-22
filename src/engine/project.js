import { SYSTEMS } from "./systems.js";
import { approachDC } from "./scene.js";

// The approaches rolled so far. Voiding a roll gives an idea back.
export function spent({ events = [] }) {
    const gone = new Set(events.filter((e) => e.type === "void").map((e) => e.target));
    return new Set(events.filter((e) => e.approach && !gone.has(e.id)).map((e) => e.approach));
}

// The players' copy of a scene. Built from an allow list: a field that isn't named here never leaves the GM's client.
// actors: the ids of the actors this viewer plays; an approach the GM allowed for one character shows only to its player.
export function publicView(record, { actors = [] } = {}) {
    const { setup, state, shown = {} } = record, see = setup.show ?? {}, system = SYSTEMS[setup.system];
    const index = state.chase?.party;
    const used = spent(record);
    const nodes = setup.nodes.flatMap((node, i) => {
        const at = state.nodes[node.id];
        const visible = shown.nodes?.includes(node.id) || (at.open && !node.hidden && (!state.chase || i <= index));
        if (!visible) return [];
        return [{
            id: node.id, title: node.title, read: node.read ?? "", done: at.done, current: state.chase ? i === index : !at.done, mode: node.mode ?? "group",
            ...(see.progress && node.need != null ? { points: at.points, need: node.need, by: node.mode === "individual" ? { ...at.by } : undefined } : {}),
            approaches: (node.approaches ?? []).filter((w) => w.for ? actors.includes(w.for) && !used.has(w.id) : !w.hidden || shown.approaches?.includes(`${node.id}:${w.id}`)).map((w) => ({ id: w.id, stat: w.stat, label: w.label ?? "", ...(w.for ? { for: w.for } : {}), ...(see.dcs ? { dc: approachDC(setup, state, node, w) } : {}) })),
            ...(system.discover && node.discover?.length ? { discovery: node.discover.filter((w) => !w.hidden || shown.approaches?.includes(`${node.id}:${w.id}`)).map((w) => ({ id: w.id, stat: w.stat, label: w.label ?? "" })) } : {})
        }];
    });
    return {
        schema: 1, id: record.id, system: setup.system, title: setup.title, intro: setup.read ?? "", unit: setup.unit ?? system.unit, status: state.status, party: [...setup.party], nodes,
        acted: Object.keys(state.acted), propose: setup.propose !== false,
        ...(see.round !== false ? { round: state.round, rounds: see.rounds ? setup.rounds ?? null : null } : {}),
        ...(see.progress ? { points: state.points } : {}),
        ...(see.awareness ? { awareness: state.awareness } : {}),
        ...(see.pursuers && state.chase ? { chase: { ...state.chase } } : {}),
        proposals: (record.proposals ?? []).filter((p) => actors.includes(p.actor)).map((p) => ({ id: p.id, actor: p.actor, node: p.node, text: p.text, status: p.status, answer: p.answer ?? "" })),
        reveals: (shown.reveals ?? []).map((r) => ({ id: r.id, title: r.title, text: r.text }))
    };
}
