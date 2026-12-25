// The siege weapon window. v is plain data from scripts/siege.js.
import { badge, btn, esc, form, grid, line, panel, root, row, select, title, words } from "./parts.js";
import { WEAPONS } from "../siege/weapons.js";
import { isLoaded, loadsMax, misfireRisk } from "../siege/rules.js";

const cost = (n) => `(${["free", "one action", "two actions", "three actions"][n]})`;
const DAMAGE = ["acid", "bludgeoning", "cold", "electricity", "fire", "piercing", "slashing", "sonic", "force"];
// "acid, cold, electricity or fire, by its ammunition" -> the types to choose from.
export const damageTypes = (text) => { const found = DAMAGE.filter((t) => new RegExp(`\\b${t}\\b`).test(text ?? "")); return found.length ? found : ["untyped"]; };
export const chooseWeapon = ({ name = null, values: v = {} } = {}) => `<section class="pf2e-ss standard-form ss-form">${grid(select("weapon", "Which weapon", v.weapon ?? "ballista", WEAPONS.map((w) => [w.id, `${w.label} · level ${w.level}`]), "siege"))}${name ? line(`This makes ${name} on the map work as that weapon.`) : line("This adds the weapon to your actors and puts it in the middle of the map.")}</section>`;

// { name, gm, weapon, state, shapes, shape, distance, crew: [{ id, name }], mine, atMost, launcher, vehicle }
export function siege(v) {
    const w = v.weapon, s = v.state, enough = v.crew.length >= w.crew.min, crew = (label, scope) => select("who", label, v.crew[0]?.id, v.crew.map((c) => [c.id, c.name]), scope);
    const loads = w.load ? badge(isLoaded(w, s) ? s.loads > w.load.times ? `Loaded, ${s.loads} times` : "Loaded" : `Loaded ${s.loads} of ${w.load.times}`) : "";
    const status = row(w.kind === "mounted" ? badge(s.aim ? "Aimed" : "Not aimed") : "", loads, s.launched ? badge("Launched this round") : "", s.jam ? badge("Jammed") : "", s.fouled ? badge("Needs cleaning") : "", s.destroyed ? badge("Destroyed") : "", v.vehicle ? badge(`On a vehicle, ${v.vehicle} to its DC`) : "");
    const parts = [];
    if (s.destroyed) parts.push(panel("Destroyed", line("The weapon can't be used any more."), true));
    else if (s.jam) parts.push(panel("Jammed", line(`Clearing it takes ${s.jam} more ${s.jam === 1 ? "action" : "actions"}.`) + row(btn("clear", "Clear the jam (one action)", {}, true)), true));
    else if (!v.crew.length) parts.push(panel("It needs a crew", line(`At least ${w.crew.min}, next to the weapon.`)));
    else {
        if (!enough) parts.push(panel("Short of crew", line(`It takes ${w.crew.min} to work this weapon. The GM can allow fewer.`), true));
        if (w.load && s.loads < loadsMax(w)) parts.push(panel("Load", form(grid(crew("Who loads", "load"))+ row(btn("load", `Load ${cost(w.load.actions)}`, {}, !isLoaded(w, s))) + line(w.load.dc != null ? `Takes an Athletics check${v.gm ? `, DC ${w.load.dc}` : ""}.` : ""))));
        if (w.kind === "mounted") {
            const far = w.turn ? `It turns up to ${w.turn} degrees each time.` : `It moves up to ${w.aim.feet} feet each time${w.aim.minimum ? `, and no closer than ${w.aim.minimum} feet` : ""}. The first aim can go anywhere the GM allows.`;
            parts.push(panel("Aim", form((v.shapes.length > 1 ? grid(select("shape", "Area", String(v.shape), v.shapes.map((x, i) => [String(i), `${x.feet}-foot ${x.shape}`]), "aim")) : "") + row(btn("aim", `Aim ${cost(w.aim.actions)}`, {}, isLoaded(w, s) && !s.aim), w.quickAim ? btn("aim", `Quick aim, up to ${w.quickAim} feet (one action)`, { quick: "true" }) : "", s.aim ? btn("showAim", "Show where it's aimed") : "") + line(far))));
            const types = damageTypes(w.launch.type), ready = isLoaded(w, s) && s.aim && !s.launched;
            parts.push(panel("Launch", ready ? form(grid(crew("Who launches", "launch"), select("map", "Multiple attack penalty", "0", [["0", "First attack"], ["-5", "Second attack"], ["-10", "Third attack"]], "launch"), select("dc", "Save DC", "best", [["best", "The better of class DC and the weapon's"], ["printed", "The weapon's own"]], "launch") + (types.length > 1 ? select("type", "Ammunition", types[0], types.map((t) => [t, words(t)]), "launch") : "")) + row(btn("launch", `Launch ${cost(w.launch.actions)}`, {}, true)) + line(misfireRisk(w, s) ? "It wasn't cleaned, so it could misfire. The flat check is rolled for you." : "")) : line(s.launched ? "It can't be launched again this round." : "Load it and aim it first."), ready));
            if (w.speed) parts.push(panel("Move it", line(`The whole crew pulls together, up to ${Math.min(w.speed, v.atMost ?? Infinity)} feet. Its aim moves along.`) + row(btn("move", "Move it (two actions)"))));
        } else parts.push(panel("Ram", form(grid(crew("Who leads", "ram"), select("map", "Multiple attack penalty", "0", [["0", "First attack"], ["-5", "Second attack"], ["-10", "Third attack"]], "ram")) + row(btn("ram", `Ram ${cost(w.ram.actions)}`, {}, true)) + line("The rest of the crew Ready to move with the leader. They move at the slowest one's Speed. Target what you're ramming first to roll against its AC." + (/^(covered-)?battering-ram$|^door-ram$/.test(w.id) ? " It can ram structures and unattended objects that don't move." : "")))));
    }
    const people = panel("Crew", line(v.crew.map((c) => c.name).join(", ") || "Nobody yet.") + row(btn("crew", v.gm ? "Everyone next to it" : "Join the crew"), v.crew.length ? btn("nobody", v.gm ? "Nobody" : "Leave the crew") : ""));
    const time = row(v.rounds ? btn("round", "New round") : "", v.gm && w.powder ? btn("clean", "Clean it (an hour)") : "", v.gm ? btn("day", "New day") : "");
    const gm = v.gm ? `<details class="ss-panel"><summary>Settings</summary>${row(btn("assembled", "Assembled today"), btn("reset", "Start over"), btn("remove", "Stop treating it as a siege weapon"))}</details>` : "";
    return root("siege", title("Siege weapon", v.name === w.label ? w.label : `${v.name} · ${w.label}`) + status + parts.join("") + people + time + gm, "");
}
// PF2e turns the @ codes into buttons. hits: [{ name }]
export function shotCard({ name, shot, type, dc, hits, choose = 0, splash = 0, persistent = null, dcNote = "" }) {
    const damage = `@Damage[${shot.damage}[${type}]]${splash ? ` @Damage[${splash}[splash,${type}]]` : ""}${persistent ? ` @Damage[${persistent.replace(/^(\S+) (\w+)$/, "$1[persistent,$2]")}]` : ""}`;
    return `<section class="pf2e-subsystem-check"><header><h3>${esc(name)}</h3><p>${esc(words(shot.area))}</p></header><ul>${hits.map((h) => `<li><span class="name">${esc(h.name)}</span></li>`).join("")}</ul>${hits.length ? choose && hits.length > choose ? line(`Choose ${choose} of these targets.`) : "" : line("Nobody is in the area.")}<p>${damage} @Check[reflex|dc:${dc}|basic]</p>${dcNote ? line(dcNote) : ""}</section>`;
}
export const boomCard = ({ name, boom, hits }) => `<section class="pf2e-subsystem-check"><header><h3>${esc(name)}</h3><p>It explodes</p></header><ul>${hits.map((h) => `<li><span class="name">${esc(h.name)}</span></li>`).join("")}</ul><p>@Damage[${boom.damage}[${damageTypes(boom.type)[0]}]] @Check[reflex|dc:${boom.dc}|basic]</p>${line(`${words(boom.area)}. The weapon is destroyed.${boom.ruling ? " The book gives no damage for this one, so the GM can change it." : ""}`)}</section>`;
