import { obstacles } from "./obstacles.js";
import { infiltration } from "./infiltration.js";
import { contacts, sources } from "./templates.js";
export { places } from "./entries.js";
export const library = [...obstacles, ...infiltration, ...contacts, ...sources];
