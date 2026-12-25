import { MODULE_ID } from "./const.js";
import { ask, rollOption, startPlay, views } from "./play.js";
import { postCheck, rollCheck, startChecks, verdictOf } from "./checks.js";
import { openScene, startWindows } from "./windows.js";
import { openBuilder, openCheckForm, openScenes, startControls } from "./builder.js";
import { allScenes, readScene } from "./store.js";
import { listRecords, newRecordForm, openRecord, readRecord, recordViews, startRecords } from "./records.js";
import { newSiege, openSiege, startSiege } from "./siege.js";
import { openVehicle, startVehicles } from "./vehicles.js";
import { startVehicleBrowser } from "./vehicle-browser.js";
import { stateOf, waiting } from "../src/engine/commands.js";
import { GROUP_MODES } from "../src/engine/group.js";
import { SYSTEMS } from "../src/engine/systems.js";
import { levelDC, resolveDC } from "../src/engine/dc.js";

startControls();
Hooks.once("ready", () => {
    game.modules.get(MODULE_ID).api = {
        // Scenes. ask("create", { setup }) gives the scene's id; docs/contract.md lists the other commands, each with { scene, ... }.
        ask, rollOption, open: openScene, openScenes, openBuilder, openCheckForm, scenes: () => (game.user.isGM ? allScenes() : [...views.values()]), scene: (id) => (game.user.isGM ? readScene(id) : views.get(id) ?? null), stateOf, waiting,
        // Journeys, downtime, duels and campaigns. ask("recordCreate", { kind, title, setup }) and ask("recordEvent", { record, event }) are the GM's commands.
        records: listRecords, record: (id) => (game.user.isGM ? readRecord(id) : recordViews.get(id) ?? null), openRecord, newRecord: newRecordForm,
        // Vehicles and siege weapons on the map, by their token's UUID.
        openVehicle, openSiege, newSiege,
        // Group checks and DCs.
        groupCheck: postCheck, rollCheck, verdictOf, GROUP_MODES, SYSTEMS, levelDC, resolveDC
    };
    startPlay(); startChecks(); startWindows(); startRecords(); startVehicles(); startSiege(); startVehicleBrowser();
    Hooks.callAll(`${MODULE_ID}.ready`, game.modules.get(MODULE_ID).api);
});
