// Helpers for the setup-script tests (not a test file itself): a fixed panel kit and content, so the tests do
// not depend on the community/content agents' files, plus plan/apply shortcuts on fake guilds. No network.
import bp from "../src/setup/blueprint.js";
import { discordApi } from "../src/setup/api.js";
import { applyPlan } from "../src/setup/apply.js";
import { parseContent } from "../src/setup/content.js";
import { createDemoGuild, demoDescription } from "../src/setup/demo.js";
import { createFakeGuild } from "../src/setup/fake-guild.js";
import { buildPlan, resolveParts } from "../src/setup/plan.js";
import { fetchSnapshot } from "../src/setup/snapshot.js";
import { openState } from "../src/setup/state.js";

export { bp, createDemoGuild, demoDescription, createFakeGuild, openState };

export function fakeKit({ verify = true, roles = true, welcome = true } = {}) {
  return {
    verify: verify ? { build: ({ roleId }) => [{ content: `verify:${roleId}`, components: [] }] } : null,
    roles: roles
      ? {
          panels: [{ id: "pings", roles: ["Giveaway Ping", "Event Ping"] }, { id: "platforms", roles: ["Xbox", "PC"] }],
          roleNames: ["Giveaway Ping", "Event Ping", "Xbox", "PC", "LFG Ping"],
          build: ({ guild }) => {
            const have = [...guild.roles.cache.values()].map((r) => r.name);
            return { payloads: [{ content: "panel:pings" }, { content: "panel:platforms" }], missing: have.includes("LFG Ping") ? [] : [{ name: "LFG Ping" }] };
          },
        }
      : null,
    welcome,
    notes: [verify ? null : "verify panel: verify.js not found", roles ? null : "role panels: roles.js not found"].filter(Boolean),
  };
}

export const CONTENT = {
  meta: { editMarker: "{edit me}", placeholders: { ip: { max: 253 }, port: { max: 5 }, gamertag: { max: 16 } } },
  verify: { channel: "✅・verify", auto: true, embeds: [{ title: "Verify", description: "tap" }] },
  rules: { channel: "📜・rules", auto: true, embeds: [{ title: "Rules", description: "Be nice. Report in {#❗・report}.", color: "#F5B301" }] },
  howToJoin: { channel: "📖・how-to-join", auto: true, embeds: [{ title: "Join", description: "IP {ip}:{port}", fields: [{ name: "Friend", value: "add {gamertag}", requires: "gamertag" }] }] },
  boosts: { channel: "⚡・boosts", auto: true, embeds: [{ title: "Boost", description: "thanks" }], thanks: { content: "{user}" } },
  welcome: { channel: "👋・welcome", auto: false, content: "Welcome {user}", embeds: [{ title: "Hi" }] },
  donationItems: { channel: "💲・donation-items", auto: true, embeds: [{ title: "Store", description: "{edit me}" }] },
  rolePanels: { channel: "📍・reaction-roles", auto: true, embeds: [{ title: "Pick your roles", description: "tap" }] },
};

export function content(env = {}) {
  return parseContent(structuredClone(CONTENT), { env, file: "content/server-content.json" });
}

/** Plan against a guild: { plan, snap, state }. */
export async function planFor(guild, { state, parts, kit = fakeKit(), contentData = content(), community = false, botPosted } = {}) {
  const st = state ?? openState(null, guild.id);
  const snap = await fetchSnapshot(guild);
  const plan = buildPlan(snap, { bp, state: st.guild, parts: parts ?? resolveParts([], community), content: contentData, kit, botPosted, community });
  return { plan, snap, state: st };
}

/** Plan + apply in one go (no delays). -> { plan, result, state, out: [lines] } */
export async function applyTo(guild, opts = {}) {
  const { plan, state } = await planFor(guild, opts);
  const out = [];
  const sleeps = [];
  const result = await applyPlan(plan, {
    api: discordApi(guild),
    state: state.guild,
    save: state.save,
    out: (l) => out.push(l),
    sleep: async (ms) => sleeps.push(ms),
    delayMs: 0,
    content: opts.contentData ?? content(),
    kit: opts.kit ?? fakeKit(),
    now: () => 1_700_000_000_000,
  });
  return { plan, result, state, out, sleeps };
}

export const lines = (plan, title) => (plan.sections.find((s) => s.title.startsWith(title))?.lines ?? []).map((l) => `${l.mark} ${l.text}`);
export const actionsOf = (plan, kind) => plan.actions.filter((a) => a.kind === kind);
