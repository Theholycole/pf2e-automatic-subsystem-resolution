// Where a siege weapon points and whom it reaches, in feet. A box is { x, y, w, h }, top left corner first. A grid square is five feet.
const SQUARE = 5, EPS = 1e-6;
// Distance on the grid: every second diagonal counts twice.
export const gridFeet = (dx, dy) => { const a = Math.round(Math.abs(dx) / SQUARE), b = Math.round(Math.abs(dy) / SQUARE); return (Math.max(a, b) + Math.floor(Math.min(a, b) / 2)) * SQUARE; };
const gap = (p, from, size) => Math.max(from - p, p - from - size, 0);
// From the weapon's nearest edge to a point.
export const reach = (box, p) => gridFeet(gap(p.x, box.x, box.w), gap(p.y, box.y, box.h));

// "10-foot burst", "single target", "60-foot line or 30-foot cone" -> the shapes to choose from.
export function shapes(area) {
    const found = [...String(area ?? "").matchAll(/(\d+)-foot (burst|cone|line)/g)].map((m) => ({ shape: m[2], feet: Number(m[1]) }));
    return found.length ? found : [{ shape: "single", feet: 0 }];
}
// An aim snaps to a grid corner for a burst, to a square for a single target and to the nearest 45 degrees for a cone or line.
export function snapAim(shape, box, p) {
    if (shape === "burst") return { x: Math.round(p.x / SQUARE) * SQUARE, y: Math.round(p.y / SQUARE) * SQUARE };
    if (shape === "single") return { x: (Math.floor(p.x / SQUARE) + 0.5) * SQUARE, y: (Math.floor(p.y / SQUARE) + 0.5) * SQUARE };
    const turn = Math.round(Math.atan2(p.x - box.x - box.w / 2, box.y + box.h / 2 - p.y) * 180 / Math.PI / 45) * 45; return { turn: (turn + 360) % 360 };
}
export const aimMoved = (a, b) => (!a ? 0 : "turn" in b ? (() => { const d = Math.abs(a.turn - b.turn) % 360; return d > 180 ? 360 - d : d; })() : gridFeet(a.x - b.x, a.y - b.y));

const cells = (b) => { const out = []; for (let x = b.x; x < b.x + b.w - EPS; x += SQUARE) for (let y = b.y; y < b.y + b.h - EPS; y += SQUARE) out.push({ x, y }); return out; };
// Whether a body has a square in the area. aim: what snapAim gave.
export function hits({ shape, feet }, box, aim, body) {
    if (shape === "single") return aim.x > body.x - EPS && aim.x < body.x + body.w + EPS && aim.y > body.y - EPS && aim.y < body.y + body.h + EPS;
    if (shape === "burst") return cells(body).some((c) => gridFeet(Math.max(Math.abs(c.x - aim.x), Math.abs(c.x + SQUARE - aim.x)), Math.max(Math.abs(c.y - aim.y), Math.abs(c.y + SQUARE - aim.y))) <= feet);
    // Player Core 429. Cones and lines start at a corner on the weapon's edge, and i and k count squares away from it.
    const a = aim.turn * Math.PI / 180, dx = Math.round(Math.sin(a)), dy = -Math.round(Math.cos(a)), half = (n) => Math.floor(n / SQUARE / 2) * SQUARE, side = (d, from, size) => from + (d > 0 ? size : d < 0 ? 0 : half(size));
    const ox = side(dx, box.x, box.w), oy = side(dy, box.y, box.h), count = (n) => Math.ceil(n / SQUARE);
    return cells(body).some((c) => {
        const x = c.x + SQUARE / 2 - ox, y = c.y + SQUARE / 2 - oy, across = dx ? y : x, i = dx && dy ? count(x * dx) : count(Math.abs(across)), k = dx && dy ? count(y * dy) : count(x * dx + y * dy);
        if (i < 1 || k < 1 || gridFeet(i * SQUARE, k * SQUARE) > feet && shape === "cone") return false;
        if (shape === "cone") return !!(dx && dy) || i <= k;
        return dx && dy ? i === k && gridFeet(i * SQUARE, k * SQUARE) <= feet : i === 1 && across > 0 && k * SQUARE <= feet;
    });
}
