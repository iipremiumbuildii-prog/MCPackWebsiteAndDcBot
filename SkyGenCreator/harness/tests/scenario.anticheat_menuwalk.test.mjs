// scenario.anticheat_menuwalk - Admin > Players & Staff > Anti-Cheat walked the way an admin does it:
// starting from the front page, every button of every screen is tapped (breadth first, each path
// replayed from the front page on a clean config) until no new screen turns up. Every form must keep
// the form rules (lib.mjs fails a test on a line over 24 or an unreadable colour), no tap may throw
// or leave a form unanswered, and the toggles must do what they say (Turn Off / Turn On on a check
// page, Turn All On / Off on a group page). All 34 real checks are loaded together.
import { addPlayer, assert, fresh, H, ItemStack, M, S, setupAntiCheat, settle, ui } from "./anticheat_lib.mjs";
import { floor } from "./anticheat_movement_lib.mjs";
import { ActionFormData, MessageFormData, ModalFormData } from "../mock/server-ui.js";
import { run, test } from "./lib.mjs";

H.enableBetaChatSend();
const A = await setupAntiCheat({ also: ["social"] });
const core = A.core;
const taken = await import(`${S}anticheat/items_taken.js`);
const plain = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");

// Every form shown, in order: { kind, title, buttons (plain), labels (plain) }.
const shown = [];
const ORIG = new Map();
for (const cls of [ActionFormData, ModalFormData, MessageFormData]) {
    ORIG.set(cls, cls.prototype.show);
    cls.prototype.show = function (player) {
        if (cls === ActionFormData) shown.push({ kind: "action", title: plain(this._title), buttons: this._buttons.map((b) => plain(b.text)) });
        else if (cls === ModalFormData) shown.push({ kind: "modal", title: plain(this._title), labels: this._fields.map((f) => plain(f.label)) });
        else shown.push({ kind: "message", title: plain(this._title), buttons: [plain(this._button1), plain(this._button2)] });
        return ORIG.get(cls).call(this, player);
    };
}

const BACK = "« Back";
const sig = (f) => `${f.kind}|${f.title}|${(f.buttons ?? f.labels ?? []).join("/")}`;

let admin;
let cheater;

// The same world before every path: defaults, two flags on the cheater, one Taken Items entry.
function prime() {
    core.resetCheckCfg();
    core.setAcCfg({ ...core.GLOBAL_DEFAULTS });
    core.clearFlags();
    core.resetRuntime();
    core.setTesterMode(admin, false);
    core.setAlertsOn(admin, true);
    cheater.removeTag(core.BYPASS_TAG);
    core.flag(cheater, "combat.cps", "25 cps");
    core.flag(cheater, "blocks.nuker", "17 blocks in 0.1 s");
    ui.clear();
}

/** Replay `path` (answers) from the front page; every form after it is closed. -> forms shown */
async function replay(path) {
    prime();
    shown.length = 0;
    for (const a of path) ui.respond(admin, a);
    for (let i = 0; i < 8; i++) ui.respond(admin, { canceled: true });
    await A.menu.openAntiCheat(admin, undefined);
    await settle(6);
    ui.clear();
    return shown.slice();
}

test("menu walk: every screen and button of Admin > Anti-Cheat, form rules kept, toggles work", async () => {
    fresh();
    floor(-3, 3, -3, 3);
    admin = addPlayer("Owner", { admin: true, location: { x: 0.5, y: 65, z: 0.5 } });
    cheater = addPlayer("Cheater", { location: { x: 1.5, y: 65, z: 0.5 } });
    taken.recordTaken(cheater, "items.illegal", [{ stack: new ItemStack("minecraft:barrier", 3), amount: 3 }], true);
    H.clearWarnings();

    const seen = new Map(); // signature -> path that reached it
    const queue = [[]];
    const problems = [];
    let runs = 0;
    let toggles = 0;
    while (queue.length && runs < 1500) {
        const path = queue.shift();
        const forms = await replay(path);
        runs++;
        const fail = ui.takeUnansweredFailure();
        if (fail) problems.push(`${JSON.stringify(path)}: ${fail}`);
        const form = forms[path.length];
        if (!form) continue; // the tap did its job without a new screen (closed the flow)
        const parent = forms[path.length - 1];
        const tapped = parent?.buttons?.[path.at(-1)?.selection];
        if (tapped !== undefined) toggles += checkToggle(parent, tapped, problems);
        if (seen.has(sig(form)) || path.length >= 6) continue;
        seen.set(sig(form), path);
        if (form.kind === "action") {
            form.buttons.forEach((text, i) => {
                if (text !== BACK) queue.push([...path, { selection: i }]);
            });
        } else if (form.kind === "modal" && form.title === "Find a Player") {
            queue.push([...path, { formValues: [cheater.name] }]); // typed a name: their page opens
        }
    }
    assert.ok(runs < 1500, "the walk ends");
    // every check's Turn Off (and its Turn On after that), every group's Turn All On / Off
    assert.ok(toggles >= core.listChecks().length * 2 + core.GROUPS.length * 2, `toggles tapped and checked: ${toggles}`);
    assert.deepEqual(problems, []);
    assert.deepEqual(H.getExceptions().map((e) => e?.stack ?? String(e)), [], "no tap threw");
    assert.deepEqual(H.getWarnings().filter((w) => /menu error|anti-cheat/.test(w)), [], "no menu error");

    const titles = new Set([...seen.keys()].map((k) => k.split("|")[1]));
    const want = ["Anti-Cheat", "Anti-Cheat Settings", "Recent Flags", "Player Lookup", "Find a Player", admin.name, cheater.name, "Taken Items", "Illegal Item List"];
    for (const g of core.GROUPS) want.push(`${M.core.GROUP_NAMES[g]} Checks`);
    for (const c of core.listChecks()) want.push(c.name);
    const missing = want.filter((t) => !titles.has(t));
    assert.deepEqual(missing, [], "every screen was reached");
    // each check: its page and its settings form (a modal titled with the check's name)
    for (const c of core.listChecks()) {
        assert.ok(seen.has(`action|${c.name}|${pageButtons(c).join("/")}`), `${c.id}: its page with the expected buttons`);
        assert.ok([...seen.keys()].some((k) => k.startsWith(`modal|${c.name}|`)), `${c.id}: its settings form`);
    }
    console.log(`# menu walk: ${seen.size} distinct screens, ${runs} paths replayed`);
    if (process.env.AC_WALK_DUMP) for (const k of seen.keys()) console.log(`#   ${k.replace(/\n/g, " ").slice(0, 150)}`);
});

/**
 * The buttons a check page should show at defaults: Edit, its own screens, Turn Off (Turn On for a
 * check that ships off - the six chat-content checks), Reset, Back.
 */
function pageButtons(c) {
    return ["Edit Settings\naction, punish, limits", ...(c.screens ?? []).map((s) => plain(s.text)), c.defaults.on ? "Turn Off" : "Turn On", "Reset to Defaults", BACK];
}

// The tap that led here was a toggle: did it change what it says? (The page shown again after the
// tap reflects the new state; prime() puts every check back to its default before the next path.)
// -> 1 if checked
function checkToggle(parent, tapped, problems) {
    const check = core.listChecks().find((c) => c.name === parent.title);
    if (check && (tapped === "Turn Off" || tapped === "Turn On")) {
        const want = tapped === "Turn On";
        if (core.checkCfg(check.id).on !== want) problems.push(`${check.id}: "${tapped}" left on=${core.checkCfg(check.id).on}`);
        if (core.isChecked(cheater, check.id) !== want) problems.push(`${check.id}: "${tapped}" but isChecked says otherwise`);
        return 1;
    }
    const group = core.GROUPS.find((g) => `${core.GROUP_NAMES[g]} Checks` === parent.title);
    if (group && (tapped === "Turn All On" || tapped === "Turn All Off")) {
        const want = tapped === "Turn All On";
        const wrong = core.listChecks(group).filter((c) => core.checkCfg(c.id).on !== want);
        if (wrong.length) problems.push(`${group}: "${tapped}" left ${wrong.map((c) => c.id)}`);
        const others = core.listChecks().filter((c) => c.group !== group && core.checkCfg(c.id).on !== c.defaults.on);
        if (others.length) problems.push(`${group}: "${tapped}" changed other groups: ${others.map((c) => c.id)}`);
        return 1;
    }
    return 0;
}

await run();
