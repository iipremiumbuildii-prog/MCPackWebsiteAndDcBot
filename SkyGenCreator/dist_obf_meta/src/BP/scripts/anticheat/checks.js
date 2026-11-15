// anticheat/checks.js - every check file, imported once. Each one calls registerCheck() at import
// time (no world access) and subscribes its events in its init(), which core runs after worldLoad.
import "./combat.js";
import "./movement.js";
import "./blocks.js";
import "./items.js";
import "./chat.js";
