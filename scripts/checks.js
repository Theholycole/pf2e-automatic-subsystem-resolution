// Group checks: one chat card, any actors, any statistics. It works on its own or for a scene.
import { CHECK_FLAG, MODULE_ID, esc, isActiveGM } from "./const.js";
import { GROUP_MODES, groupVerdict } from "../src/engine/group.js";
import { DEGREES, degreeOf } from "../src/engine/degree.js";
import { resolveDC } from "../src/engine/dc.js";
import { readRoll, rollTagged, statLabel } from "./rolls.js";

const NAMES = { criticalSuccess: "Critical success", success: "Success", failure: "Failure", criticalFailure: "Critical failure" };
// Each participant is one actor by UUID, so two unlinked goblins from the same sheet roll apart. An actor's plain id works too.
const actorOf = ({ uuid }) => { const found = game.actors.get(uuid) ?? fromUuidSync(uuid); return found?.documentName === "Token" ? found.actor : found?.documentName === "Actor" ? found : null; };
// The name and presence players may know: the token's name when there is one, and nothing about a token they can't see. A player's character under their own name is known to everyone; one in disguise isn't.
function faceOf({ uuid }, actor) {
    const found = fromUuidSync(uuid), token = found?.documentName === "Token" ? found : actor.token ?? (actor.hasPlayerOwner ? null : actor.getActiveTokens?.(true, true)[0] ?? null);
    const name = token?.name ?? actor.name, known = (token?.playersCanSeeName ?? true) || (actor.hasPlayerOwner && name === actor.name);
    return { name: known ? name : "Someone", gmName: name === actor.name ? name : `${name} (${actor.name})`, hidden: !!token?.hidden };
}
// A creature can hide, or be unmasked, while the card is up. If its token is gone or stands for someone else now, it stays as it was last seen.
const refreshed = (check) => {
    for (const a of check.actors) { const found = fromUuidSync(a.face), actor = found?.documentName === "Token" ? found.actor : found; if (actor?.uuid === a.uuid) Object.assign(a, faceOf({ uuid: a.face }, actor)); }
    return check;
};
const closedFor = (check) => (check.secret ? check.actors.every((a) => check.results[a.id]) : verdictOf(check).done);
let last = Promise.resolve();
const queued = (work) => (last = last.catch(() => {}).then(work));

function verdictText(check, v) {
    if (check.mode === "progress") return `${v.points} ${v.points === 1 ? "point" : "points"} so far`;
    if (check.mode === "opposed") return `${v.sides.a} to ${v.sides.b}${v.done ? v.winner ? `. ${v.winner === "a" ? "The first" : "The second"} side wins.` : ". It's a tie." : ""}`;
    if (check.mode === "individual") return `${v.passed} succeeded`;
    if (check.mode === "lead") return v.done ? `The leader's result: ${NAMES[v.degree].toLowerCase()}` : "Waiting for the leader";
    if (!v.done) return check.mode === "anyone" ? "Waiting for a success" : `${v.passed} of ${v.needed} successes`;
    return v.degree === "success" || v.degree === "criticalSuccess" ? "The group succeeds" : "The group fails";
}
export function verdictOf(check) {
    const results = Object.entries(check.results).map(([actor, r]) => ({ actor, degree: r.degree, side: check.actors.find((a) => a.id === actor)?.side }));
    return groupVerdict(check.mode, results, { pending: check.actors.filter((a) => !check.results[a.id]).map((a) => a.id), needed: check.needed, lead: check.lead });
}
function cardHTML(check) {
    const v = verdictOf(check), secret = check.secret;
    // A secret check stays open until everyone has rolled: closing it at the first success would give the result away.
    const closed = closedFor(check);
    const rows = check.actors.filter((a) => !a.hidden).map((a) => { const r = check.results[a.id]; return `<li data-actor="${esc(a.id)}"><span class="name">${esc(a.name)}${check.lead === a.id ? " (leader)" : ""}</span><span class="result ${r && !secret ? r.degree : ""}">${r ? secret ? "Rolled" : NAMES[r.degree] : "Not rolled"}</span></li>`; }).join("");
    const buttons = closed ? "" : check.stats.map((s, i) => `<button type="button" data-subsystem-roll="${i}">${esc(statLabel(s.stat))}${check.showDC ? ` DC ${s.dc}` : ""}</button>`).join("");
    return `<section class="pf2e-subsystem-check"><header><h3>${esc(check.title)}</h3><p>${esc(GROUP_MODES[check.mode].label)}</p></header>${check.text ? `<p>${esc(check.text)}</p>` : ""}<ul>${rows}</ul><p class="verdict">${secret ? closed ? "Everyone has rolled" : "Waiting for rolls" : esc(verdictText(check, v))}</p><div class="buttons">${buttons}</div></section>`;
}
// spec: { title, text?, mode, actors: [actor id or UUID, or { id, side }], stats: [{ stat, dc: DC spec }], level?, needed?, lead?, secret?, showDC? }
export async function postCheck(spec) {
    if (!game.user.isGM) throw new Error("Only a GM can ask for a group check.");
    if (!Object.hasOwn(GROUP_MODES, spec.mode)) throw new RangeError(`Unknown group check ${spec.mode}`);
    const actors = spec.actors.map((a) => (typeof a === "string" ? { id: a } : a)).map((a, i) => { const actor = actorOf({ uuid: a.id }); if (!actor) throw new Error(`No actor ${a.id}`); return { id: `p${i}`, uuid: actor.uuid, face: a.id.includes(".") ? a.id : actor.uuid, ...faceOf({ uuid: a.id.includes(".") ? a.id : actor.uuid }, actor), side: a.side ?? "a" }; });
    const lead = spec.lead == null ? null : actors.find((a) => a.uuid === actorOf({ uuid: spec.lead })?.uuid)?.id ?? null;
    if (!actors.length || !spec.stats?.length) throw new Error("A group check needs characters and at least one statistic.");
    if (spec.mode === "lead" && !lead) throw new Error("Choose who leads.");
    const level = spec.level ?? game.actors.party?.level ?? 1;
    const check = { title: spec.title || "Group check", text: spec.text ?? "", mode: spec.mode, actors, stats: spec.stats.map((s) => ({ stat: s.stat, dc: resolveDC(s.dc, { level }) })), needed: spec.needed ?? null, lead, secret: !!spec.secret, showDC: !!spec.showDC, results: {} };
    return ChatMessage.create({ content: cardHTML(check), speaker: { alias: "Group check" }, flags: { [MODULE_ID]: { [CHECK_FLAG]: check } } });
}
export async function rollCheck(messageId, index, { actors = null, event = null, skipDialog } = {}) {
    const check = foundry.utils.deepClone(game.messages.get(messageId)?.getFlag(MODULE_ID, CHECK_FLAG)), choice = check?.stats[Number(index)];
    if (!choice) return [];
    // Only a GM's client records results.
    if (!game.users.activeGM) { ui.notifications.warn("No GM is connected to record that. Roll when one is back."); return []; }
    const open = check.actors.filter((a) => !check.results[a.id] && actorOf(a)?.isOwner);
    const chosen = actors ? open.filter((a) => actors.some((x) => actorOf({ uuid: x })?.uuid === a.uuid)) : pickActors(open);
    if (!chosen.length) { ui.notifications.warn("None of your characters still needs to roll. A GM can select a token first."); return []; }
    const rolls = [];
    // Looked up again each time: someone may hide while the roll before is being made.
    for (const a of chosen) { refreshed(check); rolls.push(await rollTagged(actorOf(a), { stat: choice.stat, dc: { value: choice.dc, visible: check.showDC }, secret: check.secret, private: a.hidden, title: check.title, tag: ["check", messageId, a.id, String(index)], event, skipDialog })); }
    return rolls;
}
// Selected tokens win. Otherwise a player's own character, or whatever single one is left.
function pickActors(open) {
    const picked = new Set((canvas.tokens?.controlled ?? []).map((t) => t.actor?.uuid));
    const selected = open.filter((a) => picked.has(a.uuid));
    if (selected.length) return selected;
    const own = open.filter((a) => a.uuid === game.user.character?.uuid);
    return own.length ? own : game.user.isGM && open.length > 1 ? [] : open;
}
async function onRoll(message) {
    if (!isActiveGM()) return;
    const roll = readRoll(message);
    if (roll?.tag[0] !== "check") return;
    const [, id, actorId, index] = roll.tag;
    await queued(async () => {
        const card = game.messages.get(id), check = foundry.utils.deepClone(card?.getFlag(MODULE_ID, CHECK_FLAG));
        if (!check?.actors.some((a) => a.id === actorId) || (check.results[actorId] && !roll.reroll)) return;
        if (!message.author?.isGM && !actorOf(check.actors.find((a) => a.id === actorId))?.testUserPermission(message.author, "OWNER")) return;
        const choice = check.stats[Number(index)], before = closedFor(check);
        const dc = message.flags.pf2e.context.dc?.value;
        const degree = DEGREES.includes(roll.degree) ? roll.degree : Number.isFinite(dc) ? degreeOf({ total: roll.total, die: roll.die, dc }) : null;
        if (!degree || choice?.dc !== dc) return;
        refreshed(check);
        check.results[actorId] = { degree, total: roll.total, stat: choice.stat, messageId: message.id };
        let failed = null;
        try { await card.update({ content: cardHTML(check), flags: { [MODULE_ID]: { [CHECK_FLAG]: check } } }); } catch (error) { failed = error; }
        // Nothing is announced unless the card kept the result.
        if (!foundry.utils.objectsEqual(card.getFlag(MODULE_ID, CHECK_FLAG)?.results ?? {}, check.results)) { ui.notifications.warn("Foundry didn't save that group check result. Roll it again."); if (failed) throw failed; return; }
        if (failed) console.error(MODULE_ID, failed);
        // Told once, when the check closes. A later reroll changes the card, not that.
        if (!before && closedFor(check)) Hooks.callAll(`${MODULE_ID}.checkDone`, id, verdictOf(check));
    });
}
export function startChecks() {
    Hooks.on("createChatMessage", (m) => { onRoll(m).catch((e) => console.error(MODULE_ID, e)); });
    Hooks.on("renderChatMessageHTML", (message, html) => {
        const check = message.getFlag(MODULE_ID, CHECK_FLAG);
        if (check && game.user.isGM && (check.secret || check.actors.some((x) => x.hidden || x.gmName !== x.name))) {
            const note = document.createElement("p"), done = check.actors.filter((x) => check.results[x.id]);
            note.className = "gm-only"; note.textContent = `Only GMs see this. ${verdictText(check, verdictOf(check))}. ${check.actors.filter((x) => !check.results[x.id]).map((x) => `${x.gmName}: not rolled`).concat(done.map((x) => `${x.gmName}: ${NAMES[check.results[x.id].degree]}`)).join(", ")}`;
            html.querySelector(".pf2e-subsystem-check")?.append(note);
        }
        for (const button of html.querySelectorAll("[data-subsystem-roll]")) button.addEventListener("click", (event) => { rollCheck(message.id, button.dataset.subsystemRoll, { event }).catch((e) => console.error(MODULE_ID, e)); });
    });
}
