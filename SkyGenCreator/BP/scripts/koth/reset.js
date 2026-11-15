// koth/reset.js - what /reset (core/reset.js, staff/reset.js) wipes in KOTH / AFK zones: today's AFK
// reward count and any AFK countdown running. A hill they hold right now is left to the game (they
// keep it only while they stand on it). Hills, zones and settings are admin data and stay.
import { addResetPart } from "../core/reset.js";
import { forgetAfk } from "./afk.js";

addResetPart({ id: "koth", label: "AFK rewards today", player: (p) => forgetAfk(p) });
