// The placeholder catalogue behind the Scoreboard Creator. Data only: how each value is worked out
// lives in values.js, and the renderer in render.js only ever evaluates the keys a board uses.
//
// Every entry is a real {placeholder}:
//   key    - the name inside the braces
//   cat    - the Add Stat category it is listed under
//   label  - the default label Add Stat puts in front of it ("Kills: ...")
//   desc   - one line shown in the creator and in the placeholder list
//   value  - what Add Stat inserts (defaults to "{key}"); may combine placeholders
//   mod    - the module whose hud() supplies it (read through that module's own hud values)
//   fixed  - the same for everybody all the time ({server}, {currency}); it never counts as the
//            line "having a value", so "{currency}{bounty}" still hides when the bounty is 0
//   pick   - false keeps a building block ({x}, {currency}) out of the Add Stat lists
//   parts  - [label, key] pairs Add Stat puts on one line as "K {killsshort} D {deathsshort} ...",
//            each part in the line's label and value colours, with no "Label: " in front

export const CATEGORIES = [
    { id: "player", name: "Player", icon: "textures/ui/permissions_op_crown" },
    { id: "money", name: "Money", icon: "textures/items/emerald" },
    { id: "combat", name: "Combat & PvP", icon: "textures/items/iron_sword" },
    { id: "gens", name: "Gens & Plots", icon: "textures/ui/icon_recipe_nature" },
    { id: "social", name: "Social", icon: "textures/items/paper" },
    { id: "world", name: "World & Time", icon: "textures/ui/world_glyph_color" },
];

export const ENTRIES = [
    // ------------------------------------------------------------------------------------ player
    { key: "player", cat: "player", label: "IG", desc: "Your in-game name" },
    { key: "rank", cat: "player", label: "Rank", desc: "Your rank", mod: "eco" },
    { key: "rankprefix", cat: "player", label: "Rank", desc: "Your rank as its coloured tag, e.g. [Miner]" },
    { key: "nextrank", cat: "player", label: "Next Rank", desc: "The next rank up (none at the top)" },
    { key: "nextrankcost", cat: "player", label: "Rank Up", value: "{currency}{nextrankcost}", desc: "What the next rank costs" },
    { key: "prestige", cat: "player", label: "Prestige", desc: "Your prestige level (0 before your first)", mod: "server" },
    { key: "chatrank", cat: "player", label: "Chat Rank", desc: "Your top chat rank as its coloured tag, e.g. [Media] (none without one)", mod: "social" },
    { key: "health", cat: "player", label: "Health", value: "{health}/{maxhealth}", desc: "Health / max health (20 = ten hearts)" },
    { key: "maxhealth", cat: "player", label: "Max Health", desc: "Max health", pick: false },
    { key: "level", cat: "player", label: "Level", desc: "XP level" },
    { key: "gamemode", cat: "player", label: "Mode", desc: "Game mode (Survival, Creative, ...)" },
    { key: "dimension", cat: "player", label: "World", desc: "Overworld, Nether or The End" },
    { key: "facing", cat: "player", label: "Facing", desc: "Compass direction you look (N, NE, E ...)" },
    { key: "xyz", cat: "player", label: "XYZ", desc: "Your coordinates, x y z" },
    { key: "x", cat: "player", label: "X", desc: "Your x coordinate", pick: false },
    { key: "y", cat: "player", label: "Y", desc: "Your y coordinate", pick: false },
    { key: "z", cat: "player", label: "Z", desc: "Your z coordinate", pick: false },
    { key: "zone", cat: "player", label: "Zone", desc: "Protected zone you stand in (none outside)" },
    { key: "playtime", cat: "player", label: "Played", desc: "Total time played" },
    { key: "joins", cat: "player", label: "Joins", desc: "How many times you have joined" },
    { key: "quests", cat: "player", label: "Quests", desc: "Today's daily + this week's weekly quests done, e.g. 3/5 (none while quests are off)", mod: "quests" },

    // ------------------------------------------------------------------------------------- money
    { key: "money", cat: "money", label: "Cash", value: "{currency}{money}", desc: "Wallet balance", mod: "eco" },
    { key: "bank", cat: "money", label: "Bank", value: "{currency}{bank}", desc: "Bank balance", mod: "social" },
    { key: "networth", cat: "money", label: "Total", value: "{currency}{networth}", desc: "Cash + bank together" },
    { key: "earned", cat: "money", label: "Earned", value: "{currency}{earned}", desc: "Money earned all time" },
    { key: "sold", cat: "money", label: "Sold", desc: "Items sold all time" },
    { key: "multiplier", cat: "money", label: "Sell Boost", value: "x{multiplier}", desc: "Sell multiplier (rank x booster)", mod: "eco" },
    { key: "booster", cat: "money", label: "Booster", desc: "Active booster, e.g. 2.00x (15m), or none", mod: "eco" },
    { key: "boostertime", cat: "money", label: "Boost Left", desc: "Time left on your sell booster" },
    { key: "daily", cat: "money", label: "Daily", desc: "Daily reward: Ready, or the time left" },
    { key: "dailystreak", cat: "money", label: "Streak", desc: "Daily reward streak in days" },
    { key: "currency", cat: "money", label: "Currency", desc: "The currency sign, e.g. $", fixed: true, pick: false },
    { key: "interest", cat: "money", label: "Interest", value: "{currency}{interest}", desc: "Your next bank interest payout (0 below the minimum)", mod: "social" },
    { key: "interesttime", cat: "money", label: "Interest In", desc: "Time until your next bank interest payout", mod: "social" },
    { key: "afktime", cat: "money", label: "AFK Reward", desc: "Time to your next AFK reward while in an AFK zone, e.g. 3:12 (none outside)", mod: "koth" },
    { key: "afkfor", cat: "money", label: "AFK Time", desc: "How long you have been in an AFK zone, e.g. 12:40 (none outside)", mod: "koth" },

    // ------------------------------------------------------------------------------------ combat
    { key: "kills", cat: "combat", label: "Kills", desc: "Player kills" },
    { key: "deaths", cat: "combat", label: "Deaths", desc: "Deaths" },
    { key: "kdr", cat: "combat", label: "KD", desc: "Kills per death" },
    {
        key: "kdshort",
        cat: "combat",
        label: "K / D / KD",
        parts: [
            ["K", "killsshort"],
            ["D", "deathsshort"],
            ["KD", "kdshort"],
        ],
        desc: "Kills, deaths and KD on one short line, e.g. K 12 D 4 KD 3.00 - big numbers shorten (12.3K) so the line stays short",
    },
    { key: "killsshort", cat: "combat", label: "K", desc: "Kills, shortened from 10,000 (12.3K) - part of the K / D / KD line", pick: false },
    { key: "deathsshort", cat: "combat", label: "D", desc: "Deaths, shortened the same way - part of the K / D / KD line", pick: false },
    { key: "streak", cat: "combat", label: "Streak", desc: "Current kill streak" },
    { key: "beststreak", cat: "combat", label: "Best", desc: "Best kill streak" },
    { key: "bosskills", cat: "combat", label: "Bosses", desc: "Boss fights won with at least 3% of the damage (the ones that paid you)" },
    { key: "combat", cat: "combat", label: "Combat", desc: "Combat timer, e.g. 12s (no when not tagged)", mod: "world" },
    { key: "bounty", cat: "combat", label: "Bounty", value: "{currency}{bounty}", desc: "Bounty on your head (0 if none)", mod: "pvp" },
    { key: "duels", cat: "combat", label: "Duels", desc: "Duel record, e.g. 3W 1L" },
    { key: "duelwins", cat: "combat", label: "Duel Wins", desc: "Duels won" },
    { key: "duellosses", cat: "combat", label: "Duel Losses", desc: "Duels lost" },
    { key: "koth", cat: "combat", label: "King", desc: "Who holds the (first) hill right now (none if nobody)", mod: "koth" },
    { key: "kothtime", cat: "combat", label: "Hill Pays In", desc: "Time to the hill's next payout, e.g. 0:42 (none if nobody holds it)", mod: "koth" },

    // -------------------------------------------------------------------------------------- gens
    { key: "gens", cat: "gens", label: "Gens", desc: "Gens you own", mod: "gens" },
    { key: "maxgens", cat: "gens", label: "Gen Limit", desc: "Gen limit per player", mod: "gens" },
    { key: "plot", cat: "gens", label: "Plot", desc: "Your plot (#id, saved or none)", mod: "plots" },
    { key: "mined", cat: "gens", label: "Mined", desc: "Blocks mined all time" },

    // ------------------------------------------------------------------------------------ social
    { key: "team", cat: "social", label: "Team", desc: "Your team name (none if solo)", mod: "social" },
    { key: "teamtag", cat: "social", label: "Tag", desc: "Your team tag (none if solo)" },
    { key: "teamonline", cat: "social", label: "Mates On", desc: "Teammates online right now (not you)" },
    { key: "referrals", cat: "social", label: "Referrals", desc: "New members you brought in (approved by staff)", mod: "social" },

    // ------------------------------------------------------------------------------------- world
    { key: "online", cat: "world", label: "Online", desc: "Players online (vanished staff not counted)" },
    { key: "event", cat: "world", label: "Event", desc: "Server events running now, e.g. 2x Sell (none if nothing runs)", mod: "server" },
    { key: "eventtime", cat: "world", label: "Event Ends", desc: "Time left on the event that ends first (none if nothing runs)", mod: "server" },
    { key: "clock", cat: "world", label: "Time", desc: "In-game time of day, e.g. 18:30" },
    { key: "day", cat: "world", label: "Day", desc: "In-game day number" },
    { key: "date", cat: "world", label: "Date", desc: "Real date on the server clock (YYYY-MM-DD)" },
    { key: "time", cat: "world", label: "Server Time", desc: "Real time on the server clock (HH:MM)" },
    { key: "richest", cat: "world", label: "Richest", desc: "Richest player (checked every 20s)" },
    { key: "richestmoney", cat: "world", label: "Top Cash", value: "{currency}{richestmoney}", desc: "The richest player's cash" },
    { key: "onlinelist", cat: "world", label: "Players", value: "{online}{onlinelist}", desc: "How many are online, with their names listed under it (up to 8)" },
    { key: "server", cat: "world", label: "Server", desc: "Header text from Header & Colours", fixed: true, pick: false },
];

export const BY_KEY = new Map(ENTRIES.map((e) => [e.key, e]));

// {score:<objective>} - a player's score on any scoreboard objective (command blocks, other add-ons).
export const SCORE_KEY = "score";

export function entryValue(entry) {
    if (entry.parts) return entry.parts.map(([label, key]) => `${label} {${key}}`).join(" ");
    return entry.value ?? `{${entry.key}}`;
}

// What Add Stat offers in one category, in catalogue order.
export function statsIn(catId) {
    return ENTRIES.filter((e) => e.cat === catId && e.pick !== false);
}

export function categoryName(catId) {
    return CATEGORIES.find((c) => c.id === catId)?.name ?? catId;
}

// "§7{kills} §8- Player kills" rows for the in-game placeholder list. A line made of parts is shown
// the way it is typed: "K {killsshort} D {deathsshort} KD {kdshort}".
export function helpText(catId) {
    return ENTRIES.filter((e) => e.cat === catId)
        .map((e) => `§f${e.parts ? entryValue(e) : `{${e.key}}`} §8- §7${e.desc}`)
        .join("\n");
}
