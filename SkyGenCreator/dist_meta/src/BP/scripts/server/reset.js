// server/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in server automation: the
// prestige level, the nickname (their real name is back above their head at once, or at their next
// join) and the "has been greeted" mark, so the next join is greeted - and runs the first-join
// commands - like a new player's (only while their join count is 1 or less, i.e. when Stats is reset
// too). Broadcasts, the border, events, custom menus and the audit log are admin data and stay.
import { setPlayerData } from "../core/db.js";
import { addResetPart } from "../core/reset.js";
import { clearNick } from "./nick.js";
import { setPrestigeLevel } from "./prestige.js";

addResetPart({ id: "prestige", label: "Prestige (back to 0)", player: (p) => setPrestigeLevel(p, 0) });

addResetPart({ id: "nick", label: "Nickname", world: (t) => clearNick(t.id) });

addResetPart({
    id: "joingreet",
    label: "Join greeting (as new)",
    player: (p) => setPlayerData(p, "srvseen", undefined), // joinleave.js isFirstJoin()
});
