// social/rules.js — admin-editable rule lines, shown on request and (optionally) once per new
// player until they accept.
import { world } from "@minecraft/server";
import { Store, getPlayerData, setPlayerData } from "../core/db.js";
import { safe } from "../core/events.js";
import { clip, err, flow, menu, modal, ok } from "../core/ui.js";
import { isAdmin } from "../core/perm.js";
import { afterJoinCutscene } from "../cinema/play.js";

const DEFAULT_LINES = [
    "No hacking, cheating or exploiting bugs.",
    "No griefing or stealing from other players.",
    "No spamming chat or advertising other servers.",
    "Respect staff decisions - appeals go to an admin, not public chat.",
    "Be kind. Harassment and hate speech are not tolerated.",
];

const store = new Store("social_rules", () => ({ title: "Server Rules", lines: [...DEFAULT_LINES], showOnFirstJoin: true }));
export function rulesData() {
    return store.data;
}
export function saveRules() {
    store.save();
}

export function rulesBody() {
    const d = rulesData();
    if (!d.lines.length) return "§7No rules have been set.";
    return d.lines.map((l, i) => `§f${i + 1}. §7${l}`).join("\n");
}

export function hasAcceptedRules(player) {
    return getPlayerData(player, "rulesAccepted", false);
}

export function acceptRules(player) {
    setPlayerData(player, "rulesAccepted", true);
}

/** /reset (social/reset.js): asked to accept the rules again, like a new player. */
export function forgetRulesAccepted(player) {
    setPlayerData(player, "rulesAccepted", undefined);
}

// ---------------------------------------------------------------------------------------------
// Player GUI / first-join prompt
// ---------------------------------------------------------------------------------------------

export function openRules(player, back) {
    return menu(player, { title: rulesData().title, body: rulesBody(), buttons: [], back });
}
export const rulesPlayerMenu = { text: "Rules", icon: "textures/items/book_writable", group: "server", open: openRules };

// Closing the form (no button pressed) is allowed - the player is never trapped, and this simply
// runs again on their next join until they tap "I agree".
export function promptRulesIfNeeded(player) {
    if (!rulesData().showOnFirstJoin || hasAcceptedRules(player)) return;
    flow(player, async (p) => {
        await menu(p, {
            title: rulesData().title,
            body: rulesBody(),
            buttons: [{ text: "§aI agree", run: () => acceptRules(p) }],
        });
    });
}

world.afterEvents.playerSpawn.subscribe(
    safe("social.rules.firstjoin", (ev) => {
        // Waits for the join cutscene, if one is set, so the form never covers it.
        if (ev.initialSpawn) afterJoinCutscene(ev.player, promptRulesIfNeeded);
    }),
);

// ---------------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------------

async function editLine(player, index, back) {
    const d = rulesData();
    const res = await modal(player, { title: "Edit Rule", fields: [{ key: "text", type: "text", label: "Rule text", value: d.lines[index] }] });
    if (!res) return back();
    if (!res.text) {
        err(player, "Rule text cannot be empty.");
        return back();
    }
    d.lines[index] = res.text;
    saveRules();
    ok(player, "Rule saved.");
    return back();
}

async function addLine(player, back) {
    const res = await modal(player, { title: "Add Rule", fields: [{ key: "text", type: "text", label: "Rule text", placeholder: "No griefing" }] });
    if (!res?.text) return back();
    rulesData().lines.push(res.text);
    saveRules();
    ok(player, "Rule added.");
    return back();
}

function moveLine(player, index, dir, back) {
    const lines = rulesData().lines;
    const j = index + dir;
    if (j < 0 || j >= lines.length) return back();
    [lines[index], lines[j]] = [lines[j], lines[index]];
    saveRules();
    return back();
}

function deleteLine(player, index, back) {
    rulesData().lines.splice(index, 1);
    saveRules();
    ok(player, "Rule removed.");
    return back();
}

async function editTitle(player, back) {
    const res = await modal(player, { title: "Rules Title", fields: [{ key: "title", type: "text", label: "Title", value: rulesData().title }] });
    if (!res?.title) return back();
    rulesData().title = res.title;
    saveRules();
    return back();
}

export function openRulesAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const d = rulesData();
    const again = () => openRulesAdmin(player, back);
    return menu(player, {
        title: "Rules",
        body: rulesBody(),
        buttons: [
            { text: "Edit Title", run: () => editTitle(player, again) },
            {
                text: `Show on first join: ${d.showOnFirstJoin ? "§aON" : "§cOFF"}`,
                run: () => {
                    d.showOnFirstJoin = !d.showOnFirstJoin;
                    saveRules();
                    return again();
                },
            },
            { text: "§a+ Add Rule", run: () => addLine(player, again) },
            ...d.lines.map((l, i) => ({
                text: clip(`${i + 1}. ${l}`), // the owner's rule, as far as it fits
                run: () =>
                    menu(player, {
                        title: `Rule ${i + 1}`,
                        buttons: [
                            { text: "Edit", run: () => editLine(player, i, again) },
                            { text: "Move Up", run: () => moveLine(player, i, -1, again) },
                            { text: "Move Down", run: () => moveLine(player, i, 1, again) },
                            { text: "§cDelete", run: () => deleteLine(player, i, again) },
                        ],
                        back: again,
                    }),
            })),
        ],
        back,
    });
}
export const rulesAdminMenu = { text: "Rules", icon: "textures/items/book_writable", open: openRulesAdmin };
