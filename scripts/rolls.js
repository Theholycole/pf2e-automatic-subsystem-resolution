// One statistic rolled through PF2e, tagged so the result finds its way back.
import { TAG } from "./const.js";

const plain = (text) => String(text).trim().toLowerCase().replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
export function statisticFor(actor, stat) {
    if (!stat.startsWith("lore:")) return actor.getStatistic?.(stat) ?? null;
    const name = stat.slice(5).trim(), slug = `${plain(name).replace(/-lore$/, "")}-lore`;
    const own = actor.getStatistic?.(slug);
    if (own) return own;
    // A Lore the character hasn't trained is an untrained Intelligence check.
    const label = `${name.replace(/\s+lore$/i, "")} Lore`;
    const mod = Number(actor.system?.abilities?.int?.mod) || 0;
    // PF2e keeps its Statistic class to itself, so this borrows it from a skill every creature has.
    const Statistic = actor.getStatistic?.("society")?.constructor;
    if (!Statistic) return null;
    return new Statistic(actor, { slug, label, domains: ["all", "skill-check", "lore-skill-check", "int-based", "int-skill-check", `${slug}-check`], modifiers: [new game.pf2e.Modifier({ slug: "int", label: game.i18n.localize("PF2E.AbilityInt"), modifier: mod, type: "ability" })], check: { type: "skill-check" } });
}
export function statLabel(stat) {
    if (stat.startsWith("lore:")) { const n = stat.slice(5).trim().replace(/\s+lore$/i, ""); return `${n.replace(/(^|\s)\S/g, (c) => c.toUpperCase())} Lore`; }
    const key = CONFIG.PF2E.skills?.[stat]?.label ?? CONFIG.PF2E.saves?.[stat] ?? (stat === "perception" ? "PF2E.PerceptionLabel" : stat);
    return game.i18n.localize(key);
}
// tag: the parts after the module's name. PF2e keeps roll options in the message and through a reroll.
export async function rollTagged(actor, { stat, dc = null, secret = false, private: gmOnly = false, title = "", label = "", tag, event = null, skipDialog, modifiers = [] }) {
    const statistic = statisticFor(actor, stat);
    if (!statistic) { ui.notifications.warn(`${actor.name} can't roll ${statLabel(stat)}.`); return null; }
    return statistic.roll({
        ...(event ? { event } : {}), ...(skipDialog == null ? {} : { skipDialog }), ...(modifiers.length ? { modifiers } : {}), dc,
        label: [title, label || statLabel(stat)].filter(Boolean).map((t) => foundry.utils.escapeHTML(t)).join(": "),
        extraRollOptions: [`${TAG}:${tag.join(":")}`], ...(secret ? { rollMode: "blindroll", messageMode: "blind", secret: true, traits: ["secret"] } : gmOnly ? { rollMode: "gmroll", messageMode: "gm" } : {})
    });
}
// { tag: [...], degree, total, die, reroll } from one of our roll messages, or null.
export function readRoll(message) {
    const context = message.flags?.pf2e?.context, option = context?.options?.find?.((o) => o.startsWith(`${TAG}:`));
    if (!option) return null;
    const roll = message.rolls?.[0];
    return { tag: option.split(":").slice(1), degree: context.outcome ?? null, total: roll?.total ?? null, die: roll?.dice?.[0]?.total ?? null, reroll: !!context.isReroll };
}
