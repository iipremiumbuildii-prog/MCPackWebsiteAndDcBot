// Fakes for the donation items tests (test/donations*.test.js): a text channel whose messages can be fetched,
// edited and deleted, temp catalog files (and the older built-in lists, test/donations.v1.json and v2.json), and a
// ready ctx with a guild holding the donation items, tickets, report and a second channel plus a donator role.

import { after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ChannelType } from "discord.js";
import { createDonations } from "../src/donations/index.js";
import { markerKey } from "../src/donations/posts.js";
import * as setupCmd from "../src/commands/setup.js";
import { setup, fakeInteraction, textOf, BOT_ID, PermissionFlagsBits } from "./commands.fakes.js";

export const DON_CH = "300000000000000020";
export const OTHER_CH = "300000000000000021";
export const TICKETS_CH = "300000000000000022";
export const REPORT_CH = "300000000000000023";
export const ROLE2 = "200000000000000020";
export const STRANGER = "400000000000000077";
export const MANAGER = { perms: [PermissionFlagsBits.ManageGuild] };
/** The posts of the built-in list, in channel order: the how-to-buy post, then every item. */
export const ORDER = ["header", "donator-1", "donator-2", "donator-3", "custom-tag", "tag-change", "class-hollowborn", "class-galeborn", "class-starwright"];
/** The first built-in list exactly as the bot wrote it to data/donations.json (version 1, before "defaultsVersion"). */
export const V1_FILE = fileURLToPath(new URL("./donations.v1.json", import.meta.url));
export const V1_ORDER = ["header", "donator-1", "donator-2", "donator-3", "custom-tag", "tag-change"];
/** The second built-in list exactly as the bot wrote it (version 2: perk-pass tiers + the paid classes; same posts as ORDER). */
export const V2_FILE = fileURLToPath(new URL("./donations.v2.json", import.meta.url));
export const unknown = () => Object.assign(new Error("Unknown Message"), { code: 10008, status: 404 });
/** What discord.js throws for a Discord outage or a timed-out request: not "the message is gone". */
export const outage = () => Object.assign(new Error("Service Unavailable"), { status: 503 });

/** A text channel whose messages can be fetched (one by id, or the last N), edited and deleted. */
export function textChannel(id, name, { missing = [] } = {}) {
  const msgs = new Map(); // insertion order = channel order
  let n = 0;
  const ch = {
    id,
    name,
    type: ChannelType.GuildText,
    log: [],
    permissionsFor: () => ({ has: (flag) => !missing.includes(flag) }),
    toString: () => `<#${id}>`,
    messages: {
      async fetch(arg) {
        if (typeof arg === "string" || arg?.message) {
          const m = msgs.get(typeof arg === "string" ? arg : arg.message);
          if (!m) throw unknown();
          return m;
        }
        return new Map([...msgs].reverse().slice(0, arg?.limit ?? 50));
      },
    },
    async send(p) {
      const m = ch.mk(p);
      ch.log.push(["send", markerKey(m)]);
      return m;
    },
    mk(p, author = BOT_ID) {
      const m = {
        id: `5${id.slice(-3)}000000000${String(++n).padStart(5, "0")}`,
        channelId: id,
        author: { id: author },
        embeds: (p.embeds ?? []).map((e) => e.toJSON?.() ?? e),
        components: p.components ?? [],
        async edit(q) {
          if (!msgs.has(m.id)) throw unknown();
          m.embeds = q.embeds.map((e) => e.toJSON?.() ?? e);
          m.components = q.components ?? [];
          ch.log.push(["edit", markerKey(m)]);
          return m;
        },
        async delete() {
          if (!msgs.has(m.id)) throw unknown();
          msgs.delete(m.id);
          ch.log.push(["delete", markerKey(m)]);
        },
      };
      msgs.set(m.id, m);
      return m;
    },
    keys: () => [...msgs.values()].map((m) => markerKey(m) ?? `other:${m.author.id}`),
    byKey: (k) => [...msgs.values()].find((m) => markerKey(m) === k),
    text: (k) => textOf({ embeds: [ch.byKey(k)?.embeds[0]] }),
  };
  return ch;
}

const tmpDirs = [];
after(() => {
  for (const dir of tmpDirs) fs.rmSync(dir, { recursive: true, force: true });
});

export function tmpFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-donations-"));
  tmpDirs.push(dir);
  return path.join(dir, "donations.json");
}

/** Writes a changed copy of the catalog file (and moves its time stamp so the minute check sees it). */
export function editFile(file, fn) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  fn(data);
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  const t = new Date(Date.now() + Math.floor(Math.random() * 1e6));
  fs.utimesSync(file, t, t);
}

/** ctx with a guild holding the donation items, tickets, report and a second channel, and a donator role. */
export function world({ file = null, missing = [] } = {}) {
  const w = setup();
  w.ctx.client.user = { id: BOT_ID };
  w.don = textChannel(DON_CH, "💲・donation-items", { missing });
  w.other = textChannel(OTHER_CH, "shop-two");
  const list = [w.don, w.other, textChannel(TICKETS_CH, "🎫・tickets"), textChannel(REPORT_CH, "❗・report")];
  const map = new Map(list.map((c) => [c.id, c]));
  w.guild.channels = { cache: map, fetch: async (id) => map.get(id) ?? Promise.reject(new Error("Unknown Channel")) };
  w.guild.roles.cache.set(ROLE2, { id: ROLE2, name: "💰・2ND LEVEL DONATOR", permissions: { has: () => false } });
  for (const c of list) w.ctx.client.channels.cache.set(c.id, c);
  w.d = createDonations(w.ctx, { file });
  w.ctx.donations = w.d;
  w.run = async (sub, opts = {}) => {
    const i = fakeInteraction({ name: "setup", sub, opts, guild: w.guild, ...MANAGER });
    await setupCmd.execute(i, w.ctx);
    return textOf(i.last()[1]);
  };
  return w;
}
