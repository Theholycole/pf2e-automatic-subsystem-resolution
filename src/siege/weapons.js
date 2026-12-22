// Siege weapon statistics (Guns & Gears pp. 74-77 and 173-177). Aim and distances in feet; actions as printed.
const mounted = (id, label, level, size, crew, ac, fort, ref, hardness, hp, speed, aim, load, launch, more = {}) => ({
    id, label, level, size, kind: "mounted", crew: { min: crew[0], max: crew[1] ?? crew[0] }, proficiency: "martial", ac, fort, ref, hardness, hp, speed,
    aim: { actions: aim[0], feet: aim[1], minimum: aim[2] }, load: { actions: load[0], times: load[1], dc: load[2] ?? null },
    launch: { actions: launch[0], range: launch[1], damage: launch[2], type: launch[3], area: launch[4], dc: launch[5] }, powder: false, ...more });
const ram = (id, label, level, size, crew, proficiency, damage, more = {}) => ({ id, label, level, size, kind: "portable", crew: { min: crew, max: crew }, proficiency, ram: { actions: 2, damage, type: "bludgeoning" }, powder: false, ...more });
const powder = { powder: true };

export const WEAPONS = [
    mounted("ballista", "Ballista", 5, "lg", [2], 17, 12, 11, 10, 40, 20, [1, 35, 25], [2, 2], [1, 120, "4d12", "piercing", "single target", 19]),
    ram("battering-ram", "Battering Ram", 5, "lg", 6, "martial", "5d8"),
    ram("covered-battering-ram", "Covered Battering Ram", 6, "lg", 6, "martial", "5d8", { roof: { ac: 23, hardness: 12, hp: 48 } }),
    mounted("catapult", "Catapult", 7, "lg", [2, 4], 20, 15, 8, 10, 60, 15, [2, 50, 50], [2, 2, 20], [1, 150, "5d10", "bludgeoning", "10-foot burst", 22]),
    ram("door-ram", "Door Ram", 2, "sm", 2, "simple", "2d8"),
    mounted("heavy-ballista", "Heavy Ballista", 8, "huge", [3, 6], 22, 18, 12, 15, 80, 15, [2, 60, 40], [2, 3, 20], [1, 180, "7d12", "piercing", "single target", 23]),
    mounted("springald", "Springald", 7, "huge", [3, 5], 20, 16, 13, 10, 40, 10, [2, 30, 50], [2, 3], [1, 100, "5d8", "piercing", "three different targets within a 15-foot burst", 22]),
    mounted("trebuchet", "Trebuchet", 10, "grg", [4, 6], 24, 21, 16, 17, 68, null, [2, 100, 200], [2, 3, 20], [1, 400, "8d10", "bludgeoning", "20-foot burst", 26]),
    mounted("alchemical-springald", "Alchemical Springald", 13, "huge", [3, 5], 29, 23, 16, 15, 200, 10, [2, 30, 50], [2, 3], [1, 100, "10d6", "acid, cold, electricity or fire, by its ammunition", "three different targets within a 15-foot burst", 30], { ...powder, splash: 3 }),
    ram("blasting-ram", "Blasting Ram", 7, "lg", 4, "martial", "7d8", { ...powder, load: { actions: 2, times: 2, dc: null } }),
    mounted("bombard", "Bombard", 5, "lg", [2, 4], 17, 12, 5, 10, 40, 10, [2, 30, 30], [2, 2, 20], [1, 150, "4d10", "bludgeoning", "10-foot burst", 19], powder),
    mounted("cannon", "Cannon", 8, "lg", [2, 4], 22, 16, 9, 15, 80, 15, [3, 100, 50], [2, 2, 20], [1, 200, "6d12", "bludgeoning", "single target", 23], powder),
    mounted("fiends-mouth-cannon", "Fiend's Mouth Cannon", 11, "huge", [3, 6], 26, 21, 13, 18, 90, null, [2, 200, 50], [2, 2, 20], [1, 300, "8d12", "bludgeoning", "single target", 27], powder),
    mounted("firedrake", "Firedrake", 8, "huge", [3, 5], 22, 16, 9, 12, 70, 15, [2, null, 0], [2, 3, 20], [1, null, "8d6", "fire", "60-foot line or 30-foot cone", 23], { ...powder, turn: 45, persistent: "1d6 fire", resist: "fire 10" }),
    mounted("steelheart-21", "Steelheart 21", 13, "lg", [4, 6], 29, 23, 16, 18, 150, 20, [2, 100, 150], [2, 3, 20], [1, 500, "8d12", "bludgeoning", "20-foot burst", 30], { ...powder, quickAim: 10 }),
    mounted("heavy-bombard", "Heavy Bombard", 9, "grg", [3, 6], 23, 18, 10, 18, 50, null, [3, 50, 50], [2, 3, 20], [1, 250, "7d10", "bludgeoning", "20-foot burst", 25], powder),
    mounted("hwacha", "Hwacha", 4, "lg", [1, 4], 16, 11, 4, 5, 40, 25, [2, 40, 40], [3, 3], [1, 300, "4d8", "piercing", "20-foot burst", 18], { ...powder, proficiency: "simple", more: [{ at: 7, area: "25-foot burst" }, { at: 10, area: "30-foot burst", damage: "5d8" }] }),
    mounted("mortar", "Mortar", 7, "med", [3, 4], 20, 15, 8, 12, 40, 20, [2, 40, 50], [2, 3], [2, 100, "5d10", "slashing", "20-foot burst", 21], powder),
    mounted("alkenstar-cannon", "Alkenstar Cannon", 15, "huge", [4, 6], 32, 26, 18, 15, 200, 10, [3, 50, 50], [3, 3, 20], [2, 50, "10d12", "bludgeoning", "50-foot burst", 33], powder)
];
export const weapon = (id) => WEAPONS.find((w) => w.id === id) ?? null;
