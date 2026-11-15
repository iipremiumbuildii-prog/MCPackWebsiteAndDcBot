// anticheat/menu_cmd.js - /ac (admin): no argument opens the Anti-Cheat menu;
//   /ac alerts            your own [AC] alert lines on/off
//   /ac vl <player>       violation level per check (online, or a name from the flag list)
//   /ac reset <player>    every VL of that player back to 0
//   /ac bypass <player>   the ac:bypass tag on/off (online players)
import { command } from "../core/cmd.js";
import { acCfg, alertsOn, setAlertsOn, resetVl } from "./core.js";
import { openFromCommand } from "./menu.js";
import { findTarget, toggleBypass, totalVl, vlLines } from "./menu_players.js";

export const AC_ACTIONS = ["menu", "alerts", "vl", "reset", "bypass"];

command(
    {
        name: "ac",
        description: "Anti-Cheat: menu, alerts, vl/reset/bypass <player>",
        permission: "admin",
        params: [
            { name: "action", type: "enum", values: AC_ACTIONS, optional: true },
            { name: "player", type: "string", optional: true },
        ],
    },
    (ctx, action, name) => {
        const player = ctx.player;
        if (!action || action === "menu") return openFromCommand(player);
        if (action === "alerts") {
            const on = !alertsOn(player);
            setAlertsOn(player, on);
            return ctx.reply(`Anti-Cheat alerts ${on ? "§aON" : "§coff"}§7 for you.${on && !acCfg().alerts ? " §e(Alerts are off for everyone in the Anti-Cheat settings.)" : ""}`);
        }
        if (!name) return ctx.fail(`Usage: /ac ${action} <player>`);
        const target = findTarget(name);
        if (!target) return ctx.fail(`No online player or flag record named "${name}".`);
        if (action === "vl") {
            const lines = vlLines(target.id);
            if (!lines.length) return ctx.reply(`${target.name} has no violation level right now.`);
            return ctx.reply(`${target.name}: total VL §c${Math.round(totalVl(target.id) * 10) / 10}§7\n${lines.join("\n")}`);
        }
        if (action === "reset") {
            resetVl(target.id);
            return ctx.reply(`${target.name}'s violation levels are reset.`);
        }
        if (action === "bypass") {
            const on = toggleBypass(target);
            if (on === undefined) return ctx.fail(`${target.name} is not online - the bypass tag needs them online.`);
            return ctx.reply(`${target.name} ${on ? "§eis no longer checked§7 (ac:bypass tag)" : "§ais checked again"}§7.`);
        }
        return ctx.fail(`Unknown action "${action}".`);
    },
);
