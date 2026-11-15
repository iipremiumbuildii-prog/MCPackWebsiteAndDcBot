// Lists every /command our pack registers: file, name, permission, description.
// Handles command({...}) declarations spread over several lines and the WE builder(...) helper.
import fs from "node:fs";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
const SCRIPTS = path.join(HERE, "..", "BP", "scripts");

function walk(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith(".js") ? [path.join(dir, d.name)] : []);
}

const rows = [];
for (const file of walk(SCRIPTS)) {
    const rel = path.relative(SCRIPTS, file).replace(/\\/g, "/");
    if (rel === "core/cmd.js") continue;
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/\bcommand\(\s*\{/g)) {
        let chunk = src.slice(m.index, m.index + 600);
        const arrow = chunk.indexOf("=>");
        if (arrow > 0) chunk = chunk.slice(0, arrow); // stop at the handler so the next command's fields don't leak in
        const name = /name:\s*"([a-z0-9_]+)"/.exec(chunk);
        const desc = /description:\s*"([^"]*)"/.exec(chunk);
        const perm = /permission:\s*"([a-z]+)"/.exec(chunk);
        const acts = /values:\s*([A-Z_]+|\[[^\]]*\])/.exec(chunk);
        if (name) rows.push([rel, name[1], perm ? perm[1] : "any", desc ? desc[1] : "", acts ? acts[1] : ""]);
    }
    for (const m of src.matchAll(/\bbuilder\(\s*"([a-z0-9_]+)",\s*"([^"]*)"/g)) rows.push([rel, m[1], "builder", m[2], ""]);
}
// resolve enum constant names to their arrays where declared in the same folder
for (const r of rows) {
    if (/^[A-Z_]+$/.test(r[4])) {
        for (const file of walk(SCRIPTS)) {
            const s = fs.readFileSync(file, "utf8");
            const d = new RegExp("(?:const|let)\\s+" + r[4] + "\\s*=\\s*(\\[[^\\]]*\\])").exec(s);
            if (d) { r[4] = d[1].replace(/\s+/g, " "); break; }
        }
    }
}
rows.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
const out = rows.map((r) => `${r[0]}\t/${r[1]}\t${r[2]}\t${r[3]}${r[4] ? "\tactions=" + r[4] : ""}`).join("\n");
fs.writeFileSync(path.join(HERE, "vex_scan", "our_commands.txt"), out);
console.log(rows.length + " commands");
