// The players' copy of a scene. Built from an allow list: a field that isn't named here never leaves the GM's client.
import { SYSTEMS } from "./systems.js";
import { approachDC } from "./scene.js";

export function publicView(record) {
    const { setup, state, shown = {} } = record, see = setup.show ?? {}, system = SYSTEMS[setup.system];
    const index = state.chase?.party;
    const nodes = setup.nodes.flatMap((node, i) => {
        const at = state.nodes[node.id];
        const visible = shown.nodes?.includes(node.id) || (state.chase ? i <= index : at.open && !node.hidden);
        if (!visible) return [];
        return [{
            id: node.id, title: node.title, read: node.read ?? "", done: at.done, current: state.chase ? i === index : !at.done, mode: node.mode ?? "group",
            ...(see.progress && node.need != null ? { points: at.points, need: node.need, by: node.mode === "individual" ? { ...at.by } : undefined } : {}),
            approaches: (node.approaches ?? []).filter((w) => !w.hidden || shown.approaches?.includes(`${node.id}:${w.id}`)).map((w) => ({ id: w.id, stat: w.stat, label: w.label ?? "", ...(see.dcs ? { dc: approachDC(setup, state, node, w) } : {}) }))
        }];
    });
    return {
        schema: 1, id: record.id, system: setup.system, title: setup.title, intro: setup.read ?? "", unit: setup.unit ?? system.unit, status: state.status, party: [...setup.party], nodes,
        acted: Object.keys(state.acted), propose: setup.propose !== false,
        ...(see.round !== false ? { round: state.round, rounds: see.rounds ? setup.rounds ?? null : null } : {}),
        ...(see.progress ? { points: state.points } : {}),
        ...(see.awareness ? { awareness: state.awareness } : {}),
        ...(see.pursuers && state.chase ? { chase: { ...state.chase } } : {}),
        reveals: (shown.reveals ?? []).map((r) => ({ id: r.id, title: r.title, text: r.text }))
    };
}
