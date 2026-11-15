// data/setup-state.json: what the setup script created or posted, per server, so a re-run never duplicates
// anything (a channel it made and the owner renamed is still "ours"; one the owner deleted is not re-made).
// Written atomically (with a .bak) after every step, so a crash mid-run loses nothing.
import fs from 'node:fs';
import path from 'node:path';
import { readJsonDurable, writeJsonAtomic } from '../store/jsonfile.js';

const SECTIONS = ['roles', 'categories', 'channels', 'automod', 'posts', 'panels', 'grants'];
const MAX_RUNS = 20;

function emptyGuild() {
  const g = {};
  for (const s of SECTIONS) g[s] = {};
  g.runs = [];
  return g;
}

function cleanGuild(raw) {
  const g = emptyGuild();
  if (!raw || typeof raw !== 'object') return g;
  for (const s of SECTIONS) if (raw[s] && typeof raw[s] === 'object' && !Array.isArray(raw[s])) g[s] = { ...raw[s] };
  if (Array.isArray(raw.runs)) g.runs = raw.runs.slice(-MAX_RUNS);
  return g;
}

/** -> { file, guild (this server's slice, mutate it), save() }. file null = memory only (demo, tests). */
export function openState(file, guildId) {
  let data = { v: 1, guilds: {} };
  if (file) {
    const loaded = readJsonDurable(file);
    if (loaded && typeof loaded.guilds === 'object' && loaded.guilds) data = { v: 1, guilds: loaded.guilds };
  }
  const guild = cleanGuild(data.guilds[guildId]);
  data.guilds[guildId] = guild;
  return {
    file,
    guild,
    save() {
      guild.runs = guild.runs.slice(-MAX_RUNS);
      if (!file) return;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeJsonAtomic(file, data);
    },
  };
}
