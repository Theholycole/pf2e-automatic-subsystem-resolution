// What the players may see of a journey: the clock, the hex and what everyone is doing.
import { readLog } from "../engine/log.js";

// The tasks chosen for the last stretch of time. A new day clears them.
export function currentTasks(events = []) {
    const last = readLog(events).live.findLast((e) => e.type === "interval" || e.type === "day");
    return last?.type === "interval" ? (last.assignments ?? []).map(({ actor, activityId }) => ({ actor, activityId })) : [];
}
export const publicView = (s, { title = "", events = [] } = {}) => ({
    title, day: s.day, minutes: s.minutes, left: s.left, terrain: s.hex.terrain, road: !!s.hex.road, river: !!s.hex.river,
    arrived: s.arrived, mapped: s.mapped, marching: s.marching, assignments: currentTasks(events), shared: s.shared.map(({ title: name, read }) => ({ title: name, read }))
});
