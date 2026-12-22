// An organization the party leads (GM Core pp. 204-205). It levels up by gaining followers.
const row = (level, followers, followerLevel, lieutenants, lieutenantLevels) => ({ level, followers, followerLevel, lieutenants, lieutenantLevels });
const NONE = [0, 0];
export const ORGANIZATION = [
    row(1, [1, 2], 0, NONE, null), row(2, [3, 4], 0, NONE, null), row(3, [5, 6], 0, [1, 1], [1, 1]), row(4, [7, 9], 0, [1, 1], [1, 1]), row(5, [10, 13], 0, [1, 1], [1, 1]),
    row(6, [14, 18], 1, [2, 2], [2, 2]), row(7, [19, 27], 1, [2, 2], [2, 2]), row(8, [28, 36], 1, [3, 3], [2, 3]), row(9, [37, 53], 1, [4, 5], [2, 3]), row(10, [54, 75], 2, [6, 7], [3, 4]),
    row(11, [76, 99], 2, [8, 10], [3, 4]), row(12, [100, 150], 2, [11, 15], [3, 5]), row(13, [151, 215], 2, [16, 22], [3, 5]), row(14, [216, 300], 3, [23, 30], [4, 6]), row(15, [301, 425], 3, [31, 42], [4, 6]),
    row(16, [426, 600], 3, [43, 60], [4, 7]), row(17, [601, 850], 3, [61, 85], [4, 7]), row(18, [851, 1200], 4, [86, 120], [5, 8]), row(19, [1201, 1700], 4, [121, 170], [5, 8]), row(20, [1701, 2400], 4, [171, 240], [5, 9])
];
// The organization's row for a number of followers, or null with none: that's just the party.
export const organizationFor = (followers) => ORGANIZATION.findLast((r) => followers >= r.followers[0]) ?? null;
// Lieutenants grow with the followers, across the range for its level.
export function lieutenantsFor(followers) {
    const r = organizationFor(followers); if (!r) return 0;
    const [low, high] = r.followers, [from, to] = r.lieutenants;
    return from + Math.round((to - from) * Math.min(1, (followers - low) / Math.max(1, high - low)));
}
export const toNextLevel = (followers) => { const next = ORGANIZATION[organizationFor(followers)?.level ?? 0]; return next ? next.followers[0] - followers : null; };
export const needsBase = (level) => level >= 6;
// How many are of each level: about twice as many of a level as of the next one up. [{ level, count }], lowest first.
export function spread(count, [low, high]) {
    const levels = Array.from({ length: high - low + 1 }, (_, i) => low + i), total = 2 ** levels.length - 1;
    const out = levels.map((level, i) => ({ level, count: Math.floor(count * 2 ** (levels.length - 1 - i) / total) }));
    out[0].count += count - out.reduce((n, x) => n + x.count, 0);
    return out.filter((x) => x.count);
}
export const members = (followers) => { const r = organizationFor(followers); return !r ? { followers: [], lieutenants: [] } : { followers: spread(followers, [0, r.followerLevel]), lieutenants: r.lieutenantLevels ? spread(lieutenantsFor(followers), r.lieutenantLevels) : [] }; };
// Recruiting or losing followers: { followers, from, to } with the levels before and after.
export function recruit(followers, delta) {
    if (!Number.isInteger(followers) || followers < 0 || !Number.isInteger(delta)) throw new RangeError("Followers are whole people.");
    const now = Math.max(0, followers + delta);
    return { followers: now, from: organizationFor(followers)?.level ?? 0, to: organizationFor(now)?.level ?? 0 };
}
