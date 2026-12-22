import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../src/campaign/leadership.js";

const sum = (list) => list.reduce((n, x) => n + x.count, 0);
test("the table has no gaps, and never shrinks", () => {
    assert.equal(L.ORGANIZATION.length, 20);
    L.ORGANIZATION.forEach((r, i, all) => { const next = all[i + 1]; assert.equal(r.level, i + 1); if (!next) return; assert.equal(next.followers[0], r.followers[1] + 1); assert.ok(next.followerLevel >= r.followerLevel && next.lieutenants[0] >= r.lieutenants[1]); });
});
test("followers set the organization's level", () => {
    assert.equal(L.organizationFor(0), null); assert.deepEqual([1, 2, 3, 13, 14, 75, 76, 2400, 9000].map((n) => L.organizationFor(n).level), [1, 1, 2, 5, 6, 10, 11, 20, 20]);
    assert.deepEqual(L.recruit(13, 1), { followers: 14, from: 5, to: 6 }); assert.equal(L.recruit(2, -5).followers, 0); for (const bad of ["13", NaN, -1, 1.5]) assert.throws(() => L.recruit(bad, 1), /whole/); assert.equal(L.toNextLevel(10), 4); assert.equal(L.toNextLevel(0), 1); assert.equal(L.toNextLevel(1701), null);
});
test("members add up and thin out toward the higher levels", () => {
    for (let n = 1; n <= 2400; n++) {
        const m = L.members(n), r = L.organizationFor(n); assert.equal(sum(m.followers), n); assert.equal(sum(m.lieutenants), L.lieutenantsFor(n));
        assert.ok(L.lieutenantsFor(n) >= r.lieutenants[0] && L.lieutenantsFor(n) <= r.lieutenants[1]);
        for (const list of [m.followers, m.lieutenants]) list.reduce((a, b) => { assert.ok(a.count >= b.count); return b; }, { count: Infinity });
    }
    assert.deepEqual(L.spread(30, [4, 5]), [{ level: 4, count: 20 }, { level: 5, count: 10 }]);
});
