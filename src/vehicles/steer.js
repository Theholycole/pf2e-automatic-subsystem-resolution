// Where a vehicle can go. It turns up to 90 degrees for each of its lengths it moves (twice its length if Sluggish), so its tightest turn
// is a quarter circle as long as that. Angles are degrees clockwise from the top of the map, as Foundry's rotation is; y grows downward.
const rad = (d) => d * Math.PI / 180, deg = (r) => r * 180 / Math.PI;
export const norm = (d) => ((d % 360) + 360) % 360;
export const angleBetween = (a, b) => { const d = norm(b - a); return d > 180 ? d - 360 : d; };
export const forward = (h) => ({ x: Math.sin(rad(h)), y: -Math.cos(rad(h)) });
export const turnLength = (long, { sluggish = false } = {}) => long * (sluggish ? 2 : 1);

// The shortest turn-then-straight route to a point: { heading, turn (+ right), arc, straight, feet, radius, center }, or null when there is none. A point
// beside a long vehicle can still be reached by looping around, so compare feet with what it may move.
export function routeTo(pose, target, lengthPer90) {
    const radius = lengthPer90 / (Math.PI / 2), f = forward(pose.heading), dx = target.x - pose.x, dy = target.y - pose.y;
    const ahead = dx * f.x + dy * f.y, side = dx * -f.y + dy * f.x;
    if (Math.abs(side) < 1e-6 && ahead >= 0) return { heading: norm(pose.heading), turn: 0, arc: 0, straight: ahead, feet: ahead, radius, center: null };
    let best = null;
    for (const s of side >= 0 ? [1, -1] : [-1, 1]) {
        // The turning circle's center is beside it. The straight part leaves the circle on the tangent that reaches the target.
        const cx = 0, cy = s * radius, tx = ahead - cx, ty = side - cy, d2 = tx * tx + ty * ty;
        if (d2 < radius * radius - 1e-6) continue;
        const straight = Math.sqrt(Math.max(0, d2 - radius * radius));
        const to = Math.atan2(ty * s, tx) , lean = Math.atan2(radius, straight);
        const turn = norm(deg(to + lean));
        const arc = turn / 90 * lengthPer90, feet = arc + straight;
        if (!best || feet < best.feet) best = { heading: norm(pose.heading + s * turn), turn: s * turn, arc, straight, feet, radius, center: { x: pose.x + -f.y * s * radius, y: pose.y + f.x * s * radius } };
    }
    return best;
}
// The point and heading after some feet of a route.
export function along(pose, route, feet) {
    const go = Math.max(0, Math.min(feet, route.feet)), part = Math.min(go, route.arc), s = Math.sign(route.turn);
    let { x, y } = pose, heading = pose.heading;
    if (part > 0) {
        const angle = route.turn * part / route.arc, a = rad(s * angle), f = forward(pose.heading), r = { x: -f.y * s, y: f.x * s };
        x += f.x * route.radius * Math.sin(a) + r.x * route.radius * (1 - Math.cos(a)); y += f.y * route.radius * Math.sin(a) + r.y * route.radius * (1 - Math.cos(a)); heading += angle;
    }
    const f = forward(heading); return { x: x + f.x * (go - part), y: y + f.y * (go - part), heading: norm(heading) };
}
// A straight move: up to 45 degrees off its heading. The vehicle ends facing the way it went.
export function straightTo(pose, target) {
    const dx = target.x - pose.x, dy = target.y - pose.y, feet = Math.hypot(dx, dy);
    if (!feet) return { heading: norm(pose.heading), feet: 0, ok: true };
    const heading = norm(deg(Math.atan2(dx, -dy)));
    return { heading, feet, ok: Math.abs(angleBetween(pose.heading, heading)) <= 45 + 1e-6 };
}
