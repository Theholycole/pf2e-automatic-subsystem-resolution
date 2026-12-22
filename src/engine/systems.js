// What each Victory Point subsystem scores and when it ends. Page numbers are GM Core's.
const accumulate = { criticalSuccess: 2, success: 1, failure: 0, criticalFailure: -1 };
export const SYSTEMS = {
    custom: { label: "Victory Points", unit: "Victory Point", page: 184, points: accumulate },
    diminishing: { label: "Diminishing Points", unit: "Victory Point", page: 185, points: { criticalSuccess: 0, success: 0, failure: -1, criticalFailure: -2 } },
    influence: { label: "Influence", unit: "Influence Point", page: 187, points: accumulate, onePerRound: true, discover: true },
    research: { label: "Research", unit: "Research Point", page: 190, points: accumulate, onePerRound: true },
    chase: { label: "Chase", unit: "Chase Point", page: 192, points: accumulate, onePerRound: true, mustAct: true },
    infiltration: { label: "Infiltration", unit: "Infiltration Point", page: 196, points: { criticalSuccess: 2, success: 1, failure: 0, criticalFailure: 0 },
        awareness: { criticalSuccess: 0, success: 0, failure: 1, criticalFailure: 2 }, onePerRound: true, edge: true }
};
export const CHASE_KINDS = {
    flee: { label: "Run away", party: 0, pursuers: -1 },
    pursue: { label: "Chase down", party: 0, pursuers: 1 },
    clock: { label: "Beat the clock", party: 0, pursuers: null },
    race: { label: "Competitive chase", party: 0, pursuers: 0 }
};
// The printed scheme fits an infiltration that needs 10 points; the last tier is twice the points needed (p. 197).
export function awarenessTiers(pointsNeeded = 10) {
    const max = Math.max(4, pointsNeeded * 2), at = (part) => Math.max(1, Math.round(max * part));
    return [{ at: at(.25), dcShift: 1, complication: true }, { at: at(.5), dcShift: 1, complication: true }, { at: at(.75), dcShift: 2, complication: true }, { at: max, dcShift: 2, fails: true }];
}
// Half the obstacles need one point fewer than the party, half two fewer (p. 192).
export const chasePoints = (index, partySize) => Math.max(1, partySize - (index % 2 ? 1 : 2));
export const CHASE_LENGTHS = { short: 6, medium: 8, long: 10 };
