// /setup tickets: status (channels found by name, automatic staff roles, problems), choosing channels and
// staff roles (bad roles refused), the bury limit, off removes the panels - every change applied at once.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as setupCmd from "../src/commands/setup.js";
import { getTicketConfig } from "../src/tickets/config.js";
import { isOurPanel } from "../src/tickets/panel.js";
import { parseStaffRoles, runTicketsSetup, ticketsSubcommand } from "../src/tickets/setup.js";
import { SlashCommandSubcommandBuilder } from "discord.js";
import { world, command, answer, textOf, ROLE, GUILD, BOT, P } from "./tickets.fakes.js";

const panelsIn = (ch) => ch.alive().filter((m) => isOurPanel(m, BOT));
const owner = (w) => w.member("owner");

test("the subcommand is valid for Discord and part of /setup", () => {
  const json = ticketsSubcommand(new SlashCommandSubcommandBuilder()).toJSON();
  assert.equal(json.name, "tickets");
  assert.deepEqual(json.options.map((o) => o.name), ["enabled", "report-channel", "tickets-channel", "transcripts-channel", "staff-roles", "bury-after", "default-channels"]);
  for (const o of json.options) assert.ok(o.description.length <= 100, o.name);
  const body = setupCmd.data.toJSON();
  assert.ok(body.options.some((o) => o.name === "tickets"));
});

test("no options = status: channels found by name, automatic staff roles, panels put up", async () => {
  const w = world();
  const { changed, embed } = await runTicketsSetup(command(w, owner(w), "tickets"), w.ctx);
  assert.equal(changed, false);
  const text = textOf({ embeds: [embed] });
  assert.match(text, new RegExp(`Report channel: <#${w.ch.report.id}> \\(found by name\\) - panel up`));
  assert.match(text, new RegExp(`Tickets channel: <#${w.ch.tickets.id}> \\(found by name\\) - panel up`));
  assert.match(text, new RegExp(`Transcripts: <#${w.ch.transcripts.id}>`));
  assert.match(text, /\(automatic\)/);
  for (const r of [ROLE.staffMember, ROLE.ticketsSupport]) assert.match(text, new RegExp(`<@&${r}>`));
  assert.match(text, /Problems: None found/);
  assert.equal(panelsIn(w.ch.report).length, 1);
});

test("through /setup: channels chosen, the panel moves, staff roles set; missing permissions listed", async () => {
  const w = world();
  await w.tickets.tick();
  w.ch.transcripts.deny.add(P.AttachFiles);
  const i = command(w, owner(w), "tickets", { "report-channel": w.ch.general, "staff-roles": `<@&${ROLE.ticketsSupport}> <@&${ROLE.ticketsAdmin}>`, "bury-after": 5 });
  await setupCmd.execute(i, w.ctx);
  const text = textOf(answer(i));
  assert.match(text, /Tickets updated/);
  assert.match(text, new RegExp(`Report channel: <#${w.ch.general.id}> - panel up`));
  assert.match(text, /Attach Files/);
  const cfg = getTicketConfig(w.store);
  assert.equal(cfg.reportChannelId, w.ch.general.id);
  assert.deepEqual(cfg.staffRoleIds, [ROLE.ticketsSupport, ROLE.ticketsAdmin]);
  assert.equal(cfg.buryAfter, 5);
  assert.equal(panelsIn(w.ch.general).length, 1);
  assert.equal(panelsIn(w.ch.report).length, 0, "the old report panel is removed");

  const back = command(w, owner(w), "tickets", { "default-channels": true, "staff-roles": "auto" });
  await setupCmd.execute(back, w.ctx);
  assert.equal(getTicketConfig(w.store).reportChannelId, null);
  assert.equal(getTicketConfig(w.store).staffRoleIds, null);
  assert.equal(panelsIn(w.ch.report).length, 1);
  assert.equal(panelsIn(w.ch.general).length, 0);
});

test("/setup tickets needs Manage Server", async () => {
  const w = world();
  const i = command(w, w.member("alex"), "tickets", { enabled: false }, []);
  await setupCmd.execute(i, w.ctx);
  assert.match(textOf(answer(i)), /Manage Server/);
  assert.equal(getTicketConfig(w.store).enabled, true);
});

test("enabled:false removes the panels; enabled:true brings them back", async () => {
  const w = world();
  await runTicketsSetup(command(w, owner(w), "tickets"), w.ctx);
  const off = await runTicketsSetup(command(w, owner(w), "tickets", { enabled: false }), w.ctx);
  assert.equal(off.changed, true);
  assert.match(textOf({ embeds: [off.embed] }), /Ticket panels: Off/);
  assert.equal(panelsIn(w.ch.report).length + panelsIn(w.ch.tickets).length, 0);
  await runTicketsSetup(command(w, owner(w), "tickets", { enabled: true }), w.ctx);
  assert.equal(panelsIn(w.ch.report).length + panelsIn(w.ch.tickets).length, 2);
});

test("staff roles: mentions or ids; @everyone, bot roles and unknown roles refused; auto resets", () => {
  const w = world();
  assert.deepEqual(parseStaffRoles(`<@&${ROLE.moderator}> ${ROLE.ticketsAdmin}`, w.guild), { ids: [ROLE.moderator, ROLE.ticketsAdmin] });
  assert.match(parseStaffRoles(`<@&${GUILD}>`, w.guild).problem, /@everyone/);
  assert.match(parseStaffRoles(`<@&${ROLE.ticketTool}>`, w.guild).problem, /belongs to a bot/);
  assert.match(parseStaffRoles("<@&799999999999999999>", w.guild).problem, /isn't a role/);
  assert.match(parseStaffRoles("mods please", w.guild).problem, /Mention the roles/);
  assert.deepEqual(parseStaffRoles(" Auto ", w.guild), { ids: null });
});

test("a refused staff-roles value changes nothing", async () => {
  const w = world();
  const res = await runTicketsSetup(command(w, owner(w), "tickets", { "staff-roles": `<@&${GUILD}>`, "bury-after": 4 }), w.ctx);
  assert.equal(res.changed, false);
  assert.match(textOf({ embeds: [res.embed] }), /Staff roles not changed/);
  assert.equal(getTicketConfig(w.store).buryAfter, 8);
});
