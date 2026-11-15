// Shared set-up for the casino scenario tests (scenario.casino_*.test.mjs). setupCasino() loads
// casino/ (with every game casino/games.js imports) and the economy log, fires startup + worldLoad,
// starts the module, stubs the clock and rng through env, and registers stand-in games:
//   tdice  "Test Dice"   single step, no resolve()
//   tmines "Test Mines"  multi-step; resolve() cashes out at state.mult (env.resolveMode: cashout |
//                        throw | leave | async)
//   tplain "Test Plain"  no resolve()
//   thigh  "High Roller" defaults { minBet: 1000, rtp: 99 }
// A game's own test can call setupCasino() too and ignore the stand-ins.
import assert from "node:assert/strict";
import { system, __harness as H } from "../mock/server.js";
import { __uiHarness as ui, ActionFormData } from "../mock/server-ui.js";

export { H, ui };
export const S = "../../BP/scripts/";
export const env = { clock: 1_700_000_000_000, dice: 0.5, resolveMode: "cashout" };
export const opened = []; // [gameId, player name] per open() of a stand-in
export const resolved = []; // { state, round } per resolve() of Test Mines
export const shown = []; // every action form: { title, body, buttons: [text] }
export const M = {}; // the loaded modules and money helpers, filled by setupCasino()

export async function setupCasino() {
    const { getModule } = await import(`${S}core/modules.js`);
    const { registerAll } = await import(`${S}core/cmd.js`);
    Object.assign(M, await import(`${S}core/money.js`), await import(`${S}core/reset.js`));
    M.ui = await import(`${S}core/ui.js`);
    M.audit = await import(`${S}server/audit.js`);
    await import(`${S}casino/index.js`);
    M.casino = await import(`${S}casino/core.js`);
    M.stats = await import(`${S}casino/stats.js`);
    M.admin = await import(`${S}casino/admin.js`);
    const { casino } = M;

    system.beforeEvents.startup.subscribe((ev) => registerAll(ev.customCommandRegistry));
    H.fireStartup();
    H.fireWorldLoad();
    M.audit.initAudit();
    getModule("casino").init();
    casino.setCasinoTestHooks({ now: () => env.clock, rng: () => env.dice });

    const realShow = ActionFormData.prototype.show;
    ActionFormData.prototype.show = function (pl) {
        shown.push({ title: this._title, body: String(this._body ?? ""), buttons: this._buttons.map((b) => b.text) });
        return realShow.call(this, pl);
    };

    casino.registerGame({ id: "tdice", name: "Test Dice", blurb: "roll one die", icon: "textures/items/paper", open: (p) => opened.push(["tdice", p.name]) });
    casino.registerGame({
        id: "tmines",
        name: "Test Mines",
        blurb: "find the gems",
        open: (p) => opened.push(["tmines", p.name]),
        resolve(p, state, round) {
            resolved.push({ state, round });
            if (env.resolveMode === "throw") throw new Error("resolve blew up");
            if (env.resolveMode === "leave") return undefined;
            const pay = () => casino.settle(p, "tmines", round.bet, round.bet * state.mult, `cashed out ${state.mult}x`);
            if (env.resolveMode === "async") return Promise.resolve().then(pay);
            return pay();
        },
    });
    casino.registerGame({ id: "tplain", name: "Test Plain", open: () => undefined });
    casino.registerGame({ id: "thigh", name: "High Roller", defaults: { minBet: 1000, rtp: 99 }, open: () => undefined });
    return M;
}

// --- helpers ---------------------------------------------------------------------------------------
let serial = 0;
export function player(name, money = 10000, op = false) {
    const p = H.addPlayer({ name: `${name}${++serial}`, op });
    M.setMoney(p, money);
    return p;
}

export async function tick(n = 8) {
    for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
}

export const plain = (t) => String(t ?? "").replace(/§[\s\S]?/g, "");
export const first = (t) => plain(t).split("\n")[0];
export const said = (p, re) => p.messages.some((m) => re.test(plain(m)));
/** [delta, reason] of every economy-log entry for this player, oldest first. */
export const logFor = (p) => M.audit.entriesFor(p.id).map((e) => [e[3], e[5]]);

export function fresh() {
    ui.clear();
    H.clearExceptions();
    shown.length = 0;
}

export function clean(label) {
    assert.equal(ui.hasUnansweredForm(), false, `${label}: ${ui.takeUnansweredFailure()}`);
    const ex = H.getExceptions();
    assert.deepEqual(ex, [], `${label} threw: ${ex[0]?.stack ?? ex[0]}`);
}

/** The next action form `fn` shows (auto-cancelled), without answering anything. */
export async function formOf(p, fn) {
    const seen = ui.discover(p);
    await fn();
    return seen;
}

export function assertLines(form, label) {
    const max = M.ui.BUTTON_LINE_MAX;
    for (const b of form.buttons) {
        for (const line of String(b.text ?? b).split("\n")) assert.ok(M.ui.visibleLength(line) <= max, `${label}: "${plain(line)}" is over ${max}`);
    }
}

export function indexOf(form, firstLine) {
    const i = form.buttons.findIndex((b) => first(b.text ?? b) === firstLine);
    assert.ok(i >= 0, `no "${firstLine}" button in ${form.buttons.map((b) => first(b.text ?? b)).join(" | ")}`);
    return i;
}

// --- casino GUI markers (casino/look.js) and the chip screen -----------------------------------------
const { LAYOUTS } = await import(`${S}casino/look.js`);
const markOf = (k) => (M.ui ? M.ui.darkText(LAYOUTS[k]) : LAYOUTS[k]); // as it reaches the form

/** The casino layout a form (or title) asks for: "grid4", "table", ... or undefined (a plain list). */
export function layoutOf(form) {
    const t = String(form?.title ?? form ?? "");
    return Object.keys(LAYOUTS).find((k) => t.startsWith(markOf(k)));
}

/** The title without its layout marker ("§lSlots"). */
export function titleOf(form) {
    const t = String(form?.title ?? form ?? "");
    const k = layoutOf(t);
    return k ? t.slice(markOf(k).length) : t;
}

/** The last shown form whose title (marker stripped) is `title`. */
export const lastTitled = (title) => [...shown].reverse().find((f) => titleOf(f) === title);

/** The chip for `amount` on a bet screen: its first line is the amount ("$100"). */
export const chipIndex = (form, amount) => indexOf(form, M.fmtMoney(amount));
