// Window shells. The HTML comes from pure functions in src/ui/ (plain data in, a string out); this file supplies the data and runs the buttons.
// A button has data-action="<name>" and its arguments as data attributes; a form's fields are read by name.
import { MODULE_ID } from "./const.js";
import { ask, attemptText, rollOption, views } from "./play.js";
import { readScene } from "./store.js";
import { stateOf, waiting } from "../src/engine/commands.js";
import { dashboard, playerCard } from "../src/ui/index.js";
import { statLabel } from "./rolls.js";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
export const namesOf = (ids) => Object.fromEntries(ids.map((id) => [id, game.actors.get(id)?.name ?? "Missing character"]));
const number = (v) => (v === "" || v == null ? null : Number(v));
const open = new Map();
// Windows that builder.js supplies. It extends this file's class, so it can't be imported here.
export const extras = {};
let listWindow = null;
export const setListWindow = (app) => { listWindow = app; };
const valueOf = (el) => (el.type === "checkbox" ? el.checked : el.value);
// Which panel this is: its challenge, or else its place in the window.
const foldKey = (panel) => panel.parentElement.querySelector(":scope > [data-node]")?.dataset.node ?? `#${[...panel.closest(".window-content, .pf2e-ss").querySelectorAll("details")].indexOf(panel)}`;
const buttonKey = (button) => JSON.stringify(Object.entries(button.dataset).sort());

export class SubsystemWindow extends ApplicationV2 {
    static DEFAULT_OPTIONS = { classes: ["pf2e-subsystem"], window: { resizable: true, icon: "fa-solid fa-flag-checkered" }, position: { width: 720, height: 760 } };
    constructor(scene, options = {}) { super({ ...options, id: `${MODULE_ID}-${scene}` }); this.scene = scene; this.pending = new Set(); this.sent = new Map(); this.folds = new Map(); }
    // An editor (one with absorb) takes in what's typed before a redraw it didn't ask for. After its own action it's already up to date.
    async _renderHTML() {
        if (this.absorb && !this.current && this.element?.querySelector("[data-form]")) this.absorb(this.typed());
        this.current = false;
        return this.html();
    }
    typed() { return Object.fromEntries([...this.element.querySelectorAll("[data-form] [name]")].map((el) => [el.name, valueOf(el)])); }
    // Redrawing keeps what's typed, the focus and the scroll position: another player's roll can redraw this window at any moment.
    _replaceHTML(html, content) {
        // The frame keeps the title it was opened with, so a renamed record needs it set again.
        if (this.window?.title) this.window.title.textContent = this.title;
        const held = {}, scroll = content.scrollTop, focus = content.contains(document.activeElement) ? document.activeElement.dataset.keep : null;
        for (const el of content.querySelectorAll("[data-keep]")) held[el.dataset.keep] = valueOf(el);
        content.innerHTML = html;
        // (The title bar already says it.)
        const heading = content.querySelector(".ss-heading h3"); if (heading?.textContent === this.title) heading.remove();
        for (const el of content.querySelectorAll("[data-keep]")) if (el.dataset.keep in held && !(this.sent.has(el.dataset.keep) && this.sent.get(el.dataset.keep) === held[el.dataset.keep])) { if (el.type === "checkbox") el.checked = held[el.dataset.keep]; else el.value = held[el.dataset.keep]; }
        for (const panel of content.querySelectorAll("details")) { const key = foldKey(panel); if (this.folds.has(key)) panel.open = this.folds.get(key); }
        this.sent.clear(); this.lock(); content.scrollTop = scroll;
        if (focus) content.querySelector(`[data-keep="${CSS.escape(focus)}"]`)?.focus();
    }
    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this.element.addEventListener("click", (event) => {
            // A panel the user opened or closed stays that way through redraws. Others follow the scene.
            const fold = event.target.closest("summary")?.parentElement; if (fold) this.folds.set(foldKey(fold), !fold.open);
            const button = event.target.closest("[data-do]"); if (button && this.element.contains(button)) { event.preventDefault(); this.press(button, event); } });
    }
    // A button stays off while its request runs, even when a redraw replaces it.
    lock() { for (const button of this.element.querySelectorAll("[data-do]")) if (this.pending.has(buttonKey(button))) button.disabled = true; }
    async press(button, event) {
        const key = buttonKey(button);
        if (button.disabled || this.pending.has(key)) return;
        const { do: name, ...data } = button.dataset, box = button.closest("[data-form]");
        const fields = Object.fromEntries([...(box?.querySelectorAll("[name]") ?? [])].map((el) => [el.name, valueOf(el)]));
        const typed = [...(box?.querySelectorAll("[data-keep]") ?? [])].map((el) => [el.dataset.keep, valueOf(el)]);
        this.pending.add(key); button.disabled = true;
        const ok = await attemptText(async () => { await this.act(name, { ...fields, ...data }, event); return true; });
        this.pending.delete(key);
        for (const b of this.element?.querySelectorAll("[data-do]") ?? []) if (buttonKey(b) === key) b.disabled = false;
        // Clears what was sent. Anything typed since then stays.
        if (ok && typed.length && this.rendered) { for (const [k, v] of typed) this.sent.set(k, v); await this.render(); }
    }
    _onClose(options) { super._onClose(options); open.delete(this.scene); }
}

class GMWindow extends SubsystemWindow {
    get record() { return readScene(this.scene); }
    get title() { return this.record?.setup.title ?? "Subsystem scene"; }
    html() { const record = this.record, state = stateOf(record); return dashboard({ record, state, waiting: waiting(record, state), names: namesOf(record.setup.party), statLabel }); }
    async act(name, d, event) {
        const scene = this.scene, send = (op, args = {}) => ask(op, { scene, ...args });
        const dc = () => (d.dcType === "fixed" ? { type: "fixed", value: number(d.dcValue) } : d.dcType === "simple" ? { type: "simple", rank: d.rank, adjust: d.adjust } : { type: "level", adjust: d.adjust ?? "standard" });
        const actions = {
            live: () => send("live", { on: d.on !== "false" }), round: () => send("round", { pace: number(d.pace) }),
            roll: () => rollOption(scene, d.actor, d.node, d.approach, { event }),
            discoverResult: () => send("discover", { actor: d.actor, node: d.node, approach: d.approach, degree: d.degree }),
            result: () => send("attempt", { actor: d.actor, node: d.node, approach: d.approach || null, degree: d.degree, edge: d.edge || undefined }),
            works: () => send("attempt", { actor: d.actor, node: d.node, points: number(d.points) ?? 1 }),
            pass: () => send("pass", { actor: d.actor }), undo: () => send("void", { target: d.event }),
            adjust: () => send("adjust", { track: d.track || undefined, node: d.node || undefined, actor: d.actor || undefined, delta: number(d.delta), reason: d.reason ?? "" }),
            open: () => send("open", { node: d.node, open: d.on !== "false" }), show: () => send("show", { node: d.node, approach: d.approach || undefined, on: d.on !== "false" }),
            reveal: () => send("reveal", { key: d.key || undefined, title: d.title, text: d.text }), dismiss: () => send("dismiss", { key: d.key }),
            fact: () => { const f = this.record.setup.nodes.find((n) => n.id === d.node)?.facts?.find((x) => x.id === d.fact); return send("reveal", { title: this.record.setup.nodes.find((n) => n.id === d.node).title, text: d.wrong === "true" ? f.falseText : f.text }); },
            answer: () => send("answer", { proposal: d.proposal, verdict: d.verdict, stat: d.stat === "lore" ? `lore:${d.lore}` : d.stat, dc: dc(), points: number(d.points) ?? 1, answer: d.answer ?? "", save: d.save === true }),
            groupCheck: () => extras.groupCheck(), editSetup: () => extras.edit(scene), editNode: () => extras.edit(scene, d.node),
            history: () => this.element.querySelector("[data-history]")?.scrollIntoView({ behavior: "smooth" }),
            status: async () => { if (await DialogV2.confirm({ window: { title: "End scene" }, content: "<p>End this scene now? You can start it again from here.</p>" })) await send("status", { status: d.status }); },
            restart: () => send("status", { status: "running" })
        };
        if (!Object.hasOwn(actions, name)) throw new Error(`No action ${name}`);
        await actions[name]();
    }
}
class PlayerWindow extends SubsystemWindow {
    static DEFAULT_OPTIONS = { position: { width: 520, height: 680 } };
    get view() { return views.get(this.scene); }
    get title() { return this.view?.title ?? "Subsystem scene"; }
    html() { const view = this.view; return playerCard({ view, names: namesOf(view.party), myActors: view.party.filter((id) => game.actors.get(id)?.isOwner), statLabel }); }
    async act(name, d, event) {
        const scene = this.scene;
        if (name === "roll") return rollOption(scene, d.actor, d.node, d.approach, { event });
        if (name === "propose") return ask("propose", { scene, actor: d.actor, node: d.node, text: d.text });
        if (name === "pass") return ask("pass", { scene, actor: d.actor });
        throw new Error(`No action ${name}`);
    }
}
export function openScene(id) {
    if (!(game.user.isGM ? readScene(id) : views.get(id))) { ui.notifications.warn("That scene isn't available."); return null; }
    if (!open.has(id)) open.set(id, new (game.user.isGM ? GMWindow : PlayerWindow)(id));
    const app = open.get(id); app.render({ force: true }); return app;
}
export function startWindows() {
    Hooks.on(`${MODULE_ID}.changed`, () => { if (listWindow?.rendered) listWindow.render(); });
    const known = new Set(views.keys());
    Hooks.on(`${MODULE_ID}.changed`, (id, quiet) => {
        for (const [scene, app] of open) if (!id || scene === id) { if (game.user.isGM ? readScene(scene) : views.has(scene)) app.render(); else app.close(); }
        // A scene that has just gone live opens for the players in it.
        if (!quiet && !game.user.isGM && id && views.has(id) && !known.has(id) && views.get(id).status === "running" && views.get(id).party.some((a) => game.actors.get(a)?.isOwner)) openScene(id);
        if (id) { if (views.has(id)) known.add(id); else known.delete(id); }
    });
}
// A button beside a token's own controls.
export function hudButton(hud, element, wanted, icon, label, open) {
    const token = hud.document ?? hud.object?.document, root = element instanceof HTMLElement ? element : element[0];
    if (!token || !wanted(token)) return;
    const button = document.createElement("button"); button.type = "button"; button.className = "control-icon"; button.dataset.tooltip = label; button.setAttribute("aria-label", label);
    const image = document.createElement("i"); image.className = icon; image.inert = true; button.append(image);
    button.addEventListener("click", (event) => { event.preventDefault(); open(token.uuid); }); (root.querySelector(".col.left") ?? root).append(button);
}
