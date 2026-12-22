import test from "node:test";
import assert from "node:assert/strict";
import * as D from "../src/duel/rules.js";
import { change, reputationAt } from "../src/campaign/reputation.js";

const roll = (stat, total, trained = true) => ({ stat, total, trained });
const both = (kind, a, b) => D.rollInitiative(D.rollInitiative(D.newDuel({ kind, duelists: ["a", "b"] }), "a", a), "b", b);
test("combat duels: each choice gives its reaction, stronger against the right one", () => {
    const d = both("combat", roll("intimidation", 20), roll("perception", 15));
    assert.deepEqual(D.reaction(d, "a"), { id: "bullying-press", label: "Bullying Press", stronger: true }); assert.equal(D.reaction(d, "b").stronger, false);
    assert.equal(D.reaction(both("combat", roll("deception", 9, false), roll("intimidation", 9)), "a"), null);
    assert.deepEqual(D.order(d), ["a", "b"]); const later = D.actSecond(d, "a"), tie = both("combat", roll("deception", 9), roll("deception", 9));
    for (const who of ["a", "b"]) assert.deepEqual(D.duelView(later, who).order, ["b", "a"]);
    assert.equal(D.nextRound(later).first, null); assert.throws(() => D.actSecond(d, "b"), /won initiative/); assert.throws(() => D.settleTie(d, "b"), /isn't tied/);
    assert.equal(D.order(tie), null); assert.deepEqual(D.duelView(D.settleTie(tie, "b"), "a").order, ["b", "a"]); assert.throws(() => D.actSecond(both("spell", roll("arcana", 9), roll("arcana", 8)), "a"), /doesn't change/);
    assert.throws(() => D.rollInitiative(D.newDuel({ kind: "combat", duelists: ["a", "b"] }), "a", roll("arcana", 9)), /can't be used/);
});
test("combat duels roll initiative every round, spellcasting duels once", () => {
    assert.equal(D.ready(D.nextRound(both("combat", roll("deception", 9), roll("deception", 8)))), false);
    assert.equal(D.ready(D.nextRound(both("spell", roll("arcana", 9), roll("perception", 8)))), true);
});
test("tradition focus: counters its own tradition, and changes only with training", () => {
    const d = both("spell", roll("arcana", 9), roll("perception", 8));
    assert.equal(D.canCounter(d, "a", "arcane"), true); assert.equal(D.canCounter(d, "a", "divine"), false); assert.equal(D.canCounter(d, "b", "arcane"), false);
    assert.equal(D.canCounter(D.changeFocus(d, "a", "divine", { trained: true }), "a", "divine"), true);
    assert.throws(() => D.changeFocus(d, "a", "divine", { trained: false }), /training/); assert.throws(() => D.changeFocus(d, "b", "divine", { trained: true }), /no tradition focus/);
});
test("a duelist never sees what the other rolled, not even through their own reaction", () => {
    const view = D.duelView(both("combat", roll("intimidation", 20), roll("perception", 15)), "a"), text = JSON.stringify(view);
    assert.doesNotMatch(text, /perception|15|stronger/); assert.equal(view.own.stat, "intimidation"); assert.equal(D.duelView(both("combat", roll("deception", 3), roll("deception", 4))).own, null);
});
test("a duel ends once, the agreed way or by cheating", () => {
    const d = D.newDuel({ kind: "combat", duelists: ["a", "b"], ends: ["firstBlood"] });
    assert.throws(() => D.end(d, { winner: "a", why: "knockout" })); const over = D.end(d, { winner: "b", why: "cheated" }); assert.throws(() => D.end(over, { why: "firstBlood" }), /over/); assert.throws(() => D.nextRound(over), /over/);
});
test("reputations change at the printed points", () => {
    assert.deepEqual([-50, -30, -29, -15, -14, -5, -4, 4, 5, 14, 15, 29, 30, 50].map((p) => reputationAt(p).id), ["hunted", "hunted", "hated", "hated", "disliked", "disliked", "ignored", "ignored", "liked", "liked", "admired", "admired", "revered", "revered"]);
});
test("small favors stop counting with a group that already likes them", () => {
    assert.deepEqual(change(4, { kind: "favor", size: "minor" }), { points: 5, change: 1, counted: true }); assert.equal(change(5, { kind: "favor", size: "minor" }).counted, false);
    assert.equal(change(15, { kind: "favor", size: "moderate" }).counted, false); assert.equal(change(30, { kind: "disservice", size: "minor" }).counted, false); assert.equal(change(-15, { kind: "disservice", size: "moderate" }).counted, false);
    assert.throws(() => change("4", { kind: "favor", size: "minor" }), /whole/); assert.equal(change(48, { kind: "favor", size: "major" }).points, 50); assert.equal(change(20, { kind: "disservice", size: "major", ruinous: true }).points, -5); assert.equal(change(-10, { kind: "disservice", size: "major", ruinous: true }).points, -15);
});
test("someone wins unless the agreed turns run out, and a duel stops there", () => {
    const d = D.newDuel({ kind: "mixed", duelists: ["a", "b"], ends: ["turns", "yield"], turns: 1 }), rolled = D.rollInitiative(D.rollInitiative(d, "a", roll("arcana", 12)), "b", roll("deception", 9));
    assert.throws(() => D.end(d, { why: "yield" }), /who won/); assert.throws(() => D.end(d, { why: "cheated" }), /who won/); assert.throws(() => D.end(d, { why: "turns" }), /aren't over/); assert.throws(() => D.end({ ...rolled, turns: 3 }, { why: "turns" }), /aren't over/); assert.equal(D.end(rolled, { why: "turns" }).over.winner, null); assert.throws(() => D.nextRound(rolled), /turns are up/);
    const next = D.nextRound({ ...rolled, turns: 3 }); assert.equal(D.duelView(next, "a").focus, "arcane"); assert.equal(D.duelView(next, "b").focus, null); assert.equal(D.duelView(next).focus, null); assert.equal(D.duelView(next, "a").own, null);
});
test("a tie is settled once, before the next round, and a spellcasting duel keeps that order", () => {
    const tie = both("spell", roll("arcana", 20), roll("nature", 20)); assert.throws(() => D.nextRound(tie), /tied/);
    const next = D.nextRound(D.settleTie(tie, "a")); assert.deepEqual(D.order(next), ["a", "b"]); assert.throws(() => D.settleTie(next, "b"), /already settled/);
    const combat = D.nextRound(D.settleTie(both("combat", roll("deception", 9), roll("deception", 9)), "a")), again = D.rollInitiative(D.rollInitiative(combat, "a", roll("deception", 7)), "b", roll("deception", 7)); assert.deepEqual(D.order(D.settleTie(again, "b")), ["b", "a"]);
});
