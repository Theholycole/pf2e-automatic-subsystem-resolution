import { isDegree } from "../engine/degree.js";

// Player Core p. 229. Copper per day, by task level. Last row is a critical success at 20.
const ranks = ["trained", "expert", "master", "legendary"];
const rates = [
    // Failure, trained, expert, master, legendary
    [1, 5, 5, 5, 5],
    [2, 20, 20, 20, 20],
    [4, 30, 30, 30, 30],
    [8, 50, 50, 50, 50],
    [10, 70, 80, 80, 80],
    [20, 90, 100, 100, 100],
    [30, 150, 200, 200, 200],
    [40, 200, 250, 250, 250],
    [50, 250, 300, 300, 300],
    [60, 300, 400, 400, 400],
    [70, 400, 500, 600, 600],
    [80, 500, 600, 800, 800],
    [90, 600, 800, 1000, 1000],
    [100, 700, 1000, 1500, 1500],
    [150, 800, 1500, 2000, 2000],
    [200, 1000, 2000, 2800, 2800],
    [250, 1300, 2500, 3600, 4000],
    [300, 1500, 3000, 4500, 5500],
    [400, 2000, 4500, 7000, 9000],
    [600, 3000, 6000, 10000, 13000],
    [800, 4000, 7500, 15000, 20000],
    [null, 5000, 9000, 17500, 30000]
];

// Player Core p. 295. A month and a year each have their own price.
const costs = {
    subsistence: { week: 40, month: 200, year: 2400 },
    comfortable: { week: 100, month: 400, year: 5200 },
    fine: { week: 3000, month: 13000, year: 160000 },
    extravagant: { week: 10000, month: 43000, year: 520000 }
};

export function requireRule(ok, why) {
    if (!ok) throw new RangeError(why);
}
export function whole(value, label, min = 0, max = Number.MAX_SAFE_INTEGER) {
    requireRule(Number.isSafeInteger(value) && value >= min && value <= max,
        `${label} must be a whole number from ${min}${max === Number.MAX_SAFE_INTEGER ? " upward" : " to " + max}.`);
    return value;
}
export function dailyIncome(level, rank, degree) {
    whole(level, "Task level", 0, 20);
    requireRule(ranks.includes(rank), "Choose a proficiency from trained through legendary.");
    requireRule(isDegree(degree), "Choose a degree of success.");
    if (degree === "criticalFailure") return 0;
    if (degree === "failure") return rates[level][0];
    return rates[level + Number(degree === "criticalSuccess")][ranks.indexOf(rank) + 1];
}
export function livingCost(standard, period, count = 1) {
    requireRule(Object.hasOwn(costs, standard) && Object.hasOwn(costs[standard], period), "Choose a living standard and billing period.");
    return whole(costs[standard][period] * whole(count, "Periods", 1), "Living costs");
}

// Player Core pp. 236–237. Price and materials cover the entire batch.
export function craftSetup(terms, level) {
    const { priceCp, suppliedCp, rank, itemLevel = 0, formula = false } = terms;
    whole(priceCp, "Total price in copper", 1);
    whole(suppliedCp, "Materials in copper", Math.ceil(priceCp / 2), priceCp);
    whole(itemLevel, "Item level", 0, level);
    const minimum = itemLevel >= 17 ? 3 : itemLevel >= 9 ? 2 : 0;
    requireRule(ranks.indexOf(rank) >= minimum, `This item requires at least ${ranks[minimum]} Crafting.`);
    requireRule(typeof formula === "boolean", "Confirm whether the crafter has a formula.");
    return formula ? 1 : 2;
}
