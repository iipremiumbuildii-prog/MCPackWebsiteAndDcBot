// /whois - shows a link. Members: themselves. Staff: anyone, by member or Minecraft name.

import { SlashCommandBuilder, InteractionContextType } from "discord.js";
import { info, error, replyOf, field } from "../discord/embeds.js";
import { esc, ts, cleanMcName } from "../discord/format.js";
import { isStaff } from "../discord/permissions.js";
import { MEMBER_OPT, NAME_OPT, nameChoices } from "../discord/targets.js";
import { statusOf } from "../discord/context.js";

export const data = new SlashCommandBuilder()
  .setName("whois")
  .setDescription("Show which Minecraft account is linked (yours, or anyone's for staff)")
  .setContexts(InteractionContextType.Guild)
  .addUserOption((o) => o.setName(MEMBER_OPT).setDescription("Staff: a Discord member"))
  .addStringOption((o) => o.setName(NAME_OPT).setDescription("Staff: a Minecraft name").setMaxLength(32).setAutocomplete(true));

export async function autocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx)) return interaction.respond([]);
  return interaction.respond(nameChoices(ctx, interaction.options.getFocused()));
}

function linkCard(link, { staff, online }) {
  const fields = [
    field("Discord", link.discordId ? `<@${link.discordId}>` : "-"),
    field("Minecraft", esc(link.name)),
    field("Linked", ts(link.at)),
    field("In game now", online ? "Yes" : "No"),
  ];
  if (staff && link.playerId) fields.push(field("Player id", `\`${link.playerId}\``, false));
  return info("Linked account", undefined, fields);
}

export async function execute(interaction, ctx) {
  const user = interaction.options.getUser(MEMBER_OPT);
  const rawName = interaction.options.getString(NAME_OPT);
  const staff = isStaff(interaction, ctx);
  const asksOther = (user && user.id !== interaction.user.id) || Boolean(rawName);
  if (asksOther && !staff) {
    await interaction.reply(replyOf(error("Not allowed", "Only staff can look up other people. Use **/whois** with no options to see your own link.")));
    return;
  }
  if (user && rawName) {
    await interaction.reply(replyOf(error("Pick one", "Use a member **or** a Minecraft name, not both.")));
    return;
  }

  const names = (statusOf(ctx).names ?? []).map((n) => n.toLowerCase());
  let link = null;
  let missing = "";
  if (rawName) {
    const name = cleanMcName(rawName);
    if (!name) {
      await interaction.reply(replyOf(error("Bad name", "That doesn't look like a Minecraft name.")));
      return;
    }
    link = await ctx.store.links.byName(name);
    missing = `**${esc(name)}** isn't linked to any Discord account.`;
  } else {
    const who = user ?? interaction.user;
    link = await ctx.store.links.byDiscord(who.id);
    missing = who.id === interaction.user.id ? "You haven't linked a Minecraft account yet. Use **/connect** to get a code." : `<@${who.id}> hasn't linked a Minecraft account.`;
  }
  if (!link) {
    await interaction.reply(replyOf(info("Not linked", missing)));
    return;
  }
  const online = names.includes(String(link.name).toLowerCase());
  await interaction.reply(replyOf(linkCard(link, { staff, online })));
}
