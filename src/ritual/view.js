// The players' copy. GM notes, private DCs and a secret result never leave the GM's client.
import { resolveDC } from "../engine/dc.js";
export function publicView(s) {
    const dc = (spec) => (s.show.dcs ? resolveDC(spec) : null);
    return {
        name: s.name, rank: s.rank, target: s.show.target ? s.target.name || "" : "", status: s.status, elapsed: s.elapsed, time: { ...s.time }, read: s.read ?? "", told: [...s.told],
        cost: { text: s.cost?.text ?? "", ready: s.costReady },
        checks: s.checks.map((c) => ({ id: c.id, actor: c.actor, stats: [...c.stats], dc: dc(c.dc), waived: c.waived, done: !!c.result, stat: c.result?.stat ?? null, degree: c.result?.degree ?? null })),
        helpers: [...s.helpers], primary: { actor: s.primary.actor, stat: s.primary.stat, dc: dc(s.primary.dc), ready: s.ready },
        result: s.result && !s.secret ? { ...s.result } : null, secret: !!s.secret, ended: s.ended
    };
}
