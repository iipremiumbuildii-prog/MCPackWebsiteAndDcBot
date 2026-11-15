// The Credits page (BP/scripts/core/credits.js): the creator's line comes first and in bold, the
// third-party add-ons follow under "Includes assets from"; the page is reachable from the player menu
// (Warps & Info > Credits), the admin panel (Server & Setup > Credits) and /credits (anyone); both
// manifests name the creator in metadata.authors and at the end of their descriptions. Run from ROOT:
//   node --import ./harness/register.mjs harness/tests/scenario.credits.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test, run } from "./lib.mjs";
import { CommandPermissionLevel, CustomCommandStatus, system, __harness } from "../mock/server.js";
import { __uiHarness as ui, ActionFormData } from "../mock/server-ui.js";

await import("../../BP/scripts/main.js");
const { registerAll, listCommands } = await import("../../BP/scripts/core/cmd.js");
const credits = await import("../../BP/scripts/core/credits.js");
const pm = await import("../../BP/scripts/core/playermenu.js");
const { openPlayerMenu, openAdminPanel, playerMenuEntries } = await import("../../BP/scripts/menus.js");
const { ADMIN_CATEGORIES, adminTree } = await import("../../BP/scripts/menus_admin.js");

// Record every action form shown (title, body, button texts).
const shown = [];
const realShow = ActionFormData.prototype.show;
ActionFormData.prototype.show = function (player) {
    shown.push({ title: this._title, body: this._body, buttons: this._buttons.filter((b) => typeof b.text === "string").map((b) => b.text) });
    return realShow.call(this, player);
};

system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
__harness.fireStartup();
__harness.fireWorldLoad();

const join = (name, op) => {
    const p = __harness.addPlayer({ name, op, location: { x: 0, y: 65, z: 0 } });
    for (let i = 0; i < 4; i++) ui.respond(p, { canceled: true }); // join screens, if any
    __harness.fireAfter("playerSpawn", { player: p, initialSpawn: true });
    __harness.runTicks(40);
    ui.clear();
    return p;
};
const admin = join("CreditsAdmin", true);
const player = join("CreditsPlayer", false);

const strip = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");
const lines = (t) => String(t ?? "").split("\n");
const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => {
    for (let i = 0; i < 6; i++) {
        await tick();
        __harness.runTicks(2);
    }
};
const CREATOR_LINE = "Created by l0oJ0RDANo0l (Xbox) - j0rdan.4949 (Discord)";
const isCreditsPage = (f) => strip(f?.title) === "Credits" && strip(f?.body).includes(CREATOR_LINE);

// Queue `answers` (button texts to pick), then cancel whatever comes next; returns the forms shown.
async function walk(who, open, answers) {
    ui.clear();
    __harness.clearExceptions();
    shown.length = 0;
    for (const a of answers) ui.pick(who, a);
    for (let i = 0; i < 3; i++) ui.respond(who, { canceled: true });
    await open();
    await settle();
    assert.deepEqual(__harness.getExceptions(), [], "nothing threw on the way");
    ui.clear();
    return [...shown];
}

test("the page: SkyGen Creator and the creator line first and bold, then the map builder - nobody else", async () => {
    assert.equal(credits.CREATOR_LINE, CREATOR_LINE);
    const body = credits.creditsBody();
    const [name, creator, blank, heading, builder, contact, ...rest] = lines(body);
    assert.equal(strip(name), "SkyGen Creator");
    assert.equal(strip(creator), CREATOR_LINE, "the creator line is the headline's second line");
    assert.ok(name.includes("§l") && creator.includes("§l"), "both headline lines are bold");
    assert.equal(strip(blank), "");
    assert.equal(strip(heading), "Map Builder");
    assert.equal(strip(builder), "lPremiumBuildsl");
    assert.equal(strip(contact), "Message lPremiumBuildsl on Discord for commissions.");
    assert.deepEqual(rest, [], "the owner asked for only these two names");
    for (const who of ["StyxxReaver", "GUZEN", "SkyGen Hub Team"]) assert.ok(!body.includes(who), `${who} is no longer listed`);
    assert.ok(!/§[08]/.test(body), "no colour a dark form cannot show");
    // what a player actually sees: the same body under the title Credits, with a Close button
    const seen = ui.discover(player);
    await credits.openCredits(player);
    const form = await seen;
    assert.equal(strip(form.title), "Credits");
    assert.equal(strip(form.body), strip(body));
    assert.deepEqual(form.buttons.map((b) => strip(b.text ?? b)), ["Close"]);
});

test("player menu: Warps & Info > Credits, for a player and an admin", async () => {
    const group = pm.PLAYER_GROUPS.find((g) => g.id === "server");
    const entry = playerMenuEntries(player).find((e) => e.key === "credits:Credits");
    assert.ok(entry, "the Credits entry is in the player menu");
    assert.equal(entry.group, "server", "filed under Warps & Info");
    for (const who of [player, admin]) {
        const forms = await walk(who, () => openPlayerMenu(who), [`§l${group.text}§r\n§8${group.about}`, entry.text]);
        assert.equal(strip(forms[1]?.title), group.text, `${who.name}: Warps & Info opened`);
        assert.ok(forms[1].buttons.some((t) => strip(t).startsWith("Credits")), "Credits is listed there");
        assert.ok(isCreditsPage(forms[2]), `${who.name}: the Credits page opened (${strip(forms[2]?.title)})`);
        assert.ok(forms[2].buttons.some((t) => strip(t).endsWith("Back")), "with a Back button to Warps & Info");
    }
});

test("admin panel: Server & Setup > Credits", async () => {
    const e = adminTree(() => undefined).find((x) => x.key === "credits");
    assert.ok(e, "the Credits entry is placed by ADMIN_LAYOUT");
    assert.equal(e.cat, "server");
    const cat = ADMIN_CATEGORIES.find((c) => c.id === "server");
    const forms = await walk(admin, () => openAdminPanel(admin), [`§l${cat.text}§r\n§8${cat.about}`, e.text]);
    const at = forms.findIndex((f) => strip(f.title) === cat.text);
    assert.ok(at > 0, "Server & Setup opened");
    assert.ok(isCreditsPage(forms[at + 1]), `the Credits page opened (${strip(forms[at + 1]?.title)})`);
});

test("/credits: registered as sg:credits for anyone, not a built-in name, and opens the page", async () => {
    const def = listCommands().find((d) => d.name === "credits");
    assert.ok(def, "/credits is declared");
    assert.equal(def.permission ?? "any", "any");
    const reg = __harness.listCommands().find((c) => c.name === "sg:credits");
    assert.ok(reg, "registered with the sg namespace");
    assert.equal(reg.permissionLevel, CommandPermissionLevel.Any);
    ui.clear();
    shown.length = 0;
    ui.respond(player, { canceled: true });
    const res = __harness.runCommand(player, "/credits");
    assert.equal(res.status, CustomCommandStatus.Success, res.message);
    await settle();
    assert.ok(isCreditsPage(shown[0]), "a plain player's /credits shows the page");
    assert.equal(ui.hasUnansweredForm(), false, ui.takeUnansweredFailure() ?? "");
});

test("both manifests name the creator; uuids and versions are unchanged", () => {
    const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}/manifest.json`, import.meta.url), "utf8"));
    const want = { BP: "276b941b-8149-42a2-9efa-656513386ecd", RP: "9e9eca12-1d30-4d49-86bf-ff4bd34accc9" };
    for (const pack of ["BP", "RP"]) {
        const m = read(pack);
        assert.deepEqual(m.metadata?.authors, ["l0oJ0RDANo0l (Xbox)", "j0rdan.4949 (Discord)"], `${pack} metadata.authors`);
        assert.match(m.header.description, /by l0oJ0RDANo0l$/, `${pack} description ends with the creator`);
        assert.equal(m.header.uuid, want[pack]);
        assert.deepEqual(m.header.version, [1, 0, 0]);
        assert.equal(m.format_version, 2);
    }
});

await run();
