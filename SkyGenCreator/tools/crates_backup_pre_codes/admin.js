// crates/admin.js - Admin > Crates: create / rename / colour / delete crates, their rewards (the
// shared core/rewards_ui.js editor, with chances), key item and name, broadcast threshold, sound,
// crate blocks (by looking at them - nobody types coordinates) and handing out keys.
import { ItemTypes, world } from "@minecraft/server";
import { requireAdmin } from "../core/perm.js";
import { editRewards } from "../core/rewards_ui.js";
import { confirm, err, info, menu, modal, ok } from "../core/ui.js";
import { parseAmount, parsePosKey, prettyId, vecStr, withNamespace } from "../core/util.js";
import { isGenBlock } from "../gens/registry.js";
import { describeKeys, grantKeys, MAX_GIVE } from "./keys.js";
import { placeLabel, removeCrateLabels, removeLabels, syncLabels } from "./labels.js";
import {
    addCrateBlock, COLOURS, crateIdAt, createCrate, DEFAULT_KEY_ITEM, deleteCrate, displayName, getCrate,
    keyName, listCrates, NAME_MAX, plainName, removeCrateBlock, setRewards, stripColour, updateCrate,
} from "./store.js";

export const ADMIN_BUTTONS = {
    create: "§aCreate a crate",
    rewards: "Edit rewards",
    makeBlock: "Make the block I'm looking at this crate",
    stopBlock: "Stop using the block I'm looking at",
    giveKeys: "Give keys",
    giveSelf: "Give myself a key",
    settings: "Settings",
    howTo: "\"How to get keys\" text",
    remove: "§cDelete crate",
};
const B = ADMIN_BUTTONS;
const LOOK_DISTANCE = 12;

// Every admin button re-checks at the moment it is tapped (core/perm.js requireAdmin).
function gate(player, fn) {
    return () => (requireAdmin(player) ? fn() : undefined);
}

export function openCratesAdmin(player, back) {
    const crates = listCrates();
    const self = () => openCratesAdmin(player, back);
    return menu(player, {
        title: "Crates",
        body: crates.length
            ? "§7Tap a crate to set it up."
            : "§7No crates yet. Create one, add rewards, then look at a block (a chest works well) and make it the crate.",
        buttons: [
            { text: B.create, run: gate(player, () => createFlow(player, self)) },
            ...crates.map((c) => ({
                text: `${displayName(c)}\n§8${c.rewards.length} rewards, ${c.blocks.length} block${c.blocks.length === 1 ? "" : "s"}`,
                run: gate(player, () => openCrateAdmin(player, c.id, self)),
            })),
        ],
        back,
    });
}

async function createFlow(player, back) {
    const res = await modal(player, {
        title: "Create a crate",
        fields: [
            { key: "name", type: "text", label: `Name (at most ${NAME_MAX} characters)`, placeholder: "Vote" },
            { key: "colour", type: "dropdown", label: "Colour", options: COLOURS.map((c) => `${c.code}${c.name}`) },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    if (!stripColour(res.name).trim()) {
        err(player, "Give the crate a name.");
        return back();
    }
    const crate = createCrate(res.name, COLOURS[res.colour]?.code);
    if (!crate) {
        err(player, "Could not create that crate - try another name.");
        return back();
    }
    ok(player, `Created the ${displayName(crate)}§a crate. Add rewards, then make a block the crate.`);
    return openCrateAdmin(player, crate.id, back);
}

function bodyOf(crate) {
    const blocks = crate.blocks.map((k) => {
        const { dimId, pos } = parsePosKey(k);
        return `§8- §f${vecStr(pos)} §8(${dimId.replace("minecraft:", "")})`;
    });
    return [
        `§7Id: §f${crate.id} §8(for /givekey)`,
        `§7Rewards: §f${crate.rewards.length}`,
        `§7Key: §6${keyName(crate)} §8(${crate.key.item})`,
        `§7Announce wins rarer than: §f${crate.broadcastBelow > 0 ? `${crate.broadcastBelow}%` : "never"}`,
        `§7Open sound: §f${crate.openSound}`,
        `§7Virtual keys open from the menu: §f${crate.remoteOpen ? "yes" : "no, at the crate"}`,
        `§7Opened: §f${crate.opened} times`,
        `§7Crate blocks:${blocks.length ? `\n${blocks.join("\n")}` : " §fnone yet"}`,
    ].join("\n");
}

export function openCrateAdmin(player, id, back) {
    const crate = getCrate(id);
    if (!crate) {
        err(player, "That crate no longer exists.");
        return openCratesAdmin(player);
    }
    const up = back ?? (() => openCratesAdmin(player));
    const self = () => openCrateAdmin(player, id, back);
    return menu(player, {
        title: displayName(crate),
        body: bodyOf(crate),
        buttons: [
            {
                text: B.rewards,
                run: gate(player, () =>
                    editRewards(player, {
                        title: `${plainName(crate)} rewards`,
                        rewards: () => getCrate(id)?.rewards ?? [],
                        withChance: true,
                        save: (list) => setRewards(id, list),
                        back: self,
                    }),
                ),
            },
            { text: B.makeBlock, run: gate(player, () => makeBlock(player, id, self)) },
            { text: B.stopBlock, run: gate(player, () => stopBlock(player, id, self)) },
            { text: B.giveKeys, run: gate(player, () => giveKeysFlow(player, id, self)) },
            {
                text: B.giveSelf,
                run: gate(player, () => {
                    const live = getCrate(id);
                    if (!live) return self();
                    grantKeys(player, live, 1, false);
                    ok(player, `Here is a ${keyName(live)}.`);
                    return self();
                }),
            },
            { text: B.settings, run: gate(player, () => settingsFlow(player, id, self)) },
            { text: B.howTo, run: gate(player, () => howToFlow(player, id, self)) },
            { text: B.remove, run: gate(player, () => deleteFlow(player, id, self, up)) },
        ],
        back: up,
    });
}

function lookedAt(player) {
    const hit = player.getBlockFromViewDirection({ maxDistance: LOOK_DISTANCE });
    if (!hit?.block) err(player, `Look at a block (at most ${LOOK_DISTANCE} blocks away), then tap this again.`);
    return hit?.block;
}

function makeBlock(player, id, back) {
    const block = lookedAt(player);
    const crate = getCrate(id);
    if (!block || !crate) return back();
    if (isGenBlock(block.dimension, block.location)) {
        err(player, "That block is a generator. Pick another block for the crate.");
        return back();
    }
    const before = addCrateBlock(id, block.dimension, block.location);
    placeLabel(block.dimension, block.location);
    const was = before && before !== id ? getCrate(before) : undefined;
    ok(
        player,
        `The ${prettyId(block.typeId)} at ${vecStr(block.location)} is now the ${plainName(crate)} crate.` +
            (was ? ` It was the ${plainName(was)} crate.` : ""),
    );
    return back();
}

function stopBlock(player, id, back) {
    const block = lookedAt(player);
    if (!block) return back();
    const owner = crateIdAt(block.dimension, block.location);
    if (!owner) {
        err(player, "That block is not a crate.");
        return back();
    }
    if (owner !== id) {
        const other = getCrate(owner);
        err(player, `That block is the ${other ? plainName(other) : owner} crate, not this one. Open that crate to change it.`);
        return back();
    }
    removeCrateBlock(block.dimension, block.location);
    removeLabels(block.dimension, block.location);
    ok(player, `The block at ${vecStr(block.location)} is a normal block again.`);
    return back();
}

async function giveKeysFlow(player, id, back) {
    const crate = getCrate(id);
    const players = world.getAllPlayers();
    if (!crate) return back();
    const res = await modal(player, {
        title: `Give ${keyName(crate)}s`,
        fields: [
            { key: "target", type: "dropdown", label: "Player", options: players.map((p) => p.name), value: Math.max(0, players.indexOf(player)) },
            { key: "amount", type: "text", label: `How many (1 - ${MAX_GIVE})`, value: "1" },
            { key: "virtual", type: "toggle", label: "Virtual keys (a count, no item)", value: false },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const target = players[res.target];
    const amount = parseAmount(res.amount);
    if (!target?.isValid) {
        err(player, "That player is no longer online.");
        return back();
    }
    if (!Number.isFinite(amount) || amount < 1 || amount > MAX_GIVE) {
        err(player, `The amount must be a whole number from 1 to ${MAX_GIVE}.`);
        return back();
    }
    const live = getCrate(id);
    if (!live) return back();
    grantKeys(target, live, amount, res.virtual);
    const what = describeKeys(live, amount, res.virtual);
    ok(player, `Gave ${target.name} ${what}§a.`);
    if (target !== player) info(target, `You received ${what}§7.`);
    return back();
}

async function settingsFlow(player, id, back) {
    const crate = getCrate(id);
    if (!crate) return back();
    const colourIndex = Math.max(0, COLOURS.findIndex((c) => c.code === crate.colour));
    const res = await modal(player, {
        title: `${plainName(crate)} settings`,
        fields: [
            { key: "name", type: "text", label: "Name", value: crate.name },
            { key: "colour", type: "dropdown", label: "Colour", options: COLOURS.map((c) => `${c.code}${c.name}`), value: colourIndex },
            { key: "item", type: "text", label: "Key item id", value: crate.key.item, placeholder: DEFAULT_KEY_ITEM },
            { key: "keyName", type: "text", label: "Key name (blank = \"<crate> Key\")", value: crate.key.name, placeholder: `${plainName(crate)} Key` },
            { key: "broadcast", type: "text", label: "Tell everyone about wins rarer than this % (0 = never)", value: String(crate.broadcastBelow) },
            { key: "sound", type: "text", label: "Sound when a crate opens", value: crate.openSound },
            { key: "remote", type: "toggle", label: "Virtual keys can be opened from the menu, anywhere", value: crate.remoteOpen },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const problem = settingsProblem(res);
    if (problem) {
        err(player, problem);
        return back();
    }
    updateCrate(id, {
        name: res.name.slice(0, NAME_MAX),
        colour: COLOURS[res.colour]?.code,
        key: { item: withNamespace(res.item || DEFAULT_KEY_ITEM), name: stripColour(res.keyName).trim().slice(0, NAME_MAX) },
        broadcastBelow: Number(res.broadcast),
        openSound: res.sound,
        remoteOpen: res.remote,
    });
    syncLabels(); // the floating name follows a rename at once
    ok(player, "Crate settings saved. Keys made before a key change still work.");
    return back();
}

function settingsProblem(res) {
    if (!stripColour(res.name).trim()) return "The crate needs a name.";
    if (!ItemTypes.get(withNamespace(res.item || DEFAULT_KEY_ITEM))) return `"${res.item}" is not an item in this game.`;
    const pct = Number(res.broadcast);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return "The announce threshold must be a number from 0 to 100.";
    if (!/^[a-z0-9_.:]+$/i.test(res.sound)) return `"${res.sound}" is not a sound id (for example random.levelup).`;
    return undefined;
}

async function howToFlow(player, id, back) {
    const crate = getCrate(id);
    if (!crate) return back();
    const res = await modal(player, {
        title: "How to get keys",
        fields: [{ key: "text", type: "text", label: "Shown to players on the crate's form", value: crate.howTo }],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    updateCrate(id, { howTo: res.text.slice(0, 400) });
    ok(player, "Saved.");
    return back();
}

async function deleteFlow(player, id, back, up) {
    const crate = getCrate(id);
    if (!crate) return up();
    const sure = await confirm(
        player,
        "Delete crate",
        `Delete the ${displayName(crate)}§r crate? Its blocks become normal blocks, its keys stop working and ` +
            "virtual keys for it are lost. This cannot be undone.",
        "Delete",
    );
    if (!sure) return back();
    if (!requireAdmin(player)) return undefined;
    const gone = deleteCrate(id);
    if (gone) removeCrateLabels(gone);
    ok(player, `Deleted the ${plainName(crate)} crate.`);
    return up();
}
