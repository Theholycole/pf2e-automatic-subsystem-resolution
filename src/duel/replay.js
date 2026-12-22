// A duel rebuilt from its events, so any step can be undone. Each event keeps the round it was meant for, so undoing one never moves a later roll into an earlier round.
import { readLog } from "../engine/log.js";
import { actSecond, changeFocus, end, newDuel, nextRound, rollInitiative, settleTie } from "./rules.js";

const APPLY = {
    initiative: (d, e) => rollInitiative(d, e.actor, e), focus: (d, e) => changeFocus(d, e.actor, e.tradition, e), second: (d, e) => actSecond(d, e.actor),
    tie: (d, e) => settleTie(d, e.actor), next: (d) => nextRound(d), end: (d, e) => end(d, e)
};
export function replay(setup, events = []) {
    let duel = newDuel(setup);
    const { live, repeated } = readLog(events), ignored = repeated.map((e) => ({ id: e?.id, why: "That was already recorded." }));
    for (const e of live) {
        try { if (!Object.hasOwn(APPLY, e.type)) throw new RangeError(`Unknown event ${e.type}`); if (e.round != null && e.round !== duel.round) throw new RangeError("That belongs to another round."); duel = APPLY[e.type](duel, e); }
        catch (error) { if (!(error instanceof RangeError)) throw error; ignored.push({ id: e.id, why: error.message }); }
    }
    return { ...duel, ignored };
}
