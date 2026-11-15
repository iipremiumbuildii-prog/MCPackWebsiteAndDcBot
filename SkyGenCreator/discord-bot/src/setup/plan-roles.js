// ROLES part: which blueprint roles exist (by name, by the state file, or as the verify-gate role), which get
// created, extra roles the community role panels need, the bot-role position check and the role order.
import { bits, isAdmin } from './perms.js';
import { colorLabel, findByNames, normName } from './names.js';

function permsText(names) {
  if (!names?.length) return 'no extra permissions';
  if (names.includes('Administrator')) return 'Administrator';
  return `${names.length} permission${names.length > 1 ? 's' : ''} (${names.slice(0, 4).join(', ')}${names.length > 4 ? ', ...' : ''})`;
}

function createSpec(spec) {
  return {
    name: spec.name,
    color: spec.color ?? 0,
    hoist: Boolean(spec.hoist),
    mentionable: false,
    permissions: bits(spec.perms ?? []),
  };
}

/**
 * computeRoleOrder(rolesTopDown, { botRoleId, ownBotId, liftBots, topIds }) -> { changed, desired, positions }
 * Only roles BELOW the bot's highest role move: other bots' roles first, then `topIds` in that order, then
 * everything else in its current order. positions = [{ id, position }] for every role below the bot.
 */
export function computeRoleOrder(roles, { botRoleId, ownBotId, liftBots = true, topIds = [] }) {
  const idx = roles.findIndex((r) => r.id === botRoleId);
  if (idx < 0) return { changed: false, desired: [], positions: [], reason: 'the bot has no role' };
  const below = roles.slice(idx + 1);
  const bots = liftBots ? below.filter((r) => r.managed && r.botId && r.botId !== ownBotId) : [];
  const botIds = new Set(bots.map((r) => r.id));
  const tops = topIds.map((id) => below.find((r) => r.id === id)).filter((r) => r && !botIds.has(r.id));
  const moved = new Set([...botIds, ...tops.map((r) => r.id)]);
  const desired = [...bots, ...tops, ...below.filter((r) => !moved.has(r.id))];
  const changed = desired.some((r, i) => r.id !== below[i].id);
  return { changed, desired, positions: desired.map((r, i) => ({ id: r.id, position: desired.length - i })) };
}

function bindRole(ctx, key, spec, role, via) {
  ctx.roles.set(key, { key, spec, name: role?.name ?? spec.name, id: role?.id ?? null, status: role ? 'exists' : 'missing', via });
}

export function planRoles(ctx) {
  const { snap, bp, state } = ctx;
  const sec = ctx.section('ROLES');
  const creating = ctx.parts.has('roles');
  const taken = new Set();
  const created = [];

  for (const spec of bp.roles) {
    if (spec.discord) {
      const role = snap.roles.find((r) => r.booster) ?? findByNames(snap.roles, [spec.name, ...(spec.aliases ?? [])]);
      bindRole(ctx, spec.key, spec, role, 'discord');
      if (role) taken.add(role.id);
      sec.add(role ? '=' : 'i', role ? `@${role.name} is Discord's own role - left to Discord` : `${spec.name}: Discord makes this role by itself after the first boost`);
      continue;
    }
    let role = null;
    let via = 'name';
    if (spec.gate && ctx.gate) {
      role = ctx.gate.role;
      via = 'gate';
    }
    const sid = state.roles?.[spec.key];
    if (!role && sid) {
      role = snap.roleById.get(sid) ?? null;
      if (!role) {
        bindRole(ctx, spec.key, spec, null, 'state');
        ctx.roles.get(spec.key).status = 'gone';
        sec.add('-', `@${spec.name} was made by an earlier run and deleted since - not re-made (delete roles.${spec.key} in data/setup-state.json to allow it)`);
        continue;
      }
      via = 'state';
    }
    role ??= findByNames(snap.roles, [spec.name, ...(spec.aliases ?? [])], (r) => !r.managed && !taken.has(r.id));
    if (role) {
      taken.add(role.id);
      bindRole(ctx, spec.key, spec, role, via);
      if (via === 'gate') {
        const g = ctx.gate;
        sec.add('=', `${spec.name} -> @${role.name}: the role your verify gate unlocks (${g.unlocked} of ${g.locked} locked channels${g.hidesVerify ? ', hidden from verify' : ''}) - reused, not created`);
      } else {
        const renamed = role.name !== spec.name ? ` (as @${role.name})` : '';
        sec.add('=', `@${spec.name} already exists${renamed}${via === 'state' ? ' - made by an earlier run' : ''}`);
      }
      continue;
    }
    bindRole(ctx, spec.key, spec, null, 'new');
    if (!creating) {
      sec.add('-', `@${spec.name} is missing (roles part not included)`);
      continue;
    }
    ctx.roles.get(spec.key).status = 'create';
    created.push(spec);
    const desc = [colorLabel(spec.color), spec.hoist ? 'shown separately' : null, permsText(spec.perms)].filter(Boolean);
    ctx.act('roles', 'role.create', `create role @${spec.name}`, { key: spec.key, role: createSpec(spec) });
    sec.add('+', `create @${spec.name} (${desc.join(', ')})`);
  }

  planPanelRoles(ctx, sec, taken, creating);
  checkBotRole(ctx, sec);
  planOrder(ctx, created);
}

/** Roles the community role panels hand out but the blueprint doesn't list: made so the panels work. */
function planPanelRoles(ctx, sec, taken, creating) {
  const names = ctx.kit?.roles?.roleNames ?? [];
  const known = new Set();
  for (const spec of ctx.bp.roles) for (const n of [spec.name, ...(spec.aliases ?? [])]) known.add(normName(n));
  const missing = [];
  for (const name of names) {
    const k = normName(name);
    if (!k || known.has(k)) continue;
    known.add(k);
    const key = `extra:${k}`;
    const role = findByNames(ctx.snap.roles, [name], (r) => !r.managed && !taken.has(r.id));
    if (role) {
      ctx.roles.set(key, { key, name: role.name, id: role.id, status: 'exists', via: 'panel' });
      continue;
    }
    const spec = { key, name, group: 'panel' };
    ctx.roles.set(key, { key, spec, name, id: null, status: creating ? 'create' : 'missing', via: 'panel' });
    if (!creating) continue;
    ctx.act('roles', 'role.create', `create role @${name}`, { key, role: createSpec(spec) });
    missing.push(name);
  }
  if (missing.length) {
    sec.add('+', `create ${missing.length} role${missing.length > 1 ? 's' : ''} the community role panels hand out but the blueprint doesn't list: ${missing.map((n) => `@${n}`).join(', ')}`);
    sec.add('!', 'those names come from src/community/roles.js DEFAULT_PANELS - align them with blueprint.js / server-content.json to avoid near-duplicate roles');
  }
}

/** The bot can only give or move roles below its own highest role. */
function checkBotRole(ctx, sec) {
  const { snap } = ctx;
  const top = snap.roleById.get(snap.me.topRoleId);
  if (!top) {
    sec.add('!', 'the bot has no role in this server - re-invite it with the link below so Discord gives it one');
    return;
  }
  const above = [...ctx.roles.values()]
    .filter((b) => b.id && b.via !== 'discord' && b.spec && !isAdmin(snap.roleById.get(b.id)?.permissions ?? 0n))
    .map((b) => snap.roleById.get(b.id))
    .filter((r) => r && r.position >= top.position && r.id !== top.id);
  if (above.length) {
    sec.add('!', `the bot's highest role @${top.name} is BELOW ${above.map((r) => `@${r.name}`).join(', ')} - drag @${top.name} to the top in Server Settings > Roles, or it can't give those roles (verify button, role panels, Linked role)`);
  } else {
    sec.add('=', `the bot's role @${top.name} is above every role it hands out`);
  }
}

function planOrder(ctx, created) {
  const { snap, bp } = ctx;
  if (!ctx.parts.has('order') || !bp.order) return;
  const sec = ctx.section('ROLE ORDER');
  const pending = created.map((spec) => ({ id: `new:${spec.key}`, name: spec.name, managed: false, botId: null, position: 0 }));
  const projected = [...snap.roles, ...pending]; // Discord adds new roles at the bottom, in creation order
  const topKeys = bp.roles.filter((s) => s.top && ['create'].includes(ctx.roles.get(s.key)?.status)).map((s) => s.key);
  for (const s of bp.roles) {
    const b = ctx.roles.get(s.key);
    if (s.top && b?.via === 'state' && b.id) topKeys.push(s.key);
  }
  const topIds = topKeys.map((k) => ctx.roles.get(k).id ?? `new:${k}`);
  const res = computeRoleOrder(projected, { botRoleId: snap.me.topRoleId, ownBotId: snap.me.id, liftBots: bp.order.liftBotRoles, topIds });
  if (!res.changed) {
    sec.add('=', res.reason ? `role order left alone (${res.reason})` : 'role order is already right');
    return;
  }
  const lifted = res.desired.filter((r) => r.managed && r.botId);
  ctx.act('order', 'role.order', 'put roles in order', { topKeys, liftBots: Boolean(bp.order.liftBotRoles) });
  if (lifted.length) sec.add('~', `lift bot roles to just below @${snap.roleById.get(snap.me.topRoleId).name}: ${lifted.map((r) => `@${r.name}`).join(', ')} (so they can give level/reaction roles)`);
  if (topKeys.length) sec.add('~', `move the new staff, rank, level and Linked roles up under ${lifted.length ? 'them' : `@${snap.roleById.get(snap.me.topRoleId).name}`}: ${topKeys.map((k) => `@${ctx.roles.get(k).name}`).join(', ')}`);
  sec.add('i', `result, top to bottom: @${snap.roleById.get(snap.me.topRoleId).name} > ${res.desired.map((r) => `@${r.name}`).join(' > ')}`);
  sec.add('i', 'roles above the bot and the order of all other existing roles stay as they are');
}

