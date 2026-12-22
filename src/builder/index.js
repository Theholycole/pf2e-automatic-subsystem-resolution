import { rosterOptions } from "./roster.js";
export { rosterOptions };
import { library as defaults, places } from "../content/index.js";
import { CHASE_KINDS, CHASE_LENGTHS, SYSTEMS, awarenessTiers, chasePoints } from "../engine/systems.js";
import { validateSetup } from "../engine/scene.js";

const sizes = { short: 2, medium: 3, long: 4 };
const difficulties = { easy: -2, standard: 0, hard: 2 };
const kinds = { influence: "npc", research: "source" };
const intros = {
    influence: "Find out what matters to each guest or make a case for their support.",
    research: "Compare the evidence before time runs out. Each source has a limit.",
    infiltration: "Get past every obstacle before the alarm is raised.",
    custom: "Work together to reach the goal.", diminishing: "Keep the situation under control until time runs out."
};
const chaseIntros = {
    flee: "Reach safety or finish a round three obstacles ahead.",
    pursue: "Catch the quarry before it escapes.", clock: "Clear the route before time runs out.",
    race: "Reach the finish before your rivals."
};

function requireInt(n, min, max, label) {
    if (!Number.isInteger(n) || n < min || n > max) throw new RangeError(`${label} must be between ${min} and ${max}.`);
    return n;
}

function settings(input) {
    const { system = "chase", level = 1, party = [], partySize = party.length || 4, place = "urban",
        length = "medium", difficulty = "standard", chaseKind = "flee" } = input;
    if (!Object.hasOwn(SYSTEMS, system) || !Object.hasOwn(CHASE_KINDS, chaseKind) || !places.includes(place)
        || !Object.hasOwn(sizes, length) || !Object.hasOwn(difficulties, difficulty)) throw new RangeError("Unknown scene option.");
    if (!Array.isArray(party) || new Set(party).size !== party.length || party.some(x => typeof x !== "string" || !x)
        || (party.length && party.length !== partySize)) throw new RangeError("Check the party roster and size.");
    const count = input.count ?? (system === "chase" ? CHASE_LENGTHS[length] : sizes[length]);
    requireInt(level, 1, 20, "Level");
    requireInt(partySize, 1, 100, "Party size");
    requireInt(count, system === "chase" && chaseKind === "pursue" ? 3 : 1, 100, "Challenge count");
    return { system, level, partySize, place, length, difficulty, chaseKind, count };
}

// First establish the setting, then prefer unused skills. RNG only breaks ties.
function pick(kind, opts, pool, previous, random) {
    const used = new Set(previous.map(n => n.entryId));
    const skills = new Set(previous.flatMap(n => n.approaches.map(a => a.stat)));
    let best = -Infinity, result;
    for (const e of pool) {
        if (e.kind !== kind || used.has(e.id) || !e.places.includes(opts.place)
            || !(e.systems.includes(opts.system) || (opts.system === "diminishing" && e.systems.includes("custom")))
            || opts.level < e.levels[0] || opts.level > e.levels[1]) continue;
        const variety = e.approaches.filter(a => !skills.has(a.stat)).length;
        const score = (e.places.length === 1 ? 4 : 0) + variety + random();
        if (score > best) { result = e; best = score; }
    }
    if (!result) throw new RangeError(`No unused ${kind} fits this setting. Reduce the count or change the setting.`);
    return result;
}

function makeNode(entry, opts, serial, index) {
    const id = "n" + serial;
    const ways = (choices, prefix) => choices.map(({ stat, label, adjust }, i) => ({
        id: prefix + i, stat, label, dc: { type: "level", adjust, modifier: difficulties[opts.difficulty] }
    }));
    const { kind, title, read, gm, creative, fail } = entry;
    const node = { id, entryId: entry.id, kind, title, read, gm, reveal: entry.reveal ?? "", creative: [...(creative ?? [])], fail, mode: "group",
        approaches: ways(entry.approaches, "a"), thresholds: [], facts: (entry.facts ?? []).map((f,i) => ({ ...f, id: id + "-f" + i })) };
    const { partySize: size, system } = opts;
    if (kind === "npc") {
        node.discover = ways(entry.discover, "d");
        const goal = Math.max(2, Math.ceil(size * .75));
        node.thresholds = [
            { id: id + "-interest", at: Math.ceil(goal / 2), title: title + " listens", text: "You have a sympathetic ear. Ask one question in private." },
            { id: id + "-support", at: goal, title: title + " offers support", text: node.reveal || "You win their support." }
        ];
    } else if (kind === "source") node.max = Math.max(2, size);
    else if (kind === "complication" || kind === "opportunity") node.locked = true;
    else if (system === "chase") node.need = chasePoints(index, size);
    else if (system === "infiltration") node.need = Math.max(1, size - 1 + Number(index === 0));
    return node;
}

function check(setup) {
    const errors = validateSetup(setup);
    if (errors.length) throw new RangeError(errors.map(e => e.path + " " + e.text).join("\n"));
    return setup;
}

export function generate(options = {}, library = defaults, random = Math.random) {
    if (options.roster?.length) {
        const selection = rosterOptions(options.roster, options);
        if (!selection.partySize) throw new RangeError("Select at least one character.");
        options = { ...options, ...selection };
    }
    const opts = settings(options);
    const { system, place, level, count, partySize, chaseKind } = opts;
    const nodes = [], notes = ["GM suggestions. Adjust DCs, pace and consequences before play."];
    if (!options.party?.length) notes.push("Assign characters before going live. The preview uses " + partySize + " participants.");
    function add(kind) {
        const entry = pick(kind, opts, library, nodes, random);
        nodes.push(makeNode(entry, opts, nodes.length + 1, nodes.length));
    }
    for (let i = 0; i < count; i++) add(kinds[system] ?? "obstacle");
    const chase = system === "chase";
    const title = place[0].toUpperCase() + place.slice(1) + " · " + (chase ? CHASE_KINDS[chaseKind].label : SYSTEMS[system].label);
    const setup = { schema: 1, system, level, party: [...(options.party ?? [])], title: options.title?.trim() || title,
        read: chase ? chaseIntros[chaseKind] : intros[system], gm: "", nodes, start: 0, floor: 0,
        rounds: null, roundLength: system === "research" ? "1 hour" : "1 minute", propose: true, thresholds: [],
        show: { dcs: chase, progress: system !== "influence", round: true, rounds: true, awareness: false, pursuers: chase },
        builder: { ...opts, customTitle: options.title?.trim() ?? "", serial: nodes.length, gm: true } };
    if (chase) {
        setup.chase = { kind: chaseKind, pace: 1, escapeLead: 3 };
        // Index zero is the first playable obstacle. The pursuer starts one behind.
        if (chaseKind === "flee") Object.assign(setup.chase, { party: 0, pursuers: -1 });
        if (chaseKind === "clock") setup.rounds = count;
        if (partySize < 3) notes.push("Small party. Consider moving the opposing side less often.");
    } else if (system === "infiltration") {
        setup.awareness = { start: 0, perRound: 1, tiers: awarenessTiers(nodes.reduce((sum,n) => sum + n.need, 0)) };
        for (const kind of ["complication", "opportunity"]) if (library.some(e => e.kind === kind && e.places.includes(place) && e.systems.includes(system) && level >= e.levels[0] && level <= e.levels[1])) add(kind);
        notes.push("Open complications when triggered. Close a one-use opportunity after resolving its benefit.");
    } else if (system === "research") {
        setup.rounds = count + 1;
        const capacity = nodes.reduce((sum,n) => sum + n.max, 0);
        setup.thresholds = nodes.map((n,i) => ({ id: "clue" + i, source: n.id, at: Math.ceil(capacity * .65 * (i+1) / count),
            title: "Discovery " + (i+1), text: n.reveal || "You uncover a clue." }));
        notes.push("These leads unlock from total progress. Review each clue before sharing it.");
    } else if (system === "influence") {
        setup.rounds = Math.ceil(count * 1.5) + 1;
        notes.push("Use Discover to offer a fact or a false lead privately. Review each favor before sharing.");
    } else {
        setup.rounds = count;
        if (system === "diminishing") {
            setup.start = Math.max(2, Math.ceil(partySize * count / 2));
            setup.thresholds.push({ id: "danger", at: Math.floor(setup.start / 2), title: "Little time left", text: "The situation is slipping away." });
        } else {
            const goal = Math.ceil(partySize * count * .6);
            setup.thresholds.push({ id: "goal", at: goal, title: "Goal reached", text: "Your group has achieved its objective." });
            setup.read += " Aim for " + goal + " points.";
        }
    }
    setup.builder.serial = nodes.length;
    return { setup: check(setup), notes };
}

// One library entry as a challenge for this scene, made the way generate() makes them.
export function fromLibrary(entry, setup) {
    const level = Math.max(1, Math.min(20, setup.level));
    const opts = settings({ ...setup.builder, count: undefined, system: setup.system, level, party: setup.party, partySize: setup.party.length || setup.builder?.partySize });
    let serial = setup.builder?.serial ?? setup.nodes.length;
    do { serial++; } while (setup.nodes.some(n => n.id === "n" + serial));
    return makeNode(entry, opts, serial, setup.nodes.filter(n => n.kind === entry.kind).length);
}

// A setup alone cannot prove that it hasn't gone live. The shell must also guard edit.
export function reroll(setup, nodeId, options = {}, library = defaults, random = Math.random) {
    if (!setup.builder || !Number.isSafeInteger(setup.builder.serial) || options.live || options.events?.length || options.record?.live || options.record?.events?.length)
        throw new Error("Replace challenges only in preparation.");
    const index = setup.nodes.findIndex(n => n.id === nodeId);
    if (index < 0) throw new Error("That challenge is gone.");
    const next = structuredClone(setup), old = next.nodes[index];
    const opts = settings({ ...next.builder, ...options, system: next.system, level: next.level, party: next.party, partySize: next.party.length || next.builder.partySize });
    const entry = pick(old.kind, opts, library, next.nodes, random);
    let serial = next.builder.serial;
    do { serial++; } while (next.nodes.some(n => n.id === "n" + serial));
    const fresh = makeNode(entry, opts, serial, index);
    for (const k of ["need","max","mode","locked","hidden","optional","affects","dcShift"]) if (Object.hasOwn(old,k)) fresh[k] = old[k];
    if (old.kind === "source") {
        const clue = next.thresholds.find(t => t.source === old.id);
        if (clue) clue.source = fresh.id;
        if (clue && clue.text === old.reveal) clue.text = fresh.reveal;
    }
    next.nodes[index] = fresh;
    next.builder.serial = serial;
    return check(next);
}
