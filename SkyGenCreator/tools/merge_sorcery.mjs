// Merges the sorcery weapons' metadata (tools/sorcery/sorc_*.meta.json, written by the model agents)
// into the resource pack:
//   RP/textures/item_texture.json   texture_data[iconKey] = { textures: iconPath }
//   RP/texts/en_US.lang             item.<id>.name=<name>
// Idempotent: a second run changes nothing. Only those entries are touched, by small text edits
// (never a re-format of the file); every other entry is checked to be exactly as it was. Metas that
// do not parse or look wrong are skipped with a warning. Run from ROOT (the lead runs it at the end):
//   node tools/merge_sorcery.mjs              (or --root <dir> for another copy of the pack)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("..", import.meta.url));

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The usable metas in <root>/tools/sorcery: [{ file, id, name, iconKey, iconPath }]; problems in `warn`. */
export function readMetas(root, warn = []) {
    const dir = join(root, "tools/sorcery");
    if (!existsSync(dir)) return [];
    const out = [];
    for (const file of readdirSync(dir).filter((f) => /^sorc_[a-z0-9_]+\.meta\.json$/.test(f)).sort()) {
        let m;
        try {
            m = JSON.parse(readFileSync(join(dir, file), "utf8"));
        } catch (e) {
            warn.push(`${file}: not JSON (${e.message}) - skipped`);
            continue;
        }
        const name = typeof m?.name === "string" ? m.name.replace(/[\r\n]+/g, " ").trim() : "";
        if (!/^sg:sorc_[a-z0-9_]+$/.test(m?.id ?? "")) warn.push(`${file}: bad id ${JSON.stringify(m?.id)} - skipped`);
        else if (!name) warn.push(`${file}: no name - skipped`);
        else if (!/^[a-z0-9_]+$/.test(m.iconKey ?? "")) warn.push(`${file}: bad iconKey ${JSON.stringify(m.iconKey)} - skipped`);
        else if (typeof m.iconPath !== "string" || !/^textures\/[\w/.-]+$/.test(m.iconPath)) warn.push(`${file}: bad iconPath ${JSON.stringify(m.iconPath)} - skipped`);
        else out.push({ file, id: m.id, name, iconKey: m.iconKey, iconPath: m.iconPath.replace(/\.png$/, "") });
    }
    return out;
}

/** item_texture.json text with texture_data[key] = { textures: path }. Returns the new text. */
export function setAtlasEntry(text, key, path) {
    const data = JSON.parse(text);
    const td = data.texture_data;
    if (!td || typeof td !== "object") throw new Error("item_texture.json has no texture_data");
    if (td[key]?.textures === path) return text;
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    let next;
    if (td[key] !== undefined) {
        // Replace the entry's object (a flat { "textures": ... } - no nested braces).
        const re = new RegExp(`(\\n([ \\t]*)"${escapeRe(key)}"\\s*:\\s*)\\{[^{}]*\\}`);
        if (!re.test(text)) throw new Error(`cannot find the entry "${key}" to update`);
        next = text.replace(re, (all, head, indent) => `${head}{${eol}${indent}  "textures": ${JSON.stringify(path)}${eol}${indent}}`);
    } else {
        const open = /("texture_data"\s*:\s*\{)([ \t]*\r?\n)?/.exec(text);
        if (!open) throw new Error("cannot find texture_data");
        const after = text.slice(open.index + open[0].length);
        const indent = /^([ \t]*)"/.exec(after)?.[1] ?? "    ";
        const empty = /^\s*\}/.test(after);
        const entry = `${indent}${JSON.stringify(key)}: {${eol}${indent}  "textures": ${JSON.stringify(path)}${eol}${indent}}${empty ? "" : ","}${eol}`;
        const at = open.index + open[0].length;
        next = open[2] ? text.slice(0, at) + entry + text.slice(at) : text.slice(0, at) + eol + entry + text.slice(at);
    }
    // Nothing else may change.
    const was = JSON.parse(text).texture_data;
    const now = JSON.parse(next);
    if (now.texture_data[key]?.textures !== path) throw new Error(`the entry "${key}" did not take`);
    for (const [k, v] of Object.entries(was)) if (k !== key && JSON.stringify(now.texture_data[k]) !== JSON.stringify(v)) throw new Error(`"${k}" would change`);
    for (const k of Object.keys(data)) if (k !== "texture_data" && JSON.stringify(now[k]) !== JSON.stringify(data[k])) throw new Error(`"${k}" would change`);
    return next;
}

/** en_US.lang text with the line item.<id>.name=<name> (replaced in place or appended). */
export function setLangLine(text, id, name) {
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const key = `item.${id}.name=`;
    const line = key + name;
    const lines = text.split(/\r?\n/);
    const i = lines.findIndex((l) => l.startsWith(key));
    if (i >= 0) {
        if (lines[i] === line) return text;
        lines[i] = line;
        return lines.join(eol);
    }
    const base = text === "" || text.endsWith("\n") ? text : text + eol;
    return `${base}${line}${eol}`;
}

/** Merge every meta under `root`. Returns { metas, changed: [file], warnings }. */
export function mergeSorcery(root = DEFAULT_ROOT) {
    const warnings = [];
    const metas = readMetas(root, warnings);
    const atlasFile = join(root, "RP/textures/item_texture.json");
    const langFile = join(root, "RP/texts/en_US.lang");
    const changed = [];
    if (!metas.length) return { metas, changed, warnings };
    let atlas = readFileSync(atlasFile, "utf8");
    let lang = existsSync(langFile) ? readFileSync(langFile, "utf8") : "";
    const atlas0 = atlas;
    const lang0 = lang;
    for (const m of metas) {
        atlas = setAtlasEntry(atlas, m.iconKey, m.iconPath);
        lang = setLangLine(lang, m.id, m.name);
    }
    if (atlas !== atlas0) {
        writeFileSync(atlasFile, atlas);
        changed.push("RP/textures/item_texture.json");
    }
    if (lang !== lang0) {
        writeFileSync(langFile, lang);
        changed.push("RP/texts/en_US.lang");
    }
    return { metas, changed, warnings };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    const at = process.argv.indexOf("--root");
    const root = at > 0 && process.argv[at + 1] ? resolve(process.argv[at + 1]) : DEFAULT_ROOT;
    const res = mergeSorcery(root);
    for (const w of res.warnings) console.warn(`warning: ${w}`);
    for (const m of res.metas) console.log(`${m.id}: "${m.name}", icon ${m.iconKey} -> ${m.iconPath}`);
    console.log(res.changed.length ? `updated ${res.changed.join(", ")}` : `nothing to change (${res.metas.length} meta files)`);
}
