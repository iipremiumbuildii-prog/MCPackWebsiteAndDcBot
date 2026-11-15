// Every slash command is typed as its plain name. The game requires a namespace when a command is
// registered (sg:menu) and adds the plain alias (/menu) itself - but only when no built-in command
// already has that name. So no command may reuse a built-in name, and none carries "sg" in its own
// name (the owner asked for /admin, not /sgadmin). Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.commands.test.mjs
import assert from "node:assert/strict";
import { test, run } from "./lib.mjs";
import { __harness } from "../mock/server.js";

await import("../../BP/scripts/main.js");
const { listCommands } = await import("../../BP/scripts/core/cmd.js");

// Bedrock 1.26 built-in commands, including the Education / Editor ones a world can have.
const BUILT_IN = new Set(
    (
        "ability agent aimassist allowlist alwaysday camera camerashake changesetting classroommode clear clearspawnpoint " +
        "clone code connect controlscheme damage daylock deop dialogue difficulty effect enchant event execute fill fog " +
        "function gamemode gamerule gametest gametips give help hud immutableworld inputpermission kick kill list locate " +
        "loot me mobevent msg music op ops particle permission place playanimation playsound project recipe reload " +
        "reloadconfig reloadpacketlimitconfig replaceitem ride save say schedule scoreboard script scriptevent " +
        "sendshowstoreoffer setblock setmaxplayers setworldspawn spawnpoint spreadplayers stop stopsound structure summon " +
        "tag teleport tell tellraw testfor testforblock testforblocks tickingarea time title titleraw toggledownfall tp " +
        "transfer w wb weather whitelist worldbuilder wsserver xp"
    ).split(" "),
);
const names = listCommands().map((d) => d.name);

test("no command reuses a built-in command's name (its plain /name would run the game's command)", () => {
    assert.deepEqual(names.filter((n) => BUILT_IN.has(n)), []);
});

// Names the owner asked for by name, "sg" and all: "make it /sgenchant or something".
const OWNER_NAMED = new Set(["sgenchant"]);

test("no command has 'sg' in its own name, and each name is registered once", () => {
    assert.deepEqual(names.filter((n) => n.startsWith("sg") && !OWNER_NAMED.has(n)), []);
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

test("the renamed commands exist under their plain names", () => {
    for (const n of ["admin", "setup", "commands", "ban", "unban", "kickplayer", "events", "sidebar"]) assert.ok(names.includes(n), n);
});

test("they are registered with the sg namespace the game requires", () => {
    __harness.fireStartup();
    const registered = __harness.listCommands().map((c) => String(c.name));
    assert.ok(registered.length >= names.length);
    assert.ok(registered.every((n) => n.startsWith("sg:")), registered.filter((n) => !n.startsWith("sg:")).join(" "));
});

await run();
