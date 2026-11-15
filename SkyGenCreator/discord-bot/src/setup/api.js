// The few Discord calls --apply makes, on a discord.js Guild. apply.js only talks to this object, so tests and
// the --demo run use the same code against an in-memory fake guild.
import { OverwriteType } from 'discord.js';
import { flagNames, kindOf } from './perms.js';
import { roleInfo, sortRoles } from './snapshot.js';

const values = (coll) => (coll && typeof coll.values === 'function' ? [...coll.values()] : []);

export function discordApi(guild) {
  const channel = async (id) => {
    const ch = guild.channels.cache.get(id) ?? (await guild.channels.fetch(id));
    if (!ch) throw new Error(`channel ${id} not found`);
    return ch;
  };
  return {
    guild,
    get botId() {
      return guild.members.me?.id ?? guild.client?.user?.id ?? null;
    },
    myRoleIds() {
      return values(guild.members.me?.roles?.cache).map((r) => r.id).filter((id) => id !== guild.id);
    },
    async fetchRoles() {
      await guild.roles.fetch();
      return sortRoles(values(guild.roles.cache).filter((r) => r.id !== guild.id).map(roleInfo));
    },
    async createRole(spec, reason) {
      const role = await guild.roles.create({
        name: spec.name,
        colors: spec.color ? { primaryColor: spec.color } : undefined,
        hoist: spec.hoist,
        mentionable: spec.mentionable,
        permissions: spec.permissions,
        reason,
      });
      return { id: role.id, name: role.name };
    },
    async setRolePositions(list) {
      await guild.roles.setPositions(list.map(({ id, position }) => ({ role: id, position })));
    },
    listChannels() {
      return values(guild.channels.cache).map((c) => ({ id: c.id, name: c.name, kind: kindOf(c.type) }));
    },
    async createChannel({ name, type, parentId, topic, rateLimitPerUser, position, overwrites }, reason) {
      const opts = { name, type, permissionOverwrites: overwrites ?? [], reason };
      if (parentId) opts.parent = parentId;
      if (topic) opts.topic = topic;
      if (rateLimitPerUser) opts.rateLimitPerUser = rateLimitPerUser;
      if (Number.isInteger(position)) opts.position = position;
      const ch = await guild.channels.create(opts);
      return { id: ch.id, name: ch.name };
    },
    /** Adds allows for one role; that role's other bits and every other overwrite stay as they are. */
    async addOverwrite(channelId, roleId, allowBits, reason) {
      const ch = await channel(channelId);
      const flags = Object.fromEntries(flagNames(allowBits).map((n) => [n, true]));
      await ch.permissionOverwrites.edit(roleId, flags, { reason, type: OverwriteType.Role });
    },
    features() {
      return [...(guild.features ?? [])];
    },
    async editGuild(patch) {
      await guild.edit(patch);
    },
    async fetchAutomod() {
      const rules = await guild.autoModerationRules.fetch();
      return values(rules).map((r) => ({ id: r.id, name: r.name, triggerType: r.triggerType }));
    },
    async createAutomod(rule) {
      const r = await guild.autoModerationRules.create(rule);
      return { id: r.id };
    },
    async editOnboarding(data) {
      await guild.editOnboarding(data);
    },
    async send(channelId, payload) {
      const ch = await channel(channelId);
      const msg = await ch.send(payload);
      return { id: msg.id };
    },
    async pin(channelId, messageId) {
      const ch = await channel(channelId);
      const msg = await ch.messages.fetch(messageId);
      await msg.pin();
    },
    /** Messages in the last 50: { ours, others }. Read-only; used by the plan. */
    async countMessages(channelId) {
      const ch = await channel(channelId);
      const msgs = values(await ch.messages.fetch({ limit: 50 }));
      const me = this.botId;
      const ours = msgs.filter((m) => m.author?.id === me).length;
      return { ours, others: msgs.length - ours };
    },
  };
}
