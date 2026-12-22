// Working a siege weapon on the map. Its state is a flag on the token that stands for it. The active GM's client makes every change.
import { MODULE_ID, isActiveGM, newId } from "./const.js";
import { ask, attemptText, ops, queued } from "./play.js";
import { SubsystemWindow, hudButton } from "./windows.js";
import { readRoll, rollTagged } from "./rolls.js";
import { boxOf, middle, pickPoint, shownName, toPixels } from "./mappick.js";
import { held as vehicleOf } from "./vehicles.js";
import { Refused } from "../src/engine/commands.js";
import * as R from "../src/siege/rules.js";
import { attackPenalty } from "../src/vehicles/rules.js";
import { aimMoved, gridFeet, hits, reach, shapes, snapAim } from "../src/siege/map.js";
import { WEAPONS, weapon } from "../src/siege/weapons.js";
import { boomCard, chooseWeapon, damageTypes, shotCard, siege as screen } from "../src/ui/siege.js";

const FLAG = "siege", open = new Map(), { DialogV2 } = foundry.applications.api;
const flagOf = (t) => t?.getFlag?.(MODULE_ID, FLAG) ?? null;
const tokenOf = (uuid) => { const t = fromUuidSync(uuid); return t?.documentName === "Token" ? t : null; };
const save = (t, data) => t.update({ flags: { [MODULE_ID]: { [FLAG]: foundry.data.operators.ForcedReplacement.create(data) } } });
const crewOf = (t, h) => h.crew.map((id) => t.parent.tokens.get(id)).filter((x) => x?.actor);
const owns = (t, user) => t.actor?.testUserPermission(user, "OWNER") ?? false;
const mayWork = (t, user) => user.isGM || (!!flagOf(t) && (owns(t, user) || crewOf(t, flagOf(t)).some((c) => owns(c, user))));
const isCreature = (t) => !!t.actor?.isOfType?.("creature");
const nextTo = (t) => { const b = boxOf(t); return t.parent.tokens.filter((x) => x.id !== t.id && isCreature(x) && !x.actor.isDead).filter((x) => { const c = boxOf(x), gx = Math.max(b.x - c.x - c.w, c.x - b.x - b.w), gy = Math.max(b.y - c.y - c.h, c.y - b.y - b.h); return Math.max(gx, gy) < 0.5; }); };
const speedOf = (a) => a?.system?.movement?.speeds?.land?.value ?? a?.system?.attributes?.speed?.total ?? a?.system?.attributes?.speed?.value ?? Infinity;
// The vehicle that carries the weapon, if any: its motion makes the launch harder to place.
const onVehicle = (t) => { const v = t.parent.tokens.find((x) => x.actor?.type === "vehicle" && x.id !== t.id && x.getFlag(MODULE_ID, "vehicle") && vehicleOf(x).state.aboard.includes(t.id)); return v ? attackPenalty(vehicleOf(v).state) : 0; };
const post = (t, content) => ChatMessage.create({ content, speaker: { alias: t.name } });
const inArea = (t, shape, aim) => { const box = boxOf(t); return t.parent.tokens.filter((x) => x.id !== t.id && x.actor && !["party", "loot"].includes(x.actor.type) && hits(shape, box, aim, boxOf(x))); };
// Nobody hidden is named on a card players can read.
const listed = (tokens) => tokens.filter((x) => !x.hidden).map((x) => ({ name: shownName(x) }));

const change = (uuid, user, work) => queued(uuid, async () => { const t = tokenOf(uuid), h = flagOf(t); if (!h) throw new Refused("That siege weapon isn't on the map any more."); if (!mayWork(t, user)) throw new Refused("Only the crew can do that."); try { return await work(t, foundry.utils.deepClone(h), weapon(h.weapon)); } catch (e) { throw e instanceof RangeError ? new Refused(e.message) : e; } });
const gmOnly = (user) => { if (!user.isGM) throw new Refused("Only the GM can do that."); };
const crewed = (h, w, user) => { if (!user.isGM && !R.enoughCrew(w, h.crew.length)) throw new Refused(`It takes ${w.crew.min} to work this weapon. The GM can allow fewer.`); };
const member = (t, h, id, user) => { const c = crewOf(t, h).find((x) => x.id === id); if (!c) throw new Refused("Choose someone from the crew."); if (!user.isGM && !owns(c, user)) throw new Refused("That isn't your character."); return c; };
const flat = async (t, w, state) => { if (!R.misfireRisk(w, state)) return null; const roll = await new Roll("1d20").evaluate(); await roll.toMessage({ flavor: `Misfire flat check, DC ${R.MISFIRE_DC}`, speaker: { alias: t.name } }); return roll.total; };
async function fired(t, h, out) {
    await save(t, { ...h, state: out.state });
    if (out.result === "jammed") await post(t, `<section class="pf2e-subsystem-check"><header><h3>${foundry.utils.escapeHTML(t.name)}</h3><p>Misfire</p></header><p>It jams, and the attack is a critical failure.</p></section>`);
    if (out.result !== "exploded") return false;
    const b = boxOf(t), near = t.parent.tokens.filter((x) => x.id !== t.id && x.actor && (() => { const c = boxOf(x); return gridFeet(Math.max(0, c.x - b.x - b.w + 5, b.x - c.x - c.w + 5), Math.max(0, c.y - b.y - b.h + 5, b.y - c.y - c.h + 5)) <= 30; })());
    await post(t, boomCard({ name: t.name, boom: out.payload, hits: listed(near) })); return true;
}
const COMMANDS = {
    crew: (t, h) => save(t, { ...h, crew: nextTo(t).map((x) => x.id) }), nobody: (t, h) => save(t, { ...h, crew: [] }),
    load(t, h, w, { who }, user) { crewed(h, w, user); member(t, h, who, user); if (w.load?.dc != null) throw new Refused("Loading this weapon takes a check."); return save(t, { ...h, state: R.load(w, h.state) }); },
    aim(t, h, w, { x, y, shape = 0, quick = false }, user) {
        crewed(h, w, user); if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Refused("Choose a point on the map.");
        const box = boxOf(t), kind = shapes(w.launch.area)[Number(shape)] ?? shapes(w.launch.area)[0], to = snapAim(kind.shape, box, { x, y });
        const state = R.aim(w, h.state, { to, distance: "turn" in to ? 0 : reach(box, to), moved: aimMoved(h.state.aim, to), ...(quick && w.quickAim ? { feet: w.quickAim } : {}) });
        return save(t, { ...h, shape: Number(shape) || 0, state });
    },
    async launch(t, h, w, { who, map, type }, user) {
        crewed(h, w, user);
        const c = member(t, h, who, user), shot = R.payload(w, h.state), kind = shapes(shot.area)[h.shape ?? 0] ?? shapes(shot.area)[0], aim = h.state.aim, box = boxOf(t);
        const ranks = c.actor.system.proficiencies?.attacks, trained = (ranks?.[w.proficiency]?.rank ?? 0) > 0, classDC = c.actor.classDC?.dc?.value ?? null;
        const dc = R.launchDC(w, { classDC, trained, distance: !aim || "turn" in aim ? 0 : reach(box, aim), map: [0, -5, -10].includes(Number(map)) ? Number(map) : 0, vehicle: onVehicle(t) });
        const out = R.launch(w, h.state, { die: await (h.state.aim && R.isLoaded(w, h.state) && !h.state.launched && !h.state.jam && !h.state.destroyed ? flat(t, w, h.state) : null) });
        await fired(t, h, out);
        if (out.result !== "launched") return;
        const types = damageTypes(w.launch.type), three = /^three/.test(shot.area);
        await post(t, shotCard({ name: t.name, shot, type: types.includes(type) ? type : types[0], dc, hits: listed(inArea(t, kind, aim)), choose: three ? 3 : 0, splash: w.splash ?? 0, persistent: w.persistent ?? null }));
    },
    async ram(t, h, w, { who, map, target }, user) {
        crewed(h, w, user);
        const c = member(t, h, who, user), out = R.ram(w, h.state, { die: await (R.isLoaded(w, h.state) && !h.state.jam && !h.state.destroyed ? flat(t, w, h.state) : null) });
        await fired(t, h, out);
        if (out.result !== "rammed") return null;
        const strong = Math.max(...crewOf(t, h).map((x) => x.actor.system.abilities?.str?.mod ?? 0)), against = target ? t.parent.tokens.get(target) : null;
        return { rider: c.uuid, category: w.proficiency, map: [0, -5, -10].includes(Number(map)) ? Number(map) : 0, ac: against?.actor?.system?.attributes?.ac?.value ?? null, title: t.name, damage: `${w.ram.damage}${strong > 0 ? `+${strong}` : ""}`, type: w.ram.type };
    },
    clear: (t, h) => save(t, { ...h, state: R.clearJam(h.state) }), round: (t, h) => save(t, { ...h, state: R.nextRound(h.state) }),
    clean: (t, h, w, a, user) => { gmOnly(user); return save(t, { ...h, state: R.clean(h.state) }); }, day: (t, h, w, a, user) => { gmOnly(user); return save(t, { ...h, state: R.nextDay(h.state) }); },
    assembled: (t, h, w, a, user) => { gmOnly(user); return save(t, { ...h, state: R.assembled() }); }, reset: (t, h, w, a, user) => { gmOnly(user); return save(t, { ...h, state: R.newState() }); },
    remove: (t, h, w, a, user) => { gmOnly(user); return t.unsetFlag(MODULE_ID, FLAG); },
    async move(t, h, w, { x, y }, user) {
        crewed(h, w, user); if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Refused("Choose a point on the map.");
        const crew = crewOf(t, h), box = boxOf(t), d = shift(box, { x, y }), scene = t.parent;
        if (nextTo(t).filter((c) => h.crew.includes(c.id)).length < Math.min(w.crew.min, h.crew.length)) throw new Refused("The crew has to be next to it.");
        const state = R.moveBy(w, h.state, { ...d, crewSpeed: Math.min(...crew.map((c) => speedOf(c.actor))) });
        const free = { showRuler: false, constrainOptions: { ignoreWalls: true, ignoreCost: true } }, all = [t, ...crew];
        await scene.updateEmbeddedDocuments("Token", all.map((c) => ({ _id: c.id, x: Math.round(c._source.x + toPixels(scene, d.dx)), y: Math.round(c._source.y + toPixels(scene, d.dy)) })), { movement: Object.fromEntries(all.map((c) => [c.id, free])) });
        return save(t, { ...h, state });
    }
};
const shift = (box, p) => { const m = middle(box); return { dx: Math.round((p.x - m.x) / 5) * 5, dy: Math.round((p.y - m.y) / 5) * 5 }; };
ops.set("siege", { player: true, run: ({ token, act, ...args }, user) => change(token, user, async (t, h, w) => { if (!Object.hasOwn(COMMANDS, act)) throw new Refused("Unknown command."); const answer = await COMMANDS[act](t, h, w, args, user); return act === "ram" ? answer : null; }) });
ops.set("siegeMake", { run: async ({ token, weapon: id }) => { const t = tokenOf(token), w = weapon(id); if (!t || !w) throw new Refused("Choose a token and a weapon."); await save(t, { weapon: id, state: R.newState(), crew: [], shape: 0 }); return null; } });
ops.set("siegeRoll", { player: true, run: ({ token, who }, user) => change(token, user, (t, h, w) => {
    crewed(h, w, user); const c = member(t, h, who, user);
    if (w.load?.dc == null) throw new Refused("Loading this weapon doesn't take a check.");
    R.load(w, h.state, { degree: "failure" }); // refuses a jammed, full or destroyed weapon before anyone rolls
    return { rider: c.uuid, stat: "athletics", dc: { value: w.load.dc, visible: false }, title: t.name, label: "Load", tag: ["siege", token, who, newId()] };
}) });
async function onRoll(message) {
    if (!isActiveGM()) return;
    const r = readRoll(message);
    if (r?.tag[0] !== "siege" || !r.degree) return;
    const [, uuid, who, attempt] = r.tag;
    await attemptText(() => change(uuid, message.author, (t, h, w) => {
        member(t, h, who, message.author);
        if (message.flags.pf2e.context.dc?.value !== w.load?.dc) throw new Refused("That roll wasn't against this weapon's DC.");
        // A reroll replaces the last check, as long as nothing has happened since.
        if (r.reroll && (h.took?.attempt !== attempt || JSON.stringify(h.took.after) !== JSON.stringify(h.state))) throw new Refused("The crew has gone on since that roll, so the reroll changes nothing.");
        const before = r.reroll ? h.took.before : h.state, after = R.load(w, before, { degree: r.degree });
        return save(t, { ...h, state: after, took: { attempt, before, after } });
    }));
}
// A Ram is a Strike with the leader's own attack bonus for the weapon's category.
async function strike(plan, event) {
    const actor = fromUuidSync(plan.rider).actor, rank = actor.system.proficiencies?.attacks?.[plan.category]?.rank ?? 1, Statistic = actor.getStatistic("society")?.constructor, { Modifier } = game.pf2e;
    if (!Statistic) throw new Refused(`${actor.name} can't Strike with it.`);
    const mods = [new Modifier({ slug: "str", label: game.i18n.localize("PF2E.AbilityStr"), modifier: actor.system.abilities?.str?.mod ?? 0, type: "ability" }), new Modifier({ slug: "proficiency", label: "Proficiency", modifier: rank ? rank * 2 + actor.level : 0, type: "proficiency" }), ...(plan.map ? [new Modifier({ slug: "multiple-attack-penalty", label: "Multiple attack penalty", modifier: plan.map, type: "untyped" })] : [])];
    const rolled = await new Statistic(actor, { slug: "siege-ram", label: "Ram", domains: ["all", "attack", "attack-roll", "strike-attack-roll", "melee-attack-roll"], modifiers: mods, check: { type: "attack-roll" } }).roll({ event, label: `${foundry.utils.escapeHTML(plan.title)}: Ram`, ...(plan.ac ? { dc: { value: plan.ac, visible: false } } : {}) });
    // No damage for a miss. Without a target the GM decides whether it hit.
    if (!rolled || rolled.degreeOfSuccess < 2) return;
    await ChatMessage.create({ content: `<section class="pf2e-subsystem-check"><header><h3>${foundry.utils.escapeHTML(plan.title)}</h3><p>${rolled.degreeOfSuccess === 3 ? "Ram damage, doubled for the critical hit" : "Ram damage"}</p></header><p>@Damage[${plan.damage}[${plan.type}]]</p></section>`, speaker: { alias: plan.title } });
}

class SiegeWindow extends SubsystemWindow {
    static DEFAULT_OPTIONS = { position: { width: 560, height: 720 } };
    constructor(uuid) { super(`siege-${uuid.replaceAll(".", "-")}`); this.uuid = uuid; }
    get title() { return tokenOf(this.uuid)?.name ?? "Siege weapon"; }
    html() {
        const t = tokenOf(this.uuid), h = flagOf(t), w = weapon(h.weapon), crew = crewOf(t, h);
        const people = crew.filter((c) => game.user.isGM || owns(c, game.user)).concat(crew.filter((c) => !game.user.isGM && !owns(c, game.user)));
        return screen({ name: t.name, gm: game.user.isGM, weapon: w, state: h.state, shapes: w.launch ? shapes(w.launch.area) : [], shape: h.shape ?? 0, crew: people.map((c) => ({ id: c.id, name: game.user.isGM ? c.name : shownName(c) })), atMost: crew.length ? Math.min(...crew.map((c) => speedOf(c.actor))) : null, vehicle: onVehicle(t) });
    }
    async act(name, d, event) {
        const token = tokenOf(this.uuid), h = flagOf(token), w = weapon(h.weapon), send = (act, args = {}) => ask("siege", { token: this.uuid, act, ...args });
        if (name === "load" && w.load.dc != null) { const plan = await ask("siegeRoll", { token: this.uuid, who: d.who }); return rollTagged(fromUuidSync(plan.rider).actor, { ...plan, event }); }
        if (name === "aim" || name === "showAim") {
            const at = Number(d.shape ?? h.shape ?? 0), kind = shapes(R.payload(w, h.state).area)[at] ?? shapes(w.launch.area)[0], quick = d.quick === "true", limit = quick ? w.quickAim : w.turn ?? w.aim.feet, box = boxOf(token);
            const point = await this.pick((p) => this.sight(token, w, kind, box, name === "showAim" ? h.state.aim : snapAim(kind.shape, box, p), h.state.aim, name === "showAim" ? null : limit), name === "aim" ? "Click where to aim." : "This is where it's aimed. Click to go back.");
            return name === "aim" && point ? send("aim", { ...point, shape: at, quick }) : null;
        }
        if (name === "move") {
            const box = boxOf(token), most = Math.min(w.speed, ...crewOf(token, h).map((c) => speedOf(c.actor)));
            const point = await this.pick((p) => { const s = shift(box, p), feet = Math.hypot(s.dx, s.dy); return { ok: feet > 0 && feet <= most, label: `${Math.round(feet)} feet`, polygons: [[[0, 0], [box.w, 0], [box.w, box.h], [0, box.h]].map(([x, y]) => ({ x: box.x + s.dx + x, y: box.y + s.dy + y }))] }; }, "Click where the weapon goes.");
            return point ? send("move", point) : null;
        }
        if (name === "ram") { const plan = await send("ram", { ...d, target: [...game.user.targets][0]?.id ?? null }); return plan ? strike(plan, event) : null; }
        if (["remove", "reset"].includes(name) && !(await DialogV2.confirm({ window: { title: "Siege weapon" }, content: name === "remove" ? "<p>Stop treating this token as a siege weapon? The token stays.</p>" : "<p>Forget its aim and its load?</p>" }))) return null;
        return send(name, d);
    }
    async pick(preview, hint) { await this.minimize(); try { return await pickPoint(tokenOf(this.uuid).parent.id, preview, hint); } finally { if (this.rendered) await this.maximize(); } }
    sight(token, w, kind, box, aim, old, limit) {
        const from = middle(box), far = "turn" in aim ? 0 : reach(box, aim), moved = aimMoved(old, aim), near = limit != null && far < w.aim.minimum, over = limit != null && old && moved > limit, count = inArea(token, kind, aim).filter((x) => game.user.isGM || !x.hidden).length;
        const label = near ? `Too close. At least ${w.aim.minimum} feet away.` : over ? `Too far to move the aim. Up to ${limit} ${w.turn ? "degrees" : "feet"}.` : `${"turn" in aim ? "" : `${far} feet, `}${count} in the area`;
        const spots = []; if (kind.shape === "burst") { const n = kind.feet; for (let x = -n; x < n; x += 5) for (let y = -n; y < n; y += 5) spots.push({ x: aim.x + x, y: aim.y + y }); }
        else if (kind.shape === "single") spots.push({ x: aim.x - 2.5, y: aim.y - 2.5 });
        else { const n = kind.feet + Math.max(box.w, box.h); for (let x = -n; x <= n; x += 5) for (let y = -n; y <= n; y += 5) spots.push({ x: box.x + x, y: box.y + y }); }
        const squares = spots.filter((s) => hits(kind, box, aim, { ...s, w: 5, h: 5 })).map((s) => [s, { x: s.x + 5, y: s.y }, { x: s.x + 5, y: s.y + 5 }, { x: s.x, y: s.y + 5 }]);
        return { ok: !near && !over, label, polygons: squares, path: "turn" in aim ? [] : [from, aim] };
    }
    _onClose(options) { super._onClose(options); open.delete(this.uuid); }
}
export function openSiege(uuid) {
    const t = tokenOf(uuid);
    if (!t || !flagOf(t) || !mayWork(t, game.user)) { ui.notifications.warn("Select a siege weapon on the map, one your character helps to work."); return null; }
    if (!open.has(uuid)) open.set(uuid, new SiegeWindow(uuid));
    const app = open.get(uuid); app.render({ force: true }); return app;
}
// Makes a token work as a siege weapon, or adds a new one to the map.
export async function newSiege(uuid = null) {
    if (!game.user.isGM) return null;
    let t = uuid ? tokenOf(uuid) : null;
    if (!t && !canvas.scene) { ui.notifications.warn("Open a map first."); return null; }
    const got = await DialogV2.input({ window: { title: "Siege weapon" }, classes: ["pf2e-subsystem"], position: { width: 460 }, content: chooseWeapon({ name: t?.name }), ok: { label: t ? "Use it" : "Add it" }, rejectClose: false });
    if (!got) return null;
    const w = WEAPONS.find((x) => x.id === got.weapon);
    if (!t) {
        const width = { sm: 1, med: 1, lg: 2, huge: 3, grg: 4 }[w.size], long = width * 5, size = canvas.scene.grid.size, p = canvas.stage.pivot;
        const system = { details: { level: { value: w.level }, space: { long, wide: long, high: 5 } }, traits: { size: { value: w.size } }, attributes: { ...(w.ac ? { ac: { value: w.ac } } : {}), ...(w.hardness ? { hardness: w.hardness } : {}), ...(w.hp ? { hp: { value: w.hp, max: w.hp } } : {}) }, ...(w.fort ? { saves: { fortitude: { value: w.fort } } } : {}) };
        const actor = game.actors.find((a) => a.getFlag(MODULE_ID, "siegeWeapon") === w.id) ?? await Actor.create({ name: w.label, type: "vehicle", img: "icons/svg/target.svg", system, flags: { [MODULE_ID]: { siegeWeapon: w.id } } });
        const data = await actor.getTokenDocument({ x: Math.round((p.x - width * size / 2) / size) * size, y: Math.round((p.y - width * size / 2) / size) * size, width, height: width, actorLink: false });
        [t] = await canvas.scene.createEmbeddedDocuments("Token", [data.toObject()]);
    }
    await ask("siegeMake", { token: t.uuid, weapon: w.id }); return openSiege(t.uuid);
}
export const isSiege = (t) => !!flagOf(t);
export function startSiege() {
    Hooks.on("createChatMessage", (m) => { onRoll(m).catch((e) => console.error(MODULE_ID, e)); });
    const redraw = (doc) => { for (const [uuid, app] of open) { const t = tokenOf(uuid); if (!t || !flagOf(t)) app.close(); else if (doc === t || doc?.parent === t.parent) app.render(); } };
    Hooks.on("updateToken", (doc, changes) => { if (changes.flags?.[MODULE_ID] || "name" in changes) redraw(doc); }); Hooks.on("deleteToken", redraw);
    Hooks.on("renderTokenHUD", (hud, element) => hudButton(hud, element, (t) => isSiege(t) && mayWork(t, game.user), "fa-solid fa-bullseye", "Work this siege weapon", openSiege));
    // A new combat round lets every weapon on the map be launched again.
    Hooks.on("updateCombat", (combat, changes) => { if (!isActiveGM() || !("round" in changes)) return; const scenes = new Set(combat.combatants.map((c) => c.token?.parent).filter(Boolean)); for (const s of scenes) for (const t of s.tokens) if (flagOf(t)?.state.launched) attemptText(() => ask("siege", { token: t.uuid, act: "round" })); });
}
