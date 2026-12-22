// Who can take part: the party, and any other character a player owns.
export const members = () => (game.actors.party?.members ?? []).filter((a) => a?.isOfType?.("character"));
export const roster = () => { const list = new Map(members().map((a) => [a.id, a])); for (const a of game.actors) if (a.type === "character" && a.hasPlayerOwner) list.set(a.id, a); return [...list.values()].map((a) => ({ id: a.id, name: a.name, level: a.level })); };
// The party, or in a world that hasn't filled one in, every character a player owns.
export const group = () => { const own = members(); return own.length ? own : roster().map((x) => game.actors.get(x.id)); };
export const partyLevel = (list = group()) => (list.length ? Math.max(1, Math.round(list.reduce((n, a) => n + a.level, 0) / list.length)) : 1);
const landSpeed = (a) => a.system.movement?.speeds?.land?.value ?? a.system.attributes?.speed?.total ?? a.system.attributes?.speed?.value ?? 25;
// The roster with what a journey or downtime needs from each sheet. The party starts out picked.
export function sheets() {
    const own = new Set(group().map((a) => a.id));
    return roster().map(({ id, name, level }) => { const a = game.actors.get(id), hp = a.system.attributes?.hp ?? {}; return { id, name, on: own.has(id), level: Math.min(20, Math.max(1, level)), speed: landSpeed(a), con: a.system.abilities?.con?.mod ?? 0, missingHp: Math.max(0, (hp.max ?? 0) - (hp.value ?? 0)) }; });
}
// Anyone who could fight a duel: selected tokens first, then characters, then the rest.
export function fighters() {
    const picked = new Set((canvas.tokens?.controlled ?? []).map((t) => t.document.actorId));
    const rank = (a) => (picked.has(a.id) ? 0 : a.hasPlayerOwner ? 1 : 2);
    return game.actors.filter((a) => a.type === "character" || a.type === "npc").sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)).map((a) => ({ id: a.id, name: a.name }));
}
// The name players may see. Another creature goes by its token's name.
export const publicName = (a) => (!a ? "Missing character" : a.hasPlayerOwner ? a.name : a.prototypeToken?.name || a.name);
