// Bridge settings from the BDS config (never from the pack): @minecraft/server-admin variables,
// i.e. config/<script module uuid>/variables.json on the server:
//   { "bridge_url": "https://bot.example.net", "bridge_secret": "<BRIDGE_SECRET from the bot's .env>", "server_id": "main" }
// Optional: "allow_http": true - accept a plain http:// bridge_url to another machine (otherwise
// only https://, or http:// to this machine itself, is accepted).
// The secret follows the bot's own rule (discord-bot/src/config.js): trimmed, 32-256 characters,
// no spaces, not a placeholder - so two values that look the same really are the same.
// readConfig() never throws and never returns the secret in a message.
import { SCRIPT_MODULE_UUID } from "./version.js";

export const SYNC_PATH = "/bridge/v1/sync";
export const MIN_SECRET_CHARS = 32;
export const MAX_SECRET_CHARS = 256;
const PLACEHOLDER_RE = /change.?me|replace.?me|^your|example|placeholder|paste|same.?value|^<.*>$|^x{3,}|^\.\.\./i;
const EXAMPLE_HOST_RE = /(^|\.)example\.(com|net|org)(:\d+)?$|[<>]/i;
const LOOPBACK_HOST_RE = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?$/i;
const SERVER_ID_RE = /^[A-Za-z0-9_-]{1,32}$/;

function readVar(variables, name) {
    try {
        return variables?.get(name);
    } catch {
        return undefined;
    }
}

const isSet = (v) => v !== undefined && v !== null && v !== "";

function checkUrl(raw, allowHttp, problems, warnings) {
    if (!isSet(raw)) return void problems.push("bridge_url is not set");
    if (typeof raw !== "string") return void problems.push("bridge_url must be a string");
    let url = raw.trim().replace(/\/+$/, "");
    const m = /^(https?):\/\/([^\s/?#@]+)([^\s?#]*)$/i.exec(url);
    if (!m) return void problems.push(`bridge_url "${url}" is not a plain http(s) URL (no spaces, ? or #)`);
    if (EXAMPLE_HOST_RE.test(m[2])) return void problems.push("bridge_url is still the example value");
    if (m[1].toLowerCase() === "http" && !LOOPBACK_HOST_RE.test(m[2])) {
        if (!allowHttp) {
            // Short: it is also shown in game (hello error). The bot README explains https with Caddy.
            return void problems.push('bridge_url uses plain http to another machine (readable on the way) - use https, or add "allow_http": true to variables.json');
        }
        warnings.push("bridge_url uses plain http (allow_http is on) - anyone on the network path can read the traffic; switch to https when you can");
    }
    if (!url.endsWith(SYNC_PATH)) url += SYNC_PATH;
    return url;
}

function checkSecret(raw, problems, warnings) {
    if (!isSet(raw)) return void problems.push("bridge_secret is not set");
    if (typeof raw !== "string") return void problems.push("bridge_secret must be a string");
    const secret = raw.trim();
    const same = "use the same value as BRIDGE_SECRET in the bot's .env";
    if (PLACEHOLDER_RE.test(secret)) return void problems.push(`bridge_secret is still the placeholder text - ${same}`);
    if (/\s/.test(secret)) return void problems.push(`bridge_secret has spaces or line breaks in it - paste only the value (${same})`);
    if (secret.length < MIN_SECRET_CHARS) return void problems.push(`bridge_secret is too short (${MIN_SECRET_CHARS}+ characters - ${same})`);
    if (secret.length > MAX_SECRET_CHARS) return void problems.push(`bridge_secret is too long (at most ${MAX_SECRET_CHARS} characters - ${same})`);
    if (secret !== raw) warnings.push("bridge_secret had spaces or a line break at the start or end - ignored (the bot ignores them too)");
    return secret;
}

/**
 * -> { ok, url (the full sync endpoint), secret, serverId, problems: [], warnings: [] }
 * `problems` stop the bridge; `warnings` are printed once but the bridge runs.
 */
export function readConfig(variables) {
    const problems = [];
    const warnings = [];
    const allowHttp = [true, "true"].includes(readVar(variables, "allow_http"));
    const url = checkUrl(readVar(variables, "bridge_url"), allowHttp, problems, warnings);
    const secret = checkSecret(readVar(variables, "bridge_secret"), problems, warnings);

    let serverId = readVar(variables, "server_id");
    if (typeof serverId === "string") serverId = serverId.trim();
    if (!isSet(serverId)) {
        serverId = "main";
        warnings.push('server_id is not set - using "main"');
    } else if (typeof serverId === "number") serverId = String(serverId);
    if (typeof serverId !== "string" || !SERVER_ID_RE.test(serverId)) problems.push("server_id must be 1-32 letters, digits, _ or -");

    const ok = problems.length === 0;
    return { ok, url: ok ? url : undefined, secret: ok ? secret : undefined, serverId, problems, warnings };
}

/** The console text for a missing/bad config: what is wrong and the exact files to write. */
export function configHelp(problems) {
    const dir = `config/${SCRIPT_MODULE_UUID}`;
    return [
        `Discord bridge is OFF: ${problems.join("; ")}.`,
        `  Fix: in the Bedrock Dedicated Server folder create ${dir}/variables.json :`,
        '    { "bridge_url": "https://<your bot host>", "bridge_secret": "<same value as BRIDGE_SECRET in the bot .env>", "server_id": "main" }',
        `  and ${dir}/permissions.json :`,
        '    { "allowed_modules": ["@minecraft/server", "@minecraft/server-net", "@minecraft/server-admin"] }',
        "  Then restart the server. (Checked again every 30 s.)",
    ].join("\n");
}
