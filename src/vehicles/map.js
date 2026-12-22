// A vehicle's move on the map, in feet. pose: { x, y, heading } of its middle. Bodies are the creatures and objects it could meet: { id, name, size, x, y, w, h }, top left corner first.
import { along, angleBetween, norm, routeTo, straightTo, turnLength } from "./steer.js";
import { meets } from "./rules.js";
import { forward } from "./steer.js";

const STEP = 2.5;
// move: { feet, turn, must, drift }. drift: how far off its heading a straight move may go. A point it can't reach becomes the nearest thing it can do.
export function planMove(pose, target, move, { long, sluggish = false }) {
    if (!move.must && Math.hypot(target.x - pose.x, target.y - pose.y) < 2.5) return { ok: false, why: "Choose a point away from the vehicle." };
    let at;
    let feet;
    if (move.turn) {
        const route = routeTo(pose, target, turnLength(long, { sluggish }));
        // The only way there is a loop, and it runs out of Speed on the way.
        if (!route || (Math.abs(route.turn) > 180 && route.feet > move.feet)) return { ok: false, why: "That turn is too tight." };
        feet = move.must ? move.feet : Math.min(route.feet, move.feet);
        at = (f) => along(pose, route, f);
    } else {
        const to = straightTo(pose, target), drift = move.drift ?? 0, off = Math.max(-drift, Math.min(drift, to.feet ? angleBetween(pose.heading, to.heading) : 0));
        const heading = norm(pose.heading + off), f = forward(heading), ahead = (target.x - pose.x) * f.x + (target.y - pose.y) * f.y;
        feet = move.must ? move.feet : Math.max(0, Math.min(ahead, move.feet));
        at = (n) => ({ x: pose.x + f.x * n, y: pose.y + f.y * n, heading });
    }
    if (!move.must && feet < 1) return { ok: false, why: "It can only go forward." };
    const steps = [{ ...at(0), heading: pose.heading, feet: 0 }];
    for (let n = STEP; n < feet; n += STEP) steps.push({ ...at(n), feet: n });
    if (feet > 0) steps.push({ ...at(feet), feet });
    return { ok: true, feet, steps, end: steps.at(-1) };
}
// The four corners of the vehicle at a pose. The heading runs along its length.
export function outline({ x, y, heading }, { long, wide }) {
    const f = forward(heading), r = { x: -f.y, y: f.x }, l = long / 2, w = wide / 2;
    return [[l, -w], [l, w], [-l, w], [-l, -w]].map(([a, b]) => ({ x: x + f.x * a + r.x * b, y: y + f.y * a + r.y * b }));
}
// Whether the vehicle covers part of a body. Sides that only touch don't count.
export function covers(pose, shape, b) {
    const quad = outline(pose, shape), box = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }], f = forward(pose.heading);
    return [{ x: 1, y: 0 }, { x: 0, y: 1 }, f, { x: -f.y, y: f.x }].every((axis) => {
        const span = (points) => { const d = points.map((p) => p.x * axis.x + p.y * axis.y); return [Math.min(...d), Math.max(...d)]; };
        const [a, c] = span(quad), [d, e] = span(box); return c - d > 0.1 && e - a > 0.1;
    });
}
// What the move meets. Only Run Over and a vehicle out of control go into anyone: they pass over the small ones and stop against one bigger target.
// { end, feet, left, over: [ids], ram: id | null, blocked: id | null }. left: the feet it still has if the rammed target takes no damage.
export function meet(plan, shape, vehicleSize, bodies, { collides = false, rammed = false, walls = [] } = {}) {
    const wall = firstHit(plan.steps.map((s) => outline(s, shape)), walls);
    const start = new Set(bodies.filter((b) => covers(plan.steps[0], shape, b)).map((b) => b.id)), over = [];
    for (let i = 1; i < plan.steps.length; i++) {
        if (i === wall) { const end = plan.steps[i - 1]; return { end, feet: end.feet, left: 0, over, ram: null, blocked: "wall" }; }
        for (const b of bodies) {
        if (start.has(b.id) || over.includes(b.id) || !covers(plan.steps[i], shape, b)) continue;
        if (collides && meets(vehicleSize, b.size) === "over") { over.push(b.id); continue; }
        const end = plan.steps[i - 1], ram = collides && !rammed;
        return { end, feet: end.feet, left: plan.feet - end.feet, over, ram: ram ? b.id : null, blocked: ram ? null : b.id };
        }
    }
    return { end: plan.end, feet: plan.feet, left: 0, over, ram: null, blocked: null };
}
const crosses = (a, b, c, d) => { const s = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return s(a, b, c) * s(a, b, d) < -1e-6 && s(c, d, a) * s(c, d, b) < -1e-6; };
const inside = (p, shape) => { const side = shape.map((a, i) => { const b = shape[(i + 1) % shape.length]; return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }); return side.every((n) => n > 1e-6) || side.every((n) => n < -1e-6); };
const touches = (shape, w) => { const a = { x: w.x1, y: w.y1 }, b = { x: w.x2, y: w.y2 }; return inside(a, shape) || inside(b, shape) || inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, shape) || shape.some((p, i) => crosses(p, shape[(i + 1) % shape.length], a, b)); };
// The first outline that meets a wall, or -1. A wall it already touches at the start doesn't hold it. Corners are followed between outlines, so nothing slips past a thin wall.
export function firstHit(outlines, walls) {
    const left = walls.filter((w) => !touches(outlines[0], w));
    for (let i = 1; i < outlines.length; i++) if (left.some((w) => touches(outlines[i], w) || outlines[i].some((p, n) => crosses(outlines[i - 1][n], p, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 })))) return i;
    return -1;
}
// Something on board keeps its place on the deck as the vehicle moves and turns. x and y are its middle.
export function carried(from, to, { x, y }) {
    const a = (to.heading - from.heading) * Math.PI / 180, dx = x - from.x, dy = y - from.y;
    return { x: to.x + dx * Math.cos(a) - dy * Math.sin(a), y: to.y + dx * Math.sin(a) + dy * Math.cos(a) };
}
