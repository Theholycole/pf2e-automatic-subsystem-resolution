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
    const a = aim.turn * Math.PI / 180, f = { x: Math.sin(a), y: -Math.cos(a) }, half = Math.max(box.w, box.h) / 2, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    return cells(body).some((c) => {
        const dx = c.x + SQUARE / 2 - cx, dy = c.y + SQUARE / 2 - cy, ahead = dx * f.x + dy * f.y, side = Math.abs(dx * -f.y + dy * f.x);
        if (reach(box, { x: c.x + SQUARE / 2, y: c.y + SQUARE / 2 }) > feet || ahead < half * 0.99) return false;
        return shape === "line" ? side <= SQUARE / 2 + 0.1 + (aim.turn % 90 ? 1.1 : 0) : side <= ahead - half + SQUARE / 2 + 0.1;
    });
}
