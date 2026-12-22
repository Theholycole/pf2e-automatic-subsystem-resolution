// Degrees of success, as numbers 0-3 (critical failure to critical success).
export const DEGREES = ["criticalFailure", "failure", "success", "criticalSuccess"];
export const isDegree = (value) => DEGREES.includes(value);
export function degreeOf({ total, die, dc }) {
    if (![total, dc].every(Number.isFinite)) throw new TypeError("A degree needs a total and a DC");
    let n = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
    if (die === 20) n += 1;
    if (die === 1) n -= 1;
    return DEGREES[Math.max(0, Math.min(3, n))];
}
