// we/reset.js - the WorldEdit part of /reset (core/reset.js): the player's undo/redo history, their
// clipboard, selection and brush settings. History, clipboard and selection only live in memory while
// the server runs (and are dropped when the player leaves), so the world step only matters for a
// player who is online; the brush lives on the player. Saved schematics are named, shared by every
// admin and have no owner, so they are kept.
import { addResetPart } from "../core/reset.js";
import { clearBrush, forgetBrushPlayer } from "./brush.js";
import { dropClip } from "./clipboard.js";
import { clearHistory } from "./history.js";
import { forgetPlayer } from "./selection.js";

addResetPart({
    id: "worldedit",
    label: "WorldEdit (undo history, clipboard, selection, brush)",
    order: 60,
    world: (t) => {
        clearHistory(t.id);
        dropClip(t.id);
        forgetPlayer(t.id);
        forgetBrushPlayer(t.id);
    },
    player: (p) => clearBrush(p),
});
