export const MODULE_ID = "pf2e-automatic-subsystem-resolution";
export const SOCKET = `module.${MODULE_ID}`;
export const FLAG = "scene";
export const RECORD_FLAG = "record";
export const CHECK_FLAG = "check";
export const TAG = "pf2e-subsystem";
export const isActiveGM = () => game.users.activeGM?.isSelf ?? false;
export const newId = () => foundry.utils.randomID();
export const esc = (text) => foundry.utils.escapeHTML(String(text ?? ""));
