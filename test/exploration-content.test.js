import test from "node:test";
import assert from "node:assert/strict";
import { activities, events } from "../src/content/exploration.js";
import { resolveDC } from "../src/engine/dc.js";
import { library } from "../src/content/index.js";

const get = id => activities.find(a => a.id === id);
const terrains = ["aquatic", "arctic", "desert", "forest", "mountain", "plains", "swamp"];

test("catalog ids are safe for roll tags and distinct from VP entries", () => {
    const ids = [...activities, ...events].map(e => e.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
        assert.match(id, /^[a-z0-9-]+$/);
        assert.ok(!library.some(e => e.id === id));
    }
    assert.deepEqual(JSON.parse(JSON.stringify({ activities, events })), { activities, events });
});

test("journey assignments distinguish pace, duration, group work and secret checks", () => {
    for (const a of activities) {
        assert.ok(a.label && a.prompt && a.reminder && a.source.book && a.source.page > 0);
        assert.ok(["normal", "half", "double", "stationary"].includes(a.pace));
        assert.ok(a.check === null || (a.check.stat && typeof a.check.secret === "boolean"));
    }
    assert.deepEqual(activities.filter(a => a.group).map(a => a.id), ["travel","reconnoiter"]);
    assert.equal(get("hustle").hex, false);
    assert.equal(get("hustle").pace, "double");
    assert.deepEqual(get("search").check, {stat:"perception", secret:true});
    assert.deepEqual(get("avoid-notice").check, {stat:"stealth", secret:true});
    assert.deepEqual(["scout","defend","repair","treat-wounds"].map(id => get(id).minutes), [null,null,10,10]);
});

test("all terrains have choices at levels 1–20, including a local event", () => {
    for (const terrain of terrains) {
        assert.ok(events.some(e => e.terrains.includes(terrain)));
        for (const kind of ["travel","camp","hex"]) for (let level=1; level<=20; level++) {
            const matches = events.filter(e => e.kind === kind && e.levels[0]<=level && e.levels[1]>=level
                && (!e.terrains.length || e.terrains.includes(terrain)));
            assert.ok(matches.length >= 1, terrain + " " + kind);
        }
    }
});

test("events keep private guidance and all four outcomes, with DCs deferred to the journey", () => {
    for (const e of events) {
        assert.ok(typeof e.gm === "string" && e.gm.trim() && e.read && e.title && !("gmNotes" in e));
        assert.ok(e.terrains.every(t => terrains.includes(t)));
        assert.deepEqual(e.levels, [1,20]);
        for (const degree of ["criticalSuccess","success","failure","criticalFailure"]) assert.ok(e.outcomes[degree].trim());
        assert.ok(new Set(e.approaches.map(a => a.stat)).size >= 3);
        for (const a of e.approaches) {
            assert.deepEqual(Object.keys(a).sort(), ["adjust","label","stat"]);
            const dc = level => resolveDC({type:"level", adjust:a.adjust}, {level});
            assert.ok(a.label && dc(1) < dc(20));
        }
    }
});

test("common Player Core activities retain pace, duration and check distinctions", () => {
    for (const [id, label, page, pace, minutes, stat, secret = false] of [
        ["follow-the-expert", "Follow the Expert", 438, "normal", null],
        ["sustain-an-effect", "Sustain an Effect", 439, "half", null],
        ["track", "Track", 246, "half", null, "survival"],
        ["cover-tracks", "Cover Tracks", 246, "half", null],
        ["sense-direction", "Sense Direction", 246, "stationary", 1, "survival", true],
        ["refocus", "Refocus", 298, "stationary", 10],
        ["subsist", "Subsist", 232, "stationary", null],
    ]) {
        const a = get(id);
        assert.deepEqual([a.label,a.source,a.pace,a.minutes,a.check],
            [label,{book:"Player Core",page},pace,minutes,stat ? {stat,secret} : null]);
    }
    assert.ok(get("follow-the-expert").matchExpert);
    assert.equal(get("subsist").interval, false);
    assert.equal(get("subsist").hex, true);
});
