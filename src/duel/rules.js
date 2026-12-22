// Combat and spellcasting duels (GM Core pp. 202-203). State is plain data; every function returns a new one.
export const KINDS = { combat: { label: "Combat duel", everyRound: true }, spell: { label: "Spellcasting duel", everyRound: false }, mixed: { label: "Combat and spellcasting duel", everyRound: true } };
export const REACTIONS = {
    intimidation: { id: "bullying-press", label: "Bullying Press", against: "perception" },
    deception: { id: "deceptive-sidestep", label: "Deceptive Sidestep", against: "intimidation" },
    perception: { id: "sense-weakness", label: "Sense Weakness", against: "deception" }
};
export const TRADITIONS = { arcana: "arcane", nature: "primal", occultism: "occult", religion: "divine" };
const COMBAT = ["deception", "intimidation", "perception"], MAGIC = Object.keys(TRADITIONS);
// Any order works for the statistics a duelist may roll for initiative.
export const initiativeStats = (kind) => (kind === "combat" ? COMBAT : kind === "spell" ? ["perception", ...MAGIC] : [...COMBAT, ...MAGIC]);
export const ENDS = { firstBlood: "First blood", knockout: "One duelist is knocked out", yield: "One duelist yields", turns: "A set number of turns" };

const refuse = (why) => { throw new RangeError(why); };
export function newDuel({ kind, duelists, ends = ["knockout", "yield"], turns = null, terms = "" }) {
    if (!Object.hasOwn(KINDS, kind)) refuse("Choose what kind of duel it is.");
    if (duelists?.length !== 2 || duelists[0] === duelists[1]) refuse("A duel needs two duelists.");
    if (!ends.length || ends.some((e) => !Object.hasOwn(ENDS, e))) refuse("Choose how the duel ends.");
    if (ends.includes("turns") && !(Number.isInteger(turns) && turns > 0)) refuse("Choose how many turns the duel lasts.");
    return { kind, duelists: [...duelists], ends: [...ends], turns, terms, round: 1, rolls: {}, focus: {}, first: null, over: null };
}
const mine = (duel, id) => { if (!duel.duelists.includes(id)) refuse("Only the duelists can do that."); if (duel.over) refuse("The duel is over."); };
export const other = (duel, id) => duel.duelists.find((d) => d !== id);
export const needsInitiative = (duel, id) => !duel.over && !duel.rolls[id];
export function rollInitiative(duel, id, { stat, total, trained }) {
    mine(duel, id);
    if (!initiativeStats(duel.kind).includes(stat)) refuse("That statistic can't be used for initiative in this duel.");
    if (duel.rolls[id]) refuse("This duelist already rolled initiative.");
    if (!Number.isFinite(total)) refuse("Initiative needs a result.");
    // Using a tradition's skill for initiative sets the focus. A later round's Deception, say, leaves it as it was.
    const focus = TRADITIONS[stat] && trained ? { ...duel.focus, [id]: TRADITIONS[stat] } : duel.focus;
    return { ...duel, rolls: { ...duel.rolls, [id]: { stat, total, trained: !!trained } }, focus };
}
export const ready = (duel) => duel.duelists.every((id) => duel.rolls[id]);
const winner = (duel) => { const [a, b] = duel.duelists, d = duel.rolls[a].total - duel.rolls[b].total; return d ? (d > 0 ? a : b) : null; };
// Who goes first, or null on a tie the GM hasn't settled.
export function order(duel) {
    const first = ready(duel) ? duel.first ?? winner(duel) : null;
    return first ? [first, other(duel, first)] : null;
}
// In a combat duel, whoever wins initiative can choose to act second this round.
export function actSecond(duel, id) {
    mine(duel, id);
    if (!KINDS[duel.kind].everyRound) refuse("The order doesn't change in a spellcasting duel.");
    if (!ready(duel) || winner(duel) !== id) refuse("Only the duelist who won initiative can choose to act second.");
    return { ...duel, first: other(duel, id) };
}
export function settleTie(duel, first) {
    mine(duel, first);
    if (!ready(duel) || winner(duel)) refuse("Initiative isn't tied.");
    if (duel.first) refuse("The tie is already settled.");
    return { ...duel, first };
}
// The dueling reaction a duelist has this round, and whether it's the stronger version against the other's choice.
export function reaction(duel, id) {
    const roll = duel.rolls[id], rule = roll?.trained ? REACTIONS[roll.stat] : null;
    return !rule || duel.kind === "spell" ? null : { id: rule.id, label: rule.label, stronger: duel.rolls[other(duel, id)]?.stat === rule.against };
}
export const canCounter = (duel, id, tradition) => !duel.over && !!tradition && duel.focus[id] === tradition;
export function changeFocus(duel, id, tradition, { trained }) {
    mine(duel, id);
    if (!duel.focus[id]) refuse("This duelist has no tradition focus to change.");
    if (!Object.values(TRADITIONS).includes(tradition)) refuse("Choose a magical tradition.");
    if (!trained) refuse("Changing to that tradition takes training in its skill.");
    return { ...duel, focus: { ...duel.focus, [id]: tradition } };
}
export function nextRound(duel) {
    if (duel.over) refuse("The duel is over.");
    if (duel.ends.includes("turns") && duel.round >= duel.turns) refuse("The agreed turns are up. The judge decides the duel.");
    if (!ready(duel)) refuse("Both duelists roll initiative first.");
    if (!order(duel)) refuse("Settle the tied initiative first.");
    return { ...duel, round: duel.round + 1, ...(KINDS[duel.kind].everyRound ? { rolls: {}, first: null } : {}) };
}
// winner: null for a draw, which only a duel of set turns can have. why: one of ENDS, or "cheated".
export function end(duel, { winner = null, why }) {
    if (duel.over) refuse("The duel is over.");
    if (winner && !duel.duelists.includes(winner)) refuse("The winner has to be one of the duelists.");
    if (why !== "cheated" && !duel.ends.includes(why)) refuse("This duel can't end that way.");
    if (why === "turns" && !(duel.round >= duel.turns && order(duel))) refuse("The agreed turns aren't over yet.");
    if (!winner && why !== "turns") refuse("Choose who won.");
    return { ...duel, over: { winner, why } };
}
// Whether a reaction is the stronger version depends on the other's choice, so the player isn't told until it's used.
const hidden = (r) => r && { id: r.id, label: r.label };
// What one duelist's player may see. The other's choice of statistic stays secret, and so does anything that gives it away.
export function duelView(duel, id = null) {
    const own = duel.duelists.includes(id) && duel.rolls[id];
    return { kind: duel.kind, duelists: duel.duelists, ends: duel.ends, turns: duel.turns, terms: duel.terms, round: duel.round, over: duel.over, rolled: duel.duelists.filter((d) => duel.rolls[d]), order: order(duel),
        focus: duel.duelists.includes(id) ? duel.focus[id] ?? null : null, own: own ? { ...own, reaction: hidden(reaction(duel, id)) } : null };
}
