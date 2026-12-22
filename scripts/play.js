// Live play. One GM's client changes scenes; everyone else asks it. Players get only their own copy, by named recipient.
import { FLAG, MODULE_ID, SOCKET, isActiveGM, newId } from "./const.js";
import { allScenes, createEntry, readScene, writeScene } from "./store.js";
import { PLAYER_COMMANDS, Refused, newRecord, rollFor, run, stateOf } from "../src/engine/commands.js";
import { publicView } from "../src/engine/project.js";
import { degreeOf } from "../src/engine/degree.js";
import { readRoll, rollTagged } from "./rolls.js";

export const views = new Map();
// Other files add commands here: name -> { player: whether players may ask for it, run(args, user) }.
export const ops = new Map();
const asks = new Map(), queues = new Map();
export const byOf = (user) => ({ gm: user.isGM, owns: (id) => !!game.actors.get(id)?.testUserPermission(user, "OWNER") });
const changed = (id, quiet = false) => Hooks.callAll(`${MODULE_ID}.changed`, id, quiet);
export const send = (data, recipients) => { if (recipients.length) game.socket.emit(SOCKET, data, { recipients }); };

// One change at a time for each scene, so two quick clicks can't overwrite each other.
export function queued(id, work) {
    const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
    queues.set(id, next); next.catch(() => {}).finally(() => { if (queues.get(id) === next) queues.delete(id); });
    return next;
}
const handle = (op, args, user) => {
    if (ops.has(op)) { if (!user.isGM && !ops.get(op).player) throw new Refused("Only the GM can do that."); return ops.get(op).run(args, user); }
    if (op === "create") { if (!user.isGM) throw new Refused("Only the GM can do that."); return createEntry(newRecord(args.setup, "new")); }
    if (op === "views") { sendViews([user]); return null; }
    return queued(args.scene, async () => {
        const record = readScene(args.scene);
        if (!record) throw new Refused("That scene is gone.");
        if (op === "roll") return { ...rollFor(record, args, byOf(user)), attempt: newId() };
        await writeScene(run(record, op, { ...args, id: newId() }, byOf(user)));
        return null;
    });
};
// Runs here on the active GM's client, or asks that client. Resolves to the answer, or throws Refused with a sentence to show.
export async function ask(op, args = {}) {
    if (isActiveGM()) return handle(op, args, game.user);
    const gm = game.users.activeGM;
    if (!gm) throw new Refused("This needs a GM online.");
    const id = newId();
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { asks.delete(id); reject(new Refused("The GM's Foundry didn't answer. Try again.")); }, 10_000);
        asks.set(id, { resolve, reject, timer, gm: gm.id }); send({ kind: "ask", id, op, args }, [gm.id]);
    });
}
export const attemptText = async (work) => { try { return await work(); } catch (error) { if (!(error instanceof Refused)) console.error(MODULE_ID, error); ui.notifications.warn(error instanceof Refused ? error.message : "Something went wrong. The console has the details."); return null; } };

function sendViews(users = game.users.filter((u) => u.active && !u.isGM), only = null) {
    if (!isActiveGM()) return;
    const records = only ? [only] : allScenes();
    for (const user of users) if (!user.isGM) {
        const owns = byOf(user).owns;
        const list = records.map((r) => r.live ? publicView({ ...r, state: stateOf(r) }, { actors: r.setup.party.filter(owns) }) : { id: r.id, gone: true });
        send({ kind: "views", list, all: !only }, [user.id]);
    }
}
async function onSocket(data, senderId) {
    const from = game.users.get(senderId);
    if (!from) return;
    if (data?.kind === "ask" && isActiveGM()) {
        let reply;
        try {
            if (!from.isGM && !ops.get(data.op)?.player && ![...PLAYER_COMMANDS, "roll", "views"].includes(data.op)) throw new Refused("Only the GM can do that.");
            reply = { value: await handle(data.op, data.args ?? {}, from) };
        } catch (error) { if (!(error instanceof Refused)) console.error(MODULE_ID, error); reply = { refused: error instanceof Refused ? error.message : "Something went wrong on the GM's side." }; }
        send({ kind: "reply", id: data.id, ...reply }, [senderId]);
    } else if (data?.kind === "reply") {
        const held = asks.get(data.id);
        if (!held || held.gm !== senderId) return;
        clearTimeout(held.timer); asks.delete(data.id);
        if (data.refused) held.reject(new Refused(data.refused)); else held.resolve(data.value);
    } else if (data?.kind === "views" && from.isGM && !game.user.isGM) {
        if (data.all) views.clear();
        // On joining, only the newest running scene with one of this player's characters opens by itself. The list has the rest.
        const newest = data.all ? data.list.findLast((v) => v.status === "running" && v.party.some((a) => game.actors.get(a)?.isOwner)) : null;
        for (const v of data.list) { if (v.gone) views.delete(v.id); else views.set(v.id, v); changed(v.id, data.all && v !== newest); }
        if (data.all) changed(null);
    }
}

// Rolls an option for a character this user plays.
export async function rollOption(scene, actorId, node, approach, { event = null, skipDialog } = {}) {
    const plan = await ask("roll", { scene, actor: actorId, node, approach });
    return rollTagged(game.actors.get(actorId), { ...plan, tag: ["scene", scene, plan.discover ? "discover" : "attempt", node, approach, plan.attempt, actorId], event, skipDialog });
}
async function onRoll(message) {
    if (!isActiveGM()) return;
    const roll = readRoll(message);
    if (roll?.tag[0] !== "scene") return;
    const [, scene, kind, node, approach, attempt, actor] = roll.tag;
    // The id a message claims counts only when its author plays that character.
    if (!message.author?.isGM && !byOf(message.author).owns(actor)) return;
    await attemptText(() => queued(scene, async () => {
        const record = readScene(scene);
        if (!record) return;
        if (roll.reroll) { if (roll.degree) await writeScene(run(record, "reroll", { id: `${attempt}-${newId()}`, was: attempt, degree: roll.degree, messageId: message.id }, { gm: true })); return; }
        const plan = rollFor(record, { actor, node, approach }, byOf(message.author));
        // PF2e's own result holds unless the DC moved between the click and the roll.
        const same = message.flags.pf2e.context.dc?.value === plan.dc.value;
        const degree = same && roll.degree ? roll.degree : degreeOf({ total: roll.total, die: roll.die, dc: plan.dc.value });
        await writeScene(run(record, kind === "discover" ? "discover" : "attempt", { id: attempt, actor, node, approach, degree, messageId: message.id }, { gm: true }));
    }));
}

export function startPlay() {
    game.socket.on(SOCKET, (data, senderId) => { onSocket(data, senderId).catch((e) => console.error(MODULE_ID, e)); });
    Hooks.on("createChatMessage", onRoll);
    // Players hear about scenes only through their own copy, never from the journal.
    const touched = (entry) => { if (!game.user.isGM || !entry.getFlag(MODULE_ID, FLAG)) return; changed(entry.id); const r = readScene(entry.id); if (r) sendViews(undefined, r); };
    Hooks.on("createJournalEntry", touched); Hooks.on("updateJournalEntry", touched);
    Hooks.on("deleteJournalEntry", (entry) => { if (game.user.isGM && entry.getFlag(MODULE_ID, FLAG)) { changed(entry.id); if (isActiveGM()) send({ kind: "views", list: [{ id: entry.id, gone: true }] }, game.users.filter((u) => u.active && !u.isGM).map((u) => u.id)); } });
    if (!game.user.isGM && game.users.activeGM) ask("views").catch(() => {});
    // A GM who joins or takes over sends everyone a fresh copy.
    if (isActiveGM()) sendViews();
    Hooks.on("userConnected", () => setTimeout(() => sendViews(), 500));
}
