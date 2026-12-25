// Picking a point on the map, with a live preview. Works in feet; converts to pixels here.
const feetPer = (scene = canvas.scene) => scene.grid.size / scene.grid.distance;
export const toFeet = (scene, n) => n / feetPer(scene);
export const toPixels = (scene, n) => n * feetPer(scene);
let active = null;
export const cancelPick = () => active?.finish(null);

// preview(point) -> { ok, label, polygons: [[{x,y}]], path: [{x,y}], circles: [{x,y,feet}] }. Resolves to the point, or null when it's called off.
export function pickPoint(sceneId, preview, hint) {
    if (!canvas.ready || canvas.scene?.id !== sceneId) { ui.notifications.warn("Open that map first."); return Promise.resolve(null); }
    cancelPick();
    return new Promise((resolve) => {
        const art = new PIXI.Graphics(), text = new foundry.canvas.containers.PreciseText("", foundry.canvas.containers.PreciseText.getTextStyle({ fontSize: Math.max(20, canvas.grid.size / 4) })), box = new PIXI.Container(), scene = canvas.scene;
        box.eventMode = "none"; box.addChild(art, text); canvas.controls.addChild(box);
        const px = (p) => ({ x: toPixels(scene, p.x), y: toPixels(scene, p.y) }), at = (event) => { const p = canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY }); return { x: toFeet(scene, p.x), y: toFeet(scene, p.y) }; };
        const width = Math.max(3, canvas.grid.size / 25);
        const draw = (point) => {
            const v = preview(point), color = v.ok ? 0x2fa36b : 0xc0392b; art.clear();
            for (const polygon of v.polygons ?? []) art.lineStyle(width, color, 0.95).beginFill(color, 0.2).drawPolygon(polygon.flatMap((p) => { const q = px(p); return [q.x, q.y]; })).endFill();
            for (const c of v.circles ?? []) { const q = px(c); art.lineStyle(width / 2, c.color ?? color, 0.8).drawCircle(q.x, q.y, toPixels(scene, c.feet)); }
            if (v.path?.length) { art.lineStyle(width, color, 0.95); v.path.forEach((p, i) => { const q = px(p); if (i) art.lineTo(q.x, q.y); else art.moveTo(q.x, q.y); }); }
            text.text = v.label ?? ""; const q = px(point); text.position.set(q.x + canvas.grid.size / 4, q.y + canvas.grid.size / 4);
            return v;
        };
        const view = canvas.app.view, stop = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };
        const move = (event) => draw(at(event));
        // The canvas never sees these clicks, so they don't select or drag a token.
        const down = (event) => { if (event.button === 1) return; stop(event); if (event.button === 2) return finish(null); const point = at(event), v = draw(point); if (v.ok) finish(point); else if (v.label) ui.notifications.warn(v.label); };
        const key = (event) => { if (event.key === "Escape") { stop(event); finish(null); } };
        const menu = (event) => stop(event);
        const teardown = Hooks.once("canvasTearDown", () => finish(null));
        function finish(point) {
            if (active?.finish !== finish) return; active = null;
            view.removeEventListener("pointermove", move, true); view.removeEventListener("pointerdown", down, true); view.removeEventListener("contextmenu", menu, true); window.removeEventListener("keydown", key, true); Hooks.off("canvasTearDown", teardown);
            if (!box.destroyed) box.destroy({ children: true }); note.remove(); resolve(point);
        }
        const note = document.createElement("div"); note.className = "pf2e-subsystem-hint notification info"; note.textContent = `${hint} Right-click or press Escape to cancel.`; document.body.append(note);
        active = { finish };
        view.addEventListener("pointermove", move, true); view.addEventListener("pointerdown", down, true); view.addEventListener("contextmenu", menu, true); window.addEventListener("keydown", key, true);
    });
}
// A token's square on the map, in feet, for the geometry in src/.
export function boxOf(token) {
    const scene = token.parent, f = (n) => toFeet(scene, n), size = scene.grid.size;
    return { id: token.id, name: token.name, uuid: token.uuid, size: token.actor?.size ?? "med", x: f(token._source.x), y: f(token._source.y), w: f(token._source.width * size), h: f(token._source.height * size) };
}
export const middle = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
// Name a player may see for a token.
export const shownName = (t) => (!t.hidden && (t.actor?.hasPlayerOwner || t.playersCanSeeName) ? t.name : "Someone");
