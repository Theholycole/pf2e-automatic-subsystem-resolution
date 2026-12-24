// Rituals in Foundry: finding them, reading the leader's sheet, rolling the checks and showing PF2e's own text for the result. The rules are in src/ritual/.
import { newId } from "./const.js";
import { rollTagged, statisticFor } from "./rolls.js";
import { Refused } from "../src/engine/commands.js";
import { degreeOf } from "../src/engine/degree.js";
import { TRADITION_SKILLS, draftSetup, outcomeHTML, readRitual } from "../src/ritual/read.js";
import { modifierOf, rollFor } from "../src/ritual/replay.js";

const isRitual = (item) => item?.type === "spell" && !!item.system?.ritual?.primary;
const originOf = (item) => item.sourceId ?? item._stats?.compendiumSource ?? null;
const ownRituals = (actor) => actor?.items?.filter(isRitual) ?? [];
const copyOf = (actor, uuid) => ownRituals(actor).find((i) => i.uuid === uuid || originOf(i) === uuid) ?? null;

// Every ritual in the compendiums, the world and on the sheets of those who could lead one, once each. known: who has it on their sheet.
export async function allRituals(people) {
    const found = new Map(), add = (uuid, name, rank, actor = null) => { const held = found.get(uuid) ?? { uuid, name, rank, known: [] }; if (actor && !held.known.includes(actor)) held.known.push(actor); found.set(uuid, held); };
    const packs = game.packs.filter((p) => p.documentName === "Item" && (game.user.isGM || p.visible));
    const lists = await Promise.allSettled(packs.map(async (p) => [...(await p.getIndex({ fields: ["system.ritual", "system.level"] }))]));
    for (const { value } of lists) for (const i of value ?? []) if (isRitual(i)) add(i.uuid, i.name, i.system.level?.value ?? 1);
    for (const i of game.items) if (isRitual(i)) add(i.uuid, i.name, i.system.level.value);
    for (const { id } of people) for (const i of ownRituals(game.actors.get(id))) { const from = originOf(i); add(from && found.has(from) ? from : i.uuid, i.name, i.system.level.value, id); }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name) || a.rank - b.rank);
}
// The GM's choices, filled in from the ritual and the leader's sheet.
export async function draftFor(pick) {
    const item = await fromUuid(pick.uuid), actor = game.actors.get(pick.actor);
    if (!isRitual(item)) throw new Refused("That ritual is gone.");
    if (!actor) throw new Refused("Choose who leads the ritual.");
    const ritual = readRitual({ uuid: pick.uuid, name: item.name, system: item.toObject().system });
    const draft = draftSetup(ritual, { rank: pick.rank ?? ritual.rank, casterLevel: actor.level, targetLevel: pick.targetLevel ?? null, actor: actor.id, rankOf: (stat) => statisticFor(actor, stat)?.rank ?? 0 });
    draft.setup.target.name = pick.target ?? "";
    if (!copyOf(actor, pick.uuid)) draft.notes.unshift(`${actor.name} doesn't have this ritual on their sheet.`);
    return { draft, ritual };
}

// PF2e's text for a result, made safe and linked by Foundry. It arrives later, so the window is drawn again.
const texts = new Map();
export function outcomeFor(state, redraw) {
    if (!state.result || !state.uuid) return null;
    const key = `${state.uuid} ${state.result.final}`;
    if (!texts.has(key)) {
        texts.set(key, null);
        (async () => {
            const item = await fromUuid(state.uuid), raw = item ? outcomeHTML(item.system.description.value, state.result.final) : null;
            texts.set(key, raw ? { html: await foundry.applications.ux.TextEditor.implementation.enrichHTML(raw, { secrets: false, rollData: item.getRollData?.() ?? {} }) } : null);
            redraw();
        })().catch((e) => { texts.delete(key); console.error(e); });
    }
    return texts.get(key);
}
// A ritual's saves use the spell DC of its tradition, or 12 + level + the best mental attribute (Player Core p. 389).
export function saveDC(state) {
    const actor = game.actors.get(state.primary.actor), tradition = TRADITION_SKILLS[state.primary.stat];
    if (!actor) return null;
    const own = (actor.itemTypes?.spellcastingEntry ?? []).filter((e) => tradition && !e.isRitual && e.tradition === tradition).map((e) => e.statistic?.dc?.value).filter(Number.isFinite);
    return own.length ? Math.max(...own) : 12 + actor.level + Math.max(...["int", "wis", "cha"].map((k) => actor.system.abilities?.[k]?.mod ?? 0));
}
export const sheetCopy = (state) => copyOf(game.actors.get(state.primary.actor), state.uuid);

const sum = (s) => { const m = modifierOf(s.checks); return String(m.bonus + m.penalty); };
export const planRoll = (s, check, stat) => ({ ...rollFor(s, check || null, stat || null), showDC: !!s.show.dcs, title: s.name, sum: check ? "0" : sum(s) });
// Statistics can hold a colon or a space (lore:ley line), which PF2e's roll options and our own tag can't.
export const rollRitual = (record, check, plan, { event = null, skipDialog } = {}) => rollTagged(game.actors.get(plan.actor), {
    stat: plan.stat, dc: { value: plan.dc, visible: plan.showDC }, secret: plan.secret, private: plan.private, title: plan.title, event, skipDialog,
    modifiers: plan.modifiers.map((m) => new game.pf2e.Modifier({ ...m, type: "circumstance" })), tag: ["record", record, "ritual", check || "main", newId(), encodeURIComponent(plan.stat), plan.actor, plan.sum]
});
// The step a finished roll stands for. Throws Refused when the ritual has moved on since it was made.
export function stepFrom(s, roll, message) {
    const [, , , which, attempt, stat, actor, was] = roll.tag, check = which === "main" ? null : which, plan = planRoll(s, check, decodeURIComponent(stat));
    if (plan.actor !== actor || plan.stat !== decodeURIComponent(stat) || plan.sum !== was) throw new Refused("The ritual changed while that was being rolled. Roll it again.");
    const same = message.flags.pf2e.context.dc?.value === plan.dc, degree = same && roll.degree ? roll.degree : degreeOf({ total: roll.total, die: roll.die, dc: plan.dc });
    return { id: attempt, messageId: message.id, degree, ...(check ? { type: "check", check, stat: plan.stat, actor } : { type: "primary" }) };
}
