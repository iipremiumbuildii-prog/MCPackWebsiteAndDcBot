// The four FREE classes (one per playstyle). Pure data - see data.js for the shared world and the
// reward ladder every class uses, and CLASSES_CONTRACT.md for the shape of every field.
export const FREE_CLASSES = [
    {
        id: "ironroot",
        name: "Ironroot",
        title: "the Unmoved",
        color: "§6",
        paid: false,
        role: "Tank",
        lore: [
            "When the Everforge broke and the ground of Caelmoor let go, most people ran. The Ironroots did not. They were the gate-guard of Vesper Hold, sworn to stand where they were told, and on the Night of Sundering they were told to hold the Stonegate while the city fled. They held it. When the rock split beneath them, their captain, Brannoch Deepheld, drove his gauntlets into the stone and would not open his hands.",
            "The island he held together is still in the sky, and so, they say, are his hands. The Ironroots who lived swore a new oath on that rock: not to a king, and not to a Gilded Throne that had sold the ground out from under them, but to whoever stands behind them. An Ironroot never asks whose island it is. They ask who is on it.",
            "Ironroots are slow to anger and slower to fall. They carry the weight so others can run and take the hit so others can strike, and they measure a good day by how many people went home. Swear the oath, Driftborn, and the ground will remember your name.",
        ],
        shrine: {
            name: "The Held Ground",
            vibe: "A cracked slab of deepslate bound in rusted iron chains, floating a little apart from everything else. Two great stone gauntlets are sunk wrist-deep into the rock, and a slow hum like a heartbeat comes up through your boots.",
            hint: "Two hands hold an island that should have fallen nine hundred years ago. Find the stone that never let go, and set your own hands beside them.",
        },
        stats: [
            { effect: "health_boost", amplifier: 1 },
            { effect: "resistance", amplifier: 0 },
        ],
        abilities: [
            {
                id: "ironroot_holdfast", name: "Holdfast", kind: "active", cooldown: 35,
                desc: "Plant your feet like Brannoch at the gate: Resistance II for 8s, 3 hearts back, and Resistance I for allies within 6 blocks.",
                steps: [
                    { type: "effect_self", effect: "resistance", seconds: 8, amplifier: 1 },
                    { type: "heal", amount: 6 },
                    { type: "effect_area", effect: "resistance", seconds: 8, amplifier: 0, radius: 6, target: "allies" },
                ],
                fx: { particle: "minecraft:totem_particle", sound: "armor.equip_iron" },
            },
            {
                id: "ironroot_rootgrasp", name: "Rootgrasp", kind: "active", cooldown: 25,
                desc: "Stone roots drag enemies within 6 blocks to your feet, bruise them for 4 damage and hold them in Slowness II for 5s.",
                steps: [
                    { type: "pull", radius: 6, power: 1 },
                    { type: "aoe_damage", radius: 3, damage: 4, knockback: 0 },
                    { type: "effect_area", effect: "slowness", seconds: 5, amplifier: 1, radius: 4, target: "enemies" },
                ],
                fx: { particle: "minecraft:knockback_roar_particle", sound: "mob.irongolem.throw" },
            },
            {
                id: "ironroot_deeproots", name: "Deep Roots", kind: "passive",
                desc: "Below 4 hearts the ground holds you up: Resistance II until you recover.",
                passive: { type: "low_hp_effect", below: 8, effect: "resistance", amplifier: 1 },
            },
        ],
        // The Crusader Set's warhammer: a ported 3D item (BP/items), not made by gen_class_weapons.mjs.
        // `base` is only the vanilla weapon it is budgeted against.
        weapon: {
            id: "sg:crusader_warhammer", name: "§6Brannoch's Warhammer", base: "minecraft:mace",
            lore: ["§7Forged from the Stonegate's last hinge.", "§7It rang once for every soul that went home."],
        },
        // The Crusader Set, handed out along the ladder (classes/gear.js, CLASSES_CONTRACT.md "gear").
        gear: [
            { at: "act1", items: ["sg:crusader_helm", "sg:crusader_boots"] },
            { at: "act2", items: ["sg:crusader_warhammer", "sg:crusader_chestplate", "sg:crusader_leggings"] },
            { at: "level:10", items: ["sg:crusader_sword"] },
            { at: "level:20", items: ["sg:crusader_battleaxe"] },
            { at: "level:25", items: ["sg:crusader_spear"] },
            { at: "level:30", items: ["sg:crusader_mace"] },
        ],
        acts: [
            { name: "Act I - The Gate Oath", story: "Brannoch's echo does not care who you were before the Updraft carried you up. It asks one thing: will you stand? Prove it on your own island first. The ground you hold is the ground you keep.", quests: [
                { id: "ironroot_1_1", name: "Feet on Stone", story: "An Ironroot's oath begins with ground to stand on. Break the stone your seedstones grow until your arms remember the weight of rock, and your island remembers you.", objective: { type: "mine", target: "gen", count: 300 }, reward: { money: 500, xp: 800 } },
                { id: "ironroot_1_2", name: "The Unrested", story: "Some of Vesper Hold's people fell into the Hollow and came back wrong. They shamble across the islands at night, still looking for the Stonegate. Put them to rest, gently if you can.", objective: { type: "kill", target: "minecraft:zombie", count: 20 }, reward: { money: 800, xp: 1200 } },
                { id: "ironroot_1_3", name: "Learn the Stance", story: "Brannoch taught his recruits one thing for a whole year: how to stand. Use your class arts until the stance comes without thinking.", objective: { type: "ability", count: 15 }, reward: { money: 1200, xp: 1600 } },
                { id: "ironroot_1_4", name: "Hands in the Stone", story: "Return to the Held Ground and lay your hands beside Brannoch's. The rock is warm. Somewhere deep inside it, something that has been holding on for nine hundred years grips back.", objective: { type: "visit_shrine", target: "ironroot" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - The Stonegate", story: "The Stonegate fell with Vesper Hold, but its pieces drifted, and Brannoch's echo remembers every one. Gather what is left of it and you will learn why the Throne wanted the gate held that night. It was not to save the city.", quests: [
                { id: "ironroot_2_1", name: "Hinge and Chain", story: "The gate's iron was melted down long ago to cage seedstones for the Throne's heirs. Buy it back the only way the sky still understands: with coin you earned yourself.", objective: { type: "earn", count: 25000 }, reward: { money: 4000, xp: 2500 } },
                { id: "ironroot_2_2", name: "Hollow-Walkers", story: "Tall shapes step up out of the Hollow at night and carry off stones that are not theirs. The old Ironroots called them Hollow-walkers. Some of those stones were the Stonegate.", objective: { type: "kill", target: "minecraft:enderman", count: 15 }, reward: { money: 6000, xp: 3000 } },
                { id: "ironroot_2_3", name: "What the Gate Kept", story: "The truth is heavier than the gate: it was never built to keep enemies out. It kept the Forge's workers in. On the last night Brannoch held it open instead of shut. Carry that a while; break stone until you understand it.", objective: { type: "mine", target: "gen", count: 2000 }, reward: { money: 8000, xp: 3500 } },
                { id: "ironroot_2_4", name: "Those Who Went Home", story: "An Ironroot is measured by who went home. Stand watch over the islands while the others work and sleep, and let nothing through.", objective: { type: "kill", target: "hostile", count: 75 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - The Last Wall", story: "The Hollow is rising. The lowest islands are going grey and quiet one by one, and Brannoch's island is sinking with them: after nine hundred years, his hands are tired. Someone has to take his place before they open.", quests: [
                { id: "ironroot_3_1", name: "Deep Foundations", story: "Build the kind of island that does not need holding: seedstones set deep and in good rows, the way the Ironroots built the first shelters after the Sundering.", objective: { type: "place_gen", count: 25 }, reward: { money: 18000, xp: 4000 } },
                { id: "ironroot_3_2", name: "The Grey Tide", story: "Every night more things climb up out of the greying islands, and every night there are fewer walls. Be the wall.", objective: { type: "kill", target: "hostile", count: 200 }, reward: { money: 25000, xp: 4500 } },
                { id: "ironroot_3_3", name: "Nine Hours", story: "Brannoch held the Stonegate for nine hours. Hold the sky for nine more, across as many days as it takes, and do not step back once.", objective: { type: "playtime", count: 540 }, reward: { money: 35000, xp: 5000 } },
                { id: "ironroot_3_4", name: "The Unmoved", story: "Go back to the Held Ground and put your hands in the stone. When Brannoch's gauntlets finally open, yours close, and the island stays in the sky. It will stay there as long as you do.", objective: { type: "visit_shrine", target: "ironroot" }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "ironroot_b1", name: "Night Watch", story: "Walk the island edges after dark and let nothing climb over.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "resistance", seconds: 300, amplifier: 0 } } },
            { id: "ironroot_b2", name: "Quarry Shift", story: "The Ironroots rebuilt the first shelters by hand. Put in a shift.", objective: { type: "mine", target: "gen", count: 1500 }, reward: { money: 1200, xp: 1100, perk: { effect: "haste", seconds: 600, amplifier: 0 } } },
            { id: "ironroot_b3", name: "Lay Them to Rest", story: "The Unrested are out again, still looking for a gate that fell nine hundred years ago.", objective: { type: "kill", target: "minecraft:zombie", count: 25 }, reward: { money: 1000, xp: 1000, perk: { effect: "health_boost", seconds: 300, amplifier: 0 } } },
            { id: "ironroot_b4", name: "Drill the Stance", story: "Stand, brace, hold. Again.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "resistance", seconds: 180, amplifier: 1 } } },
            { id: "ironroot_b5", name: "Hold the Line", story: "A long night on the wall. Nothing gets past.", objective: { type: "kill", target: "hostile", count: 120 }, reward: { money: 5000, xp: 2000, perk: { effect: "health_boost", seconds: 600, amplifier: 1 } } },
        ],
    },
    {
        id: "cinderscribe",
        name: "Cinderscribe",
        title: "the Unburnt",
        color: "§c",
        paid: false,
        role: "Mage",
        lore: [
            "Before the Sundering, nothing in Caelmoor grew unless someone wrote it. The Scriptorium of Vesper Hold kept the Everforge's runes: one line for stone, one for iron, one for the gold the Gilded Throne never had enough of. When the Throne demanded more, the scribes wrote more. When it demanded everything, every one of them wrote it but one.",
            "Ilsabet Vane put down her pen. That night the Forge broke, and the fire that came roaring up out of the ground would have taken the whole Scriptorium with it, but Ilsabet caught it the only way a scribe knows how: she wrote it down. The fire went into her book and stayed there. The book has never burned since. Neither, afterwards, did she.",
            "Cinderscribes write in flame on the open air, and every spell is one more sentence of an apology the Scriptorium still owes the world. They are clever, fragile and very hard to argue with. Take up the pen, Driftborn, and mind the ink. It is hot.",
        ],
        shrine: {
            name: "The Unburnt Library",
            vibe: "Shelves of ash-grey books that crumble at a touch, all but one: it lies open on a lectern, glowing softly, its pages as warm as a hearth. Soul lanterns hang on chains over empty air, and the place smells of candle smoke and old paper.",
            hint: "Every book here is ash but one. Look for the library that burned and never finished burning, and read what the fire wrote on the last page.",
        },
        stats: [
            { effect: "fire_resistance", amplifier: 0 },
            { effect: "haste", amplifier: 0 },
        ],
        abilities: [
            {
                id: "cinderscribe_emberline", name: "Emberline", kind: "active", cooldown: 20,
                desc: "Write three lines of fire across the air: three ember bolts fly where you look, 5 damage each. They scorch, but never set anything alight.",
                // sg:ember_bolt: a small fireball that damages but lights nothing (BP/entities/ember_bolt.json)
                steps: [{ type: "projectile", entity: "sg:ember_bolt", speed: 1.5, count: 3, spread: 8 }],
                fx: { particle: "sg:km_fire_flare", sound: "km.spell_attack" },
            },
            {
                id: "cinderscribe_updraft", name: "Updraft Rune", kind: "active", cooldown: 40,
                desc: "Speak the rune that lifted Caelmoor: fire bursts around you (6 damage within 5 blocks) and the Updraft throws enemies into the air.",
                steps: [
                    { type: "aoe_damage", radius: 5, damage: 6, knockback: 1 },
                    { type: "effect_area", effect: "levitation", seconds: 2, amplifier: 0, radius: 5, target: "enemies" },
                ],
                fx: { particle: "sg:km_fire_burst", sound: "km.spell_big" },
            },
            {
                id: "cinderscribe_forgeink", name: "Forge Ink", kind: "passive",
                desc: "Your seedstones remember the Scriptorium's hand: +8% extra gen drops.",
                passive: { type: "gen_bonus", percent: 8 },
            },
        ],
        // The Ken Maho Ember Staff: a ported 3D item (BP/items), not made by gen_class_weapons.mjs.
        // `base` is only the vanilla weapon it is budgeted against.
        weapon: {
            id: "sg:km_staff", name: "§cEmber Staff", base: "minecraft:golden_sword",
            lore: ["§7Ilsabet's quill, grown tall and burning.", "§7It writes in fire, never the word 'more'."],
        },
        // The Ken Maho staffs, handed out along the ladder (classes/gear.js, CLASSES_CONTRACT.md "gear").
        // The Ember Staff casts the class's actives; the other two each cast their own spell, with its
        // own cooldown (sneak + use is still active #2 with every staff).
        gear: [
            { at: "act2", items: ["sg:km_staff"] },
            {
                at: "level:15",
                items: [
                    {
                        id: "sg:km_staff2",
                        spell: {
                            id: "cinderscribe_runeflame_circle", name: "Runeflame Circle", cooldown: 25,
                            desc: "Burn a ring of runes around you: 4 damage within 4 blocks, and enemies in it catch fire for 7s and are slowed for 3s. The ring stays where you cast it and burns enemies inside it twice more, 2 damage every 2s.",
                            steps: [
                                { type: "aoe_damage", radius: 4, damage: 4, knockback: 0.6, fire: 7 },
                                { type: "effect_area", effect: "slowness", seconds: 3, amplifier: 0, radius: 4, target: "enemies" },
                            ],
                            // The ring (RP/particles/km_rune_circle.json, 6 s) keeps hurting after the cast
                            // (CLASSES_CONTRACT.md "Gear": linger; abilities_prims.js startLinger).
                            linger: { pulses: 2, every: 2, damage: 2, radius: 4 },
                            fx: { particle: "sg:km_rune_circle", sound: "km.circle_small" },
                        },
                    },
                ],
            },
            {
                at: "level:30",
                items: [
                    {
                        id: "sg:km_staff3",
                        spell: {
                            id: "cinderscribe_cinderstorm", name: "Cinderstorm", cooldown: 30,
                            // Resistance, not Fire Resistance: the class stat already gives every member
                            // Fire Resistance I for ~11 days, so a 10s one would do nothing (abilities_prims addEffect).
                            desc: "The Unburnt's own fire: five ember bolts fan out where you look (5 damage each, nothing set alight), and Resistance I shields you for 10s.",
                            steps: [
                                { type: "projectile", entity: "sg:ember_bolt", speed: 1.6, count: 5, spread: 15 },
                                { type: "effect_self", effect: "resistance", seconds: 10, amplifier: 0 },
                            ],
                            fx: { particle: "sg:km_fire_burst", sound: "km.spell_big" },
                        },
                    },
                ],
            },
        ],
        acts: [
            { name: "Act I - Ash and Ink", story: "The Unburnt Book opens for you, and its first page is a list of everything the Scriptorium ever wrote into the world. It is a very long list. Learn to read it, says Ilsabet's echo. Then learn to write smaller.", quests: [
                { id: "cinderscribe_1_1", name: "Reading Stone", story: "Every block your seedstones grow is a word the Forge still remembers. Read a few hundred of them with a pickaxe; it is the only way the old words can be read now.", objective: { type: "mine", target: "gen", count: 400 }, reward: { money: 500, xp: 800 } },
                { id: "cinderscribe_1_2", name: "First Sparks", story: "A Cinderscribe practises until the air smells of smoke and their eyebrows are a memory. Write your first spell again, and again, and again.", objective: { type: "ability", count: 15 }, reward: { money: 800, xp: 1200 } },
                { id: "cinderscribe_1_3", name: "The Hungry Dark", story: "Fire draws things out of the dark, and some of them are hungry. Learn what a line of flame is for.", objective: { type: "kill", target: "hostile", count: 30 }, reward: { money: 1200, xp: 1600 } },
                { id: "cinderscribe_1_4", name: "Ilsabet's Chair", story: "Sit where Ilsabet sat, in the Unburnt Library, and let the Book read you in return. It turns a page by itself. There is your name, in handwriting you almost recognise.", objective: { type: "visit_shrine", target: "cinderscribe" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - The Debt", story: "The Book keeps a ledger: every line the Scriptorium wrote at the Throne's order, and what it cost the world. The debt is long, and it is still gathering interest. You will not pay it off. But you can start.", quests: [
                { id: "cinderscribe_2_1", name: "Pay the Page", story: "The Throne counted everything in coin, so the Scriptorium's debt is counted in coin too. Earn enough to buy back one single page of it.", objective: { type: "earn", count: 25000 }, reward: { money: 4000, xp: 2500 } },
                { id: "cinderscribe_2_2", name: "Words That Walk", story: "Not every rune the scribes wrote in their last hour landed in stone. Some landed in the dead. The skeletons rattling across the islands have Forge-script scratched into their bones; unwrite them.", objective: { type: "kill", target: "minecraft:skeleton", count: 30 }, reward: { money: 6000, xp: 3000 } },
                { id: "cinderscribe_2_3", name: "Let It Go", story: "A scribe who hoards has learned nothing. Sell what your islands grow and let it go out into the sky, where it can do some good.", objective: { type: "sell", count: 2500 }, reward: { money: 8000, xp: 3500 } },
                { id: "cinderscribe_2_4", name: "The Rune Refused", story: "Now practise the rune Ilsabet refused, carefully, again and again, until it answers to your hand and no one else's.", objective: { type: "ability", count: 60 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - Enough", story: "The Hollow is rising because the Everforge's last rune was never finished. The scribes began to write MORE and stopped halfway through the word, and the whole sky has waited nine hundred years for the rest of the sentence. Ilsabet never dared to write it. You might.", quests: [
                { id: "cinderscribe_3_1", name: "The Ember Beneath", story: "Read deep. Every block you break tells you a little more of what the Forge was trying to say before it broke.", objective: { type: "mine", target: "gen", count: 6000 }, reward: { money: 18000, xp: 4000 } },
                { id: "cinderscribe_3_2", name: "Margin Phantoms", story: "Phantoms feed on scribes who do not sleep, and you have not slept properly in days. Drive them out of the margins of the sky.", objective: { type: "kill", target: "minecraft:phantom", count: 25 }, reward: { money: 25000, xp: 4500 } },
                { id: "cinderscribe_3_3", name: "Ink Enough", story: "The last word must be written in ink the Throne could never buy: a fortune earned honestly, one block at a time.", objective: { type: "earn", count: 250000 }, reward: { money: 35000, xp: 5000 } },
                { id: "cinderscribe_3_4", name: "The Last Line", story: "The word was never MORE. Ilsabet knew it all along. Go to the Library and write the last line: ENOUGH. The fire in the Book goes out, warm and quiet, and far below, the grey stops climbing.", objective: { type: "visit_shrine", target: "cinderscribe" }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "cinderscribe_b1", name: "Proofreading", story: "Read the Forge's words the only way they can be read now: with a pickaxe.", objective: { type: "mine", target: "gen", count: 1500 }, reward: { money: 1200, xp: 1100, perk: { effect: "haste", seconds: 600, amplifier: 1 } } },
            { id: "cinderscribe_b2", name: "Burn the Dark", story: "Light a few lines of fire where the night is thickest.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "fire_resistance", seconds: 600, amplifier: 0 } } },
            { id: "cinderscribe_b3", name: "Unwrite the Dead", story: "More Forge-script walking about on legs of bone.", objective: { type: "kill", target: "minecraft:skeleton", count: 20 }, reward: { money: 1000, xp: 1000, perk: { effect: "strength", seconds: 180, amplifier: 0 } } },
            { id: "cinderscribe_b4", name: "Practice Pages", story: "Fill a page with fire. Then another.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "night_vision", seconds: 600, amplifier: 0 } } },
            { id: "cinderscribe_b5", name: "Settle the Ledger", story: "Pay down a line of the Scriptorium's debt, in honest coin.", objective: { type: "earn", count: 50000 }, reward: { money: 5000, xp: 2000, perk: { effect: "haste", seconds: 600, amplifier: 1 } } },
        ],
    },
    {
        id: "gapwalker",
        name: "Gapwalker",
        title: "the Unfallen",
        color: "§a",
        paid: false,
        role: "Ranger",
        lore: [
            "After the Sundering the sky was full of islands and empty of roads. Families woke a stone's throw from each other with nothing between them but wind and a very long way down. The first to cross were hunters: they shot lines of rope over the gaps with their bows, tied them off, and walked. Most of them fell. The ones who did not became the Gapwalkers.",
            "The first of them was Tamsin Rook, who crossed the Widest Gap with her bow on her back and her wolf, Ash, on a lead behind her. It took her a day and a night. On the far side she found a village that believed it was the last one left in the world. She carried their letters home, and the next morning she went back with more rope.",
            "Gapwalkers are the messengers, hunters and scouts of the shattered sky. They never stay long, they never look down, and they have never met a gap they could not cross. Wolves trust them. Phantoms fear them. Pick up the bow, Driftborn: someone on the far side is waiting for news.",
        ],
        shrine: {
            name: "The Farthest Post",
            vibe: "A weathered wooden waystone at the very edge of an island, ringed with arrows stuck point-down in the grass. A frayed rope is tied off to it and trails away into empty air, and beside it sits a wolf's water bowl that is somehow always full.",
            hint: "Go where the road ends and the rope begins. The wolf's bowl is still full: someone still expects Ash home.",
        },
        stats: [
            { effect: "speed", amplifier: 0 },
            { effect: "jump_boost", amplifier: 1 },
        ],
        abilities: [
            {
                id: "gapwalker_skyshot", name: "Skyshot", kind: "active", cooldown: 20,
                desc: "Spring into the air and loose a fan of four arrows where you look.",
                steps: [
                    { type: "leap", power: 1.2 },
                    { type: "projectile", entity: "minecraft:arrow", speed: 2.2, count: 4, spread: 12 },
                ],
                fx: { particle: "minecraft:critical_hit_emitter", sound: "random.bow" },
            },
            {
                id: "gapwalker_pack", name: "Ash's Pack", kind: "active", cooldown: 50,
                desc: "Whistle for the wolves of Ash's line: two wolves fight at your side for 25s, and you run with them (Speed I, 6s).",
                steps: [
                    { type: "summon_wolf", count: 2, seconds: 25 },
                    { type: "effect_self", effect: "speed", seconds: 6, amplifier: 0 },
                ],
                fx: { particle: "minecraft:villager_happy", sound: "mob.wolf.bark" },
            },
            {
                id: "gapwalker_unfallen", name: "Unfallen", kind: "passive",
                desc: "You have never met a drop you could not walk away from: no fall damage.",
                passive: { type: "fall_immunity" },
            },
        ],
        // The sorcery bow (a ported 3D item, BP/items/sorc_bow.json): it shoots, so Gapwalkers cast
        // with the Oath Sigil. Its relic power (Skyburst) is in classes/relics_data.js.
        weapon: {
            id: "sg:sorc_bow", name: "§aAshstring", base: "minecraft:bow",
            lore: ["§7Tamsin strung it with the last of her rope.", "§7Where its arrows land, the wind breaks open."],
        },
        gear: [{ at: "act2", items: ["sg:sorc_bow"] }],
        acts: [
            { name: "Act I - The First Rope", story: "Tamsin's echo is restless; she was never any good at standing still. She will teach you the way she was taught: by handing you something important and sending you somewhere dangerous.", quests: [
                { id: "gapwalker_1_1", name: "Know Your Edges", story: "Walk your island until you know where the ground ends in the dark. A Gapwalker who does not know where the edge is soon finds out.", objective: { type: "playtime", count: 45 }, reward: { money: 500, xp: 800 } },
                { id: "gapwalker_1_2", name: "Spider Silk", story: "Rope is precious in the sky. The old Gapwalkers braided spider silk into theirs. The spiders never volunteered.", objective: { type: "kill", target: "minecraft:spider", count: 15 }, reward: { money: 800, xp: 1200 } },
                { id: "gapwalker_1_3", name: "Forty Paces", story: "Tamsin could put an arrow through a ring at forty paces in a crosswind. You are not there yet. Practise.", objective: { type: "ability", count: 15 }, reward: { money: 1200, xp: 1600 } },
                { id: "gapwalker_1_4", name: "Fill the Bowl", story: "Go back to the Farthest Post and fill the wolf's bowl, though it is already full. Tamsin's echo will pretend not to notice. She will be pleased.", objective: { type: "visit_shrine", target: "gapwalker" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - The Widest Gap", story: "Tamsin crossed the Widest Gap once to find one village. There are hundreds of villages now, scattered on the wind, and somebody has to carry the news between them and keep the sky roads clear of the things that hunt there.", quests: [
                { id: "gapwalker_2_1", name: "Road Wardens", story: "The sky roads are only rope and nerve, and they are not safe after dark. Tamsin walked them with an arrow on the string. Clear them, one night at a time, so the post gets through.", objective: { type: "kill", target: "hostile", count: 75 }, reward: { money: 4000, xp: 2500 } },
                { id: "gapwalker_2_2", name: "Phantom Season", story: "Phantoms hunt the gaps, diving on anyone caught halfway across. Tamsin lost three friends to them. Teach them to fear the bow.", objective: { type: "kill", target: "minecraft:phantom", count: 15 }, reward: { money: 6000, xp: 3000 } },
                { id: "gapwalker_2_3", name: "Freight", story: "Gapwalkers carried more than letters. Move goods across the sky: sell your island's harvest to the market and keep the trade winds blowing.", objective: { type: "sell", count: 2500 }, reward: { money: 8000, xp: 3500 } },
                { id: "gapwalker_2_4", name: "The Pack Runs", story: "Ash's line never died out: his grandpups' grandpups still roam the high meadows, and they know a Gapwalker's whistle. Run with the pack until the wolves come before you whistle.", objective: { type: "ability", count: 60 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - Ash Comes Home", story: "The Hollow is rising and the lowest islands are going quiet. Tamsin knows why. Ash never came back from her last crossing, and nine hundred years later the wolves still howl at the grey. Something down there is calling them, and it has Ash.", quests: [
                { id: "gapwalker_3_1", name: "The Waystation", story: "Build a waystation for the long walk: seedstones in good rows, an island that can feed every traveller who comes after you.", objective: { type: "place_gen", count: 25 }, reward: { money: 18000, xp: 4000 } },
                { id: "gapwalker_3_2", name: "Hounds of the Grey", story: "Things come up out of the grey at night wearing wolf-shadows, and the real wolves will not go near them. They are not wolves. Put them down before they learn to howl.", objective: { type: "kill", target: "hostile", count: 200 }, reward: { money: 25000, xp: 4500 } },
                { id: "gapwalker_3_3", name: "Never Look Down", story: "The last crossing is not one gap but a hundred, walked slowly over many nights toward the grey. Stay in the sky, keep walking, and whatever you hear below, never look down.", objective: { type: "playtime", count: 480 }, reward: { money: 35000, xp: 5000 } },
                { id: "gapwalker_3_4", name: "Bring Him Home", story: "The Hollow-walkers took Ash. Take him back from them, one Enderman at a time, until the grey gives up a wolf's name. At the Farthest Post, for the first time in nine hundred years, the bowl is empty.", objective: { type: "kill", target: "minecraft:enderman", count: 30 }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "gapwalker_b1", name: "Clear the Roads", story: "Somebody has to keep the sky roads open tonight.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "speed", seconds: 300, amplifier: 1 } } },
            { id: "gapwalker_b2", name: "Silk Run", story: "The rope stores are low again.", objective: { type: "kill", target: "minecraft:spider", count: 20 }, reward: { money: 1000, xp: 1000, perk: { effect: "jump_boost", seconds: 600, amplifier: 1 } } },
            { id: "gapwalker_b3", name: "Freight Run", story: "A village on the far side needs what your island grows.", objective: { type: "sell", count: 1500 }, reward: { money: 1200, xp: 1100, perk: { effect: "speed", seconds: 600, amplifier: 0 } } },
            { id: "gapwalker_b4", name: "Target Practice", story: "Rings at forty paces. Crosswind optional.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "night_vision", seconds: 600, amplifier: 0 } } },
            { id: "gapwalker_b5", name: "The Long Patrol", story: "Walk every road in the sky before dawn.", objective: { type: "kill", target: "hostile", count: 120 }, reward: { money: 5000, xp: 2000, perk: { effect: "jump_boost", seconds: 600, amplifier: 1 } } },
        ],
    },
    {
        id: "hushblade",
        name: "Hushblade",
        title: "the Unseen",
        color: "§7",
        paid: false,
        role: "Assassin",
        lore: [
            "The Gilded Throne kept its spies in the Hush: a quiet order of knives and keys that went wherever the Throne could not be seen going. On the Night of Sundering the Chancellor sent the Hush down into the Everforge's vault with one order: gather every seedstone and bring them to the Throne, so that whoever lived through the night would have to buy the ground back from the Crown.",
            "They gathered them. They did not bring them back. Led by a woman whose name was never written down - the records call her only Nobody - the Hush threw the seedstones into the Updraft by the handful and let the wind carry them to every island in the sky. That is why your island grows. The Throne hanged every Hushblade it caught. It never caught Nobody.",
            "Hushblades still work in the quiet. They strike once, they strike first, and they are gone before the echo. They take from those who hoard and give to those who build, and they never leave a name. Pick up the knife, Driftborn. Nobody is watching.",
        ],
        shrine: {
            name: "The Empty Vault",
            vibe: "A stone vault set into the underside of an island, its great round door hanging open and every shelf inside bare. A single chair faces the door. There is a knife stuck in its seat, and dust on everything except the handle.",
            hint: "The richest room in the sky holds nothing at all. Look beneath, not above: the vault hangs under an island, and its door was left open on purpose.",
        },
        stats: [
            { effect: "speed", amplifier: 0 },
            { effect: "night_vision", amplifier: 0 },
        ],
        abilities: [
            {
                id: "hushblade_shadowstep", name: "Shadowstep", kind: "active", cooldown: 18,
                desc: "Vanish up to 10 blocks forward and mark the enemy you are looking at: your next hit on it deals 50% more damage.",
                steps: [
                    { type: "blink", distance: 10 },
                    { type: "mark", seconds: 6 },
                ],
                fx: { particle: "minecraft:basic_smoke_particle", sound: "mob.shulker.teleport" },
            },
            {
                id: "hushblade_nightshade", name: "Nightshade", kind: "active", cooldown: 30,
                desc: "Smash a vial of night: enemies within 4 blocks get Poison II (5s) and Blindness (3s) while you dash away through the smoke.",
                steps: [
                    { type: "effect_area", effect: "poison", seconds: 5, amplifier: 1, radius: 4, target: "enemies" },
                    { type: "effect_area", effect: "blindness", seconds: 3, amplifier: 0, radius: 4, target: "enemies" },
                    { type: "dash", power: 1.5 },
                ],
                fx: { particle: "minecraft:campfire_smoke_particle", sound: "random.fizz" },
            },
            {
                id: "hushblade_quietstep", name: "Nobody's Step", kind: "passive",
                desc: "Crouch and you fade from sight: invisible while sneaking.",
                passive: { type: "sneak_invis" },
            },
        ],
        // The sorcery blade (a ported 3D item, BP/items/sorc_blade.json), budgeted as an iron sword.
        // Its relic power (Backstab) is in classes/relics_data.js.
        weapon: {
            id: "sg:sorc_blade", name: "§7Echoless", base: "minecraft:iron_sword",
            lore: ["§7Ground from the Empty Vault's last key.", "§7It only cuts those who never saw it."],
        },
        gear: [{ at: "act2", items: ["sg:sorc_blade"] }],
        acts: [
            { name: "Act I - The Quiet Hand", story: "Nobody's echo is hard to find even when you are standing in front of it. It speaks in half-sentences and never repeats itself. Listen closely: the first lesson of the Hush is that nobody notices the one who is working.", quests: [
                { id: "hushblade_1_1", name: "Light Pockets", story: "A Hushblade never carries more than they can run with. Empty your pockets at the market, quietly, and keep only what fits in one hand.", objective: { type: "sell", count: 400 }, reward: { money: 500, xp: 800 } },
                { id: "hushblade_1_2", name: "Too Loud", story: "Creepers are loud, and the Hush hates loud. Deal with them before they announce you to the whole sky.", objective: { type: "kill", target: "minecraft:creeper", count: 12 }, reward: { money: 800, xp: 1200 } },
                { id: "hushblade_1_3", name: "The First Step", story: "Nobody could cross a lit hall without a single guard looking up. Step between the shadows, again and again, until you stop leaving footprints.", objective: { type: "ability", count: 15 }, reward: { money: 1200, xp: 1600 } },
                { id: "hushblade_1_4", name: "The Chair by the Door", story: "Go back to the Empty Vault, sit in the chair and pull out the knife. Nobody will not mind. Nobody is not there. Nobody never was.", objective: { type: "visit_shrine", target: "hushblade" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - Scattered Seeds", story: "Nobody threw the seedstones into the wind, but the Throne's heirs never stopped looking for them. The Tally-Keepers are still out there, still counting, still collecting what the Hush set free. Undo their sums.", quests: [
                { id: "hushblade_2_1", name: "Plant in Plain Sight", story: "Plant seedstones where the Tally-Keepers can see them and cannot touch them: on an island that belongs to you.", objective: { type: "place_gen", count: 12 }, reward: { money: 4000, xp: 2500 } },
                { id: "hushblade_2_2", name: "The Counting House", story: "The Throne cannot be robbed any more; there is nothing left to steal. So out-earn its heirs instead, one quiet coin at a time.", objective: { type: "earn", count: 25000 }, reward: { money: 6000, xp: 3000 } },
                { id: "hushblade_2_3", name: "The Tally-Keepers", story: "The Throne's accountants never died; they only changed shape. Witches still brew and count on the dark islands. Close their ledgers.", objective: { type: "kill", target: "minecraft:witch", count: 5 }, reward: { money: 8000, xp: 3500 } },
                { id: "hushblade_2_4", name: "Nobody's Work", story: "Work unseen. Break stone, sell it, say nothing. By the time anyone notices, you are rich and gone.", objective: { type: "mine", target: "gen", count: 2000 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - The Last Theft", story: "The Hollow is rising because one seedstone was never thrown into the wind: the heart of the Everforge itself, the one stone Nobody could not lift. It still burns at the bottom of the sky, and the grey is closing around it like a hand around a coin. The Hush has one job left. Steal it back.", quests: [
                { id: "hushblade_3_1", name: "Work in the Dark", story: "Nights only. Clear the way down, and let nothing that sees you live long enough to say so.", objective: { type: "kill", target: "hostile", count: 200 }, reward: { money: 18000, xp: 4000 } },
                { id: "hushblade_3_2", name: "Unseen", story: "The grey around the Everforge's heart watches everything that moves. Step between the shadows so often that the islands forget where you are, and the grey forgets to look.", objective: { type: "ability", count: 200 }, reward: { money: 25000, xp: 4500 } },
                { id: "hushblade_3_3", name: "The Hush Pays Its Way", story: "The Hush always paid its own way. The last theft needs a fortune behind it: bribes, rope, and a very fast exit.", objective: { type: "earn", count: 250000 }, reward: { money: 35000, xp: 5000 } },
                { id: "hushblade_3_4", name: "A Name Beside Nobody's", story: "You hold the Everforge's heart for one moment, then let it go into the wind like all the others. The grey stops climbing. At the Empty Vault someone has carved a new name beside Nobody's. It is yours, but only you can read it.", objective: { type: "visit_shrine", target: "hushblade" }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "hushblade_b1", name: "Night Work", story: "Quiet work, after dark, for quiet pay.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "speed", seconds: 300, amplifier: 1 } } },
            { id: "hushblade_b2", name: "A Quiet Contract", story: "A name on a slip of paper. Only where the sky allows such things.", objective: { type: "kill", target: "player", count: 3 }, reward: { money: 2500, xp: 1400, perk: { effect: "strength", seconds: 300, amplifier: 0 } } },
            { id: "hushblade_b3", name: "Fence the Goods", story: "Move it before anyone asks where it came from.", objective: { type: "sell", count: 1500 }, reward: { money: 1200, xp: 1100, perk: { effect: "night_vision", seconds: 600, amplifier: 0 } } },
            { id: "hushblade_b4", name: "Shadow Drills", story: "In, out, gone. Again.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "speed", seconds: 600, amplifier: 0 } } },
            { id: "hushblade_b5", name: "The Big Score", story: "One more job. It is always one more job.", objective: { type: "earn", count: 50000 }, reward: { money: 5000, xp: 2000, perk: { effect: "haste", seconds: 600, amplifier: 1 } } },
        ],
    },
];
