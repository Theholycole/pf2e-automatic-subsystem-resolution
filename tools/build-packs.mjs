// packs/_source/<pack>/*.json (a document with its items inside) → packs/<pack>, the LevelDB Foundry reads. `npm run packs`
import { ClassicLevel } from "classic-level";
import fs from "node:fs";
const root = new URL("../packs/", import.meta.url).pathname;
for (const name of fs.readdirSync(`${root}_source`)) {
    fs.rmSync(`${root}${name}`, { recursive: true, force: true });
    const db = new ClassicLevel(`${root}${name}`, { keyEncoding: "utf8", valueEncoding: "json" });
    await db.open();
    const batch = db.batch();
    const put = ({ _key, ...doc }) => batch.put(_key, doc);
    for (const file of fs.readdirSync(`${root}_source/${name}`).filter((f) => f.endsWith(".json"))) {
        const doc = JSON.parse(fs.readFileSync(`${root}_source/${name}/${file}`, "utf8"));
        for (const item of doc.items) put(item);
        put({ ...doc, items: doc.items.map((item) => item._id) });
    }
    await batch.write();
    await db.compactRange("!", "~");
    await db.close();
}
