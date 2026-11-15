// sgenchant/ - "/sgenchant": any enchantment at any level (1-32767) on the held item, and the levels
// above vanilla actually do something. Owner: "add into the pack being able to enchant tools with
// whatever you want and whatever level you want up to 32767 but make it /sgenchant or something" and
// "I want the enchants to work not just be visual".
//
//   /sgenchant <enchantment> <level>   /sgenchant <enchantment> 0 (remove)   /sgenchant clear
//   /sgenchant list                    /sgenchant menu                   /sgenchant help
// Admins only, unless Admin > Classes & PvP > SG Enchant > Settings lets everyone use it.
//
// Files: data.js (table + numbers), item.js (real vs SG on the stack), active.js (who may, active
// levels), ops.js (what the command does), menu.js, and the effects: combat.js, drops.js + zones.js,
// fishing.js, durability.js, ticker.js, shots.js.
import { command } from "../core/cmd.js";
import { registerModule } from "../core/modules.js";
import { isAdmin } from "../core/perm.js";
import { flow } from "../core/ui.js";
import { ENCHANTS } from "./data.js";
import { mayEnchant, wireActive } from "./active.js";
import { wireCombat } from "./combat.js";
import { wireDrops } from "./drops.js";
import { wireDurability } from "./durability.js";
import { wireFishing } from "./fishing.js";
import { openEnchantForm, openSgEnchant } from "./menu.js";
import { clearHeld, enchantHeld, helpText, listHeld, removeHeld } from "./ops.js";
import { wireShots } from "./shots.js";
import { wireTicker } from "./ticker.js";

const ACTIONS = ["remove", "clear", "list", "menu", "help"];

command(
    {
        name: "sgenchant",
        description: "Put any enchantment at any level (1-32767) on the item you hold",
        permission: "any", // checked below: admins, or everyone when the admin setting allows it
        visible: (player) => mayEnchant(player),
        params: [
            { name: "enchantment", type: "enum", values: [...ENCHANTS.map((e) => e.id), ...ACTIONS] },
            // int, not string: in game a String parameter refuses a token that starts with a digit
            // ("Syntax error: Unexpected "3""), so "/sgenchant looting 3" never ran. Level 0 removes.
            { name: "level", type: "int", optional: true },
        ],
    },
    (ctx, what, arg) => {
        const player = ctx.player;
        if (!mayEnchant(player)) return ctx.fail("Only admins can use /sgenchant (an admin can allow everyone in Admin > Classes & PvP > SG Enchant).");
        const say = (res) => (res.ok ? ctx.reply(res.msg) : ctx.fail(res.msg));
        if (what === "help") return ctx.reply(helpText());
        if (what === "list") return say(listHeld(player));
        if (what === "clear") return say(clearHeld(player));
        if (what === "remove") return ctx.fail("To remove one: /sgenchant <enchantment> 0 (or /sgenchant menu > Remove One)");
        if (what === "menu") return flow(player, () => (isAdmin(player) ? openSgEnchant(player) : openEnchantForm(player)));
        if (arg === undefined) return ctx.fail(`Usage: /sgenchant ${what} <level 1-32767> (0 removes it)`);
        if (Number(arg) === 0) return say(removeHeld(player, what));
        return say(enchantHeld(player, what, arg));
    },
);

registerModule({
    id: "sgenchant",
    init() {
        wireActive();
        wireCombat();
        wireDrops();
        wireDurability();
        wireFishing();
        wireTicker();
        wireShots();
    },
    adminMenu: { id: "sgenchant", text: "SG Enchant\n§7any level on held item", icon: "textures/items/book_enchanted", open: openSgEnchant },
    // Admins always see it (the full SG Enchant screen); players once an admin allows everyone (the form).
    playerMenu: {
        text: "SG Enchant\n§7enchant the held item",
        icon: "textures/items/book_enchanted",
        group: "shop",
        visible: (player) => mayEnchant(player),
        open: (player, back) => (isAdmin(player) ? openSgEnchant(player, back) : openEnchantForm(player, back)),
    },
});
