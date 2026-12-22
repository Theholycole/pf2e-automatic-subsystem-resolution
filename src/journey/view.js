// What the players may see of a journey: the clock, the hex and what everyone is doing.
export const publicView = (s, { title = "" } = {}) => ({
    title, day: s.day, minutes: s.minutes, left: s.left, terrain: s.hex.terrain, road: !!s.hex.road, river: !!s.hex.river,
    arrived: s.arrived, mapped: s.mapped, marching: s.marching, assignments: s.tasks, shared: s.shared.map(({ title: name, read }) => ({ title: name, read }))
});
