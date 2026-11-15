// What one authenticated sync does, independent of HTTP: apply acks, process the game's events (validated
// one by one, deduplicated, link.request answered here), then pick the commands to send back.
// Everything happens in one store transaction; Discord-facing events are returned as `emits` so the
// server can fire them after the response is on its way.
import { normalizeCode } from '../store/codes.js';
import { LIMITS, validateEvent } from './protocol.js';

export const LINK_FAIL_MAX = 5;
export const LINK_FAIL_WINDOW_MS = 10 * 60_000;
const EPHEMERAL = new Set(['chat', 'packages.list', 'inv.see']); // expiring quietly: nobody waits for these any more

export const LINK_ERRORS = Object.freeze({
  badCode: 'That code is wrong or has expired. Use /connect in Discord to get a new one.',
  tooMany: 'Too many wrong codes. Wait 10 minutes, then try again.',
  playerLinked: (tag) => `This Minecraft account is already linked to ${tag || 'another Discord account'}. Unlink it first.`,
  discordLinked: (name) => `That Discord account is already linked to ${name}. Use /unlink in Discord first.`,
});

/**
 * createSync({ store, config, log, state, now }) -> { handle(envelope) -> { commands, emits }, sweep() -> emits }
 * `state` is the bridge's live status object (connected, online, tps, packages...), updated in place.
 */
export function createSync({ store, config, log, state, now }) {
  const resendMs = Math.max(8000, config.pollSeconds * 4000);
  const linkFails = new Map(); // playerId -> [failure times] (memory only; a restart forgives)

  function recentFails(playerId) {
    const t = now();
    const list = (linkFails.get(playerId) ?? []).filter((x) => t - x < LINK_FAIL_WINDOW_MS);
    if (list.length) linkFails.set(playerId, list);
    else linkFails.delete(playerId);
    return list;
  }

  function handleLinkRequest(ev, server, emits) {
    const reply = (ok, extra) =>
      store.queue.enqueue({ type: 'link.result', by: 'bot', code: ev.code || '?', playerId: ev.playerId, ok, ...extra }, { server });
    const failed = (reason, error) => {
      reply(false, { error });
      emits.push(['link.failed', { playerId: ev.playerId, name: ev.name, reason, at: now() }]);
      log.info(`link: ${ev.name} could not link (${reason})`);
    };

    const fails = recentFails(ev.playerId);
    if (fails.length >= LINK_FAIL_MAX) return failed('rate', LINK_ERRORS.tooMany);
    const code = normalizeCode(ev.code);
    const found = code ? store.codes.peek(code) : undefined;
    if (!found) {
      linkFails.set(ev.playerId, [...fails, now()]);
      return failed('bad_code', LINK_ERRORS.badCode);
    }
    const playerLink = store.links.byPlayer(ev.playerId);
    if (playerLink && playerLink.discordId !== found.discordId) return failed('player_linked', LINK_ERRORS.playerLinked(playerLink.discordTag));
    const discordLink = store.links.byDiscord(found.discordId);
    if (discordLink && discordLink.playerId !== ev.playerId) return failed('discord_linked', LINK_ERRORS.discordLinked(discordLink.name));

    store.codes.consume(code);
    const link = store.links.set({
      discordId: found.discordId,
      discordTag: found.tag || discordLink?.discordTag || '',
      playerId: ev.playerId,
      name: ev.name,
      at: now(),
    });
    linkFails.delete(ev.playerId);
    reply(true, link.discordTag ? { discordTag: link.discordTag } : {});
    emits.push(['linked', { ...link, relinked: Boolean(discordLink) }]);
    log.info(`link: ${link.name} (${link.playerId}) linked to Discord ${link.discordTag || link.discordId}`);
  }

  function processEvent(raw, server, emits, receivedAt) {
    let ev;
    try {
      ev = validateEvent(raw, receivedAt);
    } catch (err) {
      const type = typeof raw?.type === 'string' ? `${raw.type.slice(0, 40)} ` : '';
      log.warn(`dropped a malformed ${type}event: ${err.message}`);
      return;
    }
    if (!store.seen.event(`${ev.type}|${ev.id}|${raw.at ?? '-'}`)) {
      log.debug(`ignored a repeated ${ev.type} event ${ev.id}`);
      return;
    }
    switch (ev.type) {
      case 'link.request':
        emits.push(['link.request', ev]);
        handleLinkRequest(ev, server, emits);
        break;
      case 'cmd.result': {
        const before = store.queue.get(ev.cmdId);
        if (!before) {
          log.info(`result for an unknown command ${ev.cmdId} (${ev.status})`);
          break;
        }
        const rec = store.queue.markResult(ev.cmdId, ev.status, ev.detail);
        if (rec.cmd?.type === 'code.create' && store.redeem) {
          store.redeem.setCreateResult(rec.cmd.code, ev.ok !== false && ev.status !== 'failed', ev.detail);
        }
        if (rec.status !== before.status || rec.detail !== before.detail) emits.push(['cmd.result', ev, rec]);
        break;
      }
      case 'code.redeemed': {
        // Saved here, in the sync's transaction, so a redemption is never lost; Discord only logs it.
        const { record } = store.redeem ? store.redeem.applyRedeemed(ev) : {};
        log.info(`code: ${ev.name} redeemed ${ev.code.slice(0, 8)}**** (${ev.usesLeft} use(s) left)`);
        emits.push(['code.redeemed', ev, record]);
        break;
      }
      case 'code.revoked': {
        // An admin revoked it in game: saved here too, so /codes never shows it as open again.
        const { record } = store.redeem ? store.redeem.revokedInGame(ev.code, ev.by) : {};
        log.info(`code: ${ev.code.slice(0, 8)}**** revoked in game by ${ev.by}`);
        emits.push(['code.revoked', ev, record]);
        break;
      }
      case 'join':
      case 'leave':
        if (ev.type === 'join' && store.links.updateName(ev.playerId, ev.name)) log.info(`link: ${ev.playerId} is now called ${ev.name}`);
        // A quiet join/leave (logging off in game, or a vanished player) only keeps names current: never posted.
        if (!ev.quiet) emits.push([ev.type, ev]);
        break;
      case 'status':
        Object.assign(state, { online: ev.online, max: ev.max ?? null, tps: ev.tps ?? null, statusAt: ev.at });
        emits.push(['status', ev]);
        break;
      case 'packages':
        state.packages = { list: ev.list, at: now() };
        store.settings.set('bridge.packages', state.packages);
        emits.push(['packages', ev]);
        break;
      case 'unlink': {
        // The link is removed here; the event carries the Discord id it had so Discord can drop the role.
        const removed = store.links.removeByPlayer(ev.playerId);
        if (removed) log.info(`link: ${removed.name} unlinked in game`);
        emits.push(['unlink', removed ? { ...ev, name: ev.name ?? removed.name, discordId: removed.discordId } : ev]);
        break;
      }
      default: // chat, ban, unban, inv.data (Discord's /invsee reply waits for it)
        emits.push([ev.type, ev]);
    }
  }

  /** Expire / give up on commands; returns synthetic cmd.result emits so Discord logs them. */
  function sweep() {
    const emits = [];
    for (const rec of store.queue.sweep()) {
      if (EPHEMERAL.has(rec.cmd.type)) continue;
      emits.push(['cmd.result', { cmdId: rec.id, ok: false, status: 'failed', detail: rec.detail, synthetic: true }, rec]);
    }
    return emits;
  }

  function handle(envelope) {
    const t = now();
    const emits = [];
    let commands = [];
    store.transaction(() => {
      store.queue.ack(envelope.acks);
      for (const raw of envelope.events) processEvent(raw, envelope.server, emits, t);
      emits.push(...sweep());
      if (!state.connected) {
        // (Re)connected: refresh the package list for /give package autocomplete.
        const asked = store.queue.list({ status: ['pending', 'sent'], type: 'packages.list', limit: 1 }).length;
        if (!asked) store.queue.enqueue({ type: 'packages.list', by: 'bot' }, { server: envelope.server });
      }
      commands = store.queue.pending(envelope.server, LIMITS.commandsPerSync, { resendMs });
      store.queue.markSent(commands.map((c) => c.id));
    });
    state.lastSyncAt = t;
    state.lastSeq = envelope.seq;
    if (!state.connected) {
      state.connected = true;
      emits.push(['connected', { serverId: envelope.server, at: t }]);
      log.info(`Minecraft server "${envelope.server}" connected`);
    }
    return { commands, emits };
  }

  return { handle, sweep, resendMs };
}
