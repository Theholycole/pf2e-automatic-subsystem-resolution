// DCs by level, by proficiency and by difficulty (GM Core pp. 52-53).
export const LEVEL_DC = [14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50];
export const SIMPLE_DC = { untrained: 10, trained: 15, expert: 20, master: 30, legendary: 40 };
export const ADJUST = { "incredibly-easy": -10, "very-easy": -5, easy: -2, standard: 0, hard: 2, "very-hard": 5, "incredibly-hard": 10 };

export const levelDC = (level) => {
    if (!Number.isInteger(level)) throw new TypeError(`Level must be a whole number, got ${level}`);
    return level < 0 ? 13 : LEVEL_DC[Math.min(level, 25)];
};

// spec: { type: "level", level?: number, adjust? } (no level: the scene's), { type: "simple", rank, adjust? }, { type: "fixed", value, adjust? }
export function resolveDC(spec, { level, shift = 0 } = {}) {
    const adjust = spec.adjust ?? "standard";
    if (!Object.hasOwn(ADJUST, adjust)) throw new RangeError(`Unknown DC adjustment ${adjust}`);
    const extra = ADJUST[adjust] + (spec.modifier ?? 0) + shift;
    if (spec.type === "level") return levelDC(spec.level ?? level) + extra;
    if (spec.type === "simple" && Object.hasOwn(SIMPLE_DC, spec.rank)) return SIMPLE_DC[spec.rank] + extra;
    if (spec.type === "fixed" && Number.isFinite(spec.value)) return spec.value + extra;
    throw new RangeError(`Bad DC ${JSON.stringify(spec)}`);
}
