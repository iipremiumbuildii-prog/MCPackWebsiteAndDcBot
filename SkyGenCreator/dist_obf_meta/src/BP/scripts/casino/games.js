// casino/games.js - one import per game file. Each casino/<game>.js calls registerGame() from ./core.js
// when it is imported; the Casino list shows them by their `order`, then in the order imported here.
// Add a line when a game file exists (an import of a missing file stops the whole pack loading).
// roulette.js is not imported yet: its screen test still fails (money and odds tests pass).
import "./mines.js";
import "./tower.js";
import "./blackjack.js";
import "./craps.js";
import "./dice.js";
import "./slots.js";
import "./hilo.js";
