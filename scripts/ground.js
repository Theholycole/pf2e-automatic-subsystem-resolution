// What vehicles and siege weapons share about the map they stand on.
import { MODULE_ID } from "./const.js";
import { Refused } from "../src/engine/commands.js";
import { saveFlag } from "./store.js";
import { weapon } from "../src/siege/weapons.js";
import { toFeet } from "./mappick.js";

const up = (t) => t._source.elevation ?? 0;
// On the same level, and no more than this many feet above or below.
export const near = (a, b, feet = 5) => a._source.level === b._source.level && Math.abs(up(a) - up(b)) < Math.max(5, feet);
// Everything that stops a move on this token's level, in feet: walls, closed doors and the edges of the map.
export function wallsOf(token) {
    const scene = token.parent, f = (n) => toFeet(scene, n), level = token._source.level, d = scene.dimensions.sceneRect;
    const solid = scene.walls.filter((w) => w.move && !(w.door && w.ds === CONST.WALL_DOOR_STATES.OPEN) && (!w.levels?.size || w.levels.has(level))).map((w) => ({ x1: f(w.c[0]), y1: f(w.c[1]), x2: f(w.c[2]), y2: f(w.c[3]) }));
    const [l, t, r, b] = [d.x, d.y, d.x + d.width, d.y + d.height].map(f);
    return [...solid, { x1: l, y1: t, x2: r, y2: t }, { x1: r, y1: t, x2: r, y2: b }, { x1: r, y1: b, x2: l, y2: b }, { x1: l, y1: b, x2: l, y2: t }];
}
// The fight on this token's map, if there is one, and its round: what "once a round" is counted by.
export function roundOf(token) { const c = game.combats.find((x) => x.started && x.combatants.some((y) => y.token?.parent === token.parent)); return c ? { fight: c.id, round: c.round } : null; }
export const isLater = (now, last) => !!now && (now.fight !== last?.fight || now.round > last.round);
export const ownRound = (token, user) => { if (!user.isGM && roundOf(token)) throw new Refused("The rounds follow the encounter. Only the GM can start one by hand."); };
// Someone who can't act can't pilot or work a weapon.
export const canAct = (t) => !!t?.actor && !t.actor.isDead && !["unconscious", "paralyzed", "petrified", "dying"].some((c) => t.actor.hasCondition?.(c));
// What players may call it: its own name only where they can already see that.
export const labelOf = (token) => (token.hidden || token.actor?.hasPlayerOwner || token.playersCanSeeName ? token.name : weapon(flagOf(token, "siege")?.weapon)?.label ?? "The vehicle");
const gms = () => ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
// What a hidden vehicle or weapon does is for the GM alone.
export const post = (token, content, secret = token.hidden) => ChatMessage.create({ content, speaker: { alias: secret ? token.name : labelOf(token) }, ...(secret ? { whisper: gms() } : {}) });
export const whisperTo = (token) => (token.hidden ? gms() : []);
// Every save counts up, so a roll made for an earlier moment can be told apart. mark: remember this save as the one a roll made.
export function saveCounted(token, name, data, mark = false) {
    const rev = (flagOf(token, name)?.rev ?? 0) + 1;
    return saveFlag(token, name, { ...data, rev, took: mark ? { ...data.took, rev } : data.took ?? null });
}
export const flagOf = (token, name) => token?.getFlag?.(MODULE_ID, name) ?? null;
