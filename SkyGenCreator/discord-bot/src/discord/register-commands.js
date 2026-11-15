// `npm run register` - registers the slash commands in your Discord server. Run it once after setup and
// again after updating the bot. Only needs DISCORD_TOKEN, CLIENT_ID and GUILD_ID.

import { loadConfig } from "../config.js";
import { registerCommands, explainRegisterError } from "./register.js";

async function main() {
  let config;
  try {
    config = loadConfig({ scope: "discord" });
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
    return;
  }
  try {
    const { count, names } = await registerCommands(config);
    console.log(`Registered ${count} slash commands in server ${config.guildId}: /${names.join(", /")}`);
    console.log("They show up right away. If you don't see them, restart your Discord app (Ctrl+R).");
  } catch (err) {
    console.error(explainRegisterError(err));
    process.exitCode = 1;
  }
}

main();
