// Scenes are journal entries only GMs own, one each, in their own folder. (docs/contract.md: what a player's browser can and can't get.)
import { FLAG, MODULE_ID } from "./const.js";
const FOLDER = "Subsystem scenes";

export const entryOf = (id) => { const entry = game.journal.get(id); return entry?.getFlag(MODULE_ID, FLAG) ? entry : null; };
export function readScene(id) { const held = entryOf(id)?.getFlag(MODULE_ID, FLAG); return held ? { ...foundry.utils.deepClone(held), id } : null; }
export const allScenes = () => game.journal.filter((e) => e.getFlag(MODULE_ID, FLAG)).map((e) => readScene(e.id));

async function folder() {
    return game.folders.find((f) => f.type === "JournalEntry" && f.getFlag(MODULE_ID, "scenes")) ?? Folder.create({ name: FOLDER, type: "JournalEntry", flags: { [MODULE_ID]: { scenes: true } } });
}
export async function createEntry(record) {
    const entry = await JournalEntry.create({ name: record.setup.title || "Subsystem scene", folder: (await folder()).id, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, flags: { [MODULE_ID]: { [FLAG]: record } } }, { renderSheet: false });
    return entry.id;
}
// The whole record replaces the old one. A merge would keep keys the new one dropped.
export async function writeScene(record) {
    const entry = entryOf(record.id);
    if (!entry) throw new Error("That scene was deleted.");
    await entry.update({ name: record.setup.title || entry.name, flags: { [MODULE_ID]: { [FLAG]: foundry.data.operators.ForcedReplacement.create(record) } } });
}
