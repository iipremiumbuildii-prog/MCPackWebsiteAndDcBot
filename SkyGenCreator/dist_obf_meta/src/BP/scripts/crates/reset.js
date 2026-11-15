// crates/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in crates: the virtual keys the
// player holds and wins rolled but not handed over yet. NOT the used-code record (codes.js): keeping
// it stops a reset player using a one-time crate code twice. Physical key items are inventory.
import { addResetPart } from "../core/reset.js";
import { clearVirtualKeys, takeAllPending } from "./store.js";

addResetPart({
    id: "crates",
    label: "Crate keys & unclaimed wins",
    world: (t) => takeAllPending(t.id), // taken out of the store and dropped
    player: (p) => clearVirtualKeys(p),
});
