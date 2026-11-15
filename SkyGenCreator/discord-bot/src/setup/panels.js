// The button panels come from the COMMUNITY module (src/community/**), which also handles the clicks. This file
// only finds its exported builders; when one is missing the panel is skipped with a note (never faked here).
//   verify: verify.js  buildVerifyPanel({ roleId, serverName, rulesChannelId }) -> { embeds, components }
//   roles:  roles.js   DEFAULT_PANELS, resolvePanels(panels, guild), buildRolePanels(panels, opts), sendable(p)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

async function importIfExists(file) {
  if (!fs.existsSync(file)) return { error: `${path.basename(file)} not found` };
  try {
    return { mod: await import(pathToFileURL(file).href) };
  } catch (err) {
    return { error: `${path.basename(file)} failed to load (${err?.message ?? err})` };
  }
}

/**
 * -> { verify: { build } | null, roles: { panels, roleNames, build } | null, welcome: bool, notes: [] }
 * build functions are called only on --apply, after roles and channels exist.
 */
export async function loadPanelKit(root) {
  const dir = path.join(root, 'src', 'community');
  const kit = { verify: null, roles: null, welcome: false, notes: [] };

  const v = await importIfExists(path.join(dir, 'verify.js'));
  if (v.mod && typeof v.mod.buildVerifyPanel === 'function') {
    kit.verify = {
      build: ({ roleId, serverName, rulesChannelId }) => [v.mod.buildVerifyPanel({ roleId, serverName, rulesChannelId })],
    };
  } else {
    kit.notes.push(`verify panel: ${v.error ?? 'src/community/verify.js has no buildVerifyPanel export'}`);
  }

  const r = await importIfExists(path.join(dir, 'roles.js'));
  const m = r.mod;
  if (m && Array.isArray(m.DEFAULT_PANELS) && typeof m.resolvePanels === 'function' && typeof m.buildRolePanels === 'function') {
    const panels = m.DEFAULT_PANELS;
    kit.roles = {
      panels: panels.map((p) => ({ id: p.id, roles: (p.roles ?? []).map((x) => x.name).filter(Boolean) })),
      roleNames: panels.flatMap((p) => (p.roles ?? []).map((x) => x.name)).filter((n) => typeof n === 'string' && n),
      build: ({ guild, serverName }) => {
        const { panels: resolved, missing } = m.resolvePanels(panels, guild);
        const strip = typeof m.sendable === 'function' ? m.sendable : (p) => p;
        return { payloads: m.buildRolePanels(resolved, { serverName }).map(strip), missing: missing ?? [] };
      },
    };
  } else {
    kit.notes.push(`role panels: ${r.error ?? 'src/community/roles.js needs DEFAULT_PANELS, resolvePanels and buildRolePanels exports'}`);
  }

  kit.welcome = fs.existsSync(path.join(dir, 'welcome.js'));
  return kit;
}

/** A kit with nothing in it (used when the community module isn't wanted, e.g. some tests). */
export function emptyPanelKit(note = 'community module not loaded') {
  return { verify: null, roles: null, welcome: false, notes: [note] };
}
