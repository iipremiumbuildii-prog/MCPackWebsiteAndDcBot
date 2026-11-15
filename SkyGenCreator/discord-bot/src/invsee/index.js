// /invsee's picture maker, shared by the command: finds and opens the texture packs once (on first use, so a
// bot that never runs /invsee never reads them), loads the game font, keeps the item pictures in memory.
//
//   createInvsee({ setting, root, log, scale }) -> { open() -> Promise<{ source, font, icons, dirs }>,
//                                                   render(data, { now }) -> Promise<{ png, width, height }> }
// setting = config.invseeTextures (see packs.js findPackDirs).

import { PACKAGE_ROOT } from "../config.js";
import { createIcons } from "./icons.js";
import { loadFont } from "./mcfont.js";
import { findPackDirs, openPacks } from "./packs.js";
import { renderInventory, SCALE } from "./render.js";

export function createInvsee({ setting = "", root = PACKAGE_ROOT, log = null, scale = SCALE } = {}) {
  let ready = null;

  function open() {
    ready ??= (async () => {
      const { dirs, notes } = findPackDirs(setting, { root });
      for (const n of notes) log?.info?.(`[invsee] ${n}`);
      let source = null;
      try {
        source = dirs.length ? openPacks(dirs) : null;
      } catch (err) {
        log?.warn?.(`[invsee] couldn't read the texture packs (${err?.message ?? err}) - items are drawn as tiles`);
      }
      const font = await loadFont(source);
      return { source, font, icons: createIcons(source, { scale }), dirs };
    })();
    return ready;
  }

  return {
    open,
    async render(data, { now = Date.now() } = {}) {
      const { icons, font } = await open();
      return renderInventory(data, { icons, font, scale, now });
    },
  };
}
