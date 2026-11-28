// SERVER-SIDE source of truth. The key is the website's "ref" (see CONFIG.shop in public/site.js);
// the browser only ever sends that ref, and the price charged comes from here.
//
//  priceCents : what Stripe charges (the site's displayed price is synced from this)
//  roleEnv    : name of a wrangler var holding a Discord role ID to grant right after payment (optional)
//  manual     : true = payment is automated but staff finish the order in a ticket (custom chat tags)
//  gamePackage: id of the IN-GAME package the Discord bot gives after payment (/give package). These are the
//               donation presets the game pack installs itself: donator_1..3 and class_<classid>.
//               Missing = the ref with "-" turned into "_". Not used for manual items.
//  commands   : unused when the Discord bot delivers (kept for custom setups).

// Every enchanted book costs the same. Change this one number and every book below follows it.
// Stripe cannot charge less than 50 cents, so this is the floor for a paid item.
export const BOOK_PRICE_CENTS = 50;

export default {
  'donator-1': { id: 'donator-1', name: 'Donator I', oneTime: true, priceCents: 499, roleEnv: 'ROLE_DONATOR_1', gamePackage: 'donator_1', commands: [] },
  'donator-2': { id: 'donator-2', name: 'Donator II', oneTime: true, priceCents: 999, roleEnv: 'ROLE_DONATOR_2', gamePackage: 'donator_2', commands: [] },
  'donator-3': { id: 'donator-3', name: 'Donator III', oneTime: true, priceCents: 1999, roleEnv: 'ROLE_DONATOR_3', gamePackage: 'donator_3', commands: [] },
  // Delivered automatically: the game opens a form after payment and the player types the tag.
  'custom-tag': { id: 'custom-tag', name: 'Custom Chat Tag', oneTime: true, priceCents: 799, gamePackage: 'custom_tag', commands: [] },
  'tag-change': { id: 'tag-change', name: 'Custom Tag Change', priceCents: 199, gamePackage: 'tag_change', commands: [] },
  'class-hollowborn': { id: 'class-hollowborn', name: 'Hollowborn Class', priceCents: 499, oneTime: true, gamePackage: 'class_hollowborn', commands: [] },
  'class-galeborn': { id: 'class-galeborn', name: 'Galeborn Class', priceCents: 499, oneTime: true, gamePackage: 'class_galeborn', commands: [] },
  'class-starwright': { id: 'class-starwright', name: 'Starwright Class', priceCents: 499, oneTime: true, gamePackage: 'class_starwright', commands: [] },
  'class-stormveil': { id: 'class-stormveil', name: 'Stormveil Class', priceCents: 499, oneTime: true, gamePackage: 'class_stormveil', commands: [] },
  'class-mirrorkin': { id: 'class-mirrorkin', name: 'Mirrorkin Class', priceCents: 499, oneTime: true, gamePackage: 'class_mirrorkin', commands: [] },
  'class-ashwarden': { id: 'class-ashwarden', name: 'Ashwarden Class', priceCents: 499, oneTime: true, gamePackage: 'class_ashwarden', commands: [] },
  'class-brinecaller': { id: 'class-brinecaller', name: 'Brinecaller Class', priceCents: 499, oneTime: true, gamePackage: 'class_brinecaller', commands: [] },
  'class-thornwake': { id: 'class-thornwake', name: 'Thornwake Class', priceCents: 499, oneTime: true, gamePackage: 'class_thornwake', commands: [] },
  'class-emberdrake': { id: 'class-emberdrake', name: 'Emberdrake Class', priceCents: 499, oneTime: true, gamePackage: 'class_emberdrake', commands: [] },
  'class-gravemind': { id: 'class-gravemind', name: 'Gravemind Class', priceCents: 499, oneTime: true, gamePackage: 'class_gravemind', commands: [] },
  'class-sableblade': { id: 'class-sableblade', name: 'Sableblade Class', priceCents: 499, oneTime: true, gamePackage: 'class_sableblade', commands: [] },
  'class-skyrend': { id: 'class-skyrend', name: 'Skyrend Class', priceCents: 499, oneTime: true, gamePackage: 'class_skyrend', commands: [] },
  'class-wardsmith': { id: 'class-wardsmith', name: 'Wardsmith Class', priceCents: 499, oneTime: true, gamePackage: 'class_wardsmith', commands: [] },
  'class-nightjar': { id: 'class-nightjar', name: 'Nightjar Class', priceCents: 499, oneTime: true, gamePackage: 'class_nightjar', commands: [] },
  'class-bloodoath': { id: 'class-bloodoath', name: 'Bloodoath Class', priceCents: 499, oneTime: true, gamePackage: 'class_bloodoath', commands: [] },
  'key-common-1': { id: 'key-common-1', name: 'Common Crate Key', priceCents: 99, gamePackage: 'key_common_1', commands: [] },
  'key-uncommon-1': { id: 'key-uncommon-1', name: 'Uncommon Crate Key', priceCents: 149, gamePackage: 'key_uncommon_1', commands: [] },
  'key-rare-1': { id: 'key-rare-1', name: 'Rare Crate Key', priceCents: 249, gamePackage: 'key_rare_1', commands: [] },
  'key-super-rare-1': { id: 'key-super-rare-1', name: 'Super Rare Crate Key', priceCents: 399, gamePackage: 'key_super_rare_1', commands: [] },
  'key-epic-1': { id: 'key-epic-1', name: 'Epic Crate Key', priceCents: 599, gamePackage: 'key_epic_1', commands: [] },
  'key-legendary-1': { id: 'key-legendary-1', name: 'Legendary Crate Key', priceCents: 799, gamePackage: 'key_legendary_1', commands: [] },
  'key-mythic-1': { id: 'key-mythic-1', name: 'Mythic Crate Key', priceCents: 999, gamePackage: 'key_mythic_1', commands: [] },
  'key-secret-1': { id: 'key-secret-1', name: 'Secret Crate Key', priceCents: 1299, gamePackage: 'key_secret_1', commands: [] },
  'key-common-5': { id: 'key-common-5', name: 'Common Crate Keys x5', priceCents: 459, gamePackage: 'key_common_5', commands: [] },
  'key-uncommon-5': { id: 'key-uncommon-5', name: 'Uncommon Crate Keys x5', priceCents: 689, gamePackage: 'key_uncommon_5', commands: [] },
  'key-rare-5': { id: 'key-rare-5', name: 'Rare Crate Keys x5', priceCents: 1149, gamePackage: 'key_rare_5', commands: [] },
  'key-super-rare-5': { id: 'key-super-rare-5', name: 'Super Rare Crate Keys x5', priceCents: 1839, gamePackage: 'key_super_rare_5', commands: [] },
  'key-epic-5': { id: 'key-epic-5', name: 'Epic Crate Keys x5', priceCents: 2759, gamePackage: 'key_epic_5', commands: [] },
  'key-legendary-5': { id: 'key-legendary-5', name: 'Legendary Crate Keys x5', priceCents: 3679, gamePackage: 'key_legendary_5', commands: [] },
  'key-mythic-5': { id: 'key-mythic-5', name: 'Mythic Crate Keys x5', priceCents: 4599, gamePackage: 'key_mythic_5', commands: [] },
  'key-secret-5': { id: 'key-secret-5', name: 'Secret Crate Keys x5', priceCents: 5979, gamePackage: 'key_secret_5', commands: [] },
  'key-common-10': { id: 'key-common-10', name: 'Common Crate Keys x10', priceCents: 839, gamePackage: 'key_common_10', commands: [] },
  'key-uncommon-10': { id: 'key-uncommon-10', name: 'Uncommon Crate Keys x10', priceCents: 1269, gamePackage: 'key_uncommon_10', commands: [] },
  'key-rare-10': { id: 'key-rare-10', name: 'Rare Crate Keys x10', priceCents: 2119, gamePackage: 'key_rare_10', commands: [] },
  'key-super-rare-10': { id: 'key-super-rare-10', name: 'Super Rare Crate Keys x10', priceCents: 3389, gamePackage: 'key_super_rare_10', commands: [] },
  'key-epic-10': { id: 'key-epic-10', name: 'Epic Crate Keys x10', priceCents: 5089, gamePackage: 'key_epic_10', commands: [] },
  'key-legendary-10': { id: 'key-legendary-10', name: 'Legendary Crate Keys x10', priceCents: 6789, gamePackage: 'key_legendary_10', commands: [] },
  'key-mythic-10': { id: 'key-mythic-10', name: 'Mythic Crate Keys x10', priceCents: 8489, gamePackage: 'key_mythic_10', commands: [] },
  'key-secret-10': { id: 'key-secret-10', name: 'Secret Crate Keys x10', priceCents: 11039, gamePackage: 'key_secret_10', commands: [] },
  'money-25k': { id: 'money-25k', name: '25,000 In-game Money', priceCents: 299, gamePackage: 'money_25k', commands: [] },
  'money-100k': { id: 'money-100k', name: '100,000 In-game Money', priceCents: 999, gamePackage: 'money_100k', commands: [] },
  'money-500k': { id: 'money-500k', name: '500,000 In-game Money', priceCents: 3999, gamePackage: 'money_500k', commands: [] },
  'enderchest-3': { id: 'enderchest-3', name: 'Ender Chest Slots +3', priceCents: 399, gamePackage: 'enderchest_3', commands: [] },
  'pass-autosell-7': { id: 'pass-autosell-7', name: 'Auto-Sell Pass (7 days)', priceCents: 199, gamePackage: 'pass_autosell_7', commands: [] },
  'pass-haste-7': { id: 'pass-haste-7', name: 'Haste Pass (7 days)', priceCents: 199, gamePackage: 'pass_haste_7', commands: [] },

  // bigger money packs
  'money-1m': { id: 'money-1m', name: '1,000,000 In-game Money', priceCents: 4999, gamePackage: 'money_1m', commands: [] },
  'money-5m': { id: 'money-5m', name: '5,000,000 In-game Money', priceCents: 14999, gamePackage: 'money_5m', commands: [] },
  'money-10m': { id: 'money-10m', name: '10,000,000 In-game Money', priceCents: 24999, gamePackage: 'money_10m', commands: [] },

  // experience
  'xp-1k': { id: 'xp-1k', name: '1,000 XP', priceCents: 50, gamePackage: 'xp_1k', commands: [] },
  'xp-10k': { id: 'xp-10k', name: '10,000 XP', priceCents: 200, gamePackage: 'xp_10k', commands: [] },
  'xp-50k': { id: 'xp-50k', name: '50,000 XP', priceCents: 899, gamePackage: 'xp_50k', commands: [] },

  // enchanted books
  'book-sharpness5': { id: 'book-sharpness5', name: 'Sharpness V Book', priceCents: BOOK_PRICE_CENTS, gamePackage: 'book_sharpness5', commands: [] },
  'book-efficiency5': { id: 'book-efficiency5', name: 'Efficiency V Book', priceCents: BOOK_PRICE_CENTS, gamePackage: 'book_efficiency5', commands: [] },
  'book-protection4': { id: 'book-protection4', name: 'Protection IV Book', priceCents: BOOK_PRICE_CENTS, gamePackage: 'book_protection4', commands: [] },
  'book-unbreaking3': { id: 'book-unbreaking3', name: 'Unbreaking III Book', priceCents: BOOK_PRICE_CENTS, gamePackage: 'book_unbreaking3', commands: [] },
  'book-mending': { id: 'book-mending', name: 'Mending Book', priceCents: BOOK_PRICE_CENTS, gamePackage: 'book_mending', commands: [] },

  // more effect passes
  'pass-speed-7': { id: 'pass-speed-7', name: 'Speed Pass (7 days)', priceCents: 199, gamePackage: 'pass_speed_7', commands: [] },
  'pass-nightvision-7': { id: 'pass-nightvision-7', name: 'Night Vision Pass (7 days)', priceCents: 199, gamePackage: 'pass_nightvision_7', commands: [] },
  'pass-jump-7': { id: 'pass-jump-7', name: 'Jump Boost Pass (7 days)', priceCents: 149, gamePackage: 'pass_jump_7', commands: [] },
  'pass-fireres-7': { id: 'pass-fireres-7', name: 'Fire Resistance Pass (7 days)', priceCents: 149, gamePackage: 'pass_fireres_7', commands: [] },
  'pass-waterbreath-7': { id: 'pass-waterbreath-7', name: 'Water Breathing Pass (7 days)', priceCents: 149, gamePackage: 'pass_waterbreath_7', commands: [] },
  'pass-doubledrops-7': { id: 'pass-doubledrops-7', name: 'Double Drops Pass (7 days)', priceCents: 499, gamePackage: 'pass_doubledrops_7', commands: [] },
  'pass-sellboost-7': { id: 'pass-sellboost-7', name: 'Sell Boost Pass (7 days)', priceCents: 499, gamePackage: 'pass_sellboost_7', commands: [] },

  // plot upgrades built by the pack's own plot code
  'plot-upgrade-1': { id: 'plot-upgrade-1', name: 'Plot Upgrade', priceCents: 499, gamePackage: 'plot_upgrade_1', commands: [] },
  'plot-upgrade-3': { id: 'plot-upgrade-3', name: 'Plot Upgrades x3', priceCents: 1299, gamePackage: 'plot_upgrade_3', commands: [] },

  // temporary in-game discounts
  'discount-1h': { id: 'discount-1h', name: '10% Off Pass (1 hour)', priceCents: 199, gamePackage: 'discount_1h', commands: [] },
  'discount-6h': { id: 'discount-6h', name: '10% Off Pass (6 hours)', priceCents: 799, gamePackage: 'discount_6h', commands: [] },
  'discount-24h': { id: 'discount-24h', name: '25% Off Pass (24 hours)', priceCents: 2499, gamePackage: 'discount_24h', commands: [] },
};
