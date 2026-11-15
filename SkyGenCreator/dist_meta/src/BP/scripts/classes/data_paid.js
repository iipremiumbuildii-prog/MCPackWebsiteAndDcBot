// The three PAID classes. They are sold for real money, so by Minecraft's EULA they get the SAME
// power budget as the free classes: every number below is at or under the free classes' highest for
// the same primitive (scenario.classes_lore.test.mjs checks it). Their identity is the lore, the
// cosmetic trail and the Free Will build (any 2 actives + 1 passive from any class's pool); the
// three signature abilities here are only their default picks.
export const PAID_CLASSES = [
    {
        id: "hollowborn",
        name: "Hollowborn",
        title: "the Returned",
        color: "§d",
        paid: true,
        freeWill: true,
        cosmetic: { particle: "minecraft:obsidian_glow_dust_particle", trail: true },
        role: "Controller",
        lore: [
            "Everyone in the sky knows the rule: whatever falls into the Hollow does not come back. The Hollowborn are the exception, and they would rather not talk about it. They fell - off a bridge, off a ledge, off the edge of the world on the Night of Sundering - and somewhere in the grey below, they stopped falling and started walking.",
            "The Hollow is not empty. It is where every echo goes when its shrine forgets it, and down there the Hollowborn walked among all the Oaths at once: Ironroot and Cinderscribe, Gapwalker and Hushblade, and the ones that came after. They listened to every one. When the Updraft finally carried them back up, they came home with a little of each Oath and belonging to none. The first to return called himself Orrin Twice-Fallen, and he never slept again.",
            "Hollowborn swear no single oath. They take any two arts and one gift they need from any of the Seven, and wear the grey on their shoulders like a cloak. Islands feel colder when they walk past, and the Hollow-walkers step aside. Step off the edge, Driftborn. It is not as far down as they told you.",
        ],
        shrine: {
            name: "The Door With No House",
            vibe: "A doorway of crying obsidian standing alone on the lowest island in the sky, opening onto nothing. Grey mist pools on its threshold and spills over the edge like slow water. Stand in the arch and you can hear seven voices, very far below.",
            hint: "The lowest island keeps a door with no house around it. Stand in it and listen. If you can hear seven voices, you have found the way back up.",
        },
        stats: [
            { effect: "resistance", amplifier: 0 },
            { effect: "night_vision", amplifier: 0 },
        ],
        abilities: [
            {
                id: "hollowborn_greystep", name: "Greystep", kind: "active", cooldown: 25,
                desc: "Step through the grey and out again up to 8 blocks ahead. The cold you leave behind slows enemies within 4 blocks for 4s.",
                steps: [
                    { type: "effect_area", effect: "slowness", seconds: 4, amplifier: 0, radius: 4, target: "enemies" },
                    { type: "blink", distance: 8 },
                ],
                fx: { particle: "minecraft:obsidian_glow_dust_particle", sound: "mob.endermen.portal" },
            },
            {
                id: "hollowborn_undertow", name: "Undertow", kind: "active", cooldown: 35,
                desc: "Open the Hollow under your feet for one heartbeat: enemies within 5 blocks are dragged in, take 4 damage and are blinded for 2s.",
                steps: [
                    { type: "pull", radius: 5, power: 0.9 },
                    { type: "aoe_damage", radius: 3, damage: 4, knockback: 0 },
                    { type: "effect_area", effect: "blindness", seconds: 2, amplifier: 0, radius: 4, target: "enemies" },
                ],
                fx: { particle: "minecraft:end_chest", sound: "mob.elderguardian.curse" },
            },
            {
                id: "hollowborn_twicefallen", name: "Twice-Fallen", kind: "passive",
                desc: "You have already fallen as far as anyone can: no fall damage.",
                passive: { type: "fall_immunity" },
            },
        ],
        // The sorcery scythe (a ported 3D item, BP/items/sorc_scythe.json), budgeted as an iron sword
        // (no harder than the free classes' best). Its relic power (Reap) is in classes/relics_data.js.
        weapon: {
            id: "sg:sorc_scythe", name: "§dSevenfold Echo", base: "minecraft:iron_sword",
            lore: ["§7Orrin cut his way up out of the grey with it.", "§7What it reaps does not come back."],
        },
        gear: [{ at: "act2", items: ["sg:sorc_scythe"] }],
        acts: [
            { name: "Act I - What Falls", story: "Orrin's echo waits in the door with no house, and he is not a patient teacher. The Hollowborn begin the way he did: by learning what it means to stand where nobody comes back from.", quests: [
                { id: "hollowborn_1_1", name: "Edgework", story: "The Hollowborn build right up to the edge and never fence it. Work your island until you know exactly how close to the drop you can stand.", objective: { type: "mine", target: "gen", count: 400 }, reward: { money: 500, xp: 800 } },
                { id: "hollowborn_1_2", name: "Wrong Way Back", story: "The Unrested fell too, but they came back wrong. You came back right. Mostly. Show them the difference.", objective: { type: "kill", target: "minecraft:zombie", count: 20 }, reward: { money: 800, xp: 1200 } },
                { id: "hollowborn_1_3", name: "Through the Grey", story: "The first time Orrin stepped through the grey on purpose, he came out shaking. Walk through it again and again, until it stops feeling cold and starts feeling like a door.", objective: { type: "ability", count: 15 }, reward: { money: 1200, xp: 1600 } },
                { id: "hollowborn_1_4", name: "Seven Voices", story: "Stand in the arch again and count the voices. Seven. There are always seven. Tonight, one of them says your name.", objective: { type: "visit_shrine", target: "hollowborn" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - Echoes Below", story: "In the Hollow Orrin heard every Oath at once, and learned that each kept one secret the others never knew. The echoes will not share their secrets with the living. They might with the Returned, if the Returned can prove they are still alive.", quests: [
                { id: "hollowborn_2_1", name: "Hollow-Walkers", story: "Endermen are what the Hollow makes of things that fell and did not come back right. They know you. Remind them you are not one of them.", objective: { type: "kill", target: "minecraft:enderman", count: 15 }, reward: { money: 4000, xp: 2500 } },
                { id: "hollowborn_2_2", name: "Falling Coin", story: "Orrin learned in the Hollow that the Throne's gold fell too, every coin of it, and it is still falling. Earn some of your own, cleanly, and never let it go over the edge.", objective: { type: "earn", count: 25000 }, reward: { money: 6000, xp: 3000 } },
                { id: "hollowborn_2_3", name: "Borrowed Arts", story: "Every art you use was sworn to someone else first, and the echoes in the Hollow remember whose. Practise the arts you borrowed from the Seven until their echoes stop objecting.", objective: { type: "ability", count: 60 }, reward: { money: 8000, xp: 3500 } },
                { id: "hollowborn_2_4", name: "The Grey Night", story: "Walk the islands after dark and let the grey on your shoulders do the talking. The things of the night have met the Hollow before, and they remember it did not end well for them.", objective: { type: "kill", target: "hostile", count: 75 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - Down Again", story: "The Hollow is rising, and only the Returned know why: the echoes down there are crowding up toward the light, and the grey rises with them. Somebody has to go back down and lead them home to their shrines. Orrin tried. Orrin is still down there.", quests: [
                { id: "hollowborn_3_1", name: "Something to Return To", story: "Orrin never slept because he had nothing to come back to. Build an island worth returning to before you jump.", objective: { type: "place_gen", count: 25 }, reward: { money: 18000, xp: 4000 } },
                { id: "hollowborn_3_2", name: "Clear the Way", story: "The way down is crowded with things climbing up toward the light, and the echoes cannot get home past them. Clear the way, one night at a time.", objective: { type: "kill", target: "hostile", count: 200 }, reward: { money: 25000, xp: 4500 } },
                { id: "hollowborn_3_3", name: "The Long Fall", story: "Go to the edge every night and listen until the grey knows your voice. It takes as long as it takes.", objective: { type: "playtime", count: 480 }, reward: { money: 35000, xp: 5000 } },
                { id: "hollowborn_3_4", name: "Twice-Fallen", story: "Step through the door with no house and fall a second time. You come back up with seven voices behind you and Orrin's hand on your shoulder, and the grey sinks back to where it belongs.", objective: { type: "visit_shrine", target: "hollowborn" }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "hollowborn_b1", name: "Grey Patrol", story: "The mist is high tonight. See what climbed up in it.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "resistance", seconds: 300, amplifier: 0 } } },
            { id: "hollowborn_b2", name: "Walker Hunt", story: "The Hollow-walkers are stealing stones again.", objective: { type: "kill", target: "minecraft:enderman", count: 10 }, reward: { money: 1200, xp: 1100, perk: { effect: "night_vision", seconds: 600, amplifier: 0 } } },
            { id: "hollowborn_b3", name: "Edge Mining", story: "Work right up to the drop. Do not look down.", objective: { type: "mine", target: "gen", count: 1500 }, reward: { money: 1200, xp: 1100, perk: { effect: "haste", seconds: 600, amplifier: 0 } } },
            { id: "hollowborn_b4", name: "Step Drills", story: "Into the grey and out again, until it is only a doorway.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "speed", seconds: 300, amplifier: 0 } } },
            { id: "hollowborn_b5", name: "The Deep Watch", story: "A whole night at the edge, and nothing gets back up.", objective: { type: "kill", target: "hostile", count: 120 }, reward: { money: 5000, xp: 2000, perk: { effect: "resistance", seconds: 600, amplifier: 1 } } },
        ],
    },
    {
        id: "galeborn",
        name: "Galeborn",
        title: "the Stormrider",
        color: "§b",
        paid: true,
        freeWill: true,
        cosmetic: { particle: "minecraft:basic_crit_particle", trail: true },
        role: "Skirmisher",
        lore: [
            "The Updraft that lifted Caelmoor into the sky has never stopped blowing. It is still down there under everything, the Everforge's last breath pushing up against the islands, and where it meets the cold of the high sky it turns into storms. For a century after the Sundering nobody dared to fly. Then a shepherd girl named Wynne Halloway lost her flock off a cliff in a gale, jumped after them, and did not fall.",
            "The wind caught her. It carried her the length of the sky and set her down on an island nobody had ever seen, with every one of her sheep. She went back to the edge the next day and jumped again, just to be sure. The Galeborn have been jumping ever since: couriers of the storm, riders of the Updraft, the only people alive who think a thunderstorm is good weather.",
            "The wind carries everything - seeds, smoke, the voices of the Seven Oaths - and it has taught the Galeborn a little of each. They borrow any two arts and one gift they like, keep nothing and travel light, and they laugh all the way down. Jump, Driftborn. The wind has been waiting for you.",
        ],
        shrine: {
            name: "The Eye of the Gale",
            vibe: "A ring of weathered copper pillars, green with age, on a windswept peak. A lightning rod stands at the centre with a shepherd's crook hung on it. Around the ring the storm howls; inside it the air is perfectly, eerily still.",
            hint: "Climb until the wind is loudest, then find the one place it cannot touch. A shepherd left her crook there for whoever jumps next.",
        },
        stats: [
            { effect: "speed", amplifier: 0 },
            { effect: "jump_boost", amplifier: 0 },
        ],
        abilities: [
            {
                id: "galeborn_gustlance", name: "Gust Lance", kind: "active", cooldown: 20,
                desc: "Hurl two spears of wind where you look. They burst on impact and fling whatever they hit.",
                steps: [{ type: "projectile", entity: "minecraft:wind_charge_projectile", speed: 1.5, count: 2, spread: 6 }],
                fx: { particle: "minecraft:basic_crit_particle", sound: "item.trident.throw" },
            },
            {
                id: "galeborn_thunderclap", name: "Thunderclap", kind: "active", cooldown: 35,
                desc: "Ride an updraft into the sky. The thunderclap you leave behind deals 5 damage and throws back enemies within 4 blocks.",
                steps: [
                    { type: "aoe_damage", radius: 4, damage: 5, knockback: 1 },
                    { type: "leap", power: 1.2 },
                ],
                fx: { particle: "minecraft:knockback_roar_particle", sound: "item.trident.thunder" },
            },
            {
                id: "galeborn_tailwind", name: "Tailwind", kind: "passive",
                desc: "When you are hurt the wind takes your side: Speed II below 4 hearts.",
                passive: { type: "low_hp_effect", below: 8, effect: "speed", amplifier: 1 },
            },
        ],
        // The sorcery axe (a ported 3D item, BP/items/sorc_axe.json), budgeted as a diamond axe (7, the
        // free classes' best melee). Its relic power (Tempest) is in classes/relics_data.js.
        weapon: {
            id: "sg:sorc_axe", name: "§bSkyshear", base: "minecraft:diamond_axe",
            lore: ["§7Wynne split a thunderhead with it once.", "§7Every fourth swing, the storm answers."],
        },
        gear: [{ at: "act2", items: ["sg:sorc_axe"] }],
        acts: [
            { name: "Act I - The First Jump", story: "Wynne's echo does not give lessons. She gives dares. The first one is simple: stop being afraid of the edge. The second is less simple, and she will not tell you what it is until you have done the first.", quests: [
                { id: "galeborn_1_1", name: "Shepherd's Work", story: "Wynne sold wool to buy rope and never once needed the rope. Sell your island's harvest and see how far the coin carries.", objective: { type: "sell", count: 400 }, reward: { money: 500, xp: 800 } },
                { id: "galeborn_1_2", name: "Throw the Wind", story: "Wynne's first trick was throwing a gust of wind the way a shepherd throws a stone to turn a flock. Throw the wind until it comes back when you call it.", objective: { type: "ability", count: 15 }, reward: { money: 800, xp: 1200 } },
                { id: "galeborn_1_3", name: "Weather Eye", story: "Spend an hour up in the high wind learning which way it blows at dusk, and which way at dawn.", objective: { type: "playtime", count: 60 }, reward: { money: 1200, xp: 1600 } },
                { id: "galeborn_1_4", name: "Wynne's Crook", story: "Stand in the still air of the Eye and take down the shepherd's crook. It is lighter than it looks. Everything is, up here.", objective: { type: "visit_shrine", target: "galeborn" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - Stormchasers", story: "Storms are the Updraft meeting the cold. The Galeborn ride them to carry the post, the seeds and the news from one end of the sky to the other. But storms bring hunters too, and the hunters like stragglers.", quests: [
                { id: "galeborn_2_1", name: "Lost Sheep", story: "Phantoms hunt stragglers in the storm. Wynne never lost a sheep to them, and neither will you.", objective: { type: "kill", target: "minecraft:phantom", count: 15 }, reward: { money: 4000, xp: 2500 } },
                { id: "galeborn_2_2", name: "Seeds on the Wind", story: "Seedstones still ride the wind now and then. Catch a few and plant them where the storm can watch them grow.", objective: { type: "place_gen", count: 12 }, reward: { money: 6000, xp: 3000 } },
                { id: "galeborn_2_3", name: "Storm Freight", story: "Every Galeborn pays for the next jump with the last delivery: seeds, letters, a wheel of cheese for an island that has not seen one in a year. Earn your keep.", objective: { type: "earn", count: 25000 }, reward: { money: 8000, xp: 3500 } },
                { id: "galeborn_2_4", name: "Clear the Storm Roads", story: "The storm roads run through the clouds between the islands, and the clouds hide things with teeth. Clear the roads of anything that bites before the next delivery goes through.", objective: { type: "kill", target: "hostile", count: 75 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - The Tired Wind", story: "The Hollow is rising because the Updraft is growing tired. The wind that holds up the whole sky has blown for nine hundred years, and it has started to sigh. Wynne thinks it can be woken. You will have to fly lower than any Galeborn ever has.", quests: [
                { id: "galeborn_3_1", name: "Churn", story: "The wind feeds on work. Every seedstone churning out stone makes a little heat, and heat makes wind. Churn.", objective: { type: "mine", target: "gen", count: 6000 }, reward: { money: 18000, xp: 4000 } },
                { id: "galeborn_3_2", name: "Wake the Wind", story: "The Updraft is old and sleeps deeply, but it has always answered a Galeborn's call. Call the gusts again and again until it stirs, and starts to answer on its own.", objective: { type: "ability", count: 200 }, reward: { money: 25000, xp: 4500 } },
                { id: "galeborn_3_3", name: "Low Flight", story: "Nobody flies this low. The storms down near the grey are thick with things climbing up toward the light. Fly through them, and do not let any of them hitch a ride.", objective: { type: "kill", target: "hostile", count: 200 }, reward: { money: 35000, xp: 5000 } },
                { id: "galeborn_3_4", name: "Ride the Storm", story: "Stand in the Eye with lightning overhead, and jump. The storm catches you, the Updraft wakes with a roar, and every island in the sky rises a hand's width, all together.", objective: { type: "visit_shrine", target: "galeborn" }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "galeborn_b1", name: "Storm Patrol", story: "A storm is coming in, and it is bringing company.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "speed", seconds: 300, amplifier: 1 } } },
            { id: "galeborn_b2", name: "Phantom Chase", story: "Something is picking off stragglers above the clouds.", objective: { type: "kill", target: "minecraft:phantom", count: 10 }, reward: { money: 1200, xp: 1100, perk: { effect: "jump_boost", seconds: 600, amplifier: 1 } } },
            { id: "galeborn_b3", name: "Courier Run", story: "The post will not carry itself. Well - not usually.", objective: { type: "sell", count: 1500 }, reward: { money: 1200, xp: 1100, perk: { effect: "speed", seconds: 600, amplifier: 0 } } },
            { id: "galeborn_b4", name: "Gust Drills", story: "Throw the wind, catch the wind, repeat.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "jump_boost", seconds: 300, amplifier: 0 } } },
            { id: "galeborn_b5", name: "The Great Gale", story: "A once-a-season wind. Ride it all the way to market.", objective: { type: "earn", count: 50000 }, reward: { money: 5000, xp: 2000, perk: { effect: "haste", seconds: 600, amplifier: 1 } } },
        ],
    },
    {
        id: "starwright",
        name: "Starwright",
        title: "the Last Lamp",
        color: "§e",
        paid: true,
        freeWill: true,
        cosmetic: { particle: "minecraft:endrod", trail: true },
        role: "Support",
        lore: [
            "On the Night of Sundering the islands went up so fast and so high that some of them struck the sky itself. The old songs say the stars came loose that night and fell like hail, and for a whole year the nights over the islands were black. Then, one by one, the stars came back: not all at once, but slowly, as if somebody were lighting them.",
            "Somebody was. Mother Idrenne had lit the same four hundred street lamps in Vesper Hold every night for forty years, and saw no reason to stop just because the streets were gone. She climbed to the highest island in the sky with a ladder, a tinderbox and a sack of fallen stars, and hung them back up, one a night. The Starwrights are her apprentices. They are still at it.",
            "A Starwright's work is quiet and endless: mend what broke, light what went out, and keep a lamp in the window for whoever is lost. From the top of the sky they have watched every one of the Seven Oaths at work, and they can borrow any two arts and one gift they have seen. Pick up the tinderbox, Driftborn. There are still a few dark patches up there.",
        ],
        shrine: {
            name: "The Lamplighter's Rest",
            vibe: "A tall iron lamppost at the very top of the highest island, with a ladder leaning on it that climbs past the lamp and keeps going into the sky. Lanterns of every colour stand around its foot, and one of them is always dark, waiting.",
            hint: "The highest lamp in the sky has a ladder that never ends. At its foot, find the one lantern that is still dark, and light it.",
        },
        stats: [
            { effect: "health_boost", amplifier: 0 },
            { effect: "haste", amplifier: 0 },
        ],
        abilities: [
            {
                id: "starwright_lamplight", name: "Lamplight", kind: "active", cooldown: 35,
                desc: "Hold up the lamp: you recover 3 hearts, and allies within 6 blocks gain Resistance I for 6s.",
                steps: [
                    { type: "heal", amount: 6 },
                    { type: "effect_area", effect: "resistance", seconds: 6, amplifier: 0, radius: 6, target: "allies" },
                ],
                fx: { particle: "minecraft:heart_particle", sound: "beacon.activate" },
            },
            {
                id: "starwright_starfall", name: "Falling Star", kind: "active", cooldown: 30,
                desc: "Pull a star down on your enemies: 5 damage within 4 blocks, and the glare blinds them for 2s.",
                steps: [
                    { type: "aoe_damage", radius: 4, damage: 5, knockback: 0.5 },
                    { type: "effect_area", effect: "blindness", seconds: 2, amplifier: 0, radius: 4, target: "enemies" },
                ],
                fx: { particle: "minecraft:endrod", sound: "firework.large_blast" },
            },
            {
                id: "starwright_starlight", name: "Starlight", kind: "passive",
                desc: "Crouch in the dark and you are only another star: invisible while sneaking.",
                passive: { type: "sneak_invis" },
            },
        ],
        // The sorcery staff (a ported 3D item, BP/items/sorc_staff.json), budgeted as a golden sword.
        // Its relic power (Starlight Mend) is in classes/relics_data.js.
        weapon: {
            id: "sg:sorc_staff", name: "§eThe Vesper Lamp", base: "minecraft:golden_sword",
            lore: ["§7A lamp pole crowned with a fallen star.", "§7Every blow lights a little of the dark."],
        },
        gear: [{ at: "act2", items: ["sg:sorc_staff"] }],
        acts: [
            { name: "Act I - The Tinderbox", story: "Idrenne's echo hands you a tinderbox and a list. The list is very long. 'One a night,' she says, and smiles like someone who has been doing this for nine hundred years. 'That is how you light a sky.'", quests: [
                { id: "starwright_1_1", name: "One a Night", story: "Lamplighting is patient work. Spend your evenings up on the islands and learn which patches of sky are still dark.", objective: { type: "playtime", count: 45 }, reward: { money: 500, xp: 800 } },
                { id: "starwright_1_2", name: "Raise the Lamp", story: "Idrenne held her lamp up every night for forty years, and then for nine hundred more. Raise the lamp for the people around you until your arm stops shaking.", objective: { type: "ability", count: 15 }, reward: { money: 800, xp: 1200 } },
                { id: "starwright_1_3", name: "Oil for the Lamps", story: "Lamp oil costs money, even at the top of the sky. Idrenne never once asked the Throne for any.", objective: { type: "earn", count: 2500 }, reward: { money: 1200, xp: 1600 } },
                { id: "starwright_1_4", name: "The Dark Lantern", story: "Light the one dark lantern at the Lamplighter's Rest. It goes out the moment you look away. It always has. Idrenne says that is the point.", objective: { type: "visit_shrine", target: "starwright" }, reward: { money: 2000, xp: 2400, unlock: "ability2" } },
            ] },
            { name: "Act II - Fallen Stars", story: "Not every star made it back up. Some still lie scattered across the islands, cold and grey, and the things of the night gather around them like moths. Idrenne wants them back. All of them.", quests: [
                { id: "starwright_2_1", name: "Webs Full of Stars", story: "Spiders spin their webs to catch fallen stars and hoard them in the dark, where the light slowly goes out of them. Cut the stars loose while they are still warm.", objective: { type: "kill", target: "minecraft:spider", count: 25 }, reward: { money: 4000, xp: 2500 } },
                { id: "starwright_2_2", name: "Carry the Light", story: "A lamp is no use in a cupboard. Sell your island's harvest and let it light somebody else's window.", objective: { type: "sell", count: 2500 }, reward: { money: 6000, xp: 3000 } },
                { id: "starwright_2_3", name: "Mending", story: "A Starwright's first duty is not the stars at all. It is the people under them. Mend what broke, again and again, until it stays mended.", objective: { type: "ability", count: 60 }, reward: { money: 8000, xp: 3500 } },
                { id: "starwright_2_4", name: "The Night Watch", story: "A fallen star takes a whole night to cool enough to carry, and everything in the dark wants it. Keep the night watch, and let nothing near them.", objective: { type: "kill", target: "hostile", count: 75 }, reward: { money: 12000, xp: 4500, unlock: "weapon" } },
            ] },
            { name: "Act III - The Dark Patch", story: "The Hollow is rising because the lowest part of the sky has never had a single star. Idrenne always meant to get to it, one night soon. She has run out of nights. You have not.", quests: [
                { id: "starwright_3_1", name: "A Lamp in Every Window", story: "Before the last star can go up, the islands below it must be bright enough to guide it. Light them the practical way: seedstones, in rows, glowing with work.", objective: { type: "place_gen", count: 25 }, reward: { money: 18000, xp: 4000 } },
                { id: "starwright_3_2", name: "The Long Watch", story: "The last dark patch only opens for an hour or two before dawn, and never on the same night twice. Keep watch from the top of the ladder, night after night after night.", objective: { type: "playtime", count: 540 }, reward: { money: 25000, xp: 4500 } },
                { id: "starwright_3_3", name: "Starfall", story: "Everything in the grey knows what a new star would mean for it, and all of it is climbing up to stop you. Bring the stars down on everything that crawls up out of the dark.", objective: { type: "kill", target: "hostile", count: 200 }, reward: { money: 35000, xp: 5000 } },
                { id: "starwright_3_4", name: "The Last Lamp", story: "Climb the ladder past the top of the lamp and hang the last star over the grey. Then climb down and light the dark lantern at its foot. This time, it stays lit.", objective: { type: "visit_shrine", target: "starwright" }, reward: { money: 50000, xp: 7000, unlock: "title" } },
            ] },
        ],
        bounties: [
            { id: "starwright_b1", name: "Night Rounds", story: "Walk the lamp rounds and deal with whatever is lurking between them.", objective: { type: "kill", target: "hostile", count: 40 }, reward: { money: 1500, xp: 1200, perk: { effect: "health_boost", seconds: 300, amplifier: 0 } } },
            { id: "starwright_b2", name: "Lamp Oil", story: "The lamps are thirsty again.", objective: { type: "earn", count: 15000 }, reward: { money: 1200, xp: 1100, perk: { effect: "haste", seconds: 600, amplifier: 0 } } },
            { id: "starwright_b3", name: "Cut the Webs", story: "Another fallen star, tangled in silk.", objective: { type: "kill", target: "minecraft:spider", count: 20 }, reward: { money: 1000, xp: 1000, perk: { effect: "night_vision", seconds: 600, amplifier: 0 } } },
            { id: "starwright_b4", name: "Mending Drills", story: "Mend it. Mend it again. It is still not quite right.", objective: { type: "ability", count: 25 }, reward: { money: 500, xp: 800, perk: { effect: "health_boost", seconds: 600, amplifier: 0 } } },
            { id: "starwright_b5", name: "The Long Night", story: "The darkest night of the season. Keep every lamp lit until dawn.", objective: { type: "kill", target: "hostile", count: 120 }, reward: { money: 5000, xp: 2000, perk: { effect: "resistance", seconds: 600, amplifier: 1 } } },
        ],
    },
];
