import test from "node:test";
import assert from "node:assert/strict";
import { draftSetup, outcomeHTML, readCost, readPrimary, readRitual, readSecondary, readTable, readTime } from "../src/ritual/read.js";
import { replay, rollFor, secondaryCasters } from "../src/ritual/replay.js";
import { publicView } from "../src/ritual/view.js";
import { addEvent, changeSetup, currentSetup, membersOf, newRecord, replaceRoll, sameSetup, publicRecord, stateOf, undoCost } from "../src/records/index.js";

const stats = (text, n) => readSecondary(text, n).map((g) => g.options.map((o) => o.stat).join("|"));
const spell = (over = {}) => ({ uuid: "U", name: "Test Rite", system: { level: { value: 2 }, time: { value: "1 day" }, cost: { value: "rare oils worth 10 gp × the target's level" }, target: { value: "1 creature" }, description: { value: "" },
    ritual: { primary: { check: "Arcana (expert) or Religion (master)" }, secondary: { casters: 2, checks: "Arcana or Religion (whichever isn't used for the primary check), Crafting" } }, ...over } });

test("Ritual checks: one list with 'or' is a choice, commas alone are separate checks", () => {
    assert.deepEqual(readPrimary("Nature or Religion (master, the check has the secret trait)"), { text: "Nature or Religion (master, the check has the secret trait)", options: [{ stat: "nature", rank: "master" }, { stat: "religion", rank: "master" }], dc: null, secret: true });
    assert.deepEqual(readPrimary("Cooking Lore (expert) or Crafting (master)").options, [{ stat: "lore:cooking", rank: "expert" }, { stat: "crafting", rank: "master" }]);
    assert.equal(readPrimary("DC 29 Nature or Religion").dc, 29); assert.equal(readPrimary("DC 24 Nature (master) or DC 29 Nature (expert)").dc, null);
    assert.equal(readPrimary("Arcana, Nature, Occultism, or Religion matching the ley line's tradition (legendary)").options.length, 4);
    assert.deepEqual(stats("Crafting, Performance, Society", 3), ["crafting", "performance", "society"]);
    assert.deepEqual(stats("Arcana, Medicine, or Occultism", 2), ["arcana|medicine|occultism"]);
    assert.deepEqual(stats("Deception; Society or Survival; Stealth", 3), ["deception", "society|survival", "stealth"]);
    assert.deepEqual(stats("Arcana or Nature, Athletics", 3), ["arcana|nature", "athletics"]);
    assert.deepEqual(stats("Nature, Occultism or Religion (whichever is used for the primary check)", 1), ["nature|occultism|religion"]);
    assert.deepEqual(stats("Arcana, Nature, Occultism, or Religion (whichever is used for the primary check) and Warfare Lore", 2), ["arcana|nature|occultism|religion", "lore:warfare"]);
    assert.deepEqual(stats("", 0), []);
});
test("Ritual time and cost, with a target below 1st level counting as 1", () => {
    assert.deepEqual(readTime("1 week"), { amount: 7, unit: "days" }); assert.deepEqual(readTime("1 hour"), { amount: 1, unit: "hours" }); assert.equal(readTime("see text"), null);
    const cp = (text, on) => readCost(text, { rank: 3, casterLevel: 6, targetLevel: 4, helpers: 2, ...on }).cp;
    assert.equal(cp("inks worth a total value of 100 gp × the spell rank × the target's level"), 120000);
    assert.equal(cp("rare herbs worth a total value of the target's level (minimum 1) × 25 gp", { targetLevel: -1 }), 2500);
    assert.equal(cp("silks worth a total value of 20 gp x the spell rank"), 6000); assert.equal(cp("oils worth 10 gp × the primary caster's level"), 6000);
    assert.equal(cp("tokens worth 20 gp per secondary caster"), 4000); assert.equal(cp("clay worth spell rank × 20 gp"), 6000); assert.equal(cp("herbs worth 15 gp per spell rank"), 4500);
    assert.equal(cp("rare incense worth 1,500 gp"), 150000); assert.equal(cp(""), 0);
    assert.equal(cp("oils worth 2.5 gp"), 250); assert.equal(cp("oils worth 10 gp × the target's level (minimum 50 gp)", { targetLevel: 2 }), 5000);
    for (const text of ["a gem worth the target's level × 5 gp, for each target", "six sets of rare herbs, each worth a total of 50 gp", "oils worth 5 gp x the rank of the spell to be stored", "a mirror worth 100 gp and needles worth 1 gp each", "the mindscape's anchors"]) assert.equal(cp(text), null, text);
    assert.equal(cp("oils worth 10 gp × the target's level", { targetLevel: null }), null);
    const table = readTable("<table><tr><th>Creature Level</th></tr><tr><td>-1 or 0</td><td>2</td><td>15 gp</td></tr><tr><td>7</td><td>5</td><td>1,080 gp</td></tr></table>");
    assert.deepEqual(table, [{ levels: [-1, 0], rank: 2, gp: 15 }, { levels: [7], rank: 5, gp: 1080 }]);
    assert.equal(cp("black onyx, see Creature Creation Rituals table", { targetLevel: -1, table }), 1500);
    assert.match(readCost("black onyx, see Creature Creation Rituals table", { rank: 3, targetLevel: 7, table }).note, /rank 5/);
});
test("The text for a result brings the one it builds on, and stops at the next section", () => {
    const html = "<p>Body.</p><hr /><p><strong>Critical Success</strong> Great.</p>\n<p><strong>Success</strong> As critical success, except small.</p><p><strong>Failure</strong> Nothing.</p><p><strong>Critical Failure</strong> Bad.</p><hr /><p><strong>Heightened (5th)</strong> More.</p>";
    assert.match(outcomeHTML(html, "success"), /^<p><strong>Success[\s\S]*Critical Success<\/strong> Great/); assert.doesNotMatch(outcomeHTML(html, "success"), /Nothing/);
    assert.doesNotMatch(outcomeHTML(html, "criticalFailure"), /Heightened/); assert.equal(outcomeHTML("<p>None.</p>", "success"), null);
});
test("A draft: DCs for twice the rank, the skill the leader is best trained for, and the checks that depend on it", () => {
    const rank = { arcana: 1, religion: 3 }, d = draftSetup(readRitual(spell()), { rank: 3, casterLevel: 5, targetLevel: 4, rankOf: (s) => rank[s] ?? 0 });
    assert.equal(d.setup.primary.stat, "religion"); assert.deepEqual(d.setup.primary.dc, { type: "level", level: 6, adjust: "very-hard" });
    assert.deepEqual(d.setup.checks.map((c) => c.stats), [["arcana"], ["crafting"]]); assert.equal(d.setup.cost.cp, 4000); assert.deepEqual(d.notes, []);
    assert.match(draftSetup(readRitual(spell()), { rank: 4, casterLevel: 5, targetLevel: 1 }).notes.join(" "), /rank 3 at most/);
    assert.throws(() => draftSetup(readRitual(spell()), { rank: 1 }), RangeError); assert.throws(() => readRitual({ system: {} }), RangeError);
});

const setup = (over = {}) => ({ uuid: "U", name: "Rite", baseRank: 2, rank: 2, needed: 2, primary: { actor: "A", stat: "religion", needs: "expert", dc: { type: "level", level: 4, adjust: "very-hard" } },
    checks: [{ id: "c1", actor: "B", stats: ["arcana", "occultism"], dc: { type: "level", level: 4, adjust: "standard" } }, { id: "c2", actor: "C", stats: ["crafting"], dc: { type: "level", level: 4, adjust: "standard" } }],
    helpers: ["D"], target: { name: "The mayor", level: 3 }, time: { amount: 2, unit: "days" }, cost: { text: "oils", cp: 3000 }, secret: false, show: { dcs: false, target: true }, read: "", gm: "PRIVATE", ...over });
let n = 0; const ev = (type, more = {}) => ({ id: `e${++n}`, type, ...more });
const roll = (check, degree, stat = check === "c1" ? "arcana" : "crafting") => ev("check", { check, stat, degree });
const done = (a, b) => [ev("time", { amount: 2 }), ev("cost"), roll("c1", a), roll("c2", b)];

test("The primary check waits for the time, the secondary checks and the components", () => {
    let s = replay(setup()); assert.deepEqual([s.status, s.waits.length, s.ready], ["casting", 3, false]);
    s = replay(setup(), [ev("time", { amount: 1 })]); assert.deepEqual([s.left, s.waits[0]], [1, "1 day of casting left."]);
    s = replay(setup(), [ev("primary", { degree: "success" })]); assert.equal(s.result, null); assert.match(s.ignored[0].why, /casting left/);
    s = replay(setup(), [ev("time", { amount: 9 }), roll("c1", "success"), ev("waive", { check: "c2" }), ev("cost")]); assert.deepEqual([s.status, s.ready, s.elapsed], ["culmination", true, 2]);
    assert.equal(replay(setup({ cost: { text: "", cp: 0 } }), [ev("time", { amount: 2 }), roll("c1", "success"), roll("c2", "success")]).ready, true);
});
test("Secondary results: +2 and -4 each count once, and each critical failure lowers the result a step", () => {
    const m = (a, b) => replay(setup(), done(a, b)).modifier;
    assert.deepEqual(m("success", "success"), { bonus: 0, penalty: 0, steps: 0 }); assert.deepEqual(m("criticalSuccess", "criticalSuccess"), { bonus: 2, penalty: 0, steps: 0 });
    assert.deepEqual(m("criticalSuccess", "failure"), { bonus: 2, penalty: -4, steps: 0 }); assert.deepEqual(m("failure", "failure"), { bonus: 0, penalty: -4, steps: 0 }); assert.deepEqual(m("criticalFailure", "criticalFailure"), { bonus: 0, penalty: -4, steps: -2 });
    const final = (a, b, d) => replay(setup(), [...done(a, b), ev("primary", { degree: d })]).result;
    assert.deepEqual(final("criticalFailure", "success", "criticalSuccess"), { rolled: "criticalSuccess", final: "success" }); assert.equal(final("criticalFailure", "criticalFailure", "failure").final, "criticalFailure");
    assert.deepEqual(rollFor(replay(setup(), done("criticalSuccess", "failure")), null), { actor: "A", stat: "religion", dc: 24, secret: false, steps: 0, modifiers: [{ slug: "ritual-help", label: "Secondary casters", modifier: 2 }, { slug: "ritual-hindrance", label: "Failed secondary check", modifier: -4 }] });
});
test("Each caster has one part, and a check is settled once by whoever holds it", () => {
    for (const bad of [{ helpers: ["A"] }, { helpers: ["B"] }, { primary: { actor: null, stat: "religion", dc: { type: "fixed", value: 1 } } }, { time: { amount: 0, unit: "days" } }, { rank: 1 }, { cost: { text: "", cp: 1.5 } }]) assert.throws(() => replay(setup(bad)), RangeError);
    const why = (...events) => replay(setup(), events).ignored.map((x) => x.why).join();
    assert.match(why(roll("c1", "success", "crafting")), /doesn't use/); assert.match(why(roll("c1", "success"), roll("c1", "failure")), /already settled/);
    assert.match(why(ev("assign", { check: "c1", actor: "C" })), /already has a part/); assert.match(why(ev("assign", { check: "c1", actor: "A" })), /already has a part/);
    const s = replay(setup(), [ev("assign", { check: "c1", actor: "D" })]); assert.deepEqual([s.checks[0].actor, s.helpers], ["D", []]);
    assert.match(why(ev("assign", { check: "c1", actor: "D" }), ev("check", { check: "c1", stat: "arcana", degree: "success", actor: "B" })), /Someone else/);
    assert.match(why(ev("assign", { check: "c1", actor: null }), roll("c1", "success")), /Choose who/);
    assert.throws(() => rollFor(replay(setup(), [ev("waive", { check: "c1" })]), "c1"), /settled/); assert.throws(() => rollFor(replay(setup()), null), /casting left/);
    assert.match(why(ev("end"), ev("time", { amount: 1 })), /stopped/);
});
test("A ritual record: undoing a secondary check takes back the primary one that counted on it", () => {
    let r = newRecord({ kind: "ritual", title: "Rite", setup: setup() }); assert.deepEqual(membersOf(r), ["A", "B", "C", "D"]);
    for (const e of done("success", "failure")) r = addEvent(r, e);
    r = addEvent(r, { id: "main", type: "primary", degree: "success" }); assert.deepEqual([stateOf(r).status, stateOf(r).costUsed], ["done", true]);
    const helper = r.events.find((e) => e.check === "c2"); assert.deepEqual(undoCost(r, helper.id), ["main"]);
    assert.throws(() => addEvent(r, ev("time", { amount: 1 })), /done/); assert.equal(stateOf(addEvent(r, ev("tell", { read: "Bells ring." }))).told[0], "Bells ring.");
});
test("Players never get GM notes, private DCs or a secret result", () => {
    const events = [...done("success", "criticalFailure"), ev("primary", { degree: "success" })];
    const v = publicView(replay(setup({ secret: true, show: { dcs: false, target: false } }), events)), text = JSON.stringify(v);
    assert.deepEqual([v.result, v.status, v.target, v.primary.dc, v.checks[0].dc], [null, "done", "", null, null]); assert.doesNotMatch(text, /PRIVATE|mayor|3000|"ignored"|rolled/);
    assert.deepEqual(publicView(replay(setup(), events)).result, { rolled: "success", final: "failure" }); assert.equal(publicView(replay(setup({ show: { dcs: true } }))).primary.dc, 24);
    let r = newRecord({ kind: "ritual", title: "Rite", setup: setup() }); assert.deepEqual(publicRecord(r, ["B"]).members, ["A", "B", "C", "D"]);
});
test("A ritual can be corrected while its steps still count, and a new caster becomes a member", () => {
    let r = newRecord({ kind: "ritual", title: "Rite", setup: setup() }); r = addEvent(r, ev("assign", { check: "c1", actor: "E" })); assert.deepEqual(membersOf(r), ["A", "B", "C", "D", "E"]);
    r = addEvent(r, roll("c1", "success")); assert.equal(stateOf(changeSetup(r, { ...currentSetup(r), rank: 3 })).rank, 3);
    assert.throws(() => changeSetup(r, setup({ checks: [setup().checks[1]] })), /doesn't fit/); assert.throws(() => changeSetup(r, setup({ rank: 1 })), /rank/);
});
test("Editing starts from who has each part now, and a caster changed there isn't put back by an old assignment", () => {
    let r = newRecord({ kind: "ritual", title: "Rite", setup: setup() });
    for (const e of [ev("assign", { check: "c1", actor: "D" }), roll("c2", "success"), ev("assign", { check: "c1", actor: null }), ev("assign", { check: "c1", actor: "E" })]) r = addEvent(r, e);
    const now = currentSetup(r); assert.deepEqual([now.checks.map((c) => c.actor), now.helpers], [["E", "C"], []]);
    assert.deepEqual(stateOf(changeSetup(r, now)), { ...stateOf(r) });
    now.checks[0].actor = "F"; const next = changeSetup(r, now); assert.equal(stateOf(next).checks[0].actor, "F"); assert.equal(stateOf(next).checks[1].result.degree, "success"); assert.deepEqual(stateOf(next).ignored, []);
});
const made = (over) => newRecord({ kind: "ritual", title: "Old", setup: setup(over) }), all = (r, ...events) => events.reduce(addEvent, r);
test("A cancelled primary check stays cancelled, whatever is edited afterwards", () => {
    let r = all(made(), ...done("criticalFailure", "success"), { id: "main", type: "primary", degree: "criticalSuccess" });
    assert.throws(() => changeSetup(r, currentSetup(r)), /over/); assert.throws(() => replaceRoll(r, "main", { degree: "failure" }), /Fortune/);
    r = addEvent(r, ev("void", { target: r.events.find((e) => e.check === "c1").id })); assert.equal(stateOf(r).result, null);
    const now = currentSetup(r); now.checks = now.checks.filter((c) => c.id !== "c1"); r = changeSetup(r, now);
    assert.deepEqual([stateOf(r).result, stateOf(r).ready, stateOf(r).ignored], [null, true, []]); assert.equal(stateOf(addEvent(r, ev("primary", { degree: "success" }))).result.final, "success");
});
test("A step keeps what it was for: the caster, the time unit and the components", () => {
    const edit = (r, change) => { const s = currentSetup(r); change(s); return changeSetup(r, s); };
    const hand = all(made(), roll("c1", "success")); assert.equal(hand.events[0].actor, "B"); assert.throws(() => edit(hand, (s) => { s.checks[0].actor = "E"; }), /Undo the result/);
    const time = all(made({ time: { amount: 3, unit: "hours" } }), ev("time", { amount: 1 }));
    assert.throws(() => edit(time, (s) => { s.time = { amount: 1, unit: "days" }; }), /other units/); assert.equal(stateOf(edit(time, (s) => { s.time.amount = 5; })).left, 4);
    const paid = all(made(), ev("cost")); assert.throws(() => edit(paid, (s) => { s.cost = { text: "silver", cp: 100000 }; }), /components changed/); assert.throws(() => all(made(), ev("cost", { cost: { text: "oils", cp: 1 } })), /components changed/);
    assert.throws(() => all(made(), ...done("success", "success"), ev("primary", { degree: "success", actor: "A", stat: "nature" })), /changed/);
});
test("A record goes by the ritual's own name, also after a rename", () => { const r = made({ name: "New" }); assert.equal(r.title, "New"); assert.equal(publicRecord(changeSetup(r, setup({ name: "Newer" })), ["B"]).title, "Newer"); });
test("Text inside a secret block isn't taken for a result", () => assert.equal(outcomeHTML('<section class="secret" id="x"><p><strong>Success</strong> Hidden.</p></section><p><strong>Success</strong> Seen.</p>', "success"), "<p><strong>Success</strong> Seen.</p>"));
test("An editor opened before someone else's change no longer matches, but one opened before a compatible step does", () => {
    const r = made(), opened = currentSetup(r); assert.equal(sameSetup(r, JSON.parse(JSON.stringify(opened))), true);
    assert.equal(sameSetup(all(r, ev("assign", { check: "c1", actor: "E" })), opened), false); assert.equal(sameSetup(changeSetup(r, { ...opened, secret: true }), opened), false); assert.equal(sameSetup(r, undefined), false);
    const later = all(r, ev("time", { amount: 1 })); assert.equal(sameSetup(later, opened), true); assert.equal(stateOf(changeSetup(later, { ...opened, name: "New" })).elapsed, 1);
});
const sendOf = (extra) => ({ type: "send", key: "k", primary: "main", degree: "success", mode: "result", by: "gm", ...extra });
const finished = () => addEvent(all(made(), ...done("success", "success")), { id: "main", type: "primary", degree: "success" });
test("A result is reserved for its own primary check, then settled once", () => {
    assert.throws(() => addEvent(all(made(), ...done("success", "success")), ev("send", sendOf())), /no result/);
    let r = finished(); for (const wrong of [{ primary: "old" }, { degree: "failure" }, { key: "" }]) assert.throws(() => addEvent(r, { id: "x", ...sendOf(wrong) }), /changed/);
    r = addEvent(r, { id: "send", ...sendOf() }); assert.equal(stateOf(r).send.done, false); assert.throws(() => addEvent(r, { id: "x", ...sendOf({ key: "k2" }) }), /already being sent/);
    assert.throws(() => addEvent(r, ev("sent", { key: "k2" })), /cleared/); r = addEvent(r, { id: "sent", type: "sent", key: "k" }); assert.equal(stateOf(r).send.done, true);
    assert.throws(() => addEvent(r, ev("sent", { key: "k" })), /already sent/); assert.throws(() => addEvent(r, { id: "x", ...sendOf({ key: "k2" }) }), /already sent/); assert.throws(() => addEvent(r, ev("void", { target: "send", clear: true })), /already settled/);
    assert.deepEqual(undoCost(r, "main").sort(), ["send", "sent"]); r = addEvent(r, ev("void", { target: "main" })); r = addEvent(r, { id: "main2", type: "primary", degree: "success" }); assert.equal(stateOf(r).send, null);
    assert.equal(JSON.stringify(publicRecord(r, ["B"]).view).includes("primaryId"), false);
});
test("An unsettled sending holds the result, and a late completion can't land on a new one", () => {
    let r = addEvent(finished(), { id: "send", ...sendOf() });
    for (const target of ["main", "send"]) assert.throws(() => addEvent(r, ev("void", { target })), /Settle that/);
    assert.equal(stateOf(addEvent(r, ev("tell", { read: "Wait." }))).send.done, false);
    r = addEvent(r, ev("void", { target: "send", clear: true })); assert.equal(stateOf(r).send, null); assert.throws(() => addEvent(r, ev("sent", { key: "k" })), /cleared/);
    r = addEvent(r, ev("void", { target: "main" })); r = addEvent(r, { id: "main2", type: "primary", degree: "success" }); assert.throws(() => addEvent(r, ev("sent", { key: "k" })), /cleared/); assert.throws(() => addEvent(r, { id: "x", ...sendOf() }), /changed/);
    r = addEvent(r, { id: "send2", ...sendOf({ key: "k2", primary: "main2" }) }); assert.throws(() => addEvent(r, ev("sent", { key: "k" })), /cleared/); assert.equal(stateOf(addEvent(r, ev("sent", { key: "k2", hand: true }))).send.hand, true);
});
test("Clearing one sending can't touch the one that took its place", () => {
    let r = addEvent(finished(), { id: "a", ...sendOf() }); r = addEvent(r, ev("void", { target: "a", clear: true })); r = addEvent(r, { id: "b", ...sendOf({ key: "k2" }) });
    assert.throws(() => addEvent(r, ev("void", { target: "a", clear: true }))); assert.throws(() => addEvent(r, ev("sent", { key: "k" })), /cleared/); assert.throws(() => addEvent(r, { id: "c", ...sendOf({ key: "k3" }) }), /already being sent/);
    assert.equal(stateOf(r).send.key, "k2"); assert.equal(stateOf(addEvent(r, ev("sent", { key: "k2" }))).send.done, true);
});
test("The secondary casters sent are those who attempted a check and the helpers", () => {
    const r = all(made(), ev("time", { amount: 2 }), ev("cost"), roll("c1", "success"), ev("waive", { check: "c2" })); assert.deepEqual(secondaryCasters(stateOf(r)), ["B", "D"]);
});
