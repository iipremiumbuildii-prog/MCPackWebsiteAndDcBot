// /give item|money|rank|package - staff deliver things to a player in Minecraft. Target = a linked member
// or a typed Minecraft name. Offline players get it when they join (the game parks it). Every give is
// logged and the reply follows the delivery status.

import { SlashCommandBuilder, InteractionContextType, MessageFlags } from "discord.js";
import { error, replyOf } from "../discord/embeds.js";
import { cleanItemId, cleanChatText, esc, fmtNumber } from "../discord/format.js";
import { requireLevel, isStaff } from "../discord/permissions.js";
import { addTargetOptions, resolveTarget, nameChoices, NAME_OPT } from "../discord/targets.js";
import { runGameCommand } from "../discord/deliver.js";
import { getPackages } from "../discord/settings.js";
import { statusOf } from "../discord/context.js";
import { parseMoney } from "../discord/redeem-grammar.js";

export const MAX_ITEMS = 1000;
export const MAX_MONEY = 1_000_000_000; // the game takes up to 9e13 (BP/scripts/discord/protocol.js MONEY_MAX)
export const NO_PACKAGES = "__none__";
/** Where packages are made in game (the main pack's admin menu). */
export const PACKAGES_MENU = "Admin > Server & Setup > Discord Link > Packages";
const PACKAGES_REFRESH_MS = 10 * 60 * 1000;
const PACKAGES_ASK_GAP_MS = 60 * 1000;

export const COMMON_ITEMS = [
  "diamond", "diamond_block", "emerald", "emerald_block", "gold_ingot", "gold_block", "iron_ingot", "iron_block",
  "netherite_ingot", "netherite_block", "netherite_sword", "netherite_pickaxe", "netherite_axe", "netherite_helmet",
  "netherite_chestplate", "netherite_leggings", "netherite_boots", "diamond_sword", "diamond_pickaxe", "elytra",
  "totem_of_undying", "enchanted_golden_apple", "golden_apple", "experience_bottle", "ender_pearl", "firework_rocket",
  "shulker_box", "beacon", "nether_star", "trident", "mace", "cooked_beef", "bread", "oak_log", "cobblestone",
  "obsidian", "tnt", "name_tag", "saddle", "spawn_egg",
];

export const data = new SlashCommandBuilder()
  .setName("give")
  .setDescription("Staff: give something to a player in Minecraft")
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) =>
    addTargetOptions(
      s
        .setName("item")
        .setDescription("Give an item (inventory full = dropped at their feet)")
        .addStringOption((o) => o.setName("item").setDescription("Item id, e.g. minecraft:diamond").setRequired(true).setMaxLength(64).setAutocomplete(true)),
      "give to",
    )
      .addIntegerOption((o) => o.setName("amount").setDescription(`How many (1-${MAX_ITEMS}, default 1)`).setMinValue(1).setMaxValue(MAX_ITEMS))
      .addStringOption((o) => o.setName("name").setDescription("Optional custom item name").setMaxLength(50))
      .addStringOption((o) => o.setName("lore").setDescription("Optional lore; use | for new lines").setMaxLength(200)),
  )
  .addSubcommand((s) =>
    addTargetOptions(
      s
        .setName("money")
        .setDescription("Give in-game money")
        .addStringOption((o) => o.setName("amount").setDescription("Amount, e.g. 50000, 50k, 1.5m or 1b (max 1b)").setRequired(true).setMaxLength(20)),
      "give to",
    ),
  )
  .addSubcommand((s) =>
    addTargetOptions(
      s
        .setName("rank")
        .setDescription("Give a chat rank")
        .addStringOption((o) => o.setName("rank").setDescription("Rank name as it is in game").setRequired(true).setMaxLength(16)),
      "give to",
    ),
  )
  .addSubcommand((s) =>
    addTargetOptions(
      s
        .setName("package")
        .setDescription(`Give a package (made in game: ${PACKAGES_MENU})`)
        .addStringOption((o) => o.setName("package").setDescription("Package").setRequired(true).setMaxLength(64).setAutocomplete(true)),
      "give to",
    ),
  );

/** Asks the game for its package list when the cache is old (at most once a minute). */
export function refreshPackages(ctx) {
  const { at } = getPackages(ctx);
  const now = Date.now();
  if (now - at < PACKAGES_REFRESH_MS || now - ctx.state.packagesAskedAt < PACKAGES_ASK_GAP_MS) return false;
  if (!statusOf(ctx).connected) return false;
  ctx.state.packagesAskedAt = now;
  try {
    const waiting = ctx.store.queue.list({ status: ["pending", "sent"], type: "packages.list", limit: 1 });
    if (Array.isArray(waiting) && waiting.length) return false; // one request is already on its way
  } catch {
    // ask anyway
  }
  Promise.resolve()
    .then(() => ctx.bridge.send({ type: "packages.list", by: "bot" }))
    .catch((err) => ctx.log.warn(`[discord] couldn't ask for packages: ${err?.message ?? err}`));
  return true;
}

export function findPackage(list, text) {
  const t = String(text ?? "").trim().toLowerCase();
  if (!t) return null;
  return list.find((p) => p.id.toLowerCase() === t) ?? list.find((p) => p.name.toLowerCase() === t) ?? null;
}

function packageChoices(ctx, typed) {
  refreshPackages(ctx);
  const { list } = getPackages(ctx);
  if (!list.length) {
    return [{ name: `No packages yet - create them in game: ${PACKAGES_MENU}`.slice(0, 100), value: NO_PACKAGES }];
  }
  const q = String(typed ?? "").toLowerCase();
  return list
    .filter((p) => p.id.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
    .slice(0, 25)
    .map((p) => ({ name: `${p.name}${p.about ? ` - ${p.about}` : ""}`.slice(0, 100), value: p.id }));
}

function itemChoices(typed) {
  const q = String(typed ?? "").trim().toLowerCase().replace(/^minecraft:/, "");
  const hits = COMMON_ITEMS.filter((i) => i.includes(q)).slice(0, 24).map((i) => ({ name: `minecraft:${i}`, value: `minecraft:${i}` }));
  const clean = cleanItemId(typed);
  if (clean && !hits.some((h) => h.value === clean)) hits.unshift({ name: clean, value: clean });
  return hits.slice(0, 25);
}

export async function autocomplete(interaction, ctx) {
  if (!isStaff(interaction, ctx)) return interaction.respond([]);
  const focused = interaction.options.getFocused(true);
  if (focused.name === "package") return interaction.respond(packageChoices(ctx, focused.value));
  if (focused.name === "item") return interaction.respond(itemChoices(focused.value));
  if (focused.name === NAME_OPT) return interaction.respond(nameChoices(ctx, focused.value));
  return interaction.respond([]);
}

function cleanLore(raw) {
  if (!raw) return undefined;
  const lines = String(raw)
    .split("|")
    .map((l) => cleanChatText(l, 50))
    .filter(Boolean)
    .slice(0, 5);
  return lines.length ? lines : undefined;
}

/** Validates the subcommand's own options -> { fields, title } or { error }. */
export function buildGive(sub, options, ctx) {
  if (sub === "item") {
    const item = cleanItemId(options.getString("item"));
    if (!item) return { error: "That isn't a valid item id. Use something like `minecraft:diamond` or `diamond`." };
    const amount = options.getInteger("amount") ?? 1;
    if (!Number.isInteger(amount) || amount < 1 || amount > MAX_ITEMS) return { error: `Amount must be 1-${MAX_ITEMS}.` };
    const fields = { type: "give.item", item, amount };
    const name = cleanChatText(options.getString("name"), 50);
    if (name) fields.name = name;
    const lore = cleanLore(options.getString("lore"));
    if (lore) fields.lore = lore;
    return { fields, title: "Give item" };
  }
  if (sub === "money") {
    // Same reader as the /generate prompt (money:1.5m), plus thousands separators: "1,000,000" / "1 000".
    const raw = String(options.getString("amount") ?? "").trim();
    const amount = parseMoney(raw.replace(/[\s,_]/g, ""));
    const how = "Type a whole number like `50000`, or use k / m / b: `50k`, `1.5m`, `1b`.";
    if (!amount) return { error: `\`${esc(raw) || "(empty)"}\` isn't an amount of money. ${how}` };
    if (amount > MAX_MONEY) return { error: `\`${esc(raw)}\` is $${fmtNumber(amount)} - the most you can give at once is $${fmtNumber(MAX_MONEY)} (1b).` };
    return { fields: { type: "give.money", amount }, title: "Give money" };
  }
  if (sub === "rank") {
    const rank = String(options.getString("rank") ?? "").trim();
    if (!rank || rank.length > 16 || !/^[A-Za-z0-9 _\-+]+$/.test(rank)) return { error: "Rank names are 1-16 letters, numbers, spaces, _ - +." };
    return { fields: { type: "give.rank", rank }, title: "Give rank" };
  }
  if (sub === "package") {
    const typed = String(options.getString("package") ?? "").trim();
    const { list } = getPackages(ctx);
    if (!typed || typed === NO_PACKAGES) {
      return { error: `There are no packages yet. Create them in game: **${PACKAGES_MENU}**.` };
    }
    const pkg = list.length ? findPackage(list, typed) : { id: typed, name: typed };
    if (!pkg) return { error: `No package called **${esc(typed)}**. Pick one from the list (it comes from the game).` };
    return { fields: { type: "give.package", package: pkg.id }, title: `Give package ${pkg.name}` };
  }
  return { error: "Unknown subcommand." };
}

export async function execute(interaction, ctx) {
  if (!(await requireLevel(interaction, ctx, "staff"))) return;
  const sub = interaction.options.getSubcommand();
  const built = buildGive(sub, interaction.options, ctx);
  if (built.error) {
    await interaction.reply(replyOf(error("Can't give that", built.error)));
    return;
  }
  const t = await resolveTarget(interaction, ctx);
  if (!t.ok) {
    await interaction.reply(replyOf(error("Who?", t.error)));
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await runGameCommand(interaction, ctx, { fields: { ...built.fields, target: t.target }, title: built.title, label: t.label });
}

