// Routes our buttons and select menus (custom ids starting "sgc:") to the features. Slash commands are routed
// by the bot's normal command router; this only handles message components, so the two never overlap.
//   sgc:v[:roleId]      verify button          sgc:va:<userId>     staff "let them in"
//   sgc:rr:t:<roleId>   role toggle button     sgc:rr:s:<panelId>  role select menu

import { handleLetIn, handleVerify } from "./verify.js";
import { handleSelect, handleToggle } from "./roles.js";
import { privateReply } from "./util.js";

export const PREFIX = "sgc:";

export function parseCustomId(id) {
  if (typeof id !== "string" || !id.startsWith(PREFIX) || id.length > 100) return null;
  const p = id.split(":");
  if (p[1] === "v") return { kind: "verify", roleId: p[2] ?? null };
  if (p[1] === "va" && p[2]) return { kind: "letin", userId: p[2] };
  if (p[1] === "rr" && p[2] === "t" && p[3]) return { kind: "toggle", roleId: p[3] };
  if (p[1] === "rr" && p[2] === "s" && p[3]) return { kind: "select", panelId: p[3] };
  return { kind: "unknown" };
}

/** -> async (interaction) => true when the interaction was ours (handled), false otherwise. */
export function createComponentRouter(rt) {
  return async function onComponent(interaction) {
    const parsed = parseCustomId(interaction?.customId);
    if (!parsed) return false;
    const button = typeof interaction.isButton === "function" && interaction.isButton();
    const select = typeof interaction.isStringSelectMenu === "function" && interaction.isStringSelectMenu();
    if (!button && !select) return false;
    if (!interaction.guild || interaction.guildId !== rt.config.guildId) {
      await privateReply(interaction, "error", "Wrong server", "This button only works in its own server.");
      return true;
    }
    try {
      if (button && parsed.kind === "verify") await handleVerify(rt, interaction, parsed.roleId);
      else if (button && parsed.kind === "letin") await handleLetIn(rt, interaction, parsed.userId);
      else if (button && parsed.kind === "toggle") await handleToggle(rt, interaction, parsed.roleId);
      else if (select && parsed.kind === "select") await handleSelect(rt, interaction);
      else await privateReply(interaction, "muted", "Old button", "This button isn't used any more.");
    } catch (err) {
      rt.log.error(`[community] ${interaction.customId} by ${interaction.user?.id} failed: ${err?.stack ?? err}`);
      await privateReply(interaction, "error", "Something went wrong", "That didn't work because of a bot error. It was logged for the owner - try again in a moment.");
    }
    return true;
  };
}
