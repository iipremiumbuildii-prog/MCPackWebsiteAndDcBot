// bosses/admin.js - Admin > Classes & PvP > Bosses: each boss's class drops on/off, its dust pool and
// its classless money pool (config.js), and Boss Gates (gates_admin.js). menus_admin.js places the entry
// by its id "bosses".
import { requireAdmin } from "../core/perm.js";
import { confirm, menu, modal, ok } from "../core/ui.js";
import { fmtMoney } from "../core/money.js";
import { allBossConfigs, bossConfig, resetBossConfig, setBossConfig } from "./config.js";
import { FORGE_COSTS } from "../classes/forge_data.js";
import { dustFor, MIN_MONEY, MIN_SHARE, moneyFor, MONEY_MAX, POOL_MAX, POOL_MIN } from "./data.js";
import { GATE_ICON, openGatesAdmin } from "./gates_admin.js";

export const BOSS_ICON = "textures/items/nether_star";

export function openBossesAdmin(player, back) {
    const again = () => openBossesAdmin(player, back);
    return menu(player, {
        title: "Bosses",
        body:
            "§7Bosses drop no loot of their own. When one dies, every player who damaged it gets drops for §fTHEIR OWN class§7, " +
            `shared by damage: the class's Upgrade Dust (a share of the pool below) plus class beginner items. Under ${Math.round(MIN_SHARE * 100)}% ` +
            "of the damage gets nothing. Classless players get a little money and a hint to pick a class. Every class gets the same dust " +
            "and the same number of item rolls; paid classes' items are never stronger than free ones.",
        buttons: [
            ...allBossConfigs().map(({ boss, cfg }) => ({
                text: `${boss.name}\n${cfg.on ? `§7${cfg.pool} dust a fight` : "§cdrops off"}`,
                icon: boss.icon ?? BOSS_ICON,
                run: () => (requireAdmin(player) ? editBoss(player, boss, again) : undefined),
            })),
            {
                text: "Boss Gates\n§7place, costs, remove",
                icon: GATE_ICON,
                run: () => (requireAdmin(player) ? openGatesAdmin(player, again) : undefined),
            },
            {
                text: "Defaults\n§7every boss as shipped",
                icon: "textures/ui/refresh_light",
                run: async () => {
                    if (!requireAdmin(player)) return undefined;
                    if (await confirm(player, "Bosses", "Put every boss's drops, dust pool and money pool back to the defaults?", "Reset")) {
                        if (!requireAdmin(player)) return undefined;
                        resetBossConfig();
                        ok(player, "Every boss is back to its default drops.");
                    }
                    return again();
                },
            },
        ],
        back,
    });
}

async function editBoss(player, boss, back) {
    const cfg = bossConfig(boss.id);
    const res = await modal(player, {
        title: boss.name,
        fields: [
            { key: "on", type: "toggle", label: "Class drops on\n§7Off: this boss pays nothing at all.", value: cfg.on },
            {
                key: "pool",
                type: "text",
                label:
                    `Dust pool for one fight (${POOL_MIN}-${POOL_MAX})\n§7Split by damage. Now: solo kill §f${dustFor(cfg.pool, 1)}§7, ` +
                    `each of 4 equal players §f${dustFor(cfg.pool, 0.25)}§7. Forge levels cost ${FORGE_COSTS.join("/")}.`,
                placeholder: String(boss.pool),
                value: String(cfg.pool),
            },
            {
                key: "money",
                type: "text",
                label:
                    `Money pool for classless players (0-${MONEY_MAX})\n§7Split by damage. Solo §f${fmtMoney(moneyFor(cfg.money, 1))}§7, ` +
                    `4 equal §f${fmtMoney(moneyFor(cfg.money, 0.25))}§7 each. ` +
                    `Min §f${fmtMoney(MIN_MONEY)}§7 per player, so payouts can top the pool.`,
                placeholder: String(boss.money),
                value: String(cfg.money),
            },
        ],
        submit: "Save",
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const pool = res.pool === "" ? undefined : Number(res.pool);
    const money = res.money === "" ? undefined : Number(res.money);
    const next = setBossConfig(boss.id, {
        on: res.on,
        pool: Number.isFinite(pool) ? pool : undefined,
        money: Number.isFinite(money) ? money : undefined,
    });
    ok(player, `${boss.name}: drops ${next.on ? "on" : "off"}, ${next.pool} dust a fight, ${fmtMoney(next.money)} for classless players.`);
    return back();
}
