// Journeys, downtime, duels, rituals and the campaign in Foundry: storage, the players' private copies, rolls and the windows. The rules are in src/records/.
import { MODULE_ID, RECORD_FLAG, SOCKET, isActiveGM, newId } from "./const.js";
import { ask, attemptText, byOf, ops, queued, send } from "./play.js";
import { storeOf } from "./store.js";
import { SubsystemWindow, extras } from "./windows.js";
import { fighters, partyLevel, publicName, sheets } from "./party.js";
import { readRoll, rollTagged, statLabel, statisticFor } from "./rolls.js";
import { Refused } from "../src/engine/commands.js";
import { readLog } from "../src/engine/log.js";
import { KINDS, addEvent, changeSetup, currentSetup, membersOf, newRecord, publicRecord, replaceRoll, sameSetup, stateOf, undoCost } from "../src/records/index.js";
import { events as journeyEvents } from "../src/content/exploration.js";
import { events as leadEvents } from "../src/content/leadership.js";
import { offers } from "../src/content/downtime.js";
import { change } from "../src/campaign/reputation.js";
import { settlement } from "../src/downtime/replay.js";
import { secondaryCasters } from "../src/ritual/replay.js";
import { coins, words } from "../src/ui/parts.js";
import { TRADITIONS } from "../src/duel/rules.js";
import { allRituals, draftFor, dropPlans, issuePlan, openPublicRoll, outcomeFor, rollRitual, saveDC, sendFor, sendResult, sending, sheetCopy, startRituals, stepFrom } from "./rituals.js";

import * as UI from "../src/ui/index.js";
import * as F from "../src/ui/forms.js";

const { DialogV2 } = foundry.applications.api;
const { read, all, create, write, entryOf } = storeOf(RECORD_FLAG, "That record was deleted.");
export const readRecord = read;
export const recordViews = new Map();
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const whole = (v) => (v === "" || v == null ? null : Number(v));
const open = new Map();
const actorName = (id) => game.actors.get(id)?.name ?? "Missing character";
const sure = (title, html) => DialogV2.confirm({ window: { title }, content: `<section class="pf2e-ss standard-form">${html}</section>` });
const changed = (id) => Hooks.callAll(`${MODULE_ID}.recordChanged`, id);

// Shows a form until its values are accepted or it's closed. A refusal keeps what was typed.
async function fill(title, draw, submit, ok = "Save") {
    let values = {}, error = null;
    for (;;) {
        const got = await DialogV2.input({ window: { title }, position: { width: 600 }, classes: ["pf2e-subsystem"], content: draw({ values, error }), ok: { label: ok }, rejectClose: false });
        if (!got) return null;
        try { return (await submit(got)) ?? true; } catch (e) { if (!(e instanceof Refused || e instanceof RangeError)) throw e; values = got; error = e.message; }
    }
}

// Commands, run by the active GM's client.
const gmRecord = (id) => read(id) ?? (() => { throw new Refused("That record is gone."); })();
const store = (id, work) => queued(id, async () => { const next = work(gmRecord(id)); await write(next); return null; });
ops.set("recordCreate", { run: ({ kind, title, setup }) => create(newRecord({ kind, title, setup })) });
ops.set("recordEvent", { run: ({ record, event }) => store(record, (r) => {
    const next = addEvent(r, { ...event, id: newId() });
    if (r.kind === "ritual" && ["check", "primary"].includes(event.type)) dropPlans(record, event.check);
    return next;
}) });
ops.set("recordShare", { run: ({ record, on }) => store(record, (r) => ({ ...r, live: on === true })) });
// A ritual can be corrected as long as every step already taken still counts. opened: the setup the editor started from. If someone changed it since, nothing is saved.
ops.set("recordSetup", { run: async ({ record, opened, setup }) => { let stale = false; await store(record, (r) => {
    if (stale = !sameSetup(r, opened)) return r;
    const next = changeSetup(r, setup);
    if (setup.secret && !r.setup.secret && openPublicRoll(r.id)) ui.notifications.warn("Someone may already have the primary check open as a public roll. It won't count, but its card would be public.");
    return next;
}); return stale ? "stale" : null; } });
// What a ritual roll needs. Players get the DC only as they roll, and only for a character they play.
ops.set("ritualRoll", { player: true, run: ({ record, check, stat }, user) => {
    const r = gmRecord(record);
    if (r.kind !== "ritual" || (!user.isGM && !r.live)) throw new Refused("That ritual isn't open.");
    const { gm, owns } = byOf(user);
    return issuePlan(r, user.id, check, stat, (actor) => gm || owns(actor));
} });
ops.set("recordViews", { player: true, run: (args, user) => { sendRecords([user]); return null; } });
ops.set("recordPropose", { player: true, run: ({ record, actor, text }, user) => store(record, (r) => {
    if (!r.live || r.kind !== "downtime") throw new Refused("That downtime isn't open to ideas.");
    if (!byOf(user).owns(actor)) throw new Refused("That isn't your character.");
    return addEvent(r, { id: newId(), type: "propose", actor, read: String(text ?? "").trim().slice(0, 500) });
}) });

function sendRecords(users = game.users.filter((u) => u.active && !u.isGM), only = null) {
    if (!isActiveGM()) return;
    for (const user of users) if (!user.isGM) {
        const owns = byOf(user).owns;
        const list = (only ? [only] : all()).map((r) => { if (!r.live) return { id: r.id, gone: true }; const copy = publicRecord(r, membersOf(r).filter(owns)); const names = Object.fromEntries(copy.members.map((id) => [id, publicName(game.actors.get(id))])); return { ...copy, names, title: r.kind === "duel" ? Object.values(names).join(" vs. ") : copy.title }; });
        send({ kind: "records", list, all: !only }, [user.id]);
    }
}

// Rolls: a downtime check against its DC, or a duelist's private initiative.
async function rollWork(record, project, event) {
    const p = stateOf(record).projects.find((x) => x.id === project);
    if (p?.status !== "waiting") throw new Refused("That project isn't waiting for a roll.");
    return rollTagged(game.actors.get(p.actor), { stat: p.kind === "craft" ? "crafting" : p.terms.skill, dc: { value: p.targetDC, visible: false }, private: true, title: p.title, tag: ["record", record.id, "work", p.id, newId()], event });
}
// A roll belongs to the round it was made in, even if it arrives late.
const roundOf = (id) => (game.user.isGM ? stateOf(read(id)) : recordViews.get(id).view).round;
export const rollInitiative = (record, actor, stat, { event = null, skipDialog } = {}) => rollTagged(game.actors.get(actor), { stat, private: true, title: "Dueling initiative", tag: ["record", record, "initiative", actor, newId(), stat, String(roundOf(record))], event, skipDialog });
async function rollCheckOf(record, d, event) { const plan = await ask("ritualRoll", { record, check: d.check || null, stat: d.stat || null }); return rollRitual(record, plan, { event }); }
const trained = (actor, stat) => (statisticFor(actor, stat)?.rank ?? 0) > 0;
async function ritualRolled(id, roll, message) {
    // Hero Points and other fortune effects can't change a ritual's checks.
    if (roll.reroll) { if (read(id)?.kind === "ritual") ui.notifications.warn("Fortune effects can't change a ritual's checks, so the first roll stands. To use this one, undo the first in the ritual's history and enter the result."); return; }
    let step = null;
    await attemptText(() => store(id, (r) => {
        const { gm, owns } = byOf(message.author);
        const found = stepFrom(r, roll, message, (actor) => gm || (r.live && owns(actor))); if (!found) return r;
        const next = addEvent(r, found); dropPlans(id, found.check); step = found; return next;
    }));
    const held = step?.type === "primary" ? read(id) : null, s = held ? stateOf(held) : null;
    if (!s?.result || s.result.rolled === s.result.final) return;
    // PF2e's card shows the die's own result. Say so when a secondary caster has lowered it.
    await ChatMessage.create({
        content: `<p><strong>${esc(s.name)}</strong>: ${s.modifier.steps < -1 ? "critical failures on the secondary checks lower" : "a critical failure on a secondary check lowers"} the result to ${esc(words(s.result.final).toLowerCase())}.</p>`,
        speaker: { alias: "Subsystems" }, ...(s.secret || !held.live ? { whisper: ChatMessage.getWhisperRecipients("GM").map((u) => u.id) } : {})
    });
}
async function onRoll(message) {
    if (!isActiveGM()) return;
    const roll = readRoll(message);
    if (roll?.tag[0] !== "record") return;
    const [, id, what, about, attempt, stat, round] = roll.tag;
    if (what === "ritual") return ritualRolled(id, roll, message);
    if (read(id) && read(id).kind !== (what === "initiative" ? "duel" : "downtime")) return;
    if (!message.author?.isGM && !(what === "initiative" && read(id)?.live && byOf(message.author).owns(about))) return;
    await attemptText(() => store(id, (r) => {
        if (what === "initiative") {
            const event = { total: roll.total, messageId: message.id };
            if (roll.reroll) return replaceRoll(r, attempt, { ...event, id: `${attempt}-${newId()}` });
            return addEvent(r, { ...event, id: attempt, type: "initiative", round: Number(round), actor: about, stat, trained: trained(game.actors.get(about), stat) });
        }
        if (!roll.degree) return r;
        if (roll.reroll) return replaceRoll(r, attempt, { degree: roll.degree, messageId: message.id, id: `${attempt}-${newId()}` });
        return addEvent(r, { id: attempt, type: "result", project: about, degree: roll.degree, messageId: message.id });
    }));
}

const catalog = { journey: journeyEvents, lead: leadEvents };
// Players read this in chat. Everything else about an event stays with the GM.
const share = (e) => ChatMessage.create({ content: `<section class="pf2e-subsystem-check"><header><h3>${esc(e.title)}</h3></header><p>${esc(e.read)}</p></section>`, speaker: { alias: "Subsystems" } });
const eventActions = (prefix) => {
    const of = (d) => catalog[prefix].find((e) => e.id === d.event) ?? (() => { throw new Refused("That event is gone."); })();
    return {
        [`${prefix}Share`]: async (w, d) => { const e = of(d); if (prefix === "journey") await w.add({ type: "share", title: e.title, read: e.read }); await share(e); },
        [`${prefix}Check`]: (w, d) => { const e = of(d), way = e.approaches[Number(d.index)], lore = way.stat.startsWith("lore:"); extras.groupCheck({ title: `${e.title}: ${way.label}`, "way.0.stat": lore ? "lore" : way.stat, "way.0.lore": lore ? way.stat.slice(5) : "", "way.0.type": "level", "way.0.adjust": way.adjust ?? "standard" }); },
        [`${prefix}Idea`]: (w, d) => extras.groupCheck({ title: of(d).title })
    };
};
const tasks = (d) => Object.entries(d).filter(([k, v]) => k.startsWith("activity.") && v).map(([k, v]) => ({ actor: k.slice(9), activityId: v }));

// What each button does. w: the window, with its record and state; add(event) records a step.
const ACTIONS = {
    journey: {
        journeyMarch: async (w) => { if (await sure("Forced march", "<p>The party can only Travel today. Anyone who marches for more days in a row than their Constitution modifier (at least 1) becomes fatigued.</p>")) await w.add({ type: "march" }); },
        journeyRest: (w) => w.add({ type: "day", rest: true }), journeyDay: (w) => w.add({ type: "day" }),
        journeyEnter: (w) => fill("Next hex", (x) => F.hexForm({ ...x, hex: w.state.hex }), (f) => w.add({ type: "enter", hex: F.readHex(f) }), "Enter"),
        journeyHex: async (w, d) => {
            const picked = d.activity === "individual" ? tasks(d) : [];
            if (d.activity === "individual" && !picked.length) throw new Refused("Choose at least one character's task.");
            await w.add({ type: "hex", activity: d.activity, ...(picked.length ? { assignments: picked } : {}) });
        },
        journeyInterval: (w, d) => w.add({ type: "interval", minutes: whole(d.minutes), assignments: tasks(d) }),
        journeyMap: (w) => w.add({ type: "map" }),
        ...eventActions("journey")
    },
    downtime: {
        downProject: async (w, d) => {
            const people = w.state.party.map((m) => ({ id: m.id, name: actorName(m.id) })), idea = w.state.proposals.find((p) => p.id === d.proposal);
            let data = d.offer ? structuredClone(offers.find((o) => o.id === d.offer)) : null;
            if (!data) { const kind = await fill("New project", (x) => F.workForm({ ...x, roster: people, actor: d.actor }), (f) => ({ kind: f.kind, actor: f.actor }), "Next"); if (!kind) return; data = { ...kind, title: idea?.read.slice(0, 60) ?? "", read: idea?.read ?? "", days: 1, terms: {} }; }
            data = { ...data, actor: d.actor ?? data.actor ?? people[0]?.id };
            await fill("Project", (x) => F.projectForm({ ...x, data, roster: people, statLabel }), (f) => w.add({ type: "project", data: F.readProject(f, data, newId()), ...(idea ? { proposal: idea.id } : {}) }));
        },
        downSchedule: (w, d) => w.add({ type: "schedule", project: d.project, start: whole(d.start), days: whole(d.days) }),
        downAdvance: (w, d) => w.add({ type: "advance", days: whole(d.days) }),
        downPause: (w, d) => w.add({ type: "pause", project: d.project }),
        downFinish: async (w, d) => { if (await sure("Finish now", "<p>End this work now? A Crafter pays what's left of the price.</p>")) await w.add({ type: "finish", project: d.project }); },
        downRoll: (w, d, event) => rollWork(w.record, d.project, event),
        downResult: (w, d) => w.add({ type: "result", project: d.project, degree: d.degree || null, gm: d.gm ?? "", read: d.read ?? "" }),
        downBill: (w, d) => fill("Living costs", (x) => F.billForm({ ...x, day: w.state.day, from: Math.max(0, ...w.state.bills.filter((b) => b.actor === d.actor).map((b) => b.end)) + 1 }), (f) => w.add(F.readBill(f, d.actor))),
        downSettle: async (w, d) => {
            const by = game.user.id, confirmed = JSON.parse(JSON.stringify(settlement(w.state, { item: d.item, by }))), change = [confirmed.amountCp ? coins(confirmed.amountCp) : "", confirmed.hp ? `${confirmed.hp} Hit Points` : ""].filter(Boolean).join(" and ") || "no coins or Hit Points";
            if (await sure("Confirm", `<p>Have you already made this change on the character sheet: ${change}? This only records it.</p>`)) await w.add({ type: "settle", item: d.item, by, confirmed });
        },
        downHistory: (w) => w.history()
    },
    duel: {
        duelRoll: (w, d, event) => rollInitiative(w.scene, d.actor, d.stat, { event }),
        duelRecord: (w, d, event, { round } = w.state) => fill("Initiative", F.initiativeForm, (f) => { const total = whole(f.total); if (total == null) throw new Refused("Enter the total."); return w.add({ type: "initiative", round, actor: d.actor, stat: d.stat, total, trained: !!f.trained }); }),
        duelFocus: (w, d) => fill("Change focus", F.focusForm, (f) => { const skill = Object.keys(TRADITIONS).find((k) => TRADITIONS[k] === f.tradition); return w.add({ type: "focus", actor: d.actor, tradition: f.tradition, trained: trained(game.actors.get(d.actor), skill) }); }),
        duelSecond: (w, d) => w.add({ type: "second", actor: d.actor }), duelTie: (w, d) => w.add({ type: "tie", actor: d.first }), duelNext: (w) => w.add({ type: "next" }),
        duelEnd: async (w, d) => { if (await sure("End the duel", `<p>${d.winner ? `${esc(actorName(d.winner))} wins?` : "Call it a draw?"}</p>`)) await w.add({ type: "end", why: d.why, winner: d.winner ?? null }); }
    },
    ritual: {
        ritualTime: (w, d) => w.add({ type: "time", amount: whole(d.amount), unit: d.unit }), ritualAssign: (w, d) => w.add({ type: "assign", check: d.check, actor: d.actor || null }),
        ritualWaive: async (w, d) => { if (await sure("No check", "<p>Go on without this secondary check? It neither helps nor hinders.</p>")) await w.add({ type: "waive", check: d.check }); },
        ritualRoll: (w, d, event) => rollCheckOf(w.scene, d, event),
        ritualResult: (w, d) => w.add(d.check ? { type: "check", check: d.check, stat: d.stat, degree: d.degree, actor: d.actor } : { type: "primary", degree: d.degree, actor: d.actor, stat: d.stat }),
        ritualCost: async (w) => { const c = w.state.cost; if (await sure("Components ready", `<p>${esc(c.text)}${c.cp ? ` (${coins(c.cp)})` : ""}</p><p>The ritual uses them up when the primary check is rolled. Take them off the character's sheet yourself.</p>`)) await w.add({ type: "cost", cost: { text: c.text ?? "", cp: c.cp ?? null } }); },
        ritualEnd: (w) => fill("Stop the ritual", (x) => F.wordsForm({ ...x, label: "What players see, if anything" }), (f) => w.add({ type: "end", read: f.read ?? "" }), "Stop"),
        ritualTell: (w) => fill("Tell the players", (x) => F.wordsForm({ ...x, label: "Every player will see this" }), (f) => w.add({ type: "tell", read: f.read ?? "" }), "Share"),
        ritualCard: async (w) => { const s = w.state, item = sheetCopy(s); if (!item) throw new Refused("The ritual isn't on the leader's sheet."); await item.toMessage(null, { data: { castRank: s.rank } }); },
        // Reserved in the record before anything is applied, so a result can't be applied twice, whatever goes wrong in between.
        ritualSend: async (w) => {
            const s = w.state, send = sendFor(s, () => {}); if (send?.step !== "ready") throw new Refused("There is nothing to send.");
            const targets = [...game.user.targets].map((t) => t.document ?? t).filter((t) => t.actor).map((t) => ({ uuid: t.uuid, actor: t.actor.uuid, name: t.name })), hidden = s.secret || !w.record.live;
            const casters = [s.primary.actor, ...secondaryCasters(s)].map(actorName).join(", "), secret = hidden ? `<p>${s.secret ? "This result is secret." : "This ritual isn't shared with players."} The Spell module keeps its cards and rolls with the GM, but players can see changes to their own characters.</p>` : "";
            if (!(await sure(send.mode === "note" ? "Add the ritual's note" : "Apply the ritual's result", `<p><b>${esc(s.name)}</b>: ${esc(words(s.result.final).toLowerCase())}</p><p>Casters: ${esc(casters)}</p><p>Targets: ${esc(targets.map((t) => t.name).join(", ") || "none")}</p>${secret}`))) return;
            const key = newId(); let done, mine;
            sending.add(key);
            try {
                await w.add({ type: "send", key, primary: s.primaryId, degree: s.result.final, mode: send.mode, by: game.user.id });
                for (let i = 0; w.state.send?.key !== key; i++) { if (i > 50) throw new Refused("The ritual couldn't be updated. Nothing was applied."); await new Promise((r) => setTimeout(r, 100)); }
                // Only ever this sending: another GM may have cleared it and started their own by the time it ends.
                mine = w.state.send.id;
                const clear = () => w.add({ type: "void", target: mine, clear: true }).catch((x) => console.warn(MODULE_ID, x));
                try { done = await sendResult(key, w.state, { targets, live: w.record.live && !hidden }); } catch (e) { await clear(); if (!(e instanceof Refused)) console.error(MODULE_ID, e); throw new Refused(e.message); }
                if (done.status === "cancelled") await clear();
                else if (done.status === "applied") await w.add({ type: "sent", key });
                else throw new Refused(`${done.reason} Some of it may already be on the characters.`);
            } finally { sending.delete(key); changed(w.scene); }
        },
        ritualSent: (w, d) => w.add({ type: "sent", key: d.key, hand: true }),
        ritualUnsent: async (w, d) => { if (await sure("Clear and try again", "<p>First remove anything the Spell module already put on the characters. Then you can apply the result again.</p>")) await w.add({ type: "void", target: d.event, clear: true }); },
        ritualEdit: (w) => editRitual(w.record), ritualHistory: (w) => w.history()
    },
    campaign: {
        campaignDays: async (w, d) => {
            if (Number(d.day) !== w.state.day) throw new Refused("The day has changed. Check it and try again.");
            const days = whole(d.days), to = w.state.day + days, due = w.state.threads.filter((t) => t.closed == null && t.due != null && t.due >= w.state.day && t.due <= to);
            if (await sure("Time passes", `<p>Move to day ${esc(to)}?</p>${due.length ? `<p>These come due:</p><ul>${due.map((t) => `<li>${esc(t.title)}, day ${esc(t.due)}</li>`).join("")}</ul>` : ""}`)) await w.add({ type: "days", days });
        },
        campaignHistory: (w) => w.history(),
        campaignThread: (w) => fill("New thread", (x) => F.threadForm({ ...x, day: w.state.day }), (f) => w.add({ type: "thread", data: F.readThread(f, newId()) })),
        campaignClose: (w, d) => { const t = w.state.threads.find((x) => x.id === d.thread); return fill("Close thread", (x) => F.wordsForm({ ...x, label: t.shown ? "How it ended. Players will see this." : "How it ended. Players see this if you share the thread." }), (f) => w.add({ type: "close", thread: d.thread, read: f.read ?? "" }), "Close thread"); },
        campaignShow: async (w, d) => { const x = [...w.state.groups, ...w.state.threads].find((y) => y.id === d.target); if (await sure("Show to players", `<p>Players will see:</p><p><strong>${esc(x.name ?? x.title)}</strong></p><p>${esc(x.read)}</p>${x.outcome ? `<p>${esc(x.outcome)}</p>` : ""}`)) await w.add({ type: "show", target: d.target, on: true }); },
        campaignHide: (w, d) => w.add({ type: "show", target: d.target, on: false }),
        campaignPoints: (w, d) => fill("Correct standing", (x) => F.pointsForm({ ...x, points: w.state.groups.find((g) => g.id === d.group).points }), (f) => w.add({ type: "reputation", group: d.group, points: whole(f.points), reason: f.reason ?? "" })),
        campaignFound: (w) => fill("Found an organization", F.organizationForm, (f) => w.add({ type: "organization", data: F.readOrganization(f) })),
        campaignNote: (w, d) => w.add({ type: "note", gm: d.gm ?? "" }),
        campaignShareNote: (w) => fill("Player update", (x) => F.wordsForm({ ...x, label: "Every player will see this" }), (f) => w.add({ type: "note", read: f.read ?? "" }), "Share"),
        reputationAdd: (w) => fill("New group", F.groupForm, (f) => w.add({ type: "group", data: F.readGroup(f, newId()) })),
        reputationChange: async (w, d) => {
            const g = w.state.groups.find((x) => x.id === d.group), event = { type: "favor", group: d.group, kind: d.kind, size: d.size, ...(d.ruinous === "true" ? { ruinous: true } : {}) }, next = change(g.points, event);
            await fill("Change standing", (x) => F.wordsForm({ ...x, label: `${g.name}: ${g.points} to ${next.points}. Reason, for you`, name: "reason" }), (f) => w.add({ ...event, reason: f.reason ?? "" }));
        },
        reputationCustom: (w, d) => fill("Change standing", F.favorForm, (f) => w.add(F.readFavor(f, d.group))),
        leadRecruit: (w, d) => w.add({ type: "recruit", delta: whole(d.count) }), leadLose: (w, d) => w.add({ type: "recruit", delta: -whole(d.count) }),
        leadBase: (w) => fill("Base of operations", (x) => F.wordsForm({ ...x, label: "What and where it is", name: "base", start: w.state.organization.base }), (f) => w.add({ type: "base", base: f.base ?? "" })),
        ...eventActions("lead")
    }
};

const SCREENS = {
    journey: (w) => UI.journey({ state: w.state, names: w.names, assignments: w.state.tasks, level: partyLevel(), statLabel }),
    downtime: (w) => UI.downtime({ state: w.state, names: w.names }), duel: (w) => UI.duel({ state: w.state, names: w.names, statLabel }),
    ritual: (w) => UI.ritual({ state: w.state, names: w.names, people: fighters(), statLabel, outcome: outcomeFor(w.state, () => w.rendered && w.render()), saveDC: saveDC(w.state), onSheet: !!sheetCopy(w.state), send: sendFor(w.state, () => w.rendered && w.render()) }),
    campaign: (w) => UI.campaign({ state: w.state, level: partyLevel(), statLabel })
};
const button = (name, label, data = "") => `<button type="button" data-do="${name}"${data}>${label}</button>`;
const titlesOf = (s) => Object.fromEntries([...(s.checks ?? []).map((c) => ({ id: c.id, title: c.stats.map(statLabel).join(" or ") })), ...(s.projects ?? []), ...(s.groups ?? []), ...(s.threads ?? [])].map((x) => [x.id, x.title ?? x.name]));
class RecordWindow extends SubsystemWindow {
    get record() { return read(this.scene); }
    get state() { return stateOf(this.record); }
    get names() { return Object.fromEntries(membersOf(this.record).map((id) => [id, actorName(id)])); }
    get title() { return this.record?.title ?? "Record"; }
    add(event) { return ask("recordEvent", { record: this.scene, event }); }
    history() { this.past = true; return this.render(); }
    html() {
        const r = this.record;
        if (this.past) {
            const titles = titlesOf(this.state);
            return F.history({ title: r.title, entries: readLog(r.events).live.map((e) => F.describe(e, this.names, titles)) });
        }
        const map = r.kind === "journey" && !this.state.mapped && this.state.scouted >= this.state.scoutCost ? button("journeyMap", "Mark hex as mapped") : "";
        const bar = `<div class="ss-row ss-record">${button("share", r.live ? "Stop sharing" : "Share with players", ` data-on="${!r.live}"`)}${["journey", "duel", "ritual"].includes(r.kind) ? button("history", "History") : ""}${r.kind === "ritual" && !this.state.result && !this.state.ended ? button("ritualEdit", "Edit") : ""}${map}</div>`;
        return SCREENS[r.kind](this).replace(/<\/header>/, `</header>${bar}`);
    }
    async act(name, d, event) {
        const r = this.record;
        if (!r) throw new Refused("That record is gone.");
        if (name === "share") return ask("recordShare", { record: r.id, on: d.on === "true" });
        if (name === "history") return this.history();
        if (name === "historyBack") { this.past = false; return this.render(); }
        if (name === "undo") {
            // Undoing "applied" undoes the sending it belongs to.
            const send = r.kind === "ritual" ? this.state.send : null, clicked = r.events.find((e) => e.id === d.event), target = send?.done && clicked?.type === "sent" && clicked.key === send.key ? send.id : d.event;
            const lost = undoCost(r, target), sent = send?.done && [target, ...lost].includes(send.id), entries = readLog(r.events).live.filter((e) => lost.includes(e.id)).map((e) => F.describe(e, this.names, titlesOf(this.state)));
            if ((entries.length || sent) && !(await sure("Undo", `${entries.length ? `<p>Undoing this also cancels what depended on it:</p><ul>${entries.map((e) => `<li>${esc(e.what)}</li>`).join("")}</ul>` : ""}${sent ? "<p>What the Spell module put on the characters stays there. Remove it yourself.</p>" : ""}`))) return null;
            return this.add({ type: "void", target });
        }
        if (!Object.hasOwn(ACTIONS[r.kind], name)) throw new Error(`No action ${name}`);
        return ACTIONS[r.kind][name](this, d, event);
    }
    _onClose(options) { super._onClose(options); open.delete(this.scene); }
}
const CARDS = {
    journey: (v, more) => UI.journeyPlayer({ view: v.view, ...more }), downtime: (v, more) => UI.downtimePlayer({ view: v.view, ...more }),
    duel: (v, more) => UI.duelPlayer({ view: v.view, ...more, statLabel }), ritual: (v, more) => UI.ritualPlayer({ view: v.view, ...more, statLabel }), campaign: (v) => UI.campaignPlayer({ view: { ...v.view, title: v.title } })
};
class PlayerRecordWindow extends SubsystemWindow {
    static DEFAULT_OPTIONS = { position: { width: 520, height: 640 } };
    get view() { return recordViews.get(this.scene); }
    get title() { return this.view?.title ?? "Record"; }
    html() { const v = this.view; return CARDS[v.kind](v, { names: v.names, myActors: v.members.filter((id) => game.actors.get(id)?.isOwner) }); }
    async act(name, d, event) {
        if (name === "downPropose") return ask("recordPropose", { record: this.scene, actor: d.actor, text: d.text });
        if (name === "duelRoll") return rollInitiative(this.scene, d.actor, d.stat, { event });
        if (name === "ritualRoll") return rollCheckOf(this.scene, d, event);
        throw new Error(`No action ${name}`);
    }
    _onClose(options) { super._onClose(options); open.delete(this.scene); }
}
export function openRecord(id) {
    if (!(game.user.isGM ? read(id) : recordViews.get(id))) { ui.notifications.warn("That record isn't available."); return null; }
    if (!open.has(id)) open.set(id, new (game.user.isGM ? RecordWindow : PlayerRecordWindow)(id));
    const app = open.get(id); app.render({ force: true }); return app;
}
export const listRecords = () => (game.user.isGM ? all() : [...recordViews.values()]).map((r) => ({ id: r.id, kind: r.kind, title: r.title, note: game.user.isGM ? (r.live ? "Shared with players" : "Hidden from players") : "Shared with you" }));
export async function removeRecord(id) { await entryOf(id)?.delete(); }
// Two steps: which ritual, then everything read from it, for the GM to check and change.
async function newRitual() {
    const people = fighters().map((p) => ({ ...p, level: game.actors.get(p.id).level })), rituals = await allRituals(people); let read = null;
    if (!(await fill("New ritual", (x) => F.ritualPickForm({ ...x, rituals, people }), async (f) => { read = await draftFor(F.readRitualPick(f)); }, "Next"))) return null;
    return fill(read.ritual.name, (x) => F.ritualForm({ ...x, draft: read.draft, ritual: read.ritual, people, statLabel }), (f) => ask("recordCreate", { kind: "ritual", title: read.ritual.name, setup: F.readRitual(f, read.draft) }), "Create");
}
async function editRitual({ id }) {
    for (;;) {
        const record = read(id); if (!record) throw new Refused("That record is gone.");
        const people = fighters().map((p) => ({ ...p, level: game.actors.get(p.id).level })), opened = currentSetup(record), draft = { notes: [], setup: opened };
        const got = await fill(record.title, (x) => F.ritualForm({ ...x, draft, ritual: null, people, statLabel }), (f) => ask("recordSetup", { record: id, opened, setup: F.readRitual(f, draft) }));
        if (got !== "stale") return got;
        ui.notifications.warn("Someone changed the ritual while you were editing it. Here it is as it is now. Make your changes again.");
    }
}
// Asks for what a new record needs. Resolves to its id, or null.
export function newRecordForm(kind) {
    if (!Object.hasOwn(KINDS, kind)) throw new Refused("Unknown kind of record.");
    if (kind === "ritual") return newRitual();
    const people = kind === "duel" ? fighters() : sheets(), made = (title, setup) => ask("recordCreate", { kind, title, setup });
    const forms = {
        journey: [(x) => F.journeyForm({ ...x, roster: people }), (f) => made(f.title, F.readJourney(f, people))],
        downtime: [(x) => F.downtimeForm({ ...x, roster: people }), (f) => made(f.title, F.readDowntime(f, people))],
        duel: [(x) => F.duelForm({ ...x, people }), (f) => { const setup = F.readDuel(f); return made(setup.duelists.map((id) => publicName(game.actors.get(id))).join(" vs. "), setup); }],
        campaign: [F.titleForm, (f) => made(f.title, { title: String(f.title ?? "").trim() })]
    };
    return fill(`New ${KINDS[kind].label.toLowerCase()}`, ...forms[kind], "Create");
}

export function startRecords() {
    game.socket.on(SOCKET, (data, senderId) => {
        if (data?.kind !== "records" || game.user.isGM || !game.users.get(senderId)?.isGM) return;
        const before = new Set(recordViews.keys());
        if (data.all) recordViews.clear();
        for (const v of data.list) { if (v.gone) recordViews.delete(v.id); else recordViews.set(v.id, v); changed(v.id); }
        for (const id of before) if (!recordViews.has(id)) changed(id);
        // One that has just been shared opens for the players in it. On joining, the list has them.
        if (!data.all) for (const v of data.list) if (!v.gone && !before.has(v.id) && v.members.some((a) => game.actors.get(a)?.isOwner)) openRecord(v.id);
    });
    startRituals();
    Hooks.on("createChatMessage", (m) => { onRoll(m).catch((e) => console.error(MODULE_ID, e)); });
    const touched = (entry) => { if (!game.user.isGM || !entry.getFlag(MODULE_ID, RECORD_FLAG)) return; changed(entry.id); const r = read(entry.id); if (r) sendRecords(undefined, r); };
    Hooks.on("createJournalEntry", touched); Hooks.on("updateJournalEntry", touched);
    Hooks.on("deleteJournalEntry", (entry) => { if (!game.user.isGM || !entry.getFlag(MODULE_ID, RECORD_FLAG)) return; changed(entry.id); if (isActiveGM()) send({ kind: "records", list: [{ id: entry.id, gone: true }] }, game.users.filter((u) => u.active && !u.isGM).map((u) => u.id)); });
    Hooks.on(`${MODULE_ID}.recordChanged`, (id) => { const app = open.get(id); if (app) { if (game.user.isGM ? read(id) : recordViews.has(id)) app.render(); else app.close(); } Hooks.callAll(`${MODULE_ID}.changed`, null); });
    if (!game.user.isGM && game.users.activeGM) ask("recordViews").catch(() => {});
    if (isActiveGM()) sendRecords();
    // Who can apply a ritual's result may have changed too.
    Hooks.on("userConnected", () => setTimeout(() => { sendRecords(); if (game.user.isGM) for (const id of open.keys()) if (read(id)?.kind === "ritual") changed(id); }, 500));
}
