// Name matching for the setup script. Channel and role names are compared after dropping emoji, "・", dashes,
// spaces, punctuation and case, so "📣・announcements", "announcements" and "Announcements" are one name.
// "+" is kept so MVP+ and MVP stay different roles.

/** "📣・Announcements" -> "announcements", "VIP+" -> "vip+", "Level 5" -> "level5". */
export function normName(name) {
  return String(name ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9+]/g, '');
}

/** Case- and U+FE0F-insensitive form, used where the exact name matters ("⬆️・level-ups" vs "⬆・level-ups"). */
export function looseName(name) {
  return String(name ?? '').replace(/️/g, '').trim().toLowerCase();
}

/** The normalised names a blueprint entry answers to (name + aliases), empty ones dropped. */
export function nameKeys(spec) {
  const out = new Set();
  for (const n of [spec?.name, ...(spec?.aliases ?? []), ...(spec?.names ?? [])]) {
    const k = normName(n);
    if (k) out.add(k);
  }
  return out;
}

/**
 * First item of `list` whose name matches one of `names` (normalised). An exact (loose) name match wins over
 * a normalised one, and earlier names win over later ones. `accept(item)` filters candidates.
 */
export function findByNames(list, names, accept = () => true) {
  const wanted = [...names].filter(Boolean);
  const pool = list.filter(accept);
  for (const n of wanted) {
    const hit = pool.find((x) => looseName(x.name) === looseName(n));
    if (hit) return hit;
  }
  for (const n of wanted) {
    const k = normName(n);
    if (!k) continue;
    const hit = pool.find((x) => normName(x.name) === k);
    if (hit) return hit;
  }
  return null;
}

/** "#name" for text channels, the plain name for voice channels and categories. */
export function channelLabel(ch) {
  if (!ch) return '?';
  return ch.kind === 'text' ? `#${ch.name}` : ch.kind === 'category' ? `[${ch.name}]` : `🔊 ${ch.name}`;
}

export function roleLabel(role) {
  return role ? `@${role.name}` : '@?';
}

/** "0xff5555" style colour for printing; "no colour" for 0. */
export function colorLabel(color) {
  return color ? `#${Number(color).toString(16).padStart(6, '0')}` : 'no colour';
}
