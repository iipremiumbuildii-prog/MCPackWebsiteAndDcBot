/* ===== EDIT YOUR LINKS HERE ===== */
/* Every enchanted book costs the same. Keep this in step with BOOK_PRICE_CENTS in src/catalog.js,
   which is the price Stripe actually charges. */
var BOOK_PRICE = "$0.25";
var CONFIG = {
  gamertag: "PremiumSkygen",
  links: {
    discord: "https://discord.gg/EZVQW59hgE"
  },
  /* SHOP: names, perks and refs live here. The ref must match a key in src/catalog.js on the server, which holds the REAL price. */
  shop: [
    { title: "Donator ranks", items: [
      { name: "Donator I", price: "$4.99", ref: "donator-1", color: "#5bae3a",
        tag: "A permanent rank: green tag, +5% sell multiplier and a free kit every week, plus a week of six perk passes.",
        perks: ["Permanent rank: 1st Level Donator role on Discord", "[Donator I] green chat tag, in chat and above your head", "Sell multiplier +5% (permanent)",
          "+3 ender chest slots (yours to keep)", "Temporary 7-day perk passes: Auto-Sell, Auto-Smelt, Haste I, Speed I, Magnet I, Night Vision",
          "Weekly Supporter kit: iron armour, Efficiency II iron pickaxe, iron sword, golden apples, XP bottles, food"] },
      { name: "Donator II", price: "$9.99", ref: "donator-2", color: "#3bd9d0",
        tag: "Everything in Donator I and more: a +10% sell multiplier, your own nickname and two kits every week, plus two weeks of 11 perk passes.",
        perks: ["Permanent rank: 2nd Level Donator role on Discord", "[Donator II] aqua chat tag", "Sell multiplier +10% (permanent)", "/nick: pick your own nickname in game",
          "+6 ender chest slots (yours to keep)",
          "Temporary 14-day perk passes: Auto-Sell, Auto-Smelt, Haste II, Speed I, Magnet I, Night Vision, Jump Boost I, Fire Resistance, Water Breathing, plus Unbreakable Tools I",
          "Weekly Supporter II kit (diamond chestplate, Efficiency III diamond pickaxe, diamond sword) plus the Supporter kit"] },
      { name: "Donator III", price: "$19.99", ref: "donator-3", color: "#f2b63d",
        tag: "The top tier: a bold gold tag, the highest sell multiplier (+25%), all three kits every week and a supporter class of your choice, plus all 13 perk passes for a month.",
        perks: ["Permanent rank: 3rd Level Donator role on Discord", "[Donator III] bold gold chat tag", "Sell multiplier +25% (permanent)", "/nick: pick your own nickname in game",
          "1 supporter class of your choice included", "+9 ender chest slots (yours to keep)",
          "Temporary 30-day perk passes: Auto-Sell, Auto-Smelt, Haste III, Speed II, Magnet II (8 blocks), Night Vision, Jump Boost I, Fire Resistance, Water Breathing, plus Double Drops I, Unbreakable Tools I and Keep Inventory",
          "Weekly Supporter III kit (Efficiency V diamond pickaxe, Sharpness V diamond sword, 16 golden apples, 64 XP bottles) plus the Supporter II and Supporter kits"] }
    ]},
    { title: "Custom chat tags", items: [
      { name: "Custom Chat Tag", price: "$7.99", ref: "custom-tag", color: "#d96bd0",
        tag: "A chat tag made just for you.",
        perks: ["Your own [Tag] in chat and above your head: up to 16 letters, numbers, spaces or _ + ! -",
          "Any of the 16 Minecraft colours, bold or not",
          "Automatic: a box opens in game after you pay and asks what it should say",
          "No staff titles, nothing rude - it asks again until the tag passes",
          "One tag shows at a time. This one wins over a donator tag."] },
      { name: "Custom Tag Change", price: "$1.99", ref: "tag-change", color: "#b04fa8",
        tag: "Already have a custom chat tag? Give it new text or a new colour.",
        perks: ["New text and/or colour for your custom chat tag",
          "Automatic: the box opens in game and asks for the new text and colour",
          "No staff titles, nothing rude - it asks again until the tag passes"] }
    ]},
    { title: "Classes", note: "Every class has Free Will (use any 2 actives and 1 passive from every class’s pool), its own story quests, a class weapon to earn and a particle trail, at the same power budget as the free classes. Unlock the class, then swear its oath at its shrine.", items: [
      { name: "Hollowborn Class", price: "$4.99", ref: "class-hollowborn", color: "#8a8f98",
        tag: "The Returned. Step off the edge, Driftborn. It is not as far down as they told you.",
        perks: ["Controller: Greystep (step 8 blocks through the grey and slow enemies)", "Undertow (drag enemies in and blind them)", "No fall damage"] },
      { name: "Galeborn Class", price: "$4.99", ref: "class-galeborn", color: "#6fb6ff",
        tag: "The Stormrider. Jump, Driftborn. The wind has been waiting for you.",
        perks: ["Skirmisher: Gust Lance (two spears of wind that fling what they hit)", "Thunderclap (ride an updraft and throw enemies back)", "Speed II when you’re hurt"] },
      { name: "Starwright Class", price: "$4.99", ref: "class-starwright", color: "#ffd84a",
        tag: "The Last Lamp. Pick up the tinderbox, Driftborn. There are still a few dark patches up there.",
        perks: ["Support: Lamplight (heal yourself and shield allies nearby)", "Falling Star (5 damage and a blinding glare)", "Invisibility while sneaking"] },
      { name: "Stormveil Class", price: "$4.99", ref: "class-stormveil", color: "#7f9fff",
        tag: "The Sky-Torn. The storm above the islands has been waiting for a body to wear.",
        perks: ["Striker: Splitbolt (four bolts, and the recoil throws you into the air)", "Thunderclap (heavy area damage and Blindness)", "Heals 8% of the damage it deals"] },
      { name: "Mirrorkin Class", price: "$4.99", ref: "class-mirrorkin", color: "#d98bff",
        tag: "The Unanswered. Which one of you is buying this?",
        perks: ["Controller: Mirrorsplit (blink 9 blocks and mark your target)", "Hushword (Weakness and Blindness, then step out of the conversation)",           "30% chance for your hits to Slow"] },
      { name: "Ashwarden Class", price: "$4.99", ref: "class-ashwarden", color: "#ff9b3d",
        tag: "The Cindermark. Stand in the warm place, Driftborn. Do not let it go out.",
        perks: ["Frontline: Kilnshield (Absorption for you, Resistance for every ally nearby)", "Ashfall (5 damage, Slowness and Blindness in a 5 block ring)", "Fire Resistance II below 4 hearts"] },
      { name: "Brinecaller Class", price: "$4.99", ref: "class-brinecaller", color: "#4fc3b0",
        tag: "The Deep Salt. They drank the salt so the children did not have to. Drink deep, pass it on.",
        perks: ["Support: Saltmend (heal 7 and Regeneration for allies within 7 blocks)", "Brinecage (drag everything in, then slow it for 5s)", "Regeneration I below 4 hearts"] },
      { name: "Thornwake Class", price: "$4.99", ref: "class-thornwake", color: "#5fbf5f",
        tag: "The Rootbound. Ivet's bridge of thorns is still growing. Put down roots.",
        perks: ["Controller: Bramblegrasp (roots, 3 damage and Slowness II in a 5 block ring)", "Verdant Gift (heal 5 and Regeneration for allies)", "25% chance for your hits to Slow"] },
      { name: "Emberdrake Class", price: "$4.99", ref: "class-emberdrake", color: "#ff6b5a",
        tag: "The Dragon's Debt. Hold the coal, Driftborn. Keep breathing.",
        perks: ["Striker: Drakebreath (three gouts of fire, spread wide)", "Wingrise (leap high and land with Strength)", "Heals 10% of the damage it deals"] },
      { name: "Gravemind Class", price: "$4.99", ref: "class-gravemind", color: "#a471e0",
        tag: "The Keeper of Names. Read the name. Say it out loud.",
        perks: ["Summoner: Namesong (Weakness II and a mark on everything nearby)", "Gravecall (7 damage and Blindness in a 5 block ring)", "20% chance for your hits to Slow"] },
      { name: "Sableblade Class", price: "$4.99", ref: "class-sableblade", color: "#9aa0ad",
        tag: "The Quiet Edge. The shop has no door and one knife. Walk quietly.",
        perks: ["Striker: Quietstep (blink 7 blocks and dash on the end of it)", "Cutthroat (8 damage and Blindness in a 3 block ring)", "Invisible while sneaking"] },
      { name: "Skyrend Class", price: "$4.99", ref: "class-skyrend", color: "#ffe14a",
        tag: "The Lightning Hand. Hold the bolt, Driftborn. Aim first.",
        perks: ["Mage: Chainstatic (6 damage and Slowness in a 6 block ring)", "Stormgate (ride the strike and blind what you land on)", "12% more from everything you mine"] },
      { name: "Wardsmith Class", price: "$4.99", ref: "class-wardsmith", color: "#6fd6e8",
        tag: "The Oathkeeper. The wall is warm because it is still keeping its promise.",
        perks: ["Support: Aegis (Resistance II to every ally within 7 blocks, Absorption for you)", "Bulwarkslam (6 damage and a knockback that clears a doorway)", "Resistance I below 4 hearts"] },
      { name: "Nightjar Class", price: "$4.99", ref: "class-nightjar", color: "#b0a4e8",
        tag: "The Owl. The ledger goes back two hundred years. Do not blink first.",
        perks: ["Controller: Nightfall (Night Vision for you, Blindness for 4s in a 6 block ring)", "Talondive (leap and 6 damage where you land)", "Speed I below 5 hearts"] },
      { name: "Bloodoath Class", price: "$4.99", ref: "class-bloodoath", color: "#d9534f",
        tag: "The Chained. Forty years, one link a night. Take the chain.",
        perks: ["Striker: Rite of Iron (Strength II and Resistance I for 8s)", "Chainpull (hook everything within 7 blocks and hit it for 5)", "Heals 15% of the damage it deals"] }
    ]},
    { title: "Keys x1", note: "Single crate keys, from Common up to Secret. Event keys can’t be bought. Keys are delivered to your character the next time you’re online.", items: [
      { name: "Common Crate Key", price: "$0.99", ref: "key-common-1", color: "#9aa0ad",
        tag: "A single Common crate key.",
        perks: ["1 Common crate key", "Delivered to your character in game"] },
      { name: "Uncommon Crate Key", price: "$1.49", ref: "key-uncommon-1", color: "#55ff55",
        tag: "A single Uncommon crate key.",
        perks: ["1 Uncommon crate key", "Delivered to your character in game"] },
      { name: "Rare Crate Key", price: "$2.49", ref: "key-rare-1", color: "#5b8fe0",
        tag: "A single Rare crate key.",
        perks: ["1 Rare crate key", "Delivered to your character in game"] },
      { name: "Super Rare Crate Key", price: "$3.99", ref: "key-super-rare-1", color: "#3bd9d0",
        tag: "A single Super Rare crate key.",
        perks: ["1 Super Rare crate key", "Delivered to your character in game"] },
      { name: "Epic Crate Key", price: "$5.99", ref: "key-epic-1", color: "#b784ff",
        tag: "A single Epic crate key.",
        perks: ["1 Epic crate key", "Delivered to your character in game"] },
      { name: "Legendary Crate Key", price: "$7.99", ref: "key-legendary-1", color: "#ffaa00",
        tag: "A single Legendary crate key.",
        perks: ["1 Legendary crate key", "Delivered to your character in game"] },
      { name: "Mythic Crate Key", price: "$9.99", ref: "key-mythic-1", color: "#ff5555",
        tag: "A single Mythic crate key.",
        perks: ["1 Mythic crate key", "Delivered to your character in game"] },
      { name: "Secret Crate Key", price: "$12.99", ref: "key-secret-1", color: "#ff55ff",
        tag: "A single Secret crate key.",
        perks: ["1 Secret crate key", "Delivered to your character in game"] }
    ]},
    { title: "Keys x5", note: "Bundles of 5 keys at a better price than buying singles. Event keys can’t be bought.", items: [
      { name: "Common Crate Keys x5", price: "$4.59", ref: "key-common-5", color: "#9aa0ad",
        tag: "Save 7% compared with buying singles.",
        perks: ["5 Common crate keys", "Save 7% vs 5 singles ($4.95)", "Delivered to your character in game"] },
      { name: "Uncommon Crate Keys x5", price: "$6.89", ref: "key-uncommon-5", color: "#55ff55",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Uncommon crate keys", "Save 8% vs 5 singles ($7.45)", "Delivered to your character in game"] },
      { name: "Rare Crate Keys x5", price: "$11.49", ref: "key-rare-5", color: "#5b8fe0",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Rare crate keys", "Save 8% vs 5 singles ($12.45)", "Delivered to your character in game"] },
      { name: "Super Rare Crate Keys x5", price: "$18.39", ref: "key-super-rare-5", color: "#3bd9d0",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Super Rare crate keys", "Save 8% vs 5 singles ($19.95)", "Delivered to your character in game"] },
      { name: "Epic Crate Keys x5", price: "$27.59", ref: "key-epic-5", color: "#b784ff",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Epic crate keys", "Save 8% vs 5 singles ($29.95)", "Delivered to your character in game"] },
      { name: "Legendary Crate Keys x5", price: "$36.79", ref: "key-legendary-5", color: "#ffaa00",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Legendary crate keys", "Save 8% vs 5 singles ($39.95)", "Delivered to your character in game"] },
      { name: "Mythic Crate Keys x5", price: "$45.99", ref: "key-mythic-5", color: "#ff5555",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Mythic crate keys", "Save 8% vs 5 singles ($49.95)", "Delivered to your character in game"] },
      { name: "Secret Crate Keys x5", price: "$59.79", ref: "key-secret-5", color: "#ff55ff",
        tag: "Save 8% compared with buying singles.",
        perks: ["5 Secret crate keys", "Save 8% vs 5 singles ($64.95)", "Delivered to your character in game"] }
    ]},
    { title: "Keys x10", note: "Bundles of 10 keys: the best value per key. Event keys can’t be bought.", items: [
      { name: "Common Crate Keys x10", price: "$8.39", ref: "key-common-10", color: "#9aa0ad",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Common crate keys", "Save 15% vs 10 singles ($9.90)", "Delivered to your character in game"] },
      { name: "Uncommon Crate Keys x10", price: "$12.69", ref: "key-uncommon-10", color: "#55ff55",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Uncommon crate keys", "Save 15% vs 10 singles ($14.90)", "Delivered to your character in game"] },
      { name: "Rare Crate Keys x10", price: "$21.19", ref: "key-rare-10", color: "#5b8fe0",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Rare crate keys", "Save 15% vs 10 singles ($24.90)", "Delivered to your character in game"] },
      { name: "Super Rare Crate Keys x10", price: "$33.89", ref: "key-super-rare-10", color: "#3bd9d0",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Super Rare crate keys", "Save 15% vs 10 singles ($39.90)", "Delivered to your character in game"] },
      { name: "Epic Crate Keys x10", price: "$50.89", ref: "key-epic-10", color: "#b784ff",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Epic crate keys", "Save 15% vs 10 singles ($59.90)", "Delivered to your character in game"] },
      { name: "Legendary Crate Keys x10", price: "$67.89", ref: "key-legendary-10", color: "#ffaa00",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Legendary crate keys", "Save 15% vs 10 singles ($79.90)", "Delivered to your character in game"] },
      { name: "Mythic Crate Keys x10", price: "$84.89", ref: "key-mythic-10", color: "#ff5555",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Mythic crate keys", "Save 15% vs 10 singles ($99.90)", "Delivered to your character in game"] },
      { name: "Secret Crate Keys x10", price: "$110.39", ref: "key-secret-10", color: "#ff55ff",
        tag: "Save 15% compared with buying singles.",
        perks: ["10 Secret crate keys", "Save 15% vs 10 singles ($129.90)", "Delivered to your character in game"] }
    ]},
    { title: "In-game money", note: "In-game money is delivered to your character the next time you’re online.", items: [
      { name: "25,000 In-game Money", price: "$2.99", ref: "money-25k", color: "#5bae3a",
        tag: "A little boost to get you going.",
        perks: ["25,000 in-game money", "Delivered to your character in game"] },
      { name: "100,000 In-game Money", price: "$9.99", ref: "money-100k", color: "#5bae3a",
        tag: "Plenty for generator upgrades.",
        perks: ["100,000 in-game money", "Delivered to your character in game"] },
      { name: "500,000 In-game Money", price: "$39.99", ref: "money-500k", color: "#5bae3a",
        tag: "A solid stack of cash.",
        perks: ["500,000 in-game money", "Delivered to your character in game"] },
      { name: "1,000,000 In-game Money", price: "$49.99", ref: "money-1m", color: "#5bae3a",
        tag: "Best value once you're past the small packs.",
        perks: ["1,000,000 in-game money", "Delivered to your character in game"] },
      { name: "5,000,000 In-game Money", price: "$149.99", ref: "money-5m", color: "#5bae3a",
        tag: "For the big builds and the last generator levels.",
        perks: ["5,000,000 in-game money", "Delivered to your character in game"] },
      { name: "10,000,000 In-game Money", price: "$249.99", ref: "money-10m", color: "#5bae3a",
        tag: "The biggest money pack there is.",
        perks: ["10,000,000 in-game money", "Delivered to your character in game"] }
    ]},
    { title: "Extras", items: [
      { name: "Ender Chest Slots +3", price: "$3.99", ref: "enderchest-3", color: "#3bd9d0",
        tag: "More room for your stuff.",
        perks: ["+3 ender chest slots", "Yours to keep (up to 27 in total)"] },
      { name: "Auto-Sell Pass (7 days)", price: "$1.99", ref: "pass-autosell-7", color: "#f2b63d",
        tag: "Sell what you mine without lifting a finger.",
        perks: ["7 days of Auto-Sell", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Haste Pass (7 days)", price: "$1.99", ref: "pass-haste-7", color: "#f2b63d",
        tag: "Mine faster.",
        perks: ["7 days of Haste", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Speed Pass (7 days)", price: "$1.99", ref: "pass-speed-7", color: "#f2b63d",
        tag: "Move across your plot in a blink.",
        perks: ["7 days of Speed II", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Night Vision Pass (7 days)", price: "$1.99", ref: "pass-nightvision-7", color: "#8fd14f",
        tag: "Build in the dark without torches.",
        perks: ["7 days of Night Vision", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Jump Boost Pass (7 days)", price: "$1.49", ref: "pass-jump-7", color: "#8fd14f",
        tag: "Hop up a block without a jump potion.",
        perks: ["7 days of Jump Boost", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Fire Resistance Pass (7 days)", price: "$1.49", ref: "pass-fireres-7", color: "#ff8844",
        tag: "Lava is no longer a problem.",
        perks: ["7 days of Fire Resistance", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Water Breathing Pass (7 days)", price: "$1.49", ref: "pass-waterbreath-7", color: "#3bd9d0",
        tag: "Stay under as long as you like.",
        perks: ["7 days of Water Breathing", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Double Drops Pass (7 days)", price: "$4.99", ref: "pass-doubledrops-7", color: "#b784ff",
        tag: "Twice the drops from every generator.",
        perks: ["7 days of Double Drops", "Buy again and the days add on top (up to 30 days)"] },
      { name: "Sell Boost Pass (7 days)", price: "$4.99", ref: "pass-sellboost-7", color: "#ffaa00",
        tag: "Everything you sell pays more.",
        perks: ["7 days of Sell Boost II (+25%)", "Stacks with rank, prestige and events"] },
      { name: "1,000 XP", price: "$0.49", ref: "xp-1k", color: "#8fd14f",
        tag: "Skip the grind on your first enchants.",
        perks: ["1,000 experience points", "Delivered to your character in game"] },
      { name: "10,000 XP", price: "$2.00", ref: "xp-10k", color: "#8fd14f",
        tag: "Enough for a full anvil session.",
        perks: ["10,000 experience points", "Delivered to your character in game"] },
      { name: "50,000 XP", price: "$8.99", ref: "xp-50k", color: "#8fd14f",
        tag: "Never think about XP again.",
        perks: ["50,000 experience points", "Delivered to your character in game"] },
      { name: "Sharpness V Book", price: BOOK_PRICE, ref: "book-sharpness5", color: "#ff5555",
        tag: "The best melee enchant, ready to apply.",
        perks: ["Enchanted book: Sharpness V", "Works on swords and axes"] },
      { name: "Efficiency V Book", price: BOOK_PRICE, ref: "book-efficiency5", color: "#ff5555",
        tag: "Mine like the world owes you money.",
        perks: ["Enchanted book: Efficiency V", "Works on pickaxes, axes and shovels"] },
      { name: "Protection IV Book", price: BOOK_PRICE, ref: "book-protection4", color: "#5aa0ff",
        tag: "Take far less damage everywhere.",
        perks: ["Enchanted book: Protection IV", "Works on all armour"] },
      { name: "Unbreaking III Book", price: BOOK_PRICE, ref: "book-unbreaking3", color: "#5aa0ff",
        tag: "Gear that lasts three times longer.",
        perks: ["Enchanted book: Unbreaking III", "Works on anything with durability"] },
      { name: "Mending Book", price: BOOK_PRICE, ref: "book-mending", color: "#b784ff",
        tag: "Your gear repairs itself as you play.",
        perks: ["Enchanted book: Mending", "Works on anything with durability"] },
      { name: "Plot Upgrade", price: "$4.99", ref: "plot-upgrade-1", color: "#3bd9d0",
        tag: "Bigger build area, built for you free.",
        perks: ["One plot upgrade at no in-game cost", "Stand at your plot when it is delivered"] },
      { name: "Plot Upgrades x3", price: "$12.99", ref: "plot-upgrade-3", color: "#3bd9d0",
        tag: "Three upgrades for less than buying them one by one.",
        perks: ["Three plot upgrades at no in-game cost", "Each one is built the moment you're at your plot"] },
      { name: "10% Off Pass (1 hour)", price: "$1.99", ref: "discount-1h", color: "#ffaa00",
        tag: "Cheaper generator upgrades while it lasts.",
        perks: ["10% off in-game purchases for 1 hour", "Use it right before a big upgrade"] },
      { name: "10% Off Pass (6 hours)", price: "$7.99", ref: "discount-6h", color: "#ffaa00",
        tag: "A whole evening of cheaper upgrades.",
        perks: ["10% off in-game purchases for 6 hours", "Buy again and the time adds on top"] },
      { name: "25% Off Pass (24 hours)", price: "$24.99", ref: "discount-24h", color: "#ff5555",
        tag: "The big one - a quarter off for a day.",
        perks: ["25% off in-game purchases for 24 hours", "Buy again and the time adds on top"] }
    ]}
  ]
};


/* ===== everything below is page logic; you normally don't need to edit it ===== */
(function () {
  "use strict";
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

  /* ---- shop: one sub-tab per category (Ranks, Chat tags, Classes) ---- */
  var groupsEl = document.getElementById("shopGroups");
  var shopTabs = document.getElementById("shopTabs");
  var groupEls = [];
  var buyState = {}; // ref -> { btn, card }, so one-time items can be greyed out once bought
  function selectGroup(idx) {
    groupEls.forEach(function (g, i) { g.hidden = i !== idx; });
    [].forEach.call(shopTabs.children, function (b, i) { b.setAttribute("aria-selected", i === idx ? "true" : "false"); });
  }
  CONFIG.shop.forEach(function (g, gi) {
    var tab = el("button", "", g.title);
    tab.type = "button"; tab.setAttribute("role", "tab");
    tab.addEventListener("click", function () { selectGroup(gi); });
    shopTabs.appendChild(tab);

    var box = el("div", "group"); box.hidden = true;
    if (g.note) box.appendChild(el("p", "", g.note));
    var grid = el("div", "items");
    g.items.forEach(function (it) {
      var card = el("div", "item"); card.style.setProperty("--c", it.color);
      card.appendChild(el("h3", "", it.name));
      var pr = el("div", "price", it.price); pr.setAttribute("data-price-ref", it.ref); card.appendChild(pr);
      var r = el("div", "ref", "Ticket ref: "); r.appendChild(el("b", "", it.ref)); card.appendChild(r);
      card.appendChild(el("p", "tagline", it.tag));
      var ul = el("ul"); it.perks.forEach(function (t) { ul.appendChild(el("li", "", t)); }); card.appendChild(ul);
      var a = el("button", "btn shop", "Buy now"); a.type = "button"; a.setAttribute("data-buy", it.ref);
      buyState[it.ref] = { btn: a, card: card };
      card.appendChild(a); grid.appendChild(card);
    });
    box.appendChild(grid); groupsEl.appendChild(box); groupEls.push(box);
  });
  selectGroup(0);

  /* ---- one-time things (ranks, classes, custom tag): greyed out once the player owns them ---- */
  function markOwned(refs) {
    (refs || []).forEach(function (ref) {
      var st = buyState[ref]; if (!st) return;
      st.btn.disabled = true; st.btn.textContent = "Already owned";
      st.card.appendChild(el("span", "badge done", "You already own this"));
    });
  }
  function loadOwned() {
    if (!window.SG || !window.SG.me || window.SG.me.stage !== "shop") return;
    fetch("/api/owned", { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.owned) markOwned(d.owned); })
      .catch(function () { /* the server still refuses a second purchase */ });
  }
  document.addEventListener("sg:me", loadOwned);

  /* ---- links + copy button ---- */
  document.getElementById("ipText").textContent = CONFIG.gamertag;
  [].forEach.call(document.querySelectorAll("[data-link]"), function (a) {
    a.href = CONFIG.links[a.getAttribute("data-link")] || "#";
  });
  var btn = document.getElementById("copyBtn");
  var copyLabel = btn.querySelector(".cb-t") || btn, copyTimer;
  // Clear visual feedback: emerald button + checkmark for 2 seconds (see #copyBtn.copied in theme.css)
  function copyDone(ok) {
    btn.classList.toggle("copied", ok); btn.classList.toggle("failed", !ok);
    copyLabel.textContent = ok ? "Copied!" : "Copy failed";
    clearTimeout(copyTimer);
    copyTimer = setTimeout(function () {
      btn.classList.remove("copied", "failed"); copyLabel.textContent = "Copy name";
    }, 2000);
  }
  function copyLegacy() {
    var t = document.createElement("textarea"), ok = false; t.value = CONFIG.gamertag;
    t.setAttribute("readonly", ""); t.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(t); t.select();
    try { ok = document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(t); copyDone(ok);
  }
  btn.addEventListener("click", function () {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(CONFIG.gamertag).then(function () { copyDone(true); }, copyLegacy);
    } else copyLegacy();
  });

  /* ---- tabs: the URL hash picks the visible pane (#store, #rules, ...) ---- */
  var TABS = ["home", "about", "store", "compare", "join", "rules", "faq", "orders", "discord", "testers"];
  var ALIAS = { top: "home", shop: "store" };   // old links keep working
  var TITLES = { home: "Home", about: "About", store: "Store", compare: "Compare ranks", join: "How to join", rules: "Rules", faq: "FAQ", orders: "My orders", discord: "Support" };
  var panes = [].slice.call(document.querySelectorAll(".pane"));
  var navs = [].slice.call(document.querySelectorAll(".side a"));
  var shown = null;

  function currentTab() {
    var h = location.hash.replace("#", "").toLowerCase();
    h = ALIAS[h] || h;
    return TABS.indexOf(h) > -1 ? h : "home";
  }
  function showTab() {
    var t = currentTab();
    panes.forEach(function (p) { p.hidden = p.getAttribute("data-tab") !== t; });
    navs.forEach(function (a) {
      var on = a.getAttribute("data-tab") === t;
      a.classList.toggle("active", on);
      if (on) { a.setAttribute("aria-current", "page"); a.scrollIntoView && a.scrollIntoView({ block: "nearest", inline: "center" }); }
      else a.removeAttribute("aria-current");
    });
    document.title = (t === "home" ? "Premium Skygen" : TITLES[t] + " | Premium Skygen") + " | Minecraft Bedrock Skygen Server";
    if (shown !== null && shown !== t) { window.scrollTo(0, 0); var wn = document.getElementById("window"); if (wn) wn.scrollTop = 0; }
    shown = t;
    if (t === "orders") loadOrders();
  }

  /* ---- My orders: reads /api/orders/mine (needs the popup steps to be done first) ---- */
  var LABELS = {
    pending: "Waiting for payment", paid: "Paid", manual: "Paid, staff will finish it",
    delivering: "Delivering - arrives in game (or your next join)", delivered: "Delivered", failed: "Failed", expired: "Expired"
  };
  var FINAL = { delivered: 1, manual: 1, failed: 1, expired: 1 };
  var ordersBox = document.getElementById("ordersBox");
  var ordersTimer = null, ordersTries = 0;

  function emptyMsg(text, withButton) {
    var d = el("div", "empty"); d.appendChild(el("p", "", text));
    if (withButton) {
      var b = el("button", "btn shop", "Enter your details"); b.type = "button";
      b.addEventListener("click", function () { if (window.SG) window.SG.enter(); });
      d.appendChild(b);
    }
    ordersBox.replaceChildren(d);
  }
  function loadOrders() {
    clearTimeout(ordersTimer);
    if (!window.SG || !window.SG.me || window.SG.me.stage !== "shop") {
      emptyMsg("Enter your Discord username to see your orders.", true); return;
    }
    fetch("/api/orders/mine", { credentials: "same-origin" })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || ("Request failed (" + r.status + ")")); return d; }); })
      .then(function (rows) {
        if (!rows.length) { emptyMsg("No orders yet. Pick something from the Store."); return; }
        var list = document.createDocumentFragment(), pending = false;
        rows.forEach(function (o) {
          var row = el("div", "order");
          row.appendChild(el("b", "", o.packageName));
          var cls = "badge" + (o.status === "delivered" ? " done" : (o.status === "failed" || o.status === "expired") ? " bad" : "");
          row.appendChild(el("span", cls, LABELS[o.status] || o.status));
          list.appendChild(row);
          if (!FINAL[o.status]) pending = true;
        });
        ordersBox.replaceChildren(list);
        if (pending && currentTab() === "orders" && ++ordersTries < 40) ordersTimer = setTimeout(loadOrders, 4000);
      })
      .catch(function (err) { emptyMsg("Could not load your orders: " + err.message); });
  }
  document.addEventListener("sg:me", function () { if (currentTab() === "orders") { ordersTries = 0; loadOrders(); } });

  // After Stripe sends the buyer back, land on the orders tab.
  if (new URLSearchParams(location.search).get("checkout") === "success") location.hash = "orders";

  window.addEventListener("hashchange", showTab);
  showTab();
})();
