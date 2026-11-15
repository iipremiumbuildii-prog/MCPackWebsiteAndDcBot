// /unlink - removes your own link (staff: anyone's). Tells the game (unlink command), removes the linked
// role and logs it.

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { ok, info, error, replyOf, editOf, field, makeEmbed } from "../discord/embeds.js";
import { esc, actorTag } from "../discord/format.js";
import { isStaff } from "../discord/permissions.js";
import { removeLinkedRole } from "../discord/roles.js";

export const data = new SlashCommandBuilder()
  .setName("unlink")
  .setDescription("Unlink your Minecraft account from Discord")
  .setContexts(InteractionContextType.Guild)
  .addUserOption((o) => o.setName("member").setDescription("Staff only: unlink someone else"));

export async function execute(interaction, ctx) {
  const other = interaction.options.getUser("member");
  const self = !other || other.id === interaction.user.id;
  if (!self && !isStaff(interaction, ctx)) {
    await interaction.reply(replyOf(error("Not allowed", "Only staff can unlink someone else. Use **/unlink** without a member to unlink yourself.")));
    return;
  }
  const targetUser = self ? interaction.user : other;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const link = await ctx.store.links.byDiscord(targetUser.id);
  if (!link) {
    const text = self ? "You don't have a linked Minecraft account. Use **/connect** to link one." : `<@${targetUser.id}> has no linked Minecraft account.`;
    await interaction.editReply(editOf(info("Not linked", text)));
    return;
  }

  await ctx.store.links.remove(targetUser.id);
  try {
    await ctx.bridge.send({ type: "unlink", playerId: link.playerId, by: actorTag(interaction.user) });
  } catch (err) {
    ctx.log.warn(`[discord] couldn't tell the game about the unlink of ${link.name}: ${err?.message ?? err}`);
  }
  const roleOk = await removeLinkedRole(ctx, targetUser.id, interaction.guild);

  const fields = [field("Discord", `<@${targetUser.id}>`), field("Minecraft", esc(link.name))];
  if (!self) fields.push(field("By", `<@${interaction.user.id}>`));
  void ctx.audit.send(makeEmbed("muted", "Account unlinked", undefined, fields));

  const text = self
    ? `Your Discord is no longer linked to **${esc(link.name)}**. Use **/connect** any time to link again.`
    : `<@${targetUser.id}> is no longer linked to **${esc(link.name)}**.`;
  const extra = roleOk ? [] : [field("Role", "Couldn't remove the linked role - check that the bot's role is above it.", false)];
  await interaction.editReply(editOf(ok("Unlinked", text, extra)));
}
