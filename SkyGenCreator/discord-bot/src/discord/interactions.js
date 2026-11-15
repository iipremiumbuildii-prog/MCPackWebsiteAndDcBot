// Routes slash commands and autocomplete to the command modules. Only our own server is served; any error
// becomes a short private "something went wrong" reply plus a console log line with the stack.

import { error, replyOf, editOf } from "./embeds.js";

export function createRouter(ctx, commands) {
  async function autocomplete(interaction) {
    const cmd = commands.get(interaction.commandName);
    if (!cmd?.autocomplete || interaction.guildId !== ctx.config.guildId) {
      await interaction.respond([]).catch(() => {});
      return;
    }
    try {
      await cmd.autocomplete(interaction, ctx);
    } catch (err) {
      ctx.log.warn(`[discord] autocomplete /${interaction.commandName} failed: ${err?.stack ?? err}`);
      if (!interaction.responded) await interaction.respond([]).catch(() => {});
    }
  }

  async function command(interaction) {
    const name = interaction.commandName;
    const cmd = commands.get(name);
    if (!cmd) {
      await interaction.reply(replyOf(error("Unknown command", "This command is no longer used. The owner can run `npm run register` to refresh the list."))).catch(() => {});
      return;
    }
    if (!interaction.inGuild() || interaction.guildId !== ctx.config.guildId) {
      await interaction.reply(replyOf(error("Wrong server", "This bot only works in its own Discord server."))).catch(() => {});
      return;
    }
    try {
      await cmd.execute(interaction, ctx);
    } catch (err) {
      ctx.log.error(`[discord] /${name} by ${interaction.user?.id} failed: ${err?.stack ?? err}`);
      const embed = error("Something went wrong", "That didn't work because of a bot error. It was logged for the owner. Try again in a moment.");
      try {
        if (interaction.deferred || interaction.replied) await interaction.editReply(editOf(embed));
        else await interaction.reply(replyOf(embed));
      } catch {
        // the interaction expired; nothing else to do
      }
    }
  }

  /**
   * Buttons of a command module that exports BUTTON_PREFIX + onButton (e.g. /generate's Confirm / Cancel).
   * Other buttons (the community module's "sgc:" ones) are left alone.
   */
  async function button(interaction) {
    const id = String(interaction.customId ?? "");
    const mod = [...commands.values()].find((m) => typeof m.onButton === "function" && m.BUTTON_PREFIX && id.startsWith(m.BUTTON_PREFIX));
    if (!mod) return undefined;
    if (!interaction.inGuild?.() || interaction.guildId !== ctx.config.guildId) {
      await interaction.reply(replyOf(error("Wrong server", "This bot only works in its own Discord server."))).catch(() => {});
      return true;
    }
    try {
      await mod.onButton(interaction, ctx);
    } catch (err) {
      ctx.log.error(`[discord] button ${id.split(":").slice(0, 2).join(":")} by ${interaction.user?.id} failed: ${err?.stack ?? err}`);
      const embed = error("Something went wrong", "That didn't work because of a bot error. It was logged for the owner. Try again in a moment.");
      try {
        if (interaction.deferred || interaction.replied) await interaction.editReply({ ...editOf(embed), components: [] });
        else await interaction.reply(replyOf(embed));
      } catch {
        // the interaction expired; nothing else to do
      }
    }
    return true;
  }

  return async function onInteraction(interaction) {
    if (typeof interaction.isAutocomplete === "function" && interaction.isAutocomplete()) return autocomplete(interaction);
    if (typeof interaction.isChatInputCommand === "function" && interaction.isChatInputCommand()) return command(interaction);
    if (typeof interaction.isButton === "function" && interaction.isButton()) return button(interaction);
    return undefined;
  };
}
