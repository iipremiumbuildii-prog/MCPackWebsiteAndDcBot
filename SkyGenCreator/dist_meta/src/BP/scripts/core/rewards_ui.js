// core/rewards_ui.js - the one reward-list editor every module shares (crates, quests, redeem codes,
// daily rewards...). It only edits lists in the plain-JSON format of core/rewards.js; the caller owns
// where the list lives and gets every change through `save(list)`.
//
//   await editRewards(player, {
//       title: "Vote Crate",
//       rewards,             // an array, OR a function returning the current array - a function is
//                            // re-read on every screen, so two admins editing at once do not
//                            // silently overwrite each other's changes
//       withChance: true,    // show/edit weights (crates); off = every reward is given (quests)
//       save(list) {},       // called after EVERY change with a fresh array of fresh objects
//       back(player) {},     // optional: adds a Back button on the list screen
//   });
//
// Admin only: every button re-checks requireAdmin() at the moment it is tapped, so a form drawn
// before the player was demoted cannot be used to change anything.
import { ItemStack } from "@minecraft/server";
import { getGenTypes } from "../gens/registry.js";
import { snapshotItem } from "../world/kits.js";
import { MAX_MONEY } from "./money.js";
import { requireAdmin } from "./perm.js";
import { chanceOf, describeReward, itemRewardFromHand, rewardTypes } from "./rewards.js";
import { clip, confirm, err, menu, modal, ok } from "./ui.js";
import { commas, parseAmount, parseCount } from "./util.js";

export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 1000;
// New rewards start at 10 so an admin can make one rarer (1-9) without touching the others.
export const DEFAULT_WEIGHT = 10;
export const MAX_REWARDS = 100;
const HOTBAR = 9;
const EGG_MAX = 1000;
const OTHER_MAX = 10000;

// Button texts, exported so tests (and other modules' tests) can pick them without copying colour codes.
export const REWARD_EDITOR_BUTTONS = {
    addMoney: "§2Add money",
    addHand: "§2Add the item in my hand",
    addHotbar: "§2Add my whole hotbar",
    addEggs: "§2Add gen eggs",
    addCommand: "§2Add a command",
    addType: (label) => `§2Add ${label}`,
    amount: "Change amount",
    chance: "Change chance",
    up: "Move up",
    down: "Move down",
    remove: "§cDelete",
};
const B = REWARD_EDITOR_BUTTONS;

function copy(list) {
    return JSON.parse(JSON.stringify(Array.isArray(list) ? list : []));
}

function weightOf(r) {
    return Math.max(0, r.weight ?? 1);
}

function totalWeight(list) {
    return list.reduce((s, r) => s + weightOf(r), 0);
}

/**
 * @param {import("@minecraft/server").Player} player
 * @param {{ title?: string, rewards: any[] | (() => any[]), withChance?: boolean,
 *           save: (list: any[]) => void, back?: (player: any) => any }} options
 */
export async function editRewards(player, { title, rewards, withChance = false, save, back }) {
    const ed = {
        title: title ?? "Rewards",
        withChance: !!withChance,
        save,
        back,
        read: typeof rewards === "function" ? rewards : undefined,
        list: copy(typeof rewards === "function" ? rewards() : rewards),
    };
    return listScreen(player, ed);
}

function current(ed) {
    if (ed.read) ed.list = copy(ed.read());
    return ed.list;
}

// The only place a change is applied: re-check admin, keep a private copy, hand the caller another.
function commit(player, ed, next) {
    if (!requireAdmin(player)) return false;
    ed.list = copy(next);
    ed.save(copy(next));
    return true;
}

// Every button except Back goes through this, so the admin check happens at tap time.
function adminRun(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

function bodyOf(ed, list) {
    if (!list.length) return "§7No rewards yet. Add some below.";
    const head = `§7${list.length} reward${list.length === 1 ? "" : "s"}.`;
    if (!ed.withChance) return `${head} §7A player gets every one of them. Tap a reward to change it.`;
    return `${head} §7One is rolled per opening: its chance is its weight divided by the total weight ` +
        `(§f${commas(totalWeight(list))}§7). Tap a reward to change it.`;
}

function listScreen(player, ed) {
    const list = current(ed);
    // a reward's description (item names, commands, balance ranges) is shown as far as it fits
    const buttons = list.map((r, i) => ({
        text: ed.withChance ? `${clip(describeReward(r))}\n§8${chanceOf(list, r)} chance` : clip(describeReward(r)),
        run: adminRun(player, () => rewardScreen(player, ed, i)),
    }));
    buttons.push(
        { text: B.addMoney, run: adminRun(player, () => addMoney(player, ed)) },
        { text: B.addHand, run: adminRun(player, () => addHand(player, ed)) },
        { text: B.addHotbar, run: adminRun(player, () => addHotbar(player, ed)) },
        { text: B.addEggs, run: adminRun(player, () => addEggs(player, ed)) },
        { text: B.addCommand, run: adminRun(player, () => addCommand(player, ed)) },
        ...rewardTypes()
            .filter((t) => typeof t.pick === "function")
            .map((t) => ({ text: B.addType(t.label ?? t.type), run: adminRun(player, () => addPicked(player, ed, t)) })),
    );
    return menu(player, {
        title: ed.title,
        body: bodyOf(ed, list),
        buttons,
        back: ed.back ? () => ed.back(player) : undefined,
    });
}

// --- adding -------------------------------------------------------------------------------------

function withWeight(ed, r) {
    if (!ed.withChance) return r;
    const w = Math.floor(Number(r.weight));
    return { ...r, weight: Number.isFinite(w) && w >= WEIGHT_MIN ? Math.min(WEIGHT_MAX, w) : DEFAULT_WEIGHT };
}

function add(player, ed, rewards) {
    const list = current(ed);
    if (list.length + rewards.length > MAX_REWARDS) {
        err(player, `A list holds at most ${MAX_REWARDS} rewards.`);
        return listScreen(player, ed);
    }
    if (commit(player, ed, [...list, ...rewards.map((r) => withWeight(ed, r))])) {
        ok(player, rewards.length === 1 ? `Added ${describeReward(rewards[0])}§a.` : `Added ${rewards.length} rewards.`);
    }
    return listScreen(player, ed);
}

async function addMoney(player, ed) {
    const res = await modal(player, {
        title: "Add money",
        fields: [{ key: "amount", type: "text", label: "Amount (1500, 2.5k, 1m, 0.50)", placeholder: "1000" }],
    });
    if (!res) return listScreen(player, ed);
    const amount = parseAmount(res.amount); // cents allowed, finer than a cent is NaN
    if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_MONEY) {
        err(player, `"${res.amount}" is not an amount of money.`);
        return listScreen(player, ed);
    }
    return add(player, ed, [{ type: "money", amount }]);
}

function addHand(player, ed) {
    const r = itemRewardFromHand(player);
    if (!r) {
        err(player, "Hold the item you want to add, then tap this again.");
        return listScreen(player, ed);
    }
    return add(player, ed, [r]);
}

function addHotbar(player, ed) {
    const container = player.getComponent("minecraft:inventory")?.container;
    const found = [];
    for (let i = 0; i < HOTBAR && container; i++) {
        const stack = container.getItem(i);
        if (stack) found.push({ type: "item", item: snapshotItem(stack) });
    }
    if (!found.length) {
        err(player, "Your hotbar is empty.");
        return listScreen(player, ed);
    }
    return add(player, ed, found);
}

async function addEggs(player, ed) {
    const types = getGenTypes().filter((t) => !t.deleted);
    if (!types.length) {
        err(player, "There are no gen types yet.");
        return listScreen(player, ed);
    }
    const res = await modal(player, {
        title: "Add gen eggs",
        fields: [
            { key: "gen", type: "dropdown", label: "Generator", options: types.map((t) => `${t.name} Generator`) },
            { key: "amount", type: "slider", label: "How many", min: 1, max: 64, value: 1 },
        ],
    });
    if (!res) return listScreen(player, ed);
    const type = types[res.gen];
    if (!type) return listScreen(player, ed);
    return add(player, ed, [{ type: "egg", gen: type.id, amount: Math.max(1, Math.floor(res.amount)) }]);
}

async function addCommand(player, ed) {
    const res = await modal(player, {
        title: "Add a command",
        fields: [
            { key: "command", type: "text", label: "Command, run by the server. {player} becomes the player's name.", placeholder: "give {player} diamond 3" },
            { key: "label", type: "text", label: "What players see (optional)", placeholder: "3 Diamonds" },
        ],
    });
    if (!res) return listScreen(player, ed);
    const command = res.command.replace(/^\/+/, "").trim();
    if (!command) {
        err(player, "Type the command to run.");
        return listScreen(player, ed);
    }
    return add(player, ed, [{ type: "command", command, ...(res.label ? { label: res.label } : {}) }]);
}

async function addPicked(player, ed, handler) {
    const r = await handler.pick(player);
    if (!r || typeof r !== "object") return listScreen(player, ed);
    return add(player, ed, [{ type: handler.type, ...r }]);
}

// --- one reward ---------------------------------------------------------------------------------

function amountLimit(r) {
    if (r.type === "money") return MAX_MONEY;
    if (r.type === "egg") return EGG_MAX;
    if (r.type === "item") {
        try {
            return Math.max(1, new ItemStack(r.item?.typeId ?? "", 1).maxAmount);
        } catch {
            return 64; // an item an add-on no longer defines: giving it fails anyway
        }
    }
    return OTHER_MAX;
}

function hasAmount(r) {
    return r.type === "item" || typeof r.amount === "number";
}

// The list may have changed under us (another admin, or a function source): only act on the
// reward the player actually tapped.
function stillAt(player, ed, i, r) {
    const list = current(ed);
    if (JSON.stringify(list[i]) === JSON.stringify(r)) return list;
    err(player, "That list changed while you were editing it - look again.");
    return undefined;
}

function rewardScreen(player, ed, i) {
    const list = current(ed);
    const r = list[i];
    if (!r) return listScreen(player, ed);
    let body = `§f${describeReward(r)}`;
    if (ed.withChance) {
        body += `\n§7Weight §f${weightOf(r)}§7 of §f${totalWeight(list)}§7 = §f${chanceOf(list, r)}§7 chance.`;
    }
    return menu(player, {
        title: ed.title,
        body,
        buttons: [
            hasAmount(r) && { text: B.amount, run: adminRun(player, () => changeAmount(player, ed, i, r)) },
            ed.withChance && { text: B.chance, run: adminRun(player, () => changeChance(player, ed, i, r)) },
            i > 0 && { text: B.up, run: adminRun(player, () => move(player, ed, i, r, -1)) },
            i < list.length - 1 && { text: B.down, run: adminRun(player, () => move(player, ed, i, r, 1)) },
            { text: B.remove, run: adminRun(player, () => remove(player, ed, i, r)) },
        ],
        back: () => listScreen(player, ed),
    });
}

async function changeAmount(player, ed, i, r) {
    const max = amountLimit(r);
    const isMoney = r.type === "money";
    const now = r.type === "item" ? (r.item?.amount ?? 1) : r.amount;
    const res = await modal(player, {
        title: "Change amount",
        fields: [{ key: "amount", type: "text", label: `Amount (${isMoney ? "0.01" : "1"} - ${commas(max)})`, value: String(now) }],
    });
    if (!res) return rewardScreen(player, ed, i);
    // Money may have cents; items, eggs and keys are whole counts.
    const amount = isMoney ? parseAmount(res.amount) : parseCount(res.amount);
    if (!Number.isFinite(amount) || amount < (isMoney ? 0.01 : 1) || amount > max) {
        err(player, isMoney ? `The amount must be from 0.01 to ${commas(max)}.` : `The amount must be a whole number from 1 to ${commas(max)}.`);
        return rewardScreen(player, ed, i);
    }
    const list = stillAt(player, ed, i, r);
    if (!list) return listScreen(player, ed);
    const next = r.type === "item" ? { ...r, item: { ...r.item, amount } } : { ...r, amount };
    list[i] = next;
    if (commit(player, ed, list)) ok(player, `Now ${describeReward(next)}§a.`);
    return rewardScreen(player, ed, i);
}

async function changeChance(player, ed, i, r) {
    const res = await modal(player, {
        title: "Change chance",
        fields: [{
            key: "weight",
            type: "text",
            label: `Weight ${WEIGHT_MIN}-${WEIGHT_MAX} (bigger = more likely). Now ${weightOf(r)} = ${chanceOf(current(ed), r)}.`,
            value: String(weightOf(r)),
        }],
    });
    if (!res) return rewardScreen(player, ed, i);
    const weight = Number(res.weight);
    if (!Number.isInteger(weight) || weight < WEIGHT_MIN || weight > WEIGHT_MAX) {
        err(player, `The weight must be a whole number from ${WEIGHT_MIN} to ${WEIGHT_MAX}.`);
        return rewardScreen(player, ed, i);
    }
    const list = stillAt(player, ed, i, r);
    if (!list) return listScreen(player, ed);
    list[i] = { ...r, weight };
    if (commit(player, ed, list)) ok(player, `Weight ${weight}: now a ${chanceOf(list, list[i])} chance.`);
    return rewardScreen(player, ed, i);
}

function move(player, ed, i, r, dir) {
    const list = stillAt(player, ed, i, r);
    const j = i + dir;
    if (!list || j < 0 || j >= list.length) return listScreen(player, ed);
    [list[i], list[j]] = [list[j], list[i]];
    commit(player, ed, list);
    return rewardScreen(player, ed, j);
}

async function remove(player, ed, i, r) {
    if (!(await confirm(player, "Delete reward", `Delete ${describeReward(r)}§r from this list?`, "Delete"))) {
        return rewardScreen(player, ed, i);
    }
    const list = stillAt(player, ed, i, r);
    if (!list) return listScreen(player, ed);
    list.splice(i, 1);
    if (commit(player, ed, list)) ok(player, "Reward deleted.");
    return listScreen(player, ed);
}
