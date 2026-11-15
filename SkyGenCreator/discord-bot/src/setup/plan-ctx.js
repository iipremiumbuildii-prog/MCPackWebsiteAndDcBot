// Shared state of one planning pass: what exists, what will be created (bindings), the plan's printable
// sections and the actions --apply will run. Each plan-*.js file fills in one part.
import { findByNames } from './names.js';

export const PARTS = ['roles', 'order', 'channels', 'settings', 'automod', 'community', 'content', 'panels'];

/**
 * A binding says where a blueprint key lives: { key, name, id, status, via, spec }.
 * status: exists (id set) | create (made by this run) | gone (made by an earlier run, deleted since) | missing.
 */
export function createContext({ snap, bp, state, parts, content, kit, botPosted, community = false }) {
  const ctx = {
    snap,
    bp,
    state,
    parts,
    community,
    content,
    kit,
    botPosted: botPosted ?? new Map(),
    gate: null,
    roles: new Map(),
    categories: new Map(),
    channels: new Map(),
    actions: [],
    sections: [],
    notes: [],
    section(title) {
      const s = { title, lines: [] };
      ctx.sections.push(s);
      return { add: (mark, text) => s.lines.push({ mark, text }), lines: s.lines };
    },
    /** Queues an action when its part is included; returns it (or null). */
    act(part, kind, label, data = {}) {
      if (!parts.has(part)) return null;
      const a = { part, kind, label, ...data };
      ctx.actions.push(a);
      return a;
    },
  };
  return ctx;
}

/** True when the role behind `key` exists or will be created in this run. */
export function roleUsable(ctx, key) {
  const b = ctx.roles.get(key);
  return Boolean(b && (b.id || b.status === 'create'));
}

export function roleText(ctx, key) {
  const b = ctx.roles.get(key);
  return `@${b?.name ?? key}`;
}

/** Role refs for a group: blueprint roles that exist/will exist, plus existing roles named like extraNames. */
export function groupRefs(ctx, group) {
  const g = ctx.bp.groups?.[group];
  if (!g) return [];
  const refs = [];
  const ids = new Set();
  for (const key of g.roles ?? []) {
    if (!roleUsable(ctx, key)) continue;
    refs.push({ role: key });
    const id = ctx.roles.get(key).id;
    if (id) ids.add(id);
  }
  for (const name of g.extraNames ?? []) {
    const r = findByNames(ctx.snap.roles, [name], (x) => !x.managed && !ids.has(x.id));
    if (r) {
      refs.push({ id: r.id });
      ids.add(r.id);
    }
  }
  return refs;
}

/** Printable names for refs ("@Admin, @Moderator"). */
export function refsText(ctx, refs) {
  return refs.map((r) => (r.role ? roleText(ctx, r.role) : `@${ctx.snap.roleById.get(r.id)?.name ?? r.id}`)).join(', ') || 'nobody';
}

/** A channel binding by key (blueprint channels, categories and EXISTING references share one namespace). */
export function channelUsable(ctx, key) {
  const b = ctx.channels.get(key) ?? ctx.categories.get(key);
  return Boolean(b && (b.id || b.status === 'create'));
}

export function channelText(ctx, key) {
  const b = ctx.channels.get(key) ?? ctx.categories.get(key);
  if (!b) return `#${key}`;
  return b.kind === 'voice' ? `🔊 ${b.name}` : b.kind === 'category' ? `[${b.name}]` : `#${b.name}`;
}

/** Bindings as plain ids for the executor: { roles: { key: id|null }, channels: {...}, categories: {...} }. */
export function bindingIds(ctx) {
  const pick = (map) => Object.fromEntries([...map].map(([k, b]) => [k, b.id ?? null]));
  return { roles: pick(ctx.roles), channels: pick(ctx.channels), categories: pick(ctx.categories) };
}
