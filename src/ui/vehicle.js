// The vehicle window. v is plain data from scripts/vehicles.js. The pilot's player gets the same window without the GM's settings.
import { badge, btn, esc, form, grid, line, number, panel, root, row, select, title, words } from "./parts.js";
import { DRIVES, TERRAIN, canDrive, canStop, runsAway } from "../vehicles/rules.js";
import { ADJUST } from "../engine/dc.js";

const ACTIONS = ["", "one action", "two actions", "three actions"];
const TYPES = { land: "Land", fly: "Fly", swim: "Swim", climb: "Climb", burrow: "Burrow" };
export const FRONTS = { up: 0, right: 90, down: 180, left: 270 };
const list = (map, label = words) => Object.keys(map).map((k) => [k, label(k)]);

// { name, gm, state, pending, broken, speeds, speed, long, wide, pilot, aboard: [{ id, name }], checks: [{ stat, label, dc }], sluggish, front, terrain, adjust, penalty, collision: { dc, damage }, message }
export function vehicle(v) {
    const s = v.state, p = v.pending, pilot = v.aboard.find((a) => a.id === v.pilot);
    const status = row(badge(s.controlled ? s.rolling ? "In motion" : "At rest" : "Out of control"), badge(`Speed ${v.speed} feet`), s.now ? badge(`Moved ${Math.round(s.now)} feet this round`) : "", s.moved ? badge(`Moved ${Math.round(s.moved)} feet last round`) : "",
        v.destroyed ? badge("Destroyed") : v.broken ? badge("Broken") : "", v.penalty ? badge(`Attacks from it take −${Math.abs(v.penalty)}`) : "");
    const checks = v.checks.map((c, i) => [String(i), `${c.label}${v.gm ? ` · DC ${c.dc}` : ""}`]);
    let now;
    if (v.destroyed) now = panel("Destroyed", line("It can't be driven."), true);
    else if (p?.ram) now = panel("It rams " + p.ramName, line("If the target takes damage, the vehicle and its pilot take the collision damage too and it stops here. If the target takes none, it can keep going.") + (v.gm ? row(btn("ramStops", "It stops here", {}, true), btn("ramOn", `It keeps going, up to ${Math.floor(p.feet)} feet`)) : line("Waiting for the GM.")), true);
    else if (p) now = panel(p.must ? `It goes ${Math.round(p.feet)} feet, straight ahead` : `It can move up to ${Math.round(p.feet)} feet`, line(p.why) + row(v.drives && (!p.gmOnly || v.gm) ? btn("place", p.must ? "Move it" : "Choose where it goes", {}, true) + (p.must ? "" : btn("stay", p.gone ? "Stop here" : "Don't move")) : p.gmOnly ? "Waiting for the GM." : "Waiting for the pilot."), true);
    else if (!s.controlled) now = panel("Out of control", line("Someone aboard can Take Control with a piloting check (one action). Until then it moves on the pilot's turn, 10 feet less each round.") + control(v, checks) + (!v.drives ? "" : row(btn("endTurn", runsAway(s) ? "It moves by itself" : "End the turn"), v.rounds ? btn("round", "New round") : "")), true);
    else if (!pilot) now = panel("Nobody is piloting", control(v, checks), true);
    else now = panel(`${pilot.name} is piloting`, (!v.drives ? "" : (canDrive(s) ? form(grid(select("check", "Piloting check", "0", checks, "vehicle")) + row(...Object.entries(DRIVES).map(([k, d]) => btn("drive", `${d.label} (${ACTIONS[d.actions]})`, { kind: k }, k === "drive1")))) : line("It has already used its one move action this round."))
        + row(canStop(s) ? btn("stop", "Stop (one action)") : "", btn("endTurn", runsAway(s) ? "End turn without moving: it gets away" : "End the pilot's turn"), v.rounds ? btn("round", "New round") : "")) + `<details><summary>Someone else takes control</summary>${control(v, checks)}</details>`);
    const aboard = panel("Aboard", line(v.aboard.map((a) => a.name).join(", ") || "Nobody yet.") + row(btn("board", v.gm ? "Everyone standing on it" : "Get on"), v.aboard.length ? btn("unboard", v.gm ? "Nobody" : "Get off") : ""));
    const settings = v.gm ? `<details class="ss-panel"><summary>Settings</summary>${form(grid(
        v.speeds.length > 1 ? select("speedAt", "Speed used", String(v.speedAt ?? 0), v.speeds.map((x, i) => [String(i), `${TYPES[x.type]} ${x.feet} feet`]), "vehicle") : "",
        number("feet", "Another Speed (0 for its own)", v.feet ?? 0, 0, 1000, "vehicle"), select("terrain", "Terrain", v.terrain, list(TERRAIN), "vehicle"), select("adjust", "Other difficulty", v.adjust, list(ADJUST), "vehicle"),
        select("front", "Front of the picture", v.front, list(FRONTS), "vehicle"), select("sluggish", "Turning", v.sluggish ? "yes" : "no", [["no", "Normal"], ["yes", "Sluggish"]], "vehicle"), select("walls", "Walls", v.walls === false ? "no" : "yes", [["yes", "Stop it"], ["no", "Don't stop it"]], "vehicle")) + row(btn("settings", "Save settings", {}, true), btn("reset", "Start over")))}</details>` : "";
    return root("vehicle", title("Vehicle", v.name) + status + now + aboard + settings, "");
}
const control = (v, checks) => (v.aboard.length ? form(grid(select("who", "Who", v.pilot ?? v.aboard[0].id, v.aboard.map((a) => [a.id, a.name]), "control"), select("check", "Piloting check", "0", checks, "control")) + row(btn("control", "Take Control", {}, true), v.gm && v.state.controlled && !v.state.rolling ? btn("pilot", "Already at the controls") : "")) : line("Place the crew's tokens on the vehicle, then choose who is aboard."));

// The chat card for whoever is in the way. PF2e turns the @ codes into buttons. bodies: [{ name, how: "over" | "ram", vehicle }]
export const collisionCard = ({ name, bodies, dc, formula }) => `<section class="pf2e-subsystem-check"><header><h3>${esc(name)}</h3><p>Collision</p></header><ul>${bodies.map((b) => `<li><span class="name">${esc(b.name)}</span><span class="result">${b.how === "ram" ? "Rammed" : "Run over"}</span></li>`).join("")}</ul><p>@Damage[${formula}[bludgeoning]] @Check[reflex|dc:${dc}|basic]</p>${bodies.some((b) => b.vehicle) ? line("A vehicle's pilot can roll a piloting check in place of its Reflex save.") : ""}</section>`;
