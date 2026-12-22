// Pass only actor ids owned by the recipient. Never spread private records here.
const safeText = value => typeof value === "string" ? value : "";
export function publicView(s, actorIds = []) {
    const owned = new Set(typeof actorIds === "string" ? [actorIds] : actorIds);
    return {
        day:s.day, spanDays:s.spanDays,
        proposals:s.proposals.filter(x => owned.has(x.actor)).map(x => ({id:x.id, actor:x.actor, read:x.read, accepted:!!x.project})),
        projects:s.projects.filter(p => owned.has(p.actor)).map(p => ({
            id:p.id, actor:p.actor, kind:p.kind, title:p.title, read:safeText(p.read),
            blocks:p.blocks.map(({start,end}) => ({start,end})), worked:p.worked, length:p.length, status:p.status,
            result:safeText(p.result?.read),
            ...(!p.secret ? { amountCp:p.amountCp, hp:p.hp, balanceCp:p.balanceCp ?? null } : {})
        })),
        bills:s.bills.filter(b => owned.has(b.actor)).map(b => ({id:b.id, actor:b.actor, start:b.start, end:b.end, amountCp:b.amountCp}))
    };
}
