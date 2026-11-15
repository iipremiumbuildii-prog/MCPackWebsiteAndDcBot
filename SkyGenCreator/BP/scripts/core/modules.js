// Feature modules announce themselves here; main.js initialises them after the world has loaded
// and the admin / player menus are assembled from what they expose.
//
//   registerModule({
//     id: "gens",
//     init() {},                                         // once, after worldLoad - world access is legal here
//     adminMenu:  { text, icon?, open(player, back) },   // section in /admin        (optional)
//     playerMenu: { text, icon?, open(player, back) },   // entry in the player /menu  (optional)
//     hud(player) { return { gens: 3 }; },               // extra {placeholders} for HUD lines (optional)
//   })
const modules = [];

export function registerModule(mod) {
    modules.push(mod);
    return mod;
}

export function getModules() {
    return modules;
}

export function getModule(id) {
    return modules.find((m) => m.id === id);
}
