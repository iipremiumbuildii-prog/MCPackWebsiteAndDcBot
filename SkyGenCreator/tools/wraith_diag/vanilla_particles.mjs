import { readArchive } from "../vanilla/brarchive.mjs";
import { readdirSync, existsSync } from "node:fs";
const C = "C:/XboxGames/Minecraft for Windows_1/Content/data/resource_packs";
const want = process.argv.slice(2); const found = new Map(want.map((w) => [w, []]));
for (const p of readdirSync(C)) { const f = `${C}/${p}/__brarchive/particles.brarchive`; if (!existsSync(f)) continue;
  for (const e of readArchive(f)) { const s = e.data.toString("latin1"); for (const w of want) { const i = s.indexOf(w); if (i >= 0 && !/[a-z_]/.test(s[i + w.length] ?? "")) found.get(w).push(`${p}/${e.name}`); } } }
for (const [w, h] of found) console.log(`${h.length ? "ok" : "!! MISSING"} ${w} ${h.slice(0, 2).join(", ")}`);
