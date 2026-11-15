// perf_calls.mjs, but with a choice of scoreboard so the HUD's own share can be isolated.
// Run from ROOT:
//   node --import ./harness/register.mjs tools/perf_hud.mjs [players] [ticks] [board]
// board: "default" (DEFAULTS.hudLines) | "off" (HUD disabled - the rest of the pack only)
//        | "owner" (the Owner Layout preset, if it exists) | "all" (every catalogue stat, if it exists)
// The HUD's cost is (board) minus (off). Counts engine calls, not milliseconds - see perf_calls.mjs.
import { world, system, __harness } from "../harness/mock/server.js";

const PLAYERS = Number(process.argv[2] ?? 40);
const TICKS = Number(process.argv[3] ?? 600);
const BOARD = process.argv[4] ?? "default";

const counts = {
    getAllPlayers: 0,
    "player.getDynamicProperty": 0,
    "player.setDynamicProperty": 0,
    "world.getDynamicProperty": 0,
    "player.getComponent": 0,
    "scoreboard.getObjective": 0,
    "objective.getScore": 0,
    setScore: 0,
    setTitle: 0,
    setActionBar: 0,
};

const realGetAll = world.getAllPlayers.bind(world);
world.getAllPlayers = (...a) => {
    counts.getAllPlayers++;
    return realGetAll(...a);
};
const realWorldGet = world.getDynamicProperty.bind(world);
world.getDynamicProperty = (...a) => {
    counts["world.getDynamicProperty"]++;
    return realWorldGet(...a);
};
const board = world.scoreboard;
const realGetObjective = board.getObjective.bind(board);
board.getObjective = (...a) => {
    counts["scoreboard.getObjective"]++;
    return realGetObjective(...a);
};

await import("../BP/scripts/main.js");
const { registerAll } = await import("../BP/scripts/core/cmd.js");
const { settings, setSetting, DEFAULTS } = await import("../BP/scripts/core/settings.js");
const { addMoney } = await import("../BP/scripts/core/money.js");
const { addStat } = await import("../BP/scripts/core/stats.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();

let lines = DEFAULTS.hudLines;
if (BOARD === "owner" || BOARD === "all") {
    const presets = await import("../BP/scripts/hud/presets.js");
    if (BOARD === "owner") {
        const p = presets.PRESETS.find((x) => /owner/i.test(x.name));
        if (!p) throw new Error("no Owner Layout preset in this build");
        lines = p.build("§6", "§f");
    } else {
        const cat = await import("../BP/scripts/hud/catalog.js").catch(() => undefined);
        if (!cat) throw new Error("no hud/catalog.js in this build");
        lines = cat.ENTRIES.filter((e) => e.pick !== false).map((e) => `§6${e.label}: §f${cat.entryValue(e)}`);
    }
}
setSetting("hudLines", lines);
setSetting("hudEnabled", BOARD !== "off");

function instrumentPlayer(p) {
    for (const name of ["getDynamicProperty", "setDynamicProperty", "getComponent"]) {
        const real = p[name].bind(p);
        p[name] = (...a) => {
            counts[`player.${name}`]++;
            return real(...a);
        };
    }
    const display = p.onScreenDisplay;
    const realTitle = display.setTitle.bind(display);
    display.setTitle = (...a) => {
        counts.setTitle++;
        return realTitle(...a);
    };
    const realBar = display.setActionBar.bind(display);
    display.setActionBar = (...a) => {
        counts.setActionBar++;
        return realBar(...a);
    };
}

const players = [];
for (let i = 0; i < PLAYERS; i++) {
    const p = __harness.addPlayer({ name: `Perf${i}`, op: false, location: { x: i * 4, y: 70, z: 0 } });
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    players.push(p);
}
for (const p of players) {
    addMoney(p, 5000 + Math.floor(Math.random() * 100000), false);
    addStat(p, "kills", 10);
    addStat(p, "mined", 5000);
}

__harness.runTicks(40);
for (const obj of world.scoreboard.getObjectives()) {
    const realSet = obj.setScore.bind(obj);
    obj.setScore = (...a) => {
        counts.setScore++;
        return realSet(...a);
    };
    const realScore = obj.getScore.bind(obj);
    obj.getScore = (...a) => {
        counts["objective.getScore"]++;
        return realScore(...a);
    };
}
for (const p of players) instrumentPlayer(p);

for (const k of Object.keys(counts)) counts[k] = 0;
__harness.runTicks(TICKS);

console.log(`\n${PLAYERS} players, ${TICKS} ticks, board=${BOARD} (${lines.length} lines), hudEnabled=${settings().hudEnabled}\n`);
let total = 0;
for (const [k, v] of Object.entries(counts)) {
    total += v;
    console.log(`  ${k.padEnd(28)} ${String(v).padStart(8)}   ${(v / TICKS).toFixed(2)} per tick`);
}
console.log(`  ${"TOTAL".padEnd(28)} ${String(total).padStart(8)}   ${(total / TICKS).toFixed(2)} per tick\n`);
