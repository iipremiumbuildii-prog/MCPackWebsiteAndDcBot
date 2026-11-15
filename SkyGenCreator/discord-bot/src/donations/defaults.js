// The donation catalog the bot writes to <DATA_DIR>/donations.json the first time it starts. From then on that
// file is the owner's: the bot reads it on every start, on /setup donations-refresh and when it changes, and
// never overwrites it - except a file that is still exactly an older built-in list (nobody edited it), which is
// replaced by this one (catalog.js upgradeCatalog; PREVIOUS_DEFAULTS holds their fingerprints). An edited file
// is offered the items added since its "defaultsVersion" (/setup donations-refresh add-defaults:True).
//
// What is sold (the owner chose "a little bit of p2w"): the three donator tiers - the 💰・1ST/2ND/3RD LEVEL
// DONATOR roles plus the pack's donator_1/2/3 packages (the Donator I-III chat rank, timed perk passes, ender
// chest slots and the rank's weekly Supporter kits; each tier holds everything of the one below) - and the
// three paid classes (the class_<id> packages: the unlock only, the same power budget as the free classes;
// BP/scripts/classes/data_paid.js). Donator III also comes with one paid class of the buyer's choice, which
// staff hand over as its class_<id> package or a /generate code (the donator_3 package itself stays the same
// for everyone). Never sold: crate keys, loot boxes and other random rewards, in-game money, staff ranks and
// roles (catalog.js refuses them). Only the pack's built-in packages can be sold: a package an admin makes in
// game can hold money and crate keys the bot can't see. The prices are suggestions; while "pricesConfirmed" is
// false every post says "not final". The tiers' perks are BP/scripts/discord/donor_presets_data.js (CONTRACT
// v3) word for word: each pass by the name the game shows (perkshop/rewards.js: "Haste II", "Jump Boost I"),
// its days, the ender chest slots, the kits and the chat rank (test/donations.v3.test.js reads the game file).
//
// Changing the built-in list: add the fingerprint of the current one to PREVIOUS_DEFAULTS, the item
// fingerprints of the changed items to PREVIOUS_ITEMS (a changed _help or header to PREVIOUS_HELP / PREVIOUS_HEADERS),
// raise DEFAULTS_VERSION and list new item ids in ADDED_IN (test/donations.upgrade.test.js and test/donations.v3.test.js
// check them).

export const CATALOG_FILE = "donations.json";

/** The version of the built-in list below, written into the file as "defaultsVersion". */
export const DEFAULTS_VERSION = 3;

/** catalog.js fingerprint() of every older built-in list -> its version. A file still exactly like one is replaced. */
export const PREVIOUS_DEFAULTS = Object.freeze({
  "73d99bfaafdff371b6340f44b7d221cdfb0370202c2246d4228d33335c87ed9d": 1, // 2026-10-04: cosmetic donator tiers + custom chat tag
  "4f104b0e98cc8b38f79cbce3fe163cf05297af4409541db9517dd76c23f786a4": 2, // 2026-10-04: perk-pass donator tiers + the paid classes
});

/**
 * catalog.js itemFingerprint() (the item without its price and enabled) of older built-in items -> their id. In
 * an edited file such an item is brought up to date by add-defaults, keeping its price and enabled.
 */
export const PREVIOUS_ITEMS = Object.freeze({
  "006009a227b4396f5521e20d16fea48dc8060fccd099408fa2899e716b555f1e": "donator-1", // version 1
  "a0e3a360ce6b5e2e825c607dd3ce2f27c81121ed9bf79320cc90c1cc4e173f28": "donator-2", // version 1
  "66c3825589b4013871ede1a5121d803390037db84dc10040fb4f1226dba0bac5": "donator-3", // version 1
  "2e6f8dea30537e6397e06ca993cbe82ff5b21a0247cc3a1e722b98dd662e3d66": "custom-tag", // version 1
  "15f2a1d3a526d5ace1ff8f30b4042b43d1b883f3b91df4a048235a95f748b442": "donator-1", // version 2
  "eb286b3747c4cc08dc321cf03ebcc5e5bfcd7dce2280efe2bba2748f667ee390": "donator-2", // version 2
  "f4a559ac4e3901be1e8cddcbf309515b2b13256e1a7233527668d315795917fb": "donator-3", // version 2
});

/** Fingerprints of older built-in "_help" texts: add-defaults replaces such a text with the current one. */
export const PREVIOUS_HELP = Object.freeze([
  "a7b082bd853c6cae5614e75ad652afdcb25295878b475ead8c983eb9d8cc4579", // version 1
  "1b2293fd15a013f7370b455482d21b1af331bd766f44f1cc79cd34aa5abc07ef", // version 2
]);

/**
 * Fingerprints of older built-in "header" (how-to-buy) texts: add-defaults replaces such a header with the current
 * one (version 1 promised only "the in-game rank" and had no note on passes and kits; version 2 = version 3).
 */
export const PREVIOUS_HEADERS = Object.freeze([
  "98815f3b37718b6f65885aab4adaa0d5b6b6e598b4e85f66136ff680530a55a4", // version 1
]);

/** Built-in items added after version 1 -> the version that added them (offered to an edited file). */
export const ADDED_IN = Object.freeze({ "class-hollowborn": 2, "class-galeborn": 2, "class-starwright": 2 });

/** The paid classes of the pack (BP/scripts/classes/data_paid.js PAID_CLASSES: id -> name). */
export const PAID_CLASSES = Object.freeze({ hollowborn: "Hollowborn", galeborn: "Galeborn", starwright: "Starwright" });

/**
 * The in-game packages an item may name ("package"). The pack makes them and they hold only what the posts
 * list: donator_N = the Donator chat rank, perk passes, ender chest slots and kit access; class_<id> = the unlock.
 */
export const SELLABLE_PACKAGES = Object.freeze(["donator_1", "donator_2", "donator_3", ...Object.keys(PAID_CLASSES).map((id) => `class_${id}`)]);

const SHRINE_STEP = "**Unlock the class, then swear its oath at its shrine:**";
const FREE_WILL = "**Free Will:** use any 2 actives and 1 passive from every class's pool";
const BUDGET = "Its own story quests, a class weapon to earn and a particle trail - the same power budget as the free classes";

export const DEFAULT_CATALOG = Object.freeze({
  _help: [
    "PREMIUM SKYGEN donation items: the bot posts one message per item in the donation items channel (/setup donations-channel).",
    "Edit this file and save it. The bot picks the change up within a minute, or at once with /setup donations-refresh. It edits its own posts and never posts them twice.",
    "PRICES ARE SUGGESTED PLACEHOLDERS - change them to your own. While pricesConfirmed is false every price shows '(not final)'. Set it to true when the prices are yours.",
    "What can be sold: chat tags, Discord roles, the donator perks (perk passes, ender chest slots, weekly kits) and the paid classes. Never: crate keys, loot boxes or other random rewards, in-game money, staff titles (Owner, Admin, Mod, Staff...) or staff, ticket or moderator roles. The bot does not post an item that mentions those.",
    "Item fields: id (a-z, 0-9 and -, buyers quote it in their ticket), name, emoji, price, color (#RRGGBB), about, perks (extra lines), discordRole (the role's exact name, or null), chatRank (the in-game chat tag: name, color 0-9 or a-f, bold, nick) or null, package or null, staffNote (only staff see it), enabled.",
    `package: one of the pack's built-in packages ${SELLABLE_PACKAGES.join(", ")}. Staff deliver it with /give package; it already holds the item's chat rank. Packages made in game can't be sold: they can hold money and crate keys the bot can't see.`,
    "An item with a chatRank but no package: make that chat rank once in game (Admin > Players & Staff > Chat Ranks > + New rank) with the same name, colour, bold and /nick setting; staff deliver it with /give rank.",
    "Donator III includes 1 supporter class of the buyer's choice: staff give donator_3, then the class they pick with /give package package:class_<id> - or a code: /generate prompt:hollowborn class (the buyer types /claimcode in game).",
    "The how-to-buy post lists every item with its price, straight from this file.",
    "defaultsVersion: the built-in list this file started from. /setup donations-refresh says when a newer one has new or changed items; add-defaults:True adds the new ones at the end and updates the built-in items you haven't edited (their price stays yours).",
    "In the header text, {tickets} {report} and {bots} become links to those channels.",
  ],
  defaultsVersion: DEFAULTS_VERSION,
  pricesConfirmed: false,
  header: {
    title: "💎 Support PREMIUM SKYGEN",
    color: "#F5B301",
    intro: "Every purchase helps keep the server online and the updates coming. Thank you! 💜",
    steps: [
      "Link your Minecraft account: **/connect** in {bots}, then `/link CODE` in game.",
      "Open a ticket in {tickets} (or {report}) with the **💲 Purchase / Donation** button and write the item's name or **ref**, e.g. `donator-2`.",
      "Staff tell you how to pay, then give your perks: the Discord role right away, everything in game the next time you're online.",
    ],
    notes: [
      "⏳ Perk passes last the days shown. Buy again and the days are added on top (a pass holds up to 30 days). Ender chest slots are yours to keep (up to 27).",
      "🎁 Supporter kits come with the donator rank: claim each one every 7 days for as long as you hold the rank. A higher tier claims the lower tiers' kits too.",
      "🔞 Under 18? Ask a parent or guardian first.",
    ],
  },
  items: [
    {
      id: "donator-1",
      name: "Donator I",
      emoji: "💰",
      price: "$4.99",
      color: "#55FF55",
      about: "The first tier: a green tag, a week of six perk passes and a free kit every week.",
      discordRole: "💰・1ST LEVEL DONATOR",
      chatRank: { name: "Donator I", color: "a", bold: false, nick: false },
      package: "donator_1",
      perks: [
        "**7-day passes:** **Auto-Sell** (gen blocks you mine by hand are sold straight away), **Auto-Smelt**, **Haste I**, **Speed I**, **Magnet I** (drops fly to you from 4 blocks) and **Night Vision**",
        "**+3 ender chest slots** - yours to keep",
        "The weekly **Supporter** kit: full iron armour, an Efficiency II iron pickaxe, an iron sword, golden apples, XP bottles and food",
        "Our thanks - you help pay for the server and new updates 💜",
      ],
      staffNote: "The package holds everything in game, the Donator I chat rank too.",
      enabled: true,
    },
    {
      id: "donator-2",
      name: "Donator II",
      emoji: "💰",
      price: "$9.99",
      color: "#55FFFF",
      about: "Everything in Donator I and more: two weeks of 11 perk passes, your own nickname and two kits every week.",
      discordRole: "💰・2ND LEVEL DONATOR",
      chatRank: { name: "Donator II", color: "b", bold: false, nick: true },
      package: "donator_2",
      perks: [
        "**14-day passes:** **Auto-Sell**, **Auto-Smelt**, **Haste II**, **Speed I**, **Magnet I**, **Night Vision**, **Jump Boost I**, **Fire Resistance** and **Water Breathing**",
        "...plus **Sell Boost I** (+10% when you sell) and **Unbreakable Tools I** (the tool in your hand never wears out)",
        "**+6 ender chest slots** - yours to keep",
        "The weekly **Supporter II** kit: a diamond chestplate with iron armour, an Efficiency III diamond pickaxe, a diamond sword, golden apples, XP bottles and food",
        "...plus the weekly **Supporter** kit",
      ],
      staffNote: "The package holds everything in game, the Donator II chat rank too.",
      enabled: true,
    },
    {
      id: "donator-3",
      name: "Donator III",
      emoji: "💰",
      price: "$19.99",
      color: "#FFAA00",
      about: "The top tier: a bold gold tag, all 13 perk passes for a month, all three kits every week and a supporter class of your choice.",
      discordRole: "💰・3RD LEVEL DONATOR",
      chatRank: { name: "Donator III", color: "6", bold: true, nick: true },
      package: "donator_3",
      perks: [
        "**30-day passes:** **Auto-Sell**, **Auto-Smelt**, **Haste III**, **Speed II**, **Magnet II** (8 blocks), **Night Vision**, **Jump Boost I**, **Fire Resistance**, **Water Breathing**",
        "...plus **Sell Boost II** (+25%), **Double Drops I** (10% chance on gen blocks you mine), **Unbreakable Tools I** and **Keep Inventory**",
        "**1 supporter class of your choice included:** Hollowborn, Galeborn or Starwright - name it in your ticket",
        "**+9 ender chest slots** - yours to keep",
        "The weekly **Supporter III** kit: a diamond chestplate with iron armour, an Efficiency V diamond pickaxe, a Sharpness V diamond sword, 16 golden apples and 64 XP bottles",
        "...plus the weekly **Supporter II** and **Supporter** kits",
        "Our biggest thanks - you keep PREMIUM SKYGEN going 💜",
      ],
      staffNote: "The package holds everything in game, the Donator III chat rank too. Then give the class they picked: /give package package:class_<id>, or a /generate code.",
      enabled: true,
    },
    {
      id: "custom-tag",
      name: "Custom Chat Tag",
      emoji: "🏷️",
      price: "$7.99",
      color: "#FF55FF",
      about: "A chat tag made just for you.",
      discordRole: null,
      chatRank: null,
      perks: [
        "Your own **[Tag]** in chat and above your head: up to 16 letters, numbers, spaces or _ + ! -",
        "Any of the 16 Minecraft colours, bold or not",
        "Staff check the text first: no staff titles, nothing rude",
        "One tag shows at a time: this one wins over a donator tag",
      ],
      staffNote: "Make a chat rank with their text and colour (Chat Ranks > + New rank, priority 45, /nick off), then /give rank with it (leave any ! out). Never a staff title: those unlock staff commands.",
      enabled: true,
    },
    {
      id: "tag-change",
      name: "Custom Tag Change",
      emoji: "🎨",
      price: "$1.99",
      color: "#FFFF55",
      about: "Already have a custom chat tag? Give it new text or a new colour.",
      discordRole: null,
      chatRank: null,
      perks: ["New text and/or colour for your custom chat tag", "Same rules as a new tag"],
      staffNote: "Edit their custom chat rank in game (Chat Ranks > their rank > Edit): their tag keeps working.",
      enabled: true,
    },
    {
      id: "class-hollowborn",
      name: "Hollowborn Class",
      emoji: "🌫️",
      price: "$4.99",
      color: "#FF55FF",
      about:
        "**Hollowborn, the Returned.** They fell - off a bridge, off a ledge, off the edge of the world on the Night of Sundering - and somewhere in the grey below, they stopped falling and started walking.\n*Step off the edge, Driftborn. It is not as far down as they told you.*",
      discordRole: null,
      chatRank: null,
      package: "class_hollowborn",
      perks: [
        "**Controller:** Greystep (step 8 blocks through the grey and slow enemies), Undertow (drag enemies in and blind them) and no fall damage",
        FREE_WILL,
        BUDGET,
        `${SHRINE_STEP} The Door With No House (or from My Class)`,
      ],
      staffNote: "The package only unlocks the class (tag classes:hollowborn).",
      enabled: true,
    },
    {
      id: "class-galeborn",
      name: "Galeborn Class",
      emoji: "🌪️",
      price: "$4.99",
      color: "#55FFFF",
      about:
        "**Galeborn, the Stormrider.** For a century after the Sundering nobody dared to fly. Then a shepherd girl named Wynne Halloway lost her flock off a cliff in a gale, jumped after them, and did not fall.\n*Jump, Driftborn. The wind has been waiting for you.*",
      discordRole: null,
      chatRank: null,
      package: "class_galeborn",
      perks: [
        "**Skirmisher:** Gust Lance (two spears of wind that fling what they hit), Thunderclap (ride an updraft and throw enemies back) and Speed II when you're hurt",
        FREE_WILL,
        BUDGET,
        `${SHRINE_STEP} The Eye of the Gale (or from My Class)`,
      ],
      staffNote: "The package only unlocks the class (tag classes:galeborn).",
      enabled: true,
    },
    {
      id: "class-starwright",
      name: "Starwright Class",
      emoji: "🌟",
      price: "$4.99",
      color: "#FFFF55",
      about:
        "**Starwright, the Last Lamp.** Mother Idrenne had lit the same four hundred street lamps in Vesper Hold every night for forty years, and saw no reason to stop just because the streets were gone.\n*Pick up the tinderbox, Driftborn. There are still a few dark patches up there.*",
      discordRole: null,
      chatRank: null,
      package: "class_starwright",
      perks: [
        "**Support:** Lamplight (heal yourself and shield allies nearby), Falling Star (5 damage and a blinding glare) and invisibility while sneaking",
        FREE_WILL,
        BUDGET,
        `${SHRINE_STEP} The Lamplighter's Rest (or from My Class)`,
      ],
      staffNote: "The package only unlocks the class (tag classes:starwright).",
      enabled: true,
    },
  ],
});
