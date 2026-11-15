// discord/menu_packages.js - Admin > Server & Setup > Discord Link > Packages: make, fill, test and
// delete the bundles staff send with /give package on Discord. The contents are edited with the
// shared reward editor (core/rewards_ui.js: the item in your hand, your hotbar, money, gen eggs,
// commands, crate keys...); chat ranks have their own screen. "Add Donation Presets" puts in the
// Discord store's Donator tiers and class packages (donor_presets.js).
import { requireAdmin } from "../core/perm.js";
import { editRewards } from "../core/rewards_ui.js";
import { clip, confirm, err, menu, modal, ok } from "../core/ui.js";
import { rankDisplay } from "../social/chatranks.js";
import { DONOR_PRESET_BUTTON, donorPresetsFlow } from "./donor_presets.js";
import {
    createPackage,
    deletePackage,
    getPackage,
    givePackageTo,
    listPackages,
    MAX_PACKAGES,
    PACKAGE_ABOUT_MAX,
    PACKAGE_NAME_MAX,
    packageLines,
    rankChoices,
    snapshot,
    updatePackage,
} from "./packages.js";

export const PACKAGE_BUTTONS = {
    add: "§2New Package\n§8name it, then fill it",
    contents: "Items, Money & Keys\n§8the reward editor",
    ranks: "Chat Ranks\n§8ranks it gives",
    rename: "Name & Description",
    test: "Give It to Me\n§8try it out",
    remove: "§cDelete Package",
};
const B = PACKAGE_BUTTONS;

const act = (player, fn) => () => (requireAdmin(player) ? fn() : undefined);

function countText(pkg) {
    const n = (pkg.rewards?.length ?? 0) + (pkg.ranks?.length ?? 0);
    return n === 1 ? "1 thing in it" : `${n} things in it`;
}

export function openPackages(player, back) {
    const list = listPackages();
    const again = () => openPackages(player, back);
    return menu(player, {
        title: "Discord Packages",
        body:
            "§7Bundles your staff can send from Discord with §f/give package§7. A player who is offline gets it on their next join.\n" +
            (list.length ? `§7${list.length} of ${MAX_PACKAGES} packages.` : "§7No packages yet."),
        buttons: [
            ...list.map((p) => ({ text: `${clip(p.name)}\n§8${countText(p)}`, run: act(player, () => openPackage(player, p.id, again)) })),
            list.length < MAX_PACKAGES && { text: B.add, run: act(player, () => newPackage(player, again)) },
            { text: DONOR_PRESET_BUTTON, run: act(player, () => donorPresetsFlow(player, again)) },
        ],
        back,
    });
}

async function newPackage(player, back) {
    const res = await modal(player, {
        title: "New Package",
        submit: "Create",
        fields: [
            { key: "name", type: "text", label: `Name (up to ${PACKAGE_NAME_MAX} characters) - staff pick it on Discord`, placeholder: "VIP Starter" },
            { key: "about", type: "text", label: "Description (optional)", placeholder: "VIP rank, $5,000 and 3 crate keys" },
        ],
    });
    if (!res || !requireAdmin(player)) return back();
    const made = createPackage(res.name, res.about);
    if (!made.ok) {
        err(player, made.error);
        return back();
    }
    ok(player, `Package "${made.pkg.name}" created. Now add what it gives.`);
    return openPackage(player, made.pkg.id, back);
}

export function openPackage(player, id, back) {
    const pkg = getPackage(id);
    if (!pkg) {
        err(player, "That package no longer exists.");
        return back();
    }
    const again = () => openPackage(player, id, back);
    const lines = packageLines(pkg);
    return menu(player, {
        title: pkg.name,
        body:
            `§7On Discord: §f/give package ${pkg.name}\n` +
            (pkg.about ? `§7${pkg.about}\n` : "") +
            `\n§7It gives:\n${lines.length ? lines.map((l) => `§7- ${l}`).join("\n") : "§7nothing yet - add something below."}`,
        buttons: [
            { text: B.contents, run: act(player, () => editContents(player, id, again)) },
            { text: B.ranks, run: act(player, () => editRanks(player, id, again)) },
            { text: B.rename, run: act(player, () => renamePackage(player, id, again)) },
            { text: B.test, run: act(player, () => testPackage(player, id, again)) },
            { text: B.remove, run: act(player, () => removePackage(player, id, back, again)) },
        ],
        back,
    });
}

function editContents(player, id, back) {
    const pkg = getPackage(id);
    if (!pkg) return back();
    return editRewards(player, {
        title: pkg.name,
        rewards: () => getPackage(id)?.rewards ?? [],
        save: (list) => {
            const res = updatePackage(id, { rewards: list });
            if (!res.ok) err(player, res.error);
        },
        back: () => back(),
    });
}

async function editRanks(player, id, back) {
    const pkg = getPackage(id);
    const ranks = rankChoices();
    if (!pkg) return back();
    if (!ranks.length) {
        err(player, "There are no chat ranks yet (Admin > Players & Staff > Chat Ranks).");
        return back();
    }
    const res = await modal(player, {
        title: "Chat Ranks",
        submit: "Save",
        fields: ranks.map((r) => ({ key: r.id, type: "toggle", label: `${rankDisplay(r)}§r`, value: pkg.ranks.includes(r.id) })),
    });
    if (!res || !requireAdmin(player)) return back();
    const chosen = ranks.filter((r) => res[r.id]).map((r) => r.id);
    // ranks deleted since stay out; nothing else in the package changes
    const out = updatePackage(id, { ranks: chosen });
    if (out.ok) ok(player, chosen.length ? `The package gives ${chosen.length} chat rank(s).` : "The package gives no chat ranks.");
    else err(player, out.error);
    return back();
}

async function renamePackage(player, id, back) {
    const pkg = getPackage(id);
    if (!pkg) return back();
    const res = await modal(player, {
        title: "Name & Description",
        submit: "Save",
        fields: [
            { key: "name", type: "text", label: `Name (up to ${PACKAGE_NAME_MAX} characters)`, value: pkg.name },
            { key: "about", type: "text", label: `Description (up to ${PACKAGE_ABOUT_MAX} characters)`, value: pkg.about ?? "" },
        ],
    });
    if (!res || !requireAdmin(player)) return back();
    const out = updatePackage(id, { name: res.name, about: res.about });
    if (out.ok) ok(player, "Saved. Discord gets the new name for /give package.");
    else err(player, out.error);
    return back();
}

function testPackage(player, id, back) {
    const pkg = getPackage(id);
    if (!pkg) return back();
    const r = givePackageTo(player, snapshot(pkg), `${player.name}, a test`);
    if (r.failed.length) err(player, `Could not give: ${r.failed.join(", ")}`);
    if (r.given) ok(player, `You got the ${pkg.name} package (${r.given} thing(s)).`);
    else if (!r.failed.length) err(player, "The package is empty.");
    return back();
}

async function removePackage(player, id, back, again) {
    const pkg = getPackage(id);
    if (!pkg) return back();
    const yes = await confirm(player, "Delete Package", `§7Delete §f${pkg.name}§7? Deliveries already waiting for offline players still arrive.`, "Delete");
    if (!yes || !requireAdmin(player)) return again();
    deletePackage(id);
    ok(player, `Package "${pkg.name}" deleted.`);
    return back();
}
