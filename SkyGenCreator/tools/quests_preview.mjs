// Prints the player-facing quest, achievement and daily screens (colour codes stripped) so their
// wording can be read. Run from ROOT: node --import ./harness/register.mjs tools/quests_preview.mjs
import { system, __harness } from "../harness/mock/server.js";
import { __uiHarness } from "../harness/mock/server-ui.js";

const { getModule } = await import("../BP/scripts/core/modules.js");
const { registerAll } = await import("../BP/scripts/core/cmd.js");
const { initStats, addStat } = await import("../BP/scripts/core/stats.js");
const { initMoney } = await import("../BP/scripts/core/money.js");
const quests = await import("../BP/scripts/quests/index.js");
const ui = await import("../BP/scripts/quests/ui_player.js");
const daily = await import("../BP/scripts/social/daily.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
initStats();
initMoney();
getModule("quests").init();

const p = __harness.addPlayer({ name: "Preview" });
quests.sweepNow();
addStat(p, "mined", 1200);
addStat(p, "playtime", 900);
quests.sweepNow();

const clean = (t) => String(t ?? "").replace(/§./g, "");
async function show(label, open) {
    const seen = __uiHarness.discover(p);
    await open();
    const f = await seen;
    console.log(`\n===== ${label}: ${clean(f.title)} =====\n${clean(f.body)}`);
    console.log(`[buttons] ${(f.buttons ?? []).map((b) => clean(b.text).replace(/\n/g, " / ")).join(" | ")}`);
}
await show("quests", () => ui.openQuests(p));
await show("achievements", () => ui.openAchievements(p));
await show("daily", () => daily.openDaily(p));
