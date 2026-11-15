// world/floating.js — what world/index.js wires in for floating displays: the startup hook (store
// and entity sync, holograms.js) and the Admin Panel entry (floating_menu.js). Kept as one import
// so the engine file never has to import its own menus.
export { init } from "./holograms.js";
export { holoAdminMenu } from "./floating_menu.js";
