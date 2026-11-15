import { registerModule } from "../core/modules.js";
import { adminMenu, hud, playerMenu } from "./admin.js";
import { initDroppers } from "./droppers.js";
import { initMine } from "./mine.js";
import { initGenReset } from "./reset.js"; // also registers the "Gens" part of /reset
import { initStorage } from "./storage.js";

// Importing these registers the event-chain handlers and the slash commands at module load time,
// which is exactly what rule 1 allows: nothing here touches the world until init().
import "./place.js";
import "./menu.js";
import "./commands.js";

import { enableDropsToInventoryOnce, getGenTypes, migrateGenCap, seedBlockGenPrices } from "./registry.js";
import { setGenProductResolver } from "../core/genitem.js";
import { productOf } from "./levels.js";

// A tagged item sells at the price of what the gen in its tag produces (eco/sell.js priceIdOf), found
// here by the gen's name - every gen name is unique. A deleted type is not found: its items fall back
// to their own price.
setGenProductResolver((name) => {
    const t = getGenTypes().find((x) => x.name === name);
    if (!t) return undefined;
    return t.mode === "drop" ? t.item || productOf(t).id : productOf(t).id;
});

export { countGens, ensureBlockType, getGenType, getGenTypes, isGenBlock, makeGenEgg } from "./registry.js";

registerModule({
    id: "gens",
    init() {
        migrateGenCap(); // once per world: the old default cap of 50 becomes "no limit"
        seedBlockGenPrices(); // once per world: price the blocks the old droppers now grow
        enableDropsToInventoryOnce(); // once per world: mined drops go straight to the inventory
        getGenTypes(); // warm the type table here, not inside the first read-only break event
        initStorage(); // read every region shard into memory - everything else reads that map
        initMine(); // regrowth sweep
        initDroppers(); // machine gens
        initGenReset(); // blocks of reset players' gens that were out of reach
    },
    adminMenu,
    playerMenu,
    hud,
});
