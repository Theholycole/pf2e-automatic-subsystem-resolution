// Scenes and long records are journal entries only GMs own, one each, in their own folder. (docs/contract.md: what a player's browser can and can't get.)
import { FLAG, MODULE_ID } from "./const.js";
import { Refused } from "../src/engine/commands.js";
const UNSAVED = "Foundry didn't save that change. Try again.";
// As it comes back from the database: no undefined values, and the id lives on the entry.
const plain = (record) => { const held = JSON.parse(JSON.stringify(record ?? null)); if (held) delete held.id; return held; };
// A token's own flag, checked the same way.
export async function saveFlag(token, flag, data) {
    let failed = null;
    try { await token.update({ flags: { [MODULE_ID]: { [flag]: foundry.data.operators.ForcedReplacement.create(data) } } }); } catch (error) { failed = error; }
    if (JSON.stringify(token.getFlag(MODULE_ID, flag)) !== JSON.stringify(data)) throw failed ?? new Refused(UNSAVED);
    if (failed) console.error(MODULE_ID, failed);
}
const FOLDER = "Subsystem scenes";
const titleOf = (record) => record.title || record.setup.title;

// flag: which kind of record this is, a scene's or a long record's.
export function storeOf(flag, missing) {
    const entryOf = (id) => { const entry = game.journal.get(id); return entry?.getFlag(MODULE_ID, flag) ? entry : null; };
    const read = (id) => { const held = entryOf(id)?.getFlag(MODULE_ID, flag); return held ? { ...foundry.utils.deepClone(held), id } : null; };
    return {
        entryOf, read, all: () => game.journal.filter((e) => e.getFlag(MODULE_ID, flag)).map((e) => read(e.id)),
        async create(record) {
            const entry = await JournalEntry.create({ name: titleOf(record) || "Subsystem scene", folder: (await folder()).id, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, flags: { [MODULE_ID]: { [flag]: record } } }, { renderSheet: false });
            if (!entry) throw new Refused(UNSAVED);
            return entry.id;
        },
        // The whole record replaces the old one. A merge would keep keys the new one dropped.
        async write(record) {
            const entry = entryOf(record.id);
            if (!entry) throw new Error(missing);
            // Another module can stop an update without an error, so this looks at what was kept.
            let failed = null;
            try { await entry.update({ name: titleOf(record) || entry.name, flags: { [MODULE_ID]: { [flag]: foundry.data.operators.ForcedReplacement.create(record) } } }); }
            catch (error) { failed = error; }
            if (!foundry.utils.objectsEqual(plain(entryOf(record.id)?.getFlag(MODULE_ID, flag)), plain(record))) throw failed ?? new Refused(UNSAVED);
            // It was kept, so asking again would do it twice. The error came from something that listens to updates.
            if (failed) console.error(MODULE_ID, failed);
        }
    };
}
async function folder() {
    return game.folders.find((f) => f.type === "JournalEntry" && f.getFlag(MODULE_ID, "scenes")) ?? Folder.create({ name: FOLDER, type: "JournalEntry", flags: { [MODULE_ID]: { scenes: true } } });
}
export const { entryOf, read: readScene, all: allScenes, create: createEntry, write: writeScene } = storeOf(FLAG, "That scene was deleted.");
