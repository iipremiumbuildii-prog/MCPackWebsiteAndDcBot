// Live server status from the bridge: one embed in #server-status and one player list in #realm-playerlist,
// both edited in place (message ids are saved, so a restart edits the same messages), plus a voice channel
// renamed to "🟢 Online: N". Discord allows 2 channel renames per 10 minutes, so it renames at most once per
// 10 minutes and only when the name changes. "Offline" = nothing heard from the bridge for 2 minutes.

import { KEYS, VOICE_TYPES, getConfig, readSetting, resolveChannel, writeSetting } from "./config.js";
import { embed, esc, messageById, safeSend, ts } from "./util.js";

export const OFFLINE_AFTER_MS = 120_000;
export const RENAME_EVERY_MS = 10 * 60_000;
export const REFRESH_UNCHANGED_MS = 5 * 60_000;

/** Everything the boards show, from the bridge status + the last "status" event. */
export function snapshot(rt) {
  let s = {};
  try {
    s = rt.bridge?.status?.() ?? {};
  } catch {
    s = {};
  }
  const ev = rt.lastStatus;
  const lastSync = Number(s.lastSyncMs) > 1e12 ? Number(s.lastSyncMs) : 0;
  const lastHeard = Math.max(lastSync, Number(ev?.at) || 0);
  const now = rt.now();
  const online = lastHeard > 0 && now - lastHeard <= OFFLINE_AFTER_MS;
  const raw = Array.isArray(ev?.online) ? ev.online : Array.isArray(s.online) ? s.online : [];
  const names = [...new Set(raw.filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim().slice(0, 32)))]
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))
    .slice(0, 200);
  const max = Number(ev?.max ?? s.max);
  const tps = Number(ev?.tps ?? s.tps);
  return {
    online,
    names: online ? names : [],
    count: online ? names.length : 0,
    max: Number.isFinite(max) && max > 0 ? Math.floor(max) : null,
    tps: online && Number.isFinite(tps) && tps > 0 ? Math.round(tps * 10) / 10 : null,
    lastHeard,
  };
}

export function tpsLabel(tps) {
  if (tps == null) return null;
  if (tps >= 19) return `🟢 ${tps} (smooth)`;
  if (tps >= 15) return `🟡 ${tps} (a little laggy)`;
  return `🔴 ${tps} (laggy)`;
}

const countText = (snap) => `${snap.count}${snap.max ? `/${snap.max}` : ""}`;

/** "• Alex\n• Steve..." within `max` characters ("...and N more" when it doesn't fit). Also used by discord/playerlist.js. */
export function nameList(names, max) {
  let out = "";
  for (const [i, n] of names.entries()) {
    const line = `• ${esc(n, 32)}\n`;
    if (out.length + line.length > max - 20) return `${out}...and ${names.length - i} more`;
    out += line;
  }
  return out.trim();
}

export function statusPayload(snap, cfg) {
  const join = cfg.status.joinInfo ? `\n🎮 Join: \`${esc(cfg.status.joinInfo, 80)}\`` : "";
  if (!snap.online) {
    return {
      embeds: [
        embed("error", {
          title: `🔴 ${cfg.serverName} is OFFLINE`,
          description: `The server isn't responding right now. Hang tight - we'll be back soon!${join}`,
          fields: [["Last seen", snap.lastHeard ? `${ts(snap.lastHeard)}` : "not yet", true]],
          footer: "Live status • checks every minute",
        }),
      ],
    };
  }
  return {
    embeds: [
      embed("ok", {
        title: `🟢 ${cfg.serverName} is ONLINE`,
        description: `**${countText(snap)}** player${snap.count === 1 ? "" : "s"} online right now.${join}`,
        fields: [
          ["Players", snap.names.length ? nameList(snap.names, 1024) : "Nobody online yet - be the first! 🎮"],
          ["Performance (TPS)", tpsLabel(snap.tps), true],
          ["Updated", ts(snap.lastHeard), true],
        ],
        footer: "Live status • updates every minute",
      }),
    ],
  };
}

export function playerlistPayload(snap, cfg) {
  if (!snap.online) {
    return { embeds: [embed("error", { title: "🎮 Player List", description: "🔴 The server is offline right now.", footer: cfg.serverName })] };
  }
  return {
    embeds: [
      embed("brand", {
        title: `🎮 Players Online - ${countText(snap)}`,
        description: snap.names.length ? nameList(snap.names, 4000) : "Nobody online right now. Hop on and be the first! 🎮",
        footer: `${cfg.serverName} • updates every minute`,
      }),
    ],
  };
}

export function statName(snap) {
  return snap.online ? `🟢 Online: ${snap.count}` : "🔴 Server Offline";
}

export function createStatus(rt) {
  const msgs = new Map();
  const lastSig = new Map();
  const lastEdit = new Map();
  let running = false;

  const saved = () => readSetting(rt.store, KEYS.status, {}) ?? {};
  const save = (patch) => writeSetting(rt.store, KEYS.status, { ...saved(), ...patch });

  async function board(kind, channel, payload, sig) {
    if (!channel) return false;
    const now = rt.now();
    const prev = saved()[kind];
    if (lastSig.get(kind) === sig && prev?.channelId === channel.id && now - (lastEdit.get(kind) ?? 0) < REFRESH_UNCHANGED_MS) return false;
    let msg = msgs.get(kind);
    if (msg && msg.channelId !== channel.id) msg = null;
    if (!msg && prev?.channelId === channel.id) msg = await messageById(channel, prev.messageId);
    if (msg) {
      try {
        await msg.edit(payload);
      } catch (err) {
        rt.log.debug(`[community] ${kind} board edit failed (${err?.message ?? err}); posting a new one`);
        msg = null;
      }
    }
    if (!msg) {
      msg = await safeSend(rt, channel, payload);
      if (!msg) return false;
      await save({ [kind]: { channelId: channel.id, messageId: msg.id } });
    }
    msgs.set(kind, msg);
    lastSig.set(kind, sig);
    lastEdit.set(kind, now);
    return true;
  }

  function rename(channel, snap) {
    if (!channel || typeof channel.setName !== "function") return false;
    const name = statName(snap);
    if (channel.name === name) return false;
    const now = rt.now();
    if (now - (Number(saved().renameAt) || 0) < RENAME_EVERY_MS) return false;
    void save({ renameAt: now, renameName: name });
    Promise.resolve(channel.setName(name, "Live player count")).catch((err) =>
      rt.warnOnce(`rename:${channel.id}`, `[community] can't rename the stat channel: ${err?.message ?? err} - the bot needs Manage Channels on it`),
    );
    return true;
  }

  /** One update of everything. Overlapping calls are skipped. -> { status, playerlist, renamed } */
  async function tick() {
    if (running) return null;
    running = true;
    try {
      const guild = await rt.guild();
      if (!guild) return null;
      const cfg = getConfig(rt.store);
      const snap = snapshot(rt);
      const sig = JSON.stringify([snap.online, snap.names, snap.max, snap.tps]);
      const statusCh = await resolveChannel(guild, cfg.status.channelId, "status");
      const listCh = await resolveChannel(guild, cfg.status.playerlistChannelId, "playerlist");
      const statCh = await resolveChannel(guild, cfg.status.statChannelId, "stat", VOICE_TYPES);
      return {
        status: await board("status", statusCh, statusPayload(snap, cfg), sig),
        playerlist: await board("playerlist", listCh, playerlistPayload(snap, cfg), sig),
        renamed: rename(statCh, snap),
      };
    } catch (err) {
      rt.log.warn(`[community] status update failed: ${err?.stack ?? err}`);
      return null;
    } finally {
      running = false;
    }
  }

  return {
    tick,
    /** Bridge "status" event { online: [names], max?, tps? }. */
    onStatus(ev) {
      rt.lastStatus = {
        online: Array.isArray(ev?.online) ? ev.online.filter((n) => typeof n === "string").slice(0, 500) : [],
        max: ev?.max,
        tps: ev?.tps,
        at: rt.now(),
      };
    },
    /** Forget cached messages (e.g. after the channel changed). */
    reset() {
      msgs.clear();
      lastSig.clear();
      lastEdit.clear();
    },
  };
}
