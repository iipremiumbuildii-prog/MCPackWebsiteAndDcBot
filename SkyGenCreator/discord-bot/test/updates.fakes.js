// Test doubles for the update log (discord/updates.js): text channels with a message history, ping roles, a
// changelog file in a temp folder and a ready ctx with the server's real channel names. (Not a test file itself.)

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ChannelType } from "discord.js";
import { publishUpdates } from "../src/discord/updates.js";
import { updateMessages } from "../src/discord/changelog.js";
import { setup, silentLog, BOT_ID, GUILD, PermissionFlagsBits } from "./commands.fakes.js";

export const DISCORD_CH = "310000000000000001";
export const GAME_CH = "310000000000000002";
export const REPORT_CH = "310000000000000003";
export const OTHER_CH = "310000000000000004";
export const DISCORD_PING = "320000000000000001";
export const REALM_PING = "320000000000000002";
export const MANAGER = { perms: [PermissionFlagsBits.ManageGuild] };
/** The owner's update channels, as they are named now (the game one was "🎮🆕・realm-updates" before). */
export const NAMES = Object.freeze({ discord: "🌐🆕・discord-updates", game: "🎮🆕・game-updates" });

/** A text channel whose messages can be fetched (by id or the last N), edited and deleted. `editLog`: every edit. */
export function textChannel(id, name, { missing = [] } = {}) {
  const msgs = new Map();
  let n = 0;
  const ch = {
    id,
    name,
    type: ChannelType.GuildText,
    sent: [],
    edits: 0,
    editLog: [],
    permissionsFor: () => ({ has: (flag) => !missing.includes(flag) }),
    toString: () => `<#${id}>`,
    messages: {
      cache: new Map(),
      async fetch(arg) {
        if (typeof arg === "string") {
          if (!msgs.has(arg)) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
          return msgs.get(arg);
        }
        return new Map([...msgs].reverse().slice(0, arg?.limit ?? 50));
      },
    },
    async send(p) {
      ch.sent.push(p);
      return ch.mk(p);
    },
    /** A message in this channel (by the bot unless `author` says otherwise); `id` picks its id. */
    mk(p, author = BOT_ID, msgId = null) {
      const m = {
        id: msgId ?? `${id.slice(0, 4)}0000000000${String(++n).padStart(4, "0")}`,
        channelId: id,
        author: { id: author },
        payload: p,
        embeds: (p.embeds ?? []).map((e) => e.data ?? e),
        async edit(q) {
          if (!msgs.has(m.id)) throw Object.assign(new Error("Unknown Message"), { code: 10008 });
          ch.edits++;
          ch.editLog.push(q);
          m.payload = { ...m.payload, ...q };
          m.embeds = q.embeds.map((e) => structuredClone(e.data ?? e));
          return m;
        },
        async delete() {
          msgs.delete(m.id);
        },
      };
      msgs.set(m.id, m);
      return m;
    },
    all: () => [...msgs.values()],
  };
  return ch;
}

export const role = (id, name, extra = {}) => ({ id, name, mentionable: true, managed: false, toString: () => `<@&${id}>`, ...extra });

const tempDirs = [];
/** Deletes the temp folders of changelogFile(); call it from after(). */
export function removeTempDirs() {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
}

/** A changelog file in a temp folder. entries: [{ version, date?, discord?, game? }] */
export function changelogFile(entries) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sg-changelog-"));
  tempDirs.push(dir);
  const file = path.join(dir, "changelog.json");
  fs.writeFileSync(file, JSON.stringify({ entries }));
  return file;
}

/** An entry in the old flat format (every line is a main line). */
export const entry = (version, extra = {}) => ({ version, date: "2026-10-04", discord: [`Discord change in ${version}`], game: [`Game change in ${version}`], ...extra });

/** ctx with the server's real channel and role names, a bot user, and a changelog file. */
export function world({ entries = [entry("1.1.0", { discord: ["🎫 Tickets in {#report}", "Plain line"] })], store, warnings = [], gameName = NAMES.game } = {}) {
  const w = setup();
  if (store) {
    w.store = store;
    w.ctx.store = store;
  }
  w.ctx.log = { ...silentLog, warn: (m) => warnings.push(m), info() {} };
  w.warnings = warnings;
  w.ctx.client.user = { id: BOT_ID };
  w.discordCh = textChannel(DISCORD_CH, NAMES.discord);
  w.gameCh = textChannel(GAME_CH, gameName);
  w.reportCh = textChannel(REPORT_CH, "❗・report");
  w.otherCh = textChannel(OTHER_CH, "📣・announcements");
  const chans = [w.discordCh, w.gameCh, w.reportCh, w.otherCh];
  w.guild.channels = { cache: new Map(chans.map((c) => [c.id, c])) };
  for (const c of chans) w.ctx.client.channels.cache.set(c.id, c);
  w.guild.roles.cache = new Map([
    [GUILD, role(GUILD, "@everyone")],
    [DISCORD_PING, role(DISCORD_PING, "🆙・Discord Update Ping")],
    [REALM_PING, role(REALM_PING, "🆙・Realm Update Ping")],
  ]);
  w.file = changelogFile(entries);
  w.publish = (opts = {}) => publishUpdates(w.ctx, { file: w.file, ...opts });
  return w;
}

/** Every payload must ping at most one role and never everyone. */
export function assertSafeMentions(channels) {
  for (const ch of channels) {
    for (const p of [...ch.sent, ...ch.editLog]) {
      assert.deepEqual(p.allowedMentions.parse, [], "no @everyone / @here / user parsing");
      assert.ok(!(p.allowedMentions.roles ?? []).includes(GUILD), "never the @everyone role");
      assert.doesNotMatch(p.content ?? "", /@everyone|@here/);
    }
  }
}

/** An own post of `kind` v`version` already in the channel (sent before a crash, or by an older data folder). */
export const ownPost = (ch, kind, version, e = entry(version)) => ch.mk(updateMessages(e, kind)[0]);
