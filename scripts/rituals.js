// Rituals in Foundry: finding them, reading the leader's sheet, rolling the checks and showing PF2e's own text for the result. The rules are in src/ritual/.
import { newId } from "./const.js";
import { rollTagged, statisticFor } from "./rolls.js";
import { Refused } from "../src/engine/commands.js";
import { resolveDC } from "../src/engine/dc.js";
import { stateOf } from "../src/records/index.js";
import { TRADITION_SKILLS, draftSetup, outcomeHTML, readRitual } from "../src/ritual/read.js";
import { rollFor, secondaryCasters } from "../src/ritual/replay.js";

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
// PF2e Automatic Spell Resolution (0.13 or later) applies some rituals' results and keeps the rules of others as a note. Read once for each ritual, from the leader's own copy if there is one.
const spells = () => { const api = game.modules.get("pf2e-automatic-resolution"); return api?.active && api.api?.rituals?.version === 1 ? api.api.rituals : null; };
const modes = new Map();
export const sending = new Set();
const userName = (id) => game.users.get(id)?.name ?? "Another GM";
function modeOf(state, redraw) {
    const key = sheetCopy(state)?.uuid ?? state.uuid; let entry = modes.get(key);
    if (!entry) {
        modes.set(key, entry = { mode: undefined, waiting: new Set() });
        fromUuid(key).then((item) => (item ? spells().read(item) : { mode: null })).then(({ mode }) => { entry.mode = mode; for (const f of entry.waiting) f(); entry.waiting.clear(); }, (e) => { if (modes.get(key) === entry) modes.delete(key); console.error(e); });
    }
    if (entry.mode === undefined) { entry.waiting.add(redraw); return null; }
    return entry.mode;
}
export function sendFor(state, redraw) {
    const { result, send } = state; if (!result) return null;
    if (send?.done) return { ...send, step: "sent" };
    if (send && sending.has(send.key)) return { mode: send.mode, step: "busy" };
    if (send) return send.by !== game.user.id && game.users.get(send.by)?.active ? { mode: send.mode, step: "busy", who: userName(send.by) } : { mode: send.mode, step: "check", id: send.id, key: send.key };
    const api = spells(), mode = api ? modeOf(state, redraw) : null, lead = mode ? api.leadGM() : null;
    if (!lead || (mode === "note" && !["success", "criticalSuccess"].includes(result.final))) return null;
    return lead === game.user.id ? { mode, step: "ready" } : { mode, step: "other", who: userName(lead) };
}
// Applies a result. Resolves to { status: "applied" | "cancelled" | "partial", reason }, and throws only when nothing has changed.
export async function sendResult(key, state, { targets, live }) {
    const api = spells(), item = sheetCopy(state) ?? await fromUuid(state.uuid), leader = game.actors.get(state.primary.actor);
    if (!api) throw new Refused("The Spell module isn't active.");
    if (!item || !leader) throw new Refused("The ritual or its leader is gone.");
    const casters = secondaryCasters(state).map((id) => game.actors.get(id)); if (casters.some((a) => !a)) throw new Refused("A secondary caster is gone.");
    const tokens = targets.map((t) => fromUuidSync(t.uuid)); if (tokens.some((t, i) => !t?.actor || t.actor.uuid !== targets[i].actor)) throw new Refused("A target is gone. Target the creatures again.");
    return api.resolve(item, {
        sourceActor: leader, degree: state.result.final, castRank: state.rank, casters: casters.map((a) => a.uuid), targets: tokens, primarySkill: statisticFor(leader, state.primary.stat)?.slug ?? null,
        saveDC: saveDC(state), castingDC: resolveDC(state.primary.dc), secret: !!state.secret || !live, key
    });
}
export function startRituals() {
    const forget = (item) => { modes.delete(item.uuid); for (const key of texts.keys()) if (key.startsWith(`${item.uuid} `)) texts.delete(key); };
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
