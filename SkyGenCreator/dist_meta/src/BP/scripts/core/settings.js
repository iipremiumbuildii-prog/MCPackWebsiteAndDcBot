import { Store } from "./db.js";

// Every world-level option in one place. Modules read `settings().x`; the admin panel edits the
// same object and calls `saveSettings()`. New keys added here appear in old worlds automatically
// because stored values are merged over these defaults.
export const DEFAULTS = {
    serverName: "§6Premium Skygen",
    currency: "$",
    adminTag: "sgadmin",
    builderTag: "sgbuilder",
    opsAreAdmins: true,
    // Off: double-tap sneak opens the menu (world/menu_gesture.js) and the item is craftable from
    // 1 dirt. Carrying the item turns the gesture off for that player.
    giveMenuItemOnJoin: false,

    // Best-effort guard against the server's idle kick: a player who has stood still this long has
    // their view turned half a degree every so often. The real fix is player-idle-timeout=0.
    antiIdleNudge: true,
    antiIdleAfterSeconds: 180,
    antiIdleEverySeconds: 120,

    // economy
    startingBalance: 100,
    moneyObjective: "sg_money",
    // "write"   = the objective mirrors balances so command blocks and holograms can read them.
    // "two-way" = an outside change to the score is also read back as a deposit/withdrawal. That
    //             is handy with older add-ons, but anything that resets the objective (a map
    //             reset, another add-on, one stray /scoreboard players set @a sg_money 0) then
    //             wipes every balance on the server, so it is opt-in. "off" stops mirroring.
    moneyMirror: "write", // write | two-way | off
    killReward: 25,
    deathLossPercent: 0,
    // Only items a generator produced carry the "From: X Generator" lore line, and only those can
    // be sold. This is what stops buy-low/sell-high loops through the shop.
    sellOnlyGenItems: true,
    // Price of a block in the shop's Blocks browser when no per-block override is set.
    blockDefaultPrice: 10,

    // combat ("night" = only between 13000 and 23000 on the day clock | "always" | "off")
    combatTagSeconds: 15,
    antiClog: "night", // logging out while combat-tagged drops everything you carry
    combatTeleportBlock: "night", // no /spawn, /warp, /plot home or /tpa while combat-tagged

    // gens
    maxGensPerPlayer: 0, // 0 = no limit (gens/registry.js maxGens)
    genDropsToInventory: true, // a full inventory sends the rest into the gen's own storage
    genPlaceRequiresRegionFlag: false,
    genOthersCanMine: false,

    // HUD
    hudEnabled: true,
    hudMode: "title", // title = panel on the right-middle (needs the resource pack) | actionbar
    hudLabelColor: "§6",
    hudValueColor: "§f",
    // Tall and thin: one stat per line (the owner's K / D / KD line counts as one). The panel is as
    // wide as its widest line (hud/font.js), so the separators are 13 dashes (78px, hud/presets.js
    // BOARD_SEPARATOR): under the 79px header, they never set the width. A line starting with {?}
    // hides while empty. Online is the count only ({onlinelist} is still in the Scoreboard Creator).
    // hud/index.js slimBoardOnce moves boards still in the previous default to this one.
    hudLines: [
        "{server}",
        "§7-------------",
        "§6IG: §f{player}",
        "§6Rank: §f{rank}",
        "§6Cash: §f{currency}{money}",
        "§6Played: §f{playtime}",
        "§6K §f{killsshort} §6D §f{deathsshort} §6KD §f{kdshort}",
        "§6Mined: §f{mined}",
        "§6Gens: §f{gens}",
        "{?}§6Quests: §f{quests}", // = hud/index.js QUEST_LINE
        "§6Boss Kills: §f{bosskills}", // = hud/index.js BOSS_KILLS_LINE
        "§7-------------",
        "§6Online: §f{online}",
        // hud/index.js addJoinInfoOnce then adds the owner's "Friend PREMIUMSKYGEN / to join / DC Code"
        // lines once per world, new worlds included.
    ],
    // The vanilla objective sidebar sits in the same spot as the title panel, so it starts off.
    sidebarMode: "off", // off | money | kills | mined | rotate
    sidebarRotateSeconds: 15,
    // Device icon (controller / monitor / phone) before the name in chat and under it in the name
    // tag - core/platform.js. Switched in Admin > Players & Staff > Chat Ranks.
    platformIcons: true,

    // WorldEdit
    weMaxBlocks: 2000000,
    weBlocksPerTick: 8000,
    weHistorySize: 20,
    weSelectionParticles: true,
};

const store = new Store("settings", () => ({}));
let merged;

export function settings() {
    if (!merged) merged = { ...DEFAULTS, ...store.data };
    return merged;
}

export function setSetting(key, value) {
    settings()[key] = value;
    store.data[key] = value;
    store.save();
}

export function resetSettings() {
    store.data = {};
    merged = undefined;
}
