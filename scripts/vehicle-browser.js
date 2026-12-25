// A Vehicles tab at the end of PF2e's Compendium Browser, and PF2e's own vehicles shown and handed out with their printed statistics.
// The corrections (src/vehicles/corrections.js) are made to the entries as they're read: nothing is written to PF2e's compendium.
import { MODULE_ID } from "./const.js";
import { correctedRules, correctionsFor, travels } from "../src/vehicles/corrections.js";

const TAB = "vehicle", LABEL = "Vehicles", SYSTEM_PACK = "pf2e.vehicles";
const FIELDS = ["img", "system.details.level.value", "system.details.price", "system.details.speed", "system.traits"];
const WAYS = { land: "Land", swim: "Water", fly: "Air", burrow: "Underground", climb: "Climbing" };

/** PF2e's hazard tab lists actors by level and rarity already: ours is one of those, for vehicles. */
function vehicleTab(HazardTab) {
    return class extends HazardTab {
        tabName = TAB;
        tabLabel = LABEL;
        storeFields = ["name", "originalName", "img", "uuid", "level", "price", "priceInCopper", "rarity", "options"];
        get isGMOnly() { return false; }
        async loadData() {
            const entries = [], sources = new Set(), sizes = CONFIG.PF2E.actorSizes;
            for await (const { pack, index } of this.browser.packLoader.loadPacks("Actor", this.browser.loadedPacks(TAB), [...FIELDS, "system.details.publication"])) {
                for (const found of index.filter((e) => e.type === "vehicle")) {
                    if (!this.hasAllIndexFields(found, FIELDS)) continue;
                    const system = foundry.utils.deepClone(found.system);
                    if (pack.collection === SYSTEM_PACK) for (const [path, value] of Object.entries(correctionsFor(found._id, system))) foundry.utils.setProperty(system, path, value);
                    const { details, traits } = system, copper = Math.round((Number(details.price) || 0) * 100);
                    entries.push({
                        name: found.name, originalName: found.originalName, img: found.img, uuid: found.uuid, level: details.level.value, rarity: traits.rarity,
                        price: copper ? new game.pf2e.Coins({ gp: Math.floor(copper / 100), sp: Math.floor((copper % 100) / 10), cp: copper % 10 }) : null, priceInCopper: copper,
                        options: new Set([
                            ...traits.value.map((t) => `trait:${t}`), ...travels(details.speed).map((way) => `travels:${way}`),
                            `size:${traits.size.value}`, `level:${details.level.value}`, `rarity:${traits.rarity}`, "type:vehicle",
                            this.preparePublicationSource(String(details.publication?.title ?? "").trim(), sources)
                        ])
                    });
                }
            }
            this.indexData = entries;
            const { checkboxes, source, traits } = this.filterData;
            checkboxes.travels.options = this.generateCheckboxOptions(WAYS, { sort: false });
            checkboxes.size.options = this.generateCheckboxOptions(sizes, { sort: false });
            checkboxes.rarity.options = this.generateCheckboxOptions(CONFIG.PF2E.rarityTraits, { sort: false });
            source.options = this.generateSourceCheckboxOptions(sources);
            traits.options = this.generateMultiselectOptions(CONFIG.PF2E.vehicleTraits);
        }
        prepareFilterData() {
            const data = super.prepareFilterData(), { rarity } = data.checkboxes;
            const box = (label, isExpanded) => ({ isExpanded, label, options: {}, selected: [] });
            data.checkboxes = { travels: box("Travels by", true), size: box("PF2E.Size", false), rarity };
            data.order.options.price = { label: "PF2E.PriceLabel", type: "numeric" };
            return data;
        }
    };
}

function addTab(browser) {
    const { hazard } = browser.tabs, list = browser.initCompendiumList;
    // (Nothing's touched unless PF2e's browser is as this knows it.)
    if (!hazard || browser.tabs[TAB] || !Array.isArray(browser.tabsArray) || !Array.isArray(browser.dataTabsList) || typeof list !== "function" || typeof browser.packLoader?.loadPacks !== "function") return;
    const tab = new (vehicleTab(hazard.constructor))(browser);
    let labelled = false;
    browser.initCompendiumList = function (...args) {
        // (PF2e's own list knows only its own tabs)
        const at = this.dataTabsList.indexOf(TAB);
        if (at >= 0) this.dataTabsList.splice(at, 1);
        let result;
        try { result = list.apply(this, args); } finally { this.dataTabsList.push(TAB); }
        const saved = game.settings.get("pf2e", "compendiumBrowserPacks")?.[TAB] ?? {}, packs = {};
        // (Players see the compendiums open to them, not the ships in an adventure's bestiary.)
        for (const pack of game.packs.contents.sort((a, b) => a.metadata.label.localeCompare(b.metadata.label, game.i18n.lang))) {
            if (pack.documentName !== "Actor" || !pack.testUserPermission(game.user, game.user.isGM ? "LIMITED" : "OBSERVER") || !pack.index.some((e) => e.type === "vehicle")) continue;
            packs[pack.collection] = { load: saved[pack.collection]?.load !== false, name: pack.metadata.label, package: pack.metadata.packageName };
        }
        // (hidden from PF2e's settings window until that has a name for it)
        Object.defineProperty(this.settings, TAB, { value: packs, enumerable: labelled, configurable: true, writable: true });
        return result;
    };
    try { browser.initCompendiumList(); } catch (error) {
        browser.initCompendiumList = list;
        browser.dataTabsList = browser.dataTabsList.filter((name) => name !== TAB);
        throw error;
    }
    browser.tabs[TAB] = tab;
    browser.tabsArray.push(tab);
    Hooks.on("renderCompendiumBrowserSettingsApp", (app) => {
        const labels = app.constructor.TAB_LABELS;
        if (labelled || !labels) return;
        labels[TAB] = LABEL;
        labelled = true;
        browser.initCompendiumList();
        app.render();
    });
}

/** PF2e's vehicles, with their printed statistics, wherever they're opened or dragged from. */
function correctEntries(pack) {
    const read = pack.getDocuments;
    pack.getDocuments = async function (...args) {
        const actors = await read.apply(this, args);
        for (const actor of actors) {
            const items = actor.items.map((item) => item._source), system = correctionsFor(actor.id, actor._source.system, items), fixed = correctedRules(actor.id, actor._source.system, items);
            if (fixed) actor.items.get(fixed.item).updateSource({ "system.rules": fixed.rules });
            if (Object.keys(system).length) actor.updateSource(Object.fromEntries(Object.entries(system).map(([path, value]) => [`system.${path}`, value])));
            if (fixed || Object.keys(system).length) actor.reset();
        }
        return actors;
    };
}

export function startVehicleBrowser() {
    const browser = game.pf2e?.compendiumBrowser, pack = game.packs.get(SYSTEM_PACK);
    try { if (pack) correctEntries(pack); } catch (error) { console.error(MODULE_ID, error); }
    try { if (browser?.tabs) addTab(browser); } catch (error) { console.error(MODULE_ID, error); }
}
