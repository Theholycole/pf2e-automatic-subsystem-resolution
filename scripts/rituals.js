// Rituals in Foundry: finding them, reading the leader's sheet, rolling the checks and showing PF2e's own text for the result. The rules are in src/ritual/.
import { newId } from "./const.js";
import { rollTagged, statisticFor } from "./rolls.js";
import { Refused } from "../src/engine/commands.js";
import { stateOf } from "../src/records/index.js";
import { TRADITION_SKILLS, draftSetup, outcomeHTML, readRitual } from "../src/ritual/read.js";
import { rollFor } from "../src/ritual/replay.js";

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

// PF2e's text for a result, made safe and linked by Foundry. It arrives later, so every window waiting for it is drawn again.
const texts = new Map();
const NONE = "<p>The ritual has no separate text for this result.</p>";
async function load(uuid, degree) {
    const item = await fromUuid(uuid); if (!item) return "<p>That ritual is gone.</p>";
    const raw = outcomeHTML(item.system.description.value, degree) ?? `${NONE}<p>@UUID[${uuid}]</p>`;
    return foundry.applications.ux.TextEditor.implementation.enrichHTML(raw, { secrets: false, rollData: item.getRollData?.() ?? {} });
}
export function outcomeFor(state, redraw) {
    if (!state.result || !state.uuid) return null;
    const key = `${state.uuid} ${state.result.final}`; let entry = texts.get(key);
    if (!entry) {
        texts.set(key, entry = { html: null, waiting: new Set() });
        load(state.uuid, state.result.final).then((html) => { entry.html = html; for (const f of entry.waiting) f(); entry.waiting.clear(); }, (e) => { if (texts.get(key) === entry) texts.delete(key); console.error(e); });
    }
    if (entry.html == null) { entry.waiting.add(redraw); return null; }
    return { html: entry.html };
}
export function startRituals() {
    const forget = (item) => { for (const key of texts.keys()) if (key.startsWith(`${item.uuid} `)) texts.delete(key); };
    Hooks.on("updateItem", forget); Hooks.on("deleteItem", forget);
}
// A ritual's saves use the spell DC of its tradition, or 12 + level + the best mental attribute (Player Core p. 389).
export function saveDC(state) {
    const actor = game.actors.get(state.primary.actor), tradition = TRADITION_SKILLS[state.primary.stat];
    if (!actor) return null;
    const own = (actor.itemTypes?.spellcastingEntry ?? []).filter((e) => tradition && !e.isRitual && e.tradition === tradition).map((e) => e.statistic?.dc?.value).filter(Number.isFinite);
    return own.length ? Math.max(...own) : 12 + actor.level + Math.max(...["int", "wis", "cha"].map((k) => actor.system.abilities?.[k]?.mod ?? 0));
}
export const sheetCopy = (state) => copyOf(game.actors.get(state.primary.actor), state.uuid);

// Rolls. The active GM's client hands out a plan for each one and keeps it. A finished roll counts only if it matches its plan and nothing about the check has changed.
const plans = new Map(), CHANGED = "The ritual changed while that was being rolled. Roll it again.";
const planFor = (r, check, stat) => { const s = stateOf(r); return { ...rollFor(s, check, stat), check, showDC: !!s.show.dcs, private: !r.live, title: s.name }; };
export function issuePlan(r, user, check, stat, may) {
    const plan = planFor(r, check || null, stat || null);
    if (!may(plan.actor)) throw new Refused("That isn't your character's check.");
    for (const [id, p] of plans) if (p.user === user && p.record === r.id && p.plan.check === plan.check) plans.delete(id);
    const id = newId(); plans.set(id, { record: r.id, user, plan });
    return { ...plan, id };
}
// Once a check is settled, no other roll for it counts, even if that result is undone later.
export function dropPlans(record, check) { for (const [id, p] of plans) if (p.record === record && p.plan.check === (check || null)) plans.delete(id); }
export const openPublicRoll = (record) => [...plans.values()].some((p) => p.record === record && !p.plan.check && !p.plan.secret && !p.plan.private);
export const rollRitual = (record, plan, { event = null, skipDialog } = {}) => rollTagged(game.actors.get(plan.actor), {
    stat: plan.stat, dc: { value: plan.dc, visible: plan.showDC }, secret: plan.secret, private: plan.private, title: plan.title, event, skipDialog,
    modifiers: plan.modifiers.map((m) => new game.pf2e.Modifier({ ...m, type: "circumstance" })), tag: ["record", record, "ritual", plan.id]
});
// The step a finished roll stands for, or null for one that isn't ours to count. Throws Refused when it has to be rolled again.
export function stepFrom(r, roll, message, may) {
    const id = roll.tag[3], held = plans.get(id), context = message.flags.pf2e.context, author = message.author?.id;
    if (r.kind !== "ritual" || r.events.some((e) => e.id === id)) return null;
    if (!held) { if (message.author?.isGM || r.live) throw new Refused(CHANGED); return null; }
    if (held.record !== r.id || held.user !== author) return null;
    const { plan } = held, actor = game.actors.get(plan.actor), slug = statisticFor(actor, plan.stat)?.slug, dice = message.rolls?.[0]?.dice ?? [];
    if (!may(plan.actor)) return null;
    if (context.actor !== plan.actor || message.speaker?.actor !== plan.actor || !slug || !context.domains?.includes(`${slug}-check`)) return null;
    plans.delete(id);
    if (context.rollTwice || dice.length !== 1 || dice[0].faces !== 20 || dice[0].number !== 1) throw new Refused("Fortune and misfortune effects can't change a ritual's checks. Roll it again without them.");
    let now; try { now = planFor(r, plan.check, plan.stat); } catch (e) { throw e instanceof RangeError ? new Refused(e.message) : e; }
    if (JSON.stringify(now) !== JSON.stringify(plan) || context.dc?.value !== plan.dc || !roll.degree) throw new Refused(CHANGED);
    return { id, messageId: message.id, degree: roll.degree, actor: plan.actor, stat: plan.stat, ...(plan.check ? { type: "check", check: plan.check } : { type: "primary" }) };
}
