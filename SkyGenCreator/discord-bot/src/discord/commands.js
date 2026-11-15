// The list of slash commands. Static imports (no folder scanning) so a stray file can never become a command.

import * as connect from "../commands/connect.js";
import * as unlink from "../commands/unlink.js";
import * as whois from "../commands/whois.js";
import * as status from "../commands/status.js";
import * as online from "../commands/online.js";
import * as give from "../commands/give.js";
import * as mcban from "../commands/mcban.js";
import * as mcunban from "../commands/mcunban.js";
import * as mckick from "../commands/mckick.js";
import * as consoleCmd from "../commands/console.js";
import * as delivery from "../commands/delivery.js";
import * as setup from "../commands/setup.js";
import * as generate from "../commands/generate.js";
import * as codes from "../commands/codes.js";
import * as invsee from "../commands/invsee.js";

export const COMMAND_MODULES = Object.freeze([connect, unlink, whois, status, online, give, mcban, mcunban, mckick, consoleCmd, delivery, setup, generate, codes, invsee]);

/** name -> module ({ data, execute, autocomplete? }). Throws on a duplicate or malformed module. */
export function loadCommands(modules = COMMAND_MODULES) {
  const map = new Map();
  for (const mod of modules) {
    const name = mod?.data?.name;
    if (!name || typeof mod.execute !== "function") throw new Error(`command module is missing data or execute (${name ?? "?"})`);
    if (map.has(name)) throw new Error(`two commands are called /${name}`);
    map.set(name, mod);
  }
  return map;
}

/** JSON bodies for the Discord API (validated by discord.js builders). */
export function commandBodies(modules = COMMAND_MODULES) {
  return [...loadCommands(modules).values()].map((m) => m.data.toJSON());
}
