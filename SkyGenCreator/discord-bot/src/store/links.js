// Discord <-> Minecraft account links. One Discord account <-> one Minecraft player (playerId is the key on
// the game side; the name is kept up to date from join events so /give by name keeps working after a rename).
import { ProtocolError, playerName } from '../bridge/protocol.js';

const SNOWFLAKE = /^\d{5,20}$/;
const PLAYER_ID = /^[A-Za-z0-9:._-]{1,64}$/;

function check(cond, msg) {
  if (!cond) throw new ProtocolError(msg);
}

export function createLinks(file, { now }) {
  /** @type {Map<string, {discordId:string, discordTag:string, playerId:string, name:string, at:number}>} */
  const byDiscordId = new Map();
  const byPlayerId = new Map();

  const loaded = file.load();
  for (const link of Object.values(loaded?.links ?? {})) {
    if (!link || typeof link.discordId !== 'string' || typeof link.playerId !== 'string') continue;
    byDiscordId.set(link.discordId, link);
    byPlayerId.set(link.playerId, link.discordId);
  }
  file.serialize(() => ({ v: 1, links: Object.fromEntries(byDiscordId) }));

  const copy = (link) => (link ? { ...link } : undefined);

  function drop(discordId) {
    const link = byDiscordId.get(discordId);
    if (!link) return undefined;
    byDiscordId.delete(discordId);
    if (byPlayerId.get(link.playerId) === discordId) byPlayerId.delete(link.playerId);
    return link;
  }

  return {
    byDiscord(discordId) {
      return copy(byDiscordId.get(String(discordId)));
    },
    byPlayer(playerId) {
      const id = byPlayerId.get(String(playerId));
      return copy(id && byDiscordId.get(id));
    },
    /** Case-insensitive; when two links carry the same name the most recent one wins. */
    byName(name) {
      const want = String(name ?? '').trim().toLowerCase();
      if (!want) return undefined;
      let best;
      for (const link of byDiscordId.values()) {
        if (link.name.toLowerCase() === want && (!best || link.at > best.at)) best = link;
      }
      return copy(best);
    },
    /**
     * Create or replace the link of `discordId` and return it. Any other link that points at the same playerId
     * is removed (one-to-one).
     */
    set({ discordId, discordTag, playerId, name, at }) {
      discordId = String(discordId ?? '');
      check(SNOWFLAKE.test(discordId), 'discordId must be a Discord user id');
      check(typeof playerId === 'string' && PLAYER_ID.test(playerId), 'playerId must be 1-64 letters, digits or :._-');
      const link = {
        discordId,
        discordTag: discordTag == null ? '' : String(discordTag).slice(0, 64),
        playerId,
        name: playerName(name),
        at: Number.isFinite(at) ? at : now(),
      };
      drop(discordId);
      const otherId = byPlayerId.get(playerId);
      if (otherId && otherId !== discordId) drop(otherId);
      byDiscordId.set(discordId, link);
      byPlayerId.set(playerId, discordId);
      file.touch();
      return copy(link);
    },
    /** Remove the link of a Discord user. Returns the removed link or undefined. */
    remove(discordId) {
      const link = drop(String(discordId));
      if (link) file.touch();
      return copy(link);
    },
    removeByPlayer(playerId) {
      const id = byPlayerId.get(String(playerId));
      return id ? this.remove(id) : undefined;
    },
    /** Keep the stored name current (join events). Returns true when it changed. */
    updateName(playerId, name) {
      const id = byPlayerId.get(String(playerId));
      const link = id && byDiscordId.get(id);
      if (!link || link.name === name) return false;
      link.name = playerName(name);
      file.touch();
      return true;
    },
    updateTag(discordId, discordTag) {
      const link = byDiscordId.get(String(discordId));
      const tag = String(discordTag ?? '').slice(0, 64);
      if (!link || link.discordTag === tag) return false;
      link.discordTag = tag;
      file.touch();
      return true;
    },
    all() {
      return [...byDiscordId.values()].map(copy);
    },
    count() {
      return byDiscordId.size;
    },
  };
}
