// discord/menu_codes.js - redeem code screens: the player's code box (Money & Ranks > Redeem Store
// Code, or /claimcode with no code) and Admin > Server & Setup > Discord Link > Codes (list, details,
// revoke). Codes are made on Discord with /generate; see codes.js.
import { requireAdmin } from "../core/perm.js";
import { clip, confirm, info, menu, modal, ok } from "../core/ui.js";
import { codeStatus, describeCodeReward, findCode, listCodes, redeemCode, reportRedeem, revokeInGame } from "./codes.js";
import { now } from "./bridge.js";

export const LIST_MAX = 40;
export const CODE_BUTTONS = {
    player: "Redeem Store Code\n§7from a Discord purchase",
    admin: (n) => `Codes (${n})\n§7made with /generate`,
    revoke: "§cRevoke Code",
};
const STATUS_COLOUR = { active: "§a", "used up": "§7", expired: "§e", revoked: "§c" };

const act = (player, fn) => () => (requireAdmin(player) ? fn() : undefined);

function day(ms) {
    return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
}

/** @param {import("@minecraft/server").Player} player */
export async function openRedeemScreen(player, back) {
    const res = await modal(player, {
        title: "Redeem Store Code",
        submit: "Redeem",
        fields: [
            {
                key: "code",
                type: "text",
                label: "§7Bought something on our store or Discord? Type the code the staff gave you.",
                placeholder: "SG-XXXX-XXXX",
            },
        ],
    });
    if (!res) return back?.();
    reportRedeem(player, redeemCode(player, res.code));
    return undefined; // the answer is in chat
}

// --- admin ----------------------------------------------------------------------------------------

export function openCodesAdmin(player, back) {
    const list = listCodes();
    const again = () => openCodesAdmin(player, back);
    const open = list.filter((c) => c.status === "active").length;
    return menu(player, {
        title: "Redeem Codes",
        body: list.length
            ? `§7Codes staff made on Discord with §f/generate§7. Players type §f/claimcode CODE§7.\n§7Active: §f${open}§7 of §f${list.length}${list.length > LIST_MAX ? `§7 (newest ${LIST_MAX} shown)` : ""}`
            : "§7No codes yet. Staff make them on Discord with §f/generate§7; players type §f/claimcode CODE§7 here.",
        buttons: list.slice(0, LIST_MAX).map((c) => ({
            text: `${clip(c.code)}\n${STATUS_COLOUR[c.status] ?? "§7"}${clip(`${c.status}, ${c.usedBy.length}/${c.uses} used`)}`,
            run: act(player, () => openOneCode(player, c.code, again)),
        })),
        back,
    });
}

function detailText(rec) {
    const status = codeStatus(rec, now());
    const lines = [
        `§7Code: §f${rec.code}§7 (${STATUS_COLOUR[status] ?? "§7"}${status}§7)`,
        `§7Rewards: §f${rec.rewards.map(describeCodeReward).join("§7, §f")}`,
        `§7For: §f${rec.forPlayer ? (rec.forPlayer.name ?? rec.forPlayer.playerId) : "anyone"}`,
        `§7Used: §f${rec.usedBy.length}§7 of §f${rec.uses}`,
        `§7Expires: §f${rec.expiresAt ? `${day(rec.expiresAt)} UTC` : "never"}`,
        `§7Made by: §f${rec.by}§7 on Discord, ${day(rec.createdAt)} UTC`,
    ];
    if (rec.note) lines.push(`§7Note: §f${rec.note}`);
    if (rec.revoked) lines.push(`§7Revoked by: §f${rec.revokedBy ?? "staff"}`);
    if (rec.log?.length) lines.push(`§7Redeemed by: §f${rec.log.map(([n, at]) => `${n} (${day(at)})`).join("§7, §f")}`);
    return lines.join("\n");
}

function openOneCode(player, code, back) {
    const found = findCode(code);
    if (!found) {
        info(player, "That code no longer exists.");
        return back();
    }
    const { rec } = found;
    return menu(player, {
        title: "Redeem Code",
        body: detailText(rec),
        buttons: [
            !rec.revoked && {
                text: CODE_BUTTONS.revoke,
                run: act(player, async () => {
                    const yes = await confirm(player, "Revoke Code", `§7Cancel §f${rec.code}§7? Nobody can redeem it after this. The Discord bot is told too.`, "Revoke", "Keep it");
                    if (yes && requireAdmin(player) && revokeInGame(code, player.name).ok) ok(player, `${rec.code} is revoked.`);
                    return back();
                }),
            },
        ],
        back,
    });
}
