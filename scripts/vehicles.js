// Driving a vehicle on the map. Its state is a flag on its token. The active GM's client makes every change; the pilot's player asks for it.
import { MODULE_ID, isActiveGM, newId } from "./const.js";
import { ask, attemptText, byOf, ops, queued } from "./play.js";
import { SubsystemWindow, hudButton } from "./windows.js";
import { readRoll, rollTagged, statLabel } from "./rolls.js";
import { boxOf, middle, pickPoint, shownName, toPixels } from "./mappick.js";
import { canAct, labelOf, saveCounted, isLater, near, ownRound, post, roundOf, wallsOf } from "./ground.js";
import { Refused } from "../src/engine/commands.js";
import { damageFormula, readPiloting, readSpeed } from "../src/vehicles/read.js";
import * as R from "../src/vehicles/rules.js";
import { carried, covers, meet, outline, planMove } from "../src/vehicles/map.js";
import { snapAim } from "../src/siege/map.js";
import { norm } from "../src/vehicles/steer.js";
import { FRONTS, collisionCard, vehicle as screen } from "../src/ui/vehicle.js";

const FLAG = "vehicle", open = new Map();
const { DialogV2 } = foundry.applications.api;
const tokenOf = (uuid) => { const t = fromUuidSync(uuid); return t?.documentName === "Token" && t.actor?.type === "vehicle" ? t : null; };
const need = (uuid) => tokenOf(uuid) ?? (() => { throw new Refused("That vehicle isn't on the map any more."); })();
const blank = (token) => ({ state: R.newState(), pending: null, front: token.width > token.height ? "right" : "up", feet: 0, speedAt: 0, sluggish: false, terrain: "normal", adjust: "standard", walls: true });
export const held = (token) => ({ ...blank(token), ...foundry.utils.deepClone(token.getFlag(MODULE_ID, FLAG) ?? {}) });
const save = (token, data, mark) => saveCounted(token, FLAG, data, mark);
const aboardOf = (token, h) => h.state.aboard.map((id) => token.parent.tokens.get(id)).filter(Boolean);
// Those really on the deck now: someone who has left without saying so isn't carried along.
export const riding = (token, h) => { const on = new Set(standing(token).map((t) => t.id)); return aboardOf(token, h).filter((t) => on.has(t.id)); };
const broken = (actor) => { const hp = actor.system.attributes?.hp; return !!actor.hasCondition?.("broken") || (hp?.brokenThreshold > 0 && hp.value <= hp.brokenThreshold); };
const plays = (t, user) => !!t?.actor?.testUserPermission(user, "OWNER");
// Whoever is aboard, or standing on it and could be.
const mayDrive = (token, user) => user.isGM || (!token.hidden && (plays(token, user) || aboardOf(token, held(token)).some((t) => plays(t, user)) || standing(token).some((t) => plays(t, user))));
function standing(token) { const { pose, shape } = place(token), high = token.actor.system.details.space?.high; return token.parent.tokens.filter((t) => t.id !== token.id && (t.actor?.isOfType?.("creature") || t.getFlag(MODULE_ID, "siege")) && near(t, token, high) && covers(pose, shape, (() => { const m = middle(boxOf(t)); return { x: m.x - 0.5, y: m.y - 0.5, w: 1, h: 1 }; })())); }
function place(token) { const h = held(token), size = token.actor.system.details.space ?? {}, box = boxOf(token); return { box, shape: { long: size.long || Math.max(box.w, box.h), wide: size.wide || Math.min(box.w, box.h) }, pose: { ...middle(box), heading: norm((token._source.rotation ?? 0) + FRONTS[h.front]) } }; }

function facts(token) {
    const h = held(token), d = token.actor.system.details, isBroken = broken(token.actor), { speeds } = readSpeed(d.speed);
    const own = h.feet || speeds[h.speedAt]?.feet || speeds[0]?.feet || 0, base = readPiloting(d.pilotingCheck, d.level.value);
    return { h, ...place(token), broken: isBroken, destroyed: token.actor.system.attributes.hp?.max > 0 && token.actor.system.attributes.hp.value <= 0, speeds, speed: R.speedOf(own, { broken: isBroken }),
        checks: base.map((c) => ({ stat: c.stat, label: statLabel(c.stat), dc: R.pilotingDC(c.dc, { terrain: h.terrain, adjust: h.adjust, broken: isBroken }) })),
        collision: { dc: R.collisionDC(token.actor.system.attributes.collisionDC?.value ?? 15, { broken: isBroken }), formula: damageFormula(token.actor.system.attributes.collisionDamage?.value)[0] ?? "1d6" } };
}
function bodies(token, h) {
    const on = new Set([token.id, ...riding(token, h).map((t) => t.id), h.pending?.passed]), high = token.actor.system.details.space?.high || 5;
    return token.parent.tokens.filter((t) => t.actor && !on.has(t.id) && (game.user.isGM || !t.hidden) && !["loot", "party", "army"].includes(t.actor.type) && !t.actor.isDead && near(t, token, high)).map(boxOf);
}
const planFor = (token, f, point) => { const p = f.h.pending, plan = planMove(f.pose, point, p, { ...f.shape, sluggish: f.h.sluggish }); return plan.ok ? { ...plan, met: meet(plan, f.shape, token.actor.size, bodies(token, f.h), { collides: p.collides, rammed: p.rammed, walls: f.h.walls ? wallsOf(token) : [] }) } : plan; };

const change = (uuid, user, work) => queued(uuid, async () => { const token = need(uuid); if (!mayDrive(token, user)) throw new Refused("Only the people aboard can do that."); return work(token, facts(token)); });
// Passengers can look, take their seats and Take Control. What the vehicle does is up to its pilot.
const pilotOnly = (token, h, user) => { const p = token.parent.tokens.get(h.state.pilot); if (!user.isGM && !p?.actor?.testUserPermission(user, "OWNER")) throw new Refused("Only the pilot can do that."); };
// A pilot who can't act has lost control. What's left of the move goes straight on, and the GM places it.
const adrift = (h) => ({ ...h, state: { ...h.state, controlled: false }, pending: h.pending && !h.pending.ram ? { ...h.pending, turn: false, must: true, drift: 0, collides: true, controlled: false, gmOnly: true, why: "Its pilot can't steer it any more, so it's out of control." } : h.pending ? { ...h.pending, turn: false, must: true, controlled: false, gmOnly: true } : null });
const unable = (token, h) => !!h.state.pilot && h.state.controlled && (h.state.rolling || !!h.pending) && !(canAct(token.parent.tokens.get(h.state.pilot)) && riding(token, h).some((t) => t.id === h.state.pilot));
const gmOnly = (user) => { if (!user.isGM) throw new Refused("Only the GM can do that."); };
const settled = (h) => { if (h.pending) throw new Refused("Finish its move first."); };
const whole = (f) => { if (f.destroyed) throw new Refused("It's destroyed."); };
const COMMANDS = {
    settings(token, { h }, a, user) { gmOnly(user); return save(token, { ...h, feet: Math.max(0, Number(a.feet) || 0), speedAt: Number(a.speedAt) || 0, terrain: Object.hasOwn(R.TERRAIN, a.terrain) ? a.terrain : "normal", adjust: a.adjust || "standard", front: Object.hasOwn(FRONTS, a.front) ? a.front : "up", sluggish: a.sluggish === "yes", walls: a.walls !== "no" }); },
    reset(token, { h }, a, user) { gmOnly(user); return save(token, { ...h, state: { ...R.newState(), aboard: h.state.aboard }, pending: null, owed: null }); },
    // The GM seats or clears everyone. A player only answers for their own characters.
    board(token, { h }, a, user) { const on = standing(token).filter((t) => user.isGM || plays(t, user)).map((t) => t.id); return seat(token, h, user.isGM ? on : [...new Set([...h.state.aboard, ...on])]); },
    unboard(token, { h }, a, user) { return seat(token, h, user.isGM ? [] : h.state.aboard.filter((id) => !plays(token.parent.tokens.get(id), user))); },
    pilot(token, { h }, a, user) { gmOnly(user); if (!h.state.aboard.includes(a.who)) throw new Refused("Choose someone aboard."); return save(token, { ...h, state: { ...h.state, pilot: a.who } }); },
    stop(token, { h }, a, user) { pilotOnly(token, h, user); settled(h); if (!R.canStop(h.state) || unable(token, h)) throw new Refused("It isn't in motion, or nobody has control."); return save(token, { ...h, state: R.stop(h.state) }); },
    endTurn(token, { h }, a, user) { pilotOnly(token, h, user); settled(h); return runaway(token, h); },
    round(token, { h }, a, user) { pilotOnly(token, h, user); ownRound(token, user); settled(h); return save(token, { ...h, state: R.nextRound(h.state) }); },
    async place(token, f, { x, y }, user) {
        const p = f.h.pending;
        if (!p || p.ram) throw new Refused("It has no move to make.");
        whole(f);
        if (unable(token, f.h)) { await save(token, adrift(f.h)); throw new Refused("Its pilot can't steer it any more, so it's out of control. The GM places the rest of its move."); }
        if (p.gmOnly) gmOnly(user); else pilotOnly(token, f.h, user);
        if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Refused("Choose a point on the map.");
        const plan = planFor(token, f, { x, y });
        if (!plan.ok) throw new Refused(plan.why);
        const { met } = plan;
        // Saved before anything moves, so one check never moves it twice.
        await save(token, finished(token, f.h, p, met));
        await riding(token, f.h).filter((t) => t.getFlag(MODULE_ID, "siege")).reduce((work, t) => () => queued(t.uuid, work), () => move(token, f, plan, met))();
        const all = [...met.over.map((id) => ({ id, how: "over" })), ...(met.ram ? [{ id: met.ram, how: "ram" }] : [])].map((b) => ({ ...b, token: token.parent.tokens.get(b.id) })), hidden = all.filter((b) => b.token.hidden), seen = all.filter((b) => !b.token.hidden);
        const card = (list, secret) => post(token, collisionCard({ name: secret ? token.name : labelOf(token), bodies: list.map((b) => ({ how: b.how, name: secret ? b.token.name : shownName(b.token), vehicle: b.token.actor.type === "vehicle" })), dc: f.collision.dc, formula: f.collision.formula }), secret);
        if (seen.length) await card(seen, token.hidden);
        if (hidden.length) await card(hidden, true);
    },
    stay(token, { h }, a, user) { pilotOnly(token, h, user); if (!h.pending || h.pending.must || h.pending.ram || unable(token, h)) throw new Refused("It has to move."); return save(token, done(h, h.pending)); },
    ramStops(token, { h, collision }, a, user) {
        gmOnly(user); if (!h.pending?.ram) throw new Refused("It isn't ramming anything.");
        return save(token, done(h, { ...h.pending, left: 0 })).then(() => post(token, `<section class="pf2e-subsystem-check"><header><h3>${foundry.utils.escapeHTML(labelOf(token))}</h3><p>Ram</p></header><p>The vehicle and its pilot take the same collision damage, with no save.</p><p>@Damage[${collision.formula}[bludgeoning]]</p></section>`));
    },
    ramOn(token, { h }, a, user) { gmOnly(user); if (!h.pending?.ram) throw new Refused("It isn't ramming anything."); return save(token, { ...h, pending: { ...h.pending, ram: null, rammed: true, passed: h.pending.ram } }); }
};
const seat = (token, h, aboard) => { settled(h); return save(token, { ...h, state: { ...h.state, aboard, pilot: aboard.includes(h.state.pilot) ? h.state.pilot : null } }); };
// The move is over: what the vehicle did this round.
function done(h, p) {
    const state = p.kind === "runaway" ? R.afterRunaway(h.state, p.gone) : R.afterDrive(h.state, p.kind, { controlled: p.controlled }, p.gone);
    // The pilot's next turn began while this move was waiting: the move counts for the turn before.
    return { ...h, pending: null, took: null, owed: null, ...(h.owed ? { state: R.nextRound(state), at: h.owed } : { state }) };
}
function finished(token, h, p, met) {
    const gone = (p.gone ?? 0) + met.feet;
    // It rams one target, then may go on for whatever is left of its move.
    if (met.ram) return { ...h, pending: { ...p, gone, feet: p.feet - met.feet, ram: met.ram } };
    return done(h, { ...p, gone });
}
async function move(token, f, plan, met) {
    const scene = token.parent, corner = (m, t) => ({ x: Math.round(toPixels(scene, m.x) - t._source.width * scene.grid.size / 2), y: Math.round(toPixels(scene, m.y) - t._source.height * scene.grid.size / 2) });
    const stops = plan.steps.filter((s) => s.feet > 0 && s.feet < met.feet - 0.01 && Math.round(s.feet / 2.5) % 4 === 0).concat(met.feet > 0 ? [met.end] : []);
    // The deck carries everyone on it, whatever walls or terrain their own tokens would meet.
    const free = { showRuler: false, constrainOptions: { ignoreWalls: true, ignoreCost: true } }, riders = [...f.riders.keys()].map((id) => scene.tokens.get(id)).filter(Boolean), guns = riders.filter((t) => t.getFlag(MODULE_ID, "siege")?.state.aim);
    const setAim = async (t, aim) => { const g = foundry.utils.deepClone(t.getFlag(MODULE_ID, "siege")); await saveCounted(t, "siege", { ...g, state: { ...g.state, aim } }); };
    // Cleared until the move is over, so a weapon that is stopped half way has to be aimed again.
    const end = guns.length && stops.length ? guns.map((t) => aimCarried(t.getFlag(MODULE_ID, "siege").state.aim, f.pose, met.end)) : [];
    for (const t of end.length ? guns : []) await setAim(t, null);
    for (const s of stops) {
        const updates = [{ _id: token.id, ...corner(s, token), rotation: norm(s.heading - FRONTS[f.h.front]) }];
        for (const t of riders) updates.push({ _id: t.id, ...corner(carried(f.pose, s, middle(f.riders.get(t.id))), t), ...(t.lockRotation || t.getFlag(MODULE_ID, "siege") ? {} : { rotation: norm(f.turns.get(t.id) + s.heading - f.pose.heading) }) });
        await scene.updateEmbeddedDocuments("Token", updates, { movement: Object.fromEntries(updates.map((u) => [u._id, free])), animation: { duration: 220, easing: "linear" } });
        if (updates.some((u) => { const t = scene.tokens.get(u._id); return t._source.x !== u.x || t._source.y !== u.y; })) throw new Refused("Foundry stopped the move part way. Its move is used up, so the GM should put it where it belongs.");
        await new Promise((r) => setTimeout(r, 200));
    }
    // A weapon on the deck keeps pointing the same way across it.
    for (const [i, aim] of end.entries()) await setAim(guns[i], aim);
}
function aimCarried(aim, from, to) {
    if ("turn" in aim) return { turn: norm(Math.round((aim.turn + to.heading - from.heading) / 45) * 45) };
    // A burst is aimed at a corner of the grid, a single target at the middle of a square.
    return snapAim(aim.x % 5 ? "single" : "burst", null, carried(from, to, aim));
}
// A vehicle in motion that nobody drove or stopped gets away from its pilot.
function runaway(token, h) {
    if (unable(token, h)) h = adrift(h);
    // Saved even when nothing happens, so a check that was asked for this turn can't arrive in the next one.
    if (!R.runsAway(h.state)) return save(token, h);
    const feet = R.uncontrolledFeet(h.state);
    if (!feet) return save(token, { ...h, state: R.afterRunaway(h.state, 0) });
    return save(token, { ...h, pending: { kind: "runaway", feet, turn: false, must: true, drift: 0, collides: true, controlled: false, gmOnly: true, gone: 0, why: "Nobody drove or stopped it, so it runs on by itself." } });
}
ops.set("vehicle", { player: true, run: ({ token, act, ...args }, user) => change(token, user, (t, f) => {
    if (!Object.hasOwn(COMMANDS, act)) throw new Refused("Unknown command.");
    f.riders = new Map(riding(t, f.h).map((x) => [x.id, boxOf(x)])); f.turns = new Map(riding(t, f.h).map((x) => [x.id, x._source.rotation ?? 0]));
    return COMMANDS[act](t, f, args, user);
}).then(() => null) });

// Piloting checks. The DC stays with the GM: a player's request brings back only what the roll needs.
ops.set("vehicleRoll", { player: true, run: ({ token, kind, check, who }, user) => change(token, user, (t, f) => {
    const { h, checks } = f; settled(h); whole(f);
    const c = checks[Number(check)], id = kind === "control" ? who : h.state.pilot, rider = t.parent.tokens.get(id);
    if (!c || !rider || !riding(t, h).includes(rider)) throw new Refused("Choose someone who is on it and a piloting check.");
    if (!user.isGM && !byOf(user).owns(rider.actorId) && !rider.actor.testUserPermission(user, "OWNER")) throw new Refused("That isn't your character.");
    if (!canAct(rider)) throw new Refused("They can't act right now.");
    if (kind !== "control" && !Object.hasOwn(R.DRIVES, kind)) throw new Refused("Unknown command.");
    if (kind !== "control" && !R.canDrive(h.state)) throw new Refused(h.state.controlled ? "It has already used its one move action this round." : "Nobody has control of it.");
    return { stat: c.stat, rider: rider.uuid, dc: { value: c.dc, visible: false }, penalty: R.DRIVES[kind]?.penalty ?? 0, title: labelOf(t), private: t.hidden || rider.hidden, label: kind === "control" ? "Take Control" : R.DRIVES[kind].label, tag: ["vehicle", token, kind, id, String(check), newId(), String(h.rev ?? 0)] };
}) });
async function roll(token, kind, check, who, event) {
    const plan = await ask("vehicleRoll", { token, kind, check, who }), actor = fromUuidSync(plan.rider).actor;
    return rollTagged(actor, { ...plan, event, modifiers: plan.penalty ? [new game.pf2e.Modifier({ slug: "reckless-drive", label: "Three actions", modifier: plan.penalty, type: "untyped" })] : [] });
}
async function onRoll(message) {
    if (!isActiveGM()) return;
    const r = readRoll(message);
    if (r?.tag[0] !== "vehicle" || !r.degree) return;
    const [, uuid, kind, who, check, attempt, rev] = r.tag;
    await attemptText(() => change(uuid, message.author, (token, f) => {
        const { h } = f, rider = token.parent.tokens.get(who);
        if (!message.author.isGM && !plays(rider, message.author)) return null;
        if (message.flags.pf2e.context.dc?.value !== f.checks[Number(check)]?.dc) throw new Refused("The DC changed after that roll. Roll again.");
        // A roll counts for the moment it was asked for, and a reroll only until anything else happens.
        if (r.reroll ? h.took?.attempt !== attempt || h.took.rev !== h.rev : String(h.rev ?? 0) !== rev) throw new Refused(r.reroll ? "Things have moved on since that roll, so the reroll changes nothing." : "Things changed after that roll was asked for. Roll again.");
        const before = r.reroll ? h.took.before : h.state;
        if (!before.aboard.includes(who) || !riding(token, h).includes(rider)) throw new Refused("They aren't aboard any more.");
        if (!canAct(rider)) throw new Refused("They can't act right now.");
        whole(f);
        if (kind === "control") return save(token, { ...h, state: R.takeControl(before, who, r.degree), took: { attempt, before } }, true);
        if (!R.canDrive(before) || before.pilot !== who) throw new Refused("It has already used its one move action this round.");
        const result = R.driveResult(kind, r.degree, f.speed), reckless = !!R.DRIVES[kind].reckless, failed = result.must;
        return save(token, { ...h, took: { attempt, before }, pending: { ...result, kind, gone: 0, drift: failed && reckless ? 45 : 0, gmOnly: failed && reckless,
            why: !failed ? result.turn ? "It can turn as it goes." : "Straight ahead." : result.controlled ? "The check failed, so it goes its full Speed straight ahead." : "The pilot lost control of it. The GM can let it drift up to 45 degrees." } }, true);
    }));
}

class VehicleWindow extends SubsystemWindow {
    static DEFAULT_OPTIONS = { position: { width: 560, height: 620 } };
    constructor(uuid) { super(uuid.replaceAll(".", "-")); this.uuid = uuid; }
    get title() { const t = tokenOf(this.uuid); return t ? (game.user.isGM ? t.name : labelOf(t)) : "Vehicle"; }
    html() {
        const token = need(this.uuid), f = facts(token), { h } = f, rammed = token.parent.tokens.get(h.pending?.ram), aboard = aboardOf(token, h).filter((t) => game.user.isGM || !t.hidden || t.isOwner);
        return screen({ name: this.title, gm: game.user.isGM, state: h.state, pending: h.pending ? { ...h.pending, ramName: rammed && (game.user.isGM ? rammed.name : shownName(rammed)) } : null, broken: f.broken, destroyed: f.destroyed, walls: h.walls, rounds: game.user.isGM || !roundOf(token), speeds: f.speeds, speed: f.speed, drives: game.user.isGM || !!token.parent.tokens.get(h.state.pilot)?.actor?.isOwner, speedAt: h.speedAt, feet: h.feet, pilot: h.state.pilot, aboard: aboard.map((t) => ({ id: t.id, name: game.user.isGM ? t.name : shownName(t) })), checks: f.checks, sluggish: h.sluggish, front: h.front, terrain: h.terrain, adjust: h.adjust, penalty: R.attackPenalty(h.state) });
    }
    async act(name, d, event) {
        const send = (act, args = {}) => ask("vehicle", { token: this.uuid, act, ...args });
        if (name === "drive") return roll(this.uuid, d.kind, d.check, null, event);
        if (name === "control") return roll(this.uuid, "control", d.check, d.who, event);
        if (name === "place") return this.place(send);
        if (name === "reset" && !(await DialogV2.confirm({ window: { title: "Start over" }, content: "<p>Forget its motion and its pilot? Everyone stays aboard.</p>" }))) return null;
        return send(name, d);
    }
    async place(send) {
        const token = need(this.uuid), p = held(token).pending;
        await this.minimize();
        try {
            const point = await pickPoint(token.parent.id, (at) => {
                const f = facts(token); if (!f.h.pending) return { ok: false, label: "" };
                const plan = planFor(token, f, at); if (!plan.ok) return { ok: false, label: plan.why };
                const { met } = plan, hit = [...met.over, met.ram].filter(Boolean).length;
                return { ok: true, label: `${Math.round(met.feet)} feet${hit ? `, hits ${hit}` : met.blocked === "wall" ? ", then a wall stops it" : met.blocked ? ", then someone is in the way" : ""}`, polygons: [outline(met.end, f.shape)], path: plan.steps.filter((s) => s.feet <= met.feet) };
            }, p?.must ? "Click to move the vehicle." : "Click where the vehicle goes.");
            if (point) await send("place", point);
        } finally { await this.maximize(); }
    }
    _onClose(options) { super._onClose(options); open.delete(this.uuid); }
}
export function openVehicle(uuid) {
    const token = tokenOf(uuid);
    if (!token || !mayDrive(token, game.user)) { ui.notifications.warn("Select a vehicle on the map, one your character is aboard."); return null; }
    if (!open.has(uuid)) open.set(uuid, new VehicleWindow(uuid));
    const app = open.get(uuid); app.render({ force: true }); return app;
}
export function startVehicles() {
    Hooks.on("renderTokenHUD", (hud, element) => hudButton(hud, element, (t) => tokenOf(t.uuid) && !t.getFlag(MODULE_ID, "siege") && mayDrive(t, game.user), "fa-solid fa-ship-wheel", "Drive this vehicle", openVehicle));
    Hooks.on("createChatMessage", (m) => { onRoll(m).catch((e) => console.error(MODULE_ID, e)); });
    const redraw = (doc) => { for (const [uuid, app] of open) { const t = tokenOf(uuid); if (!t) app.close(); else if (doc === t || doc === t.actor || doc?.parent === t.parent) app.render(); } };
    Hooks.on("updateToken", (doc, changes) => { if (changes.flags?.[MODULE_ID] || "name" in changes) redraw(doc); }); Hooks.on("deleteToken", redraw); Hooks.on("updateActor", redraw);
    // A pilot who drops loses control at once.
    const dropped = (actor) => {
        if (!actor || !isActiveGM()) return;
        for (const scene of game.scenes) for (const t of scene.tokens) if (t.actor?.type === "vehicle" && t.getFlag(MODULE_ID, FLAG) && scene.tokens.get(held(t).state.pilot)?.actor === actor && unable(t, held(t))) attemptText(() => queued(t.uuid, async () => { const h = held(t); if (unable(t, h)) await save(t, adrift(h)); }));
    };
    Hooks.on("createItem", (item) => { if (item.type === "condition") dropped(item.actor); }); Hooks.on("updateActor", dropped);
    // In combat the rounds keep themselves: the pilot's turn starts a new one, and ending it without a move lets the vehicle go.
    // PF2e's own hooks, because in PF2e combatTurnChange reports the new turn as the previous one too.
    const turn = (seat, starts) => {
        if (!isActiveGM() || !seat.token?.parent) return;
        for (const t of seat.token.parent.tokens) if (t.actor?.type === "vehicle" && t.getFlag(MODULE_ID, FLAG) && held(t).state.pilot === seat.tokenId) attemptText(() => queued(t.uuid, async () => {
            const h = held(t), now = roundOf(t);
            // Whoever is piloting when it runs: someone may have taken over in the meantime.
            if (h.state.pilot !== seat.tokenId) return;
            if (!starts) { if (!h.pending) await runaway(t, h); return; }
            if (!isLater(now, h.at)) return;
            if (h.pending) { await save(t, { ...h, owed: now }); ui.notifications.warn(`${t.name} still has a move to finish.`); return; }
            await save(t, { ...h, state: R.nextRound(h.state), at: now });
        }));
    };
    Hooks.on("pf2e.startTurn", (seat) => turn(seat, true)); Hooks.on("pf2e.endTurn", (seat) => turn(seat, false));
}
