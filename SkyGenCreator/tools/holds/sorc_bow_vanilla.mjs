// tools/holds/sorc_bow_vanilla.mjs - read-only peek at the installed game's own first-person data for the
// bow check: which stacked vanilla resource pack last defines an entry, and its text.
//   node tools/holds/sorc_bow_vanilla.mjs find <text>      entries (latest pack wins) whose body contains text
//   node tools/holds/sorc_bow_vanilla.mjs cat <entry>      the latest pack's copy of an entry
import { readdirSync, existsSync } from "node:fs";
import { readArchive } from "../brarchive.mjs";

const RP = "C:/Program Files/WindowsApps/Microsoft.MinecraftUWP_1.26.5203.0_x64__8wekyb3d8bbwe/data/resource_packs";
const ver = (n) => (n === "vanilla" ? [0] : n.replace("vanilla_", "").split(".").map(Number));
const cmpVer = (a, b) => {
    const [x, y] = [ver(a), ver(b)];
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
};
const packs = readdirSync(RP).filter((n) => /^vanilla(_\d[\d.]*)?$/.test(n)).sort(cmpVer);
const latest = new Map(); // entry -> { pack, archive, body }
for (const pack of packs) {
    const dir = `${RP}/${pack}/__brarchive`;
    if (!existsSync(dir)) continue;
    const walk = (sub) => {
        for (const e of readdirSync(`${dir}/${sub}`, { withFileTypes: true })) {
            const rel = sub ? `${sub}/${e.name}` : e.name;
            if (e.isDirectory()) walk(rel);
            else if (e.name.endsWith(".brarchive")) {
                for (const [name, body] of readArchive(`${dir}/${rel}`)) latest.set(`${rel.replace(".brarchive", "")}/${name}`, { pack, body });
            }
        }
    };
    walk("");
}
const [, , verb, arg] = process.argv;
if (verb === "find") {
    for (const [name, e] of latest) if (e.body.toString("utf8").includes(arg)) console.log(`${e.pack}  ${name}`);
} else if (verb === "cat") {
    const hit = [...latest].find(([name]) => name === arg || name.endsWith(`/${arg}`));
    console.log(hit ? `== ${hit[1].pack}  ${hit[0]}\n${hit[1].body.toString("utf8")}` : `no entry ${arg}`);
} else console.log("usage: find <text> | cat <entry>");
