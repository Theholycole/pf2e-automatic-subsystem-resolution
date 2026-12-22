// The party sheet uses Math.round(mean(character levels)). Keep roster data out of the stored setup.
export function rosterOptions(roster, fields = {}) {
    const ids = new Set();
    for (const member of roster) {
        if (!member.id || typeof member.id !== "string" || ids.has(member.id)) throw new RangeError("Each character needs a unique ID.");
        ids.add(member.id);
    }
    const rows = roster.filter(m => fields["member." + m.id] ?? fields.party?.includes(m.id) ?? true);
    if (!rows.length) return {party: [], partySize: 0, level: null};
    if (rows.some(m => !Number.isInteger(m.level) || m.level < 1 || m.level > 20))
        throw new RangeError("Select characters with levels from 1 to 20.");
    return {
        party: rows.map(m => m.id), partySize: rows.length,
        level: Math.round(rows.reduce((sum, m) => sum + m.level, 0) / rows.length)
    };
}
