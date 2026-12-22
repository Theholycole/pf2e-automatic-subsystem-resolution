// The GM's preparation windows: the scene list, the encounter builder with its editors, and the group check form.
import { MODULE_ID } from "./const.js";
import { ask, views } from "./play.js";
import { allScenes, entryOf, readScene } from "./store.js";
import { postCheck } from "./checks.js";
import { group, partyLevel, roster } from "./party.js";
import { statLabel } from "./rolls.js";
import { listRecords, newRecordForm, openRecord, removeRecord } from "./records.js";
import { isSiege, newSiege, openSiege } from "./siege.js";
import { openVehicle } from "./vehicles.js";
import { SubsystemWindow, extras, openScene, setListWindow } from "./windows.js";
import { fromLibrary, generate, reroll } from "../src/builder/index.js";
import { rosterOptions } from "../src/builder/roster.js";
import { library } from "../src/content/index.js";
import { builder } from "../src/ui/index.js";
import { addTo, checkForm, freshId, keepNew, libraryBrowser, nodeEditor, readCheck, readNode, readSetup, removeFrom, sceneList, setupEditor } from "../src/ui/editors.js";
import { Refused, stateOf } from "../src/engine/commands.js";
import { validateSetup } from "../src/engine/scene.js";

const { DialogV2 } = foundry.applications.api;
const sure = (title, text) => DialogV2.confirm({ window: { title }, content: `<p>${foundry.utils.escapeHTML(text)}</p>` });
const started = (record) => record.live || record.events.length > 0;

class BuilderWindow extends SubsystemWindow {
    constructor(sceneId = null) {
        super(sceneId ?? `build-${foundry.utils.randomID(6)}`);
        const record = sceneId ? readScene(sceneId) : null, own = group();
        const party = own.map((a) => a.id);
        this.saved = sceneId; this.setup = record?.setup ?? null; this.notes = []; this.edited = !!record; this.view = { name: "main" };
        this.choices = record ? { ...record.setup.builder, title: record.setup.builder?.customTitle ?? "", party: record.setup.party, level: record.setup.level } : { party, partySize: party.length || 4, level: partyLevel(own), title: "" };
    }
    get title() { return "Encounter builder"; }
    // Picking characters, or another kind of scene, changes what the form shows.
    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this.element.addEventListener("change", (event) => { if (this.view.name === "main" && (event.target.name?.startsWith("party.") || ["system", "chaseKind"].includes(event.target.name))) this.render(); });
    }
    absorb(d) { const v = this.view; if (v.name === "main") this.readOptions(d); else if (v.name === "node") v.item = readNode(d, v.item); else if (v.name === "setup") v.item = readSetup(d, v.item); }
    html() {
        const v = this.view, setup = this.setup;
        if (v.name === "node") return nodeEditor({ node: v.item, system: setup.system, errors: v.errors, statLabel });
        if (v.name === "setup") return setupEditor({ setup: v.item, roster: roster(), errors: v.errors });
        if (v.name === "library") return libraryBrowser({ entries: this.entries(), place: this.choices.place ?? "urban", canAdd: !!setup, used: setup?.nodes.map((n) => n.entryId) ?? [], statLabel });
        return builder({ options: this.choices, setup, notes: this.notes, preparing: true, statLabel, roster: roster() });
    }
    entries() { const { system = "chase", place = "urban" } = this.choices, as = system === "diminishing" ? "custom" : system; return library.filter((e) => e.places.includes(place) && e.systems.includes(as)); }
    go(name, item) { this.view = { name, item }; return this.render(); }
    // What the generation fields say. Blank numbers fall back to the builder's own suggestion.
    readOptions(d) {
        const next = { ...this.choices };
        for (const k of ["title", "system", "place", "length", "difficulty", "chaseKind"]) if (k in d) next[k] = d[k];
        for (const k of ["level", "partySize", "count"]) if (k in d) { if (d[k] === "" || d[k] == null) delete next[k]; else next[k] = Number(d[k]); }
        const picked = Object.keys(d).filter((k) => k.startsWith("party."));
        if (picked.length) next.party = picked.filter((k) => d[k]).map((k) => k.slice(6));
        // The party's level follows whoever is picked. A character without a usable level leaves the level alone.
        if (next.party?.length) { next.partySize = next.party.length; try { next.level = rosterOptions(roster().filter((x) => next.party.includes(x.id))).level ?? next.level; } catch { /* keep it */ } }
        this.choices = next;
    }
    checked(setup) { const errors = validateSetup(setup); if (errors.length) throw new Refused(errors[0].text); return setup; }
    async act(name, d) {
        const v = this.view, editing = v.name === "node" || v.name === "setup";
        const built = () => this.setup ?? (() => { throw new Refused("Generate a scene first."); })();
        const actions = {
            generate: async () => {
                this.readOptions(d);
                if (roster().length && !this.choices.party?.length) throw new Refused("Choose at least one character.");
                if (this.edited && !(await sure("Generate again", "This replaces the scene you've edited. Continue?"))) return;
                try { const made = generate(this.choices, library); this.setup = made.setup; this.notes = made.notes; this.edited = false; } catch (error) { throw error instanceof RangeError ? new Refused(error.message) : error; }
            },
            library: () => { this.readOptions(d); this.view = { name: "library" }; },
            editNode: () => { this.view = { name: "node", item: structuredClone(built().nodes.find((n) => n.id === d.node)) }; },
            editSetup: () => { this.view = { name: "setup", item: structuredClone(built()) }; },
            replaceNode: () => { try { this.setup = reroll(built(), d.node, {}, library); this.edited = true; } catch (error) { throw new Refused(error.message); } },
            add: () => { this.absorb(d); v.item = addTo(v.item, d.list); }, remove: () => { this.absorb(d); v.item = removeFrom(v.item, d.list, d.index); },
            cancel: () => { this.view = { name: "main" }; },
            doneNode: () => {
                const node = readNode(d, v.item), at = this.setup.nodes.findIndex((n) => n.id === node.id), nodes = [...this.setup.nodes];
                if (at < 0) this.place(nodes, node); else nodes[at] = node;
                v.item = node; this.setup = this.checked({ ...this.setup, nodes, ...(this.setup.builder ? { builder: { ...this.setup.builder, serial: Math.max(this.setup.builder.serial, Number(/^n(\d+)$/.exec(node.id)?.[1] ?? 0)) } } : {}) }); this.edited = true; this.view = { name: "main" };
            },
            deleteNode: () => { this.setup = { ...this.setup, nodes: this.setup.nodes.filter((n) => n.id !== v.item.id), thresholds: this.setup.thresholds.map((t) => (t.source === v.item.id ? { ...t, source: null } : t)) }; this.edited = true; this.view = { name: "main" }; },
            doneSetup: () => { const next = readSetup(d, v.item); v.item = next; this.setup = this.checked(next); this.choices = { ...this.choices, party: next.party, level: next.level }; this.edited = true; this.view = { name: "main" }; },
            blank: () => {
                const id = freshId(built().nodes, "own"), kind = { influence: "npc", research: "source" }[this.setup.system] ?? "obstacle";
                this.view = { name: "node", item: { id, kind, title: "", read: "", gm: "", mode: "group", need: this.setup.system === "chase" || this.setup.system === "infiltration" ? Math.max(1, this.setup.party.length - 1) : null, ...(kind === "source" ? { max: 5 } : {}), approaches: [{ id: "a0", stat: "athletics", label: "", dc: { type: "level", adjust: "standard" } }], ...(kind === "npc" ? { discover: [{ id: "d0", stat: "perception", label: "", dc: { type: "level", adjust: "standard" } }], thresholds: [], facts: [] } : {}) } };
            },
            addEntry: () => { this.view = { name: "node", item: fromLibrary(library.find((x) => x.id === d.entry), built()) }; },
            saveDraft: async () => { await this.save(); ui.notifications.info("Scene saved. Only GMs can see it."); },
            start: async () => { this.warnRoster(); const id = await this.save(); await ask("live", { scene: id, on: true }); await this.close(); openScene(id); }
        };
        if (!Object.hasOwn(actions, name)) throw new Error(`No action ${name}`);
        await actions[name]();
        this.current = true;
        if (this.rendered) await this.render();
        if (editing !== (this.view.name === "node" || this.view.name === "setup")) this.element?.querySelector(".window-content")?.scrollTo(0, 0);
    }
    // Obstacles go before any complications and opportunities, which sit at the end.
    place(nodes, node) { const side = (n) => n.kind === "complication" || n.kind === "opportunity"; const at = side(node) ? -1 : nodes.findIndex(side); if (at < 0) nodes.push(node); else nodes.splice(at, 0, node); }
    warnRoster() { if (!this.setup?.party.length) throw new Refused("Choose the characters first, under Scene rules."); }
    async save() {
        if (!this.setup) throw new Refused("Generate a scene first.");
        this.checked(this.setup);
        if (this.saved && entryOf(this.saved)) { if (started(readScene(this.saved))) throw new Refused("This scene has started. Duplicate it to prepare another version."); await ask("edit", { scene: this.saved, setup: this.setup }); }
        else this.saved = await ask("create", { setup: this.setup });
        return this.saved;
    }
}
export function openBuilder(sceneId = null) {
    if (!game.user.isGM) return null;
    if (sceneId && started(readScene(sceneId))) { openScene(sceneId); return null; }
    const app = new BuilderWindow(sceneId); app.render({ force: true }); return app;
}

// Changing a scene that has started: its rules, or one challenge. What has already happened stays and is worked out again.
class EditWindow extends SubsystemWindow {
    constructor(scene, node) { super(`edit-${scene}`); this.target = scene; const { setup } = readScene(scene); this.node = node ?? null; this.item = structuredClone(node ? setup.nodes.find((n) => n.id === node) : setup); this.opened = structuredClone(this.item); this.errors = []; }
    get title() { return this.node ? "Edit challenge" : "Scene rules"; }
    absorb(d) { this.item = this.node ? readNode(d, this.item) : readSetup(d, this.item); }
    html() { return this.node ? nodeEditor({ node: this.item, system: readScene(this.target).setup.system, errors: this.errors, statLabel }) : setupEditor({ setup: this.item, roster: roster(), errors: this.errors }); }
    async act(name, d) {
        if (name === "cancel") return this.close();
        const { setup } = readScene(this.target) ?? {};
        if (!setup) throw new Refused("That scene is gone.");
        if (name === "deleteNode") { await ask("edit", { scene: this.target, setup: { ...setup, nodes: setup.nodes.filter((n) => n.id !== this.node) } }); return this.close(); }
        this.absorb(d);
        if (name === "add") this.item = addTo(this.item, d.list);
        else if (name === "remove") this.item = removeFrom(this.item, d.list, d.index);
        else if (name === "doneNode" || name === "doneSetup") {
            // The challenges come from the live scene: one may have gained an option since this window opened.
            await ask("edit", { scene: this.target, setup: this.node ? { ...setup, nodes: setup.nodes.map((n) => (n.id === this.node ? keepNew(this.opened, this.item, n) : n)) } : { ...this.item, nodes: setup.nodes } });
            return this.close();
        } else throw new Error(`No action ${name}`);
        this.current = true;
        await this.render();
    }
}
extras.edit = (scene, node) => new EditWindow(scene, node).render({ force: true });
extras.groupCheck = (values) => openCheckForm(values);

class CheckWindow extends SubsystemWindow {
    // values: what to fill in first, such as an event's title, statistic and DC.
    constructor(values = {}) { super(`group-check${values.title ? `-${foundry.utils.randomID(6)}` : ""}`); this.stats = 1; this.values = values; this.errors = []; }
    get title() { return "Group check"; }
    absorb(d) { this.values = d; }
    // The party, plus whatever tokens are selected. A selected token stands for itself, so copies of one creature roll apart and a disguised character keeps their disguise.
    get people() {
        const list = new Map(group().map((a) => [a.uuid, { id: a.uuid, name: a.name, on: true }]));
        for (const t of canvas.tokens?.controlled ?? []) if (t.actor && t.actor.type !== "party") list.set(t.actor.uuid, { id: t.document.uuid, name: t.document.name, on: true });
        return [...list.values()];
    }
    html() { return checkForm({ people: this.people, level: partyLevel(group()), stats: this.stats, errors: this.errors, values: this.values, statLabel }); }
    async act(name, d) {
        this.values = d; this.errors = [];
        if (name === "moreStats") this.stats += 1;
        else if (name === "post") {
            const { spec, errors } = readCheck(d); this.errors = errors;
            if (!errors.length) { await postCheck(spec); await this.close(); return; }
        } else throw new Error(`No action ${name}`);
        this.current = true;
        await this.render();
    }
}
export function openCheckForm(values) { if (!game.user.isGM) return null; const app = new CheckWindow(values); app.render({ force: true }); return app; }

class ScenesWindow extends SubsystemWindow {
    constructor() { super("scenes"); }
    get title() { return "Subsystems"; }
    html() {
        const gm = game.user.isGM;
        const scenes = gm ? allScenes().map((r) => { const s = stateOf(r); return { id: r.id, title: r.setup.title, system: r.setup.system, draft: !started(r), note: started(r) ? `${s.status === "running" ? `Round ${s.round}` : "Finished"}${r.live ? ", shared with players" : ", hidden from players"}` : "Ready to start" }; })
            : [...views.values()].map((x) => ({ id: x.id, title: x.title, system: x.system, note: x.status === "running" ? "In progress" : "Finished" }));
        return sceneList({ scenes, gm, records: listRecords() });
    }
    async act(name, d) {
        const id = d.scene;
        const actions = {
            newRecord: async () => { const made = await newRecordForm(d.kind); if (made) openRecord(made); }, openRecord: () => openRecord(d.record), deleteRecord: async () => { if (await sure("Delete record", "Delete this record and its history for good? This can't be undone.")) await removeRecord(d.record); },
            vehicle: () => openVehicle(picked()?.uuid ?? ""), siege: () => { const t = picked(); return !t || (gm() && !isSiege(t)) ? (gm() ? newSiege(t?.uuid) : openSiege("")) : openSiege(t.uuid); },
            new: () => openBuilder(), groupCheck: () => openCheckForm(), editScene: () => openBuilder(id), openScene: () => openScene(id),
            startScene: async () => { if (!readScene(id).setup.party.length) throw new Refused("Choose the characters first. Edit the scene, then open Scene rules."); await ask("live", { scene: id, on: true }); openScene(id); },
            copyScene: () => { const { setup } = readScene(id); return ask("create", { setup: { ...setup, title: `${setup.title} (copy)` } }); },
            deleteScene: async () => { const entry = entryOf(id); if (entry && await sure("Delete scene", `Delete "${entry.name}" for good? This can't be undone.`)) await entry.delete(); }
        };
        if (!Object.hasOwn(actions, name)) throw new Error(`No action ${name}`);
        await actions[name]();
        if (this.rendered) await this.render();
    }
}
const picked = () => canvas.tokens?.controlled[0]?.document ?? null, gm = () => game.user.isGM;
let scenes = null;
export function openScenes() { if (!scenes?.rendered) { scenes = new ScenesWindow(); setListWindow(scenes); } scenes.render({ force: true }); return scenes; }

export function startControls() {
    Hooks.on("getSceneControlButtons", (controls) => {
        const tools = controls.tokens?.tools;
        if (tools) tools[MODULE_ID] = { name: MODULE_ID, title: "Subsystems", icon: "fa-solid fa-flag-checkered", order: Object.keys(tools).length, button: true, visible: true, onChange: () => openScenes() };
    });
    // The journal has a button too, for a world with no scene open.
    Hooks.on("renderJournalDirectory", (app, element) => {
        const root = element instanceof HTMLElement ? element : element[0], bar = root?.querySelector(".header-actions");
        if (!bar || bar.querySelector(".pf2e-subsystem-open")) return;
        const button = document.createElement("button"); button.type = "button"; button.className = "pf2e-subsystem-open";
        const icon = document.createElement("i"); icon.className = "fa-solid fa-flag-checkered"; button.append(icon, " Subsystems");
        button.addEventListener("click", () => openScenes()); bar.append(button);
    });
}
