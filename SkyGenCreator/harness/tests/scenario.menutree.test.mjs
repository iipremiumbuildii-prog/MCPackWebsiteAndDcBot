// The sorted admin panel (menus_admin.js): the root holds at most 8 categories, every feature the
// old flat 39-button panel offered is still reachable, nothing is listed twice, every button line
// fits a phone, and every entry opens without throwing. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.menutree.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { system, __harness } from "../mock/server.js";
import { __uiHarness as ui } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { registerAll } = await import("../../BP/scripts/core/cmd.js");
const { getModules } = await import("../../BP/scripts/core/modules.js");
const { openAdminPanel } = await import("../../BP/scripts/menus.js");
const { ADMIN_CATEGORIES, ADMIN_LAYOUT, adminTree } = await import("../../BP/scripts/menus_admin.js");

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();
const admin = __harness.addPlayer({ name: "TreeAdmin", op: true, location: { x: 0, y: 65, z: 0 } });
__harness.fireAfter("playerSpawn", { player: admin, initialSpawn: true });
__harness.runTicks(1);

const plain = (t) => String(t).replace(/§./g, "");
const help = () => undefined;
const tree = adminTree(help);

async function buttonsOf(opener) {
    const seen = ui.discover(admin);
    await opener();
    return ((await seen).buttons ?? []).map((b) => b?.text).filter((t) => typeof t === "string");
}

test("the root shows at most 8 categories (plus the wizard before first-time setup)", async () => {
    const root = (await buttonsOf(() => openAdminPanel(admin))).filter((t) => !/Setup Wizard/.test(t));
    assert.ok(root.length <= 8, `root has ${root.length}: ${root.map(plain).join(" | ")}`);
    assert.equal(ADMIN_CATEGORIES.length, 8);
});

test("every old root feature is still reachable from the new root", () => {
    // key in the new tree -> what the old flat panel called it
    const OLD = {
        "core.wizard": "Setup Wizard", "core.guide": "Setup Guide", we: "WorldEdit", gens: "Gens", "eco.prices": "Prices",
        "eco.shop": "Shop Editor", "eco.ranks": "Ranks", "eco.settings": "Economy Settings", "hud:Scoreboard Creator": "Scoreboard Creator",
        "world:Protected Zones": "Protected Zones", "world:Warps & Spawn": "Warps & Spawn", "world:Kits": "Kits",
        pvp: "PvP + Combat", "world:Floating Text & Boards": "Floating Text & Boards", "plots:Plots": "Plots", "social:Chat Ranks": "Chat Ranks",
        "social:Teams": "Teams", "social:Teleport Requests": "Teleport Requests", "social:Rules": "Rules",
        "social:Daily Reward": "Daily Reward", "social:Bank": "Bank", crates: "Crates", market: "Market",
        quests: "Quests & Rewards", staff: "Moderation (+ Referrals)", "upkeep:Server Upkeep": "Server Upkeep", "upkeep:Mines": "Mines",
        "server.broadcasts": "Automation: Broadcasts", "server.join": "Automation: Join & Leave", "server.border": "Automation: World Border",
        "server.events": "Automation: Server Events", "server.prestige": "Automation: Prestige", "server.nicks": "Automation: Nicknames",
        "server.menus": "Automation: Custom Menus", "server.audit": "Automation: Economy Log", "classes:Classes": "Classes", perkshop: "Perk Shop",
        koth: "King of the Hill", "koth.afk": "AFK Zones", cinema: "Cutscenes", "core.settings": "Server Settings",
        "core.tools": "Get Tools", "staff.roles": "Staff", "core.commands": "Commands",
    };
    const keys = new Set(tree.map((e) => e.key));
    const lost = Object.entries(OLD).filter(([k]) => !keys.has(k)).map(([k, old]) => `${old} (${k})`);
    assert.deepEqual(lost, [], "these old admin features are no longer reachable");
    // every entry a module registers is placed somewhere
    const registered = getModules().reduce((n, m) => n + (m.adminMenu ? [m.adminMenu].flat().filter(Boolean).length : 0), 0);
    assert.equal(tree.length, registered + 5, "module entries + the 5 core entries");
});

test("every ADMIN_LAYOUT key matches a live entry (bosses: once that module registers one)", () => {
    const keys = new Set(tree.map((e) => e.key));
    const stale = Object.values(ADMIN_LAYOUT).flat().filter((k) => k !== "bosses" && !keys.has(k));
    assert.deepEqual(stale, [], "a module renamed an entry: it now sits at the end of its category");
});

test("no duplicates: one button per feature, and the merged ones are gone", () => {
    const keys = tree.map((e) => e.key);
    assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], "a key listed twice");
    const labels = tree.map((e) => plain(e.text).split("\n")[0]);
    assert.deepEqual(labels.filter((l, i) => labels.indexOf(l) !== i), [], "a label listed twice");
    for (const gone of ["Referrals", "Combat", "Performance & Limits", "Server Automation", "Staff"]) {
        assert.ok(!labels.includes(gone), `"${gone}" should be merged away`);
    }
    const layoutKeys = Object.values(ADMIN_LAYOUT).flat();
    assert.equal(new Set(layoutKeys).size, layoutKeys.length, "ADMIN_LAYOUT names a key twice");
});

test("every button line fits in 24 characters", () => {
    const long = [];
    const lines = [...tree.map((e) => e.text), ...ADMIN_CATEGORIES.map((c) => `${c.text}\n${c.about}`)];
    for (const t of lines) for (const line of plain(t).split("\n")) if (line.length > 24) long.push(line);
    assert.deepEqual(long, []);
});

// 10: Economy & Shop gained Casino Settings (the owner asked for casino games in the economy).
test("each category holds at most 10 entries, and every entry opens without throwing", async () => {
    for (const c of ADMIN_CATEGORIES) {
        const list = tree.filter((e) => e.cat === c.id);
        assert.ok(list.length >= 1 && list.length <= 10, `${c.text}: ${list.length} entries`);
        for (const e of list) {
            ui.clear();
            __harness.clearExceptions();
            ui.pick(admin, `§l${c.text}§r\n§8${c.about}`);
            if (list.length > 1) ui.pick(admin, e.text);
            for (let i = 0; i < 8; i++) ui.respond(admin, { canceled: true });
            await openAdminPanel(admin);
            for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
            const ex = __harness.getExceptions();
            assert.deepEqual(ex, [], `${c.text} > ${plain(e.text)} threw: ${ex[0]?.stack ?? ex[0]}`);
            assert.equal(ui.hasUnansweredForm(), false, `${c.text} > ${plain(e.text)}: ${ui.takeUnansweredFailure()}`);
        }
    }
    console.log(ADMIN_CATEGORIES.map((c) => `  ${c.text}: ${tree.filter((e) => e.cat === c.id).map((e) => plain(e.text).split("\n")[0]).join(", ")}`).join("\n"));
});

await run();
