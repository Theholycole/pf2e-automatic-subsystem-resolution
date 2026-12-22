// Reputation with a group (GM Core pp. 200-201).
export const REPUTATIONS = [
    { id: "hunted", label: "Hunted", at: -50, up: ["moderate", "major"], down: ["major"] },
    { id: "hated", label: "Hated", at: -29, up: ["minor", "moderate", "major"], down: ["major"] },
    { id: "disliked", label: "Disliked", at: -14, up: ["minor", "moderate", "major"], down: ["moderate", "major"] },
    { id: "ignored", label: "Ignored", at: -4, up: ["minor", "moderate", "major"], down: ["minor", "moderate", "major"] },
    { id: "liked", label: "Liked", at: 5, up: ["moderate", "major"], down: ["minor", "moderate", "major"] },
    { id: "admired", label: "Admired", at: 15, up: ["major"], down: ["minor", "moderate", "major"] },
    { id: "revered", label: "Revered", at: 30, up: ["major"], down: ["moderate", "major"] }
];
export const POINTS = { minor: 1, moderate: 2, major: 5 };
const clamp = (n) => Math.max(-50, Math.min(50, n)) || 0;
export const reputationAt = (points) => REPUTATIONS.findLast((r) => clamp(points) >= r.at);
// kind "favor" or "disservice", size "minor", "moderate" or "major". A disservice so terrible that it ruins them: they lose all their points, then 5 more.
// points: what a favor or disservice is worth if the GM changes it. { points, change, counted }: counted is false when it's too small to matter to this group.
export function change(points, { kind, size, points: worth = POINTS[size], ruinous = false }) {
    if (!["favor", "disservice"].includes(kind) || !Object.hasOwn(POINTS, size)) throw new RangeError("Choose a favor or a disservice, and how big it was.");
    if (!Number.isInteger(worth) || worth < 0) throw new RangeError("Reputation Points are whole numbers.");
    if (!Number.isInteger(points)) throw new RangeError("Reputation Points are whole numbers.");
    const now = clamp(points), counted = reputationAt(now)[kind === "favor" ? "up" : "down"].includes(size);
    const after = !counted ? now : kind === "favor" ? now + worth : ruinous && size === "major" ? Math.min(now, 0) - 5 : now - worth;
    return { points: clamp(after), change: clamp(after) - now, counted };
}
