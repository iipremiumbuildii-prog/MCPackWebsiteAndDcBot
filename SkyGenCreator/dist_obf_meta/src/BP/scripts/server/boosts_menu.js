// server/boosts_menu.js - admin screens and the /events command for server events (boosts.js).
import { command } from "../core/cmd.js";
import { isAdmin, requireAdmin } from "../core/perm.js";
import { confirm, err, flow, menu, modal, ok } from "../core/ui.js";
import { duration } from "../core/util.js";
import {
    activeEvents,
    deleteScheduleEntry,
    describeEvent,
    eventsData,
    evCfg,
    EVENT_IDS,
    EVENT_TYPES,
    saveScheduleEntry,
    scheduleText,
    setEvCfg,
    startEvent,
    stopEvent,
} from "./boosts.js";
import { clockParts, DAY_NAMES, now, offsetText, oneLine } from "./common.js";

const TYPE_LABELS = EVENT_IDS.map((id) => `${EVENT_TYPES[id].name} - ${EVENT_TYPES[id].about}`);
const VALUE_LABEL =
    "Strength: x1.5, x2, x3... for Gen Frenzy and Sell Boost; money per minute for Money Rain; " +
    "ignored for Double Drops. Empty = the default.";

// "2", "x1.5", "1,5", "250", "2k" -> number; undefined (= the type's default) for empty or nonsense.
function parseValue(text) {
    const m = /^\s*x?\s*(\d+(?:[.,]\d+)?)\s*([kmb]?)\s*$/i.exec(String(text ?? ""));
    if (!m) return undefined;
    const mult = { "": 1, k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase()];
    return parseFloat(m[1].replace(",", ".")) * mult;
}

function clockLine() {
    const tz = Number(evCfg().tz) || 0;
    return `§7Server clock: §f${clockParts(now(), tz).text} §8(${offsetText(tz)} - Realms and most hosts run on UTC; set the offset in Settings)`;
}

async function startForm(player, back) {
    const res = await modal(player, {
        title: "Start an Event",
        fields: [
            { key: "type", type: "dropdown", label: "Event", options: TYPE_LABELS, value: 0 },
            { key: "minutes", type: "slider", label: "Minutes", min: 5, max: 240, step: 5, value: 30 },
            { key: "value", type: "text", label: VALUE_LABEL, placeholder: "2" },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const type = EVENT_IDS[res.type] ?? EVENT_IDS[0];
    const out = startEvent(type, res.minutes, parseValue(res.value), player.name);
    if (!out.ok) return err(player, out.error);
    ok(player, `Started ${describeEvent(out.type, out.value)} for ${out.minutes} minutes.`);
    return back();
}

async function editEntry(player, entry, back) {
    const e = entry ?? { on: true, day: 6, hour: 20, minute: 0, type: EVENT_IDS[0], minutes: 60, value: EVENT_TYPES[EVENT_IDS[0]].def };
    const res = await modal(player, {
        title: entry ? "Edit Scheduled Event" : "Schedule an Event",
        fields: [
            { key: "on", type: "toggle", label: "Enabled", value: e.on },
            { key: "day", type: "dropdown", label: "Every", options: DAY_NAMES, value: e.day },
            { key: "hour", type: "slider", label: "Hour (server clock)", min: 0, max: 23, value: e.hour },
            { key: "minute", type: "slider", label: "Minute", min: 0, max: 55, step: 5, value: Math.floor((e.minute ?? 0) / 5) * 5 },
            { key: "type", type: "dropdown", label: "Event", options: TYPE_LABELS, value: Math.max(0, EVENT_IDS.indexOf(e.type)) },
            { key: "minutes", type: "slider", label: "Runs for (minutes)", min: 5, max: 720, step: 5, value: Math.min(720, Math.max(5, e.minutes)) },
            { key: "value", type: "text", label: VALUE_LABEL, value: String(e.value ?? "") },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    const saved = saveScheduleEntry({
        id: entry?.id,
        on: !!res.on,
        day: res.day,
        hour: res.hour,
        minute: res.minute,
        type: EVENT_IDS[res.type] ?? EVENT_IDS[0],
        minutes: res.minutes,
        value: parseValue(res.value),
    });
    ok(player, `Scheduled: ${scheduleText(saved)}`);
    return back();
}

function openEntry(player, id, back) {
    const entry = eventsData().schedule.find((x) => x.id === id);
    if (!entry) return back();
    const again = () => openEntry(player, id, back);
    return menu(player, {
        title: "Scheduled Event",
        body: `§f${scheduleText(entry)}\n\n${clockLine()}`,
        buttons: [
            { text: "Edit", run: () => editEntry(player, entry, again) },
            {
                text: "§cDelete",
                run: async () => {
                    if (!(await confirm(player, "Delete", scheduleText(entry), "Delete"))) return again();
                    if (!requireAdmin(player)) return undefined;
                    deleteScheduleEntry(id);
                    ok(player, "Removed from the schedule.");
                    return back();
                },
            },
        ],
        back,
    });
}

function openSchedule(player, back) {
    const again = () => openSchedule(player, back);
    const list = eventsData().schedule;
    return menu(player, {
        title: "Weekly Schedule",
        body: `${clockLine()}\n\n§7Each entry starts once a week on its day and hour, broadcasts, and ends by itself.`,
        buttons: [
            { text: "§a+ Schedule an event", run: () => editEntry(player, undefined, again) },
            ...list.map((e) => ({ text: scheduleText(e), run: () => openEntry(player, e.id, again) })),
        ],
        back,
    });
}

async function openSettings(player, back) {
    const c = evCfg();
    const res = await modal(player, {
        title: "Event Settings",
        fields: [
            { key: "tz", type: "slider", label: "Schedule clock: hours added to UTC (0 = UTC, which Realms use)", min: -12, max: 14, value: Number(c.tz) || 0 },
            { key: "startMsg", type: "text", label: "Start broadcast ({event} {minutes} {about}; empty = none)", value: c.startMsg },
            { key: "endMsg", type: "text", label: "End broadcast ({event}; empty = none)", value: c.endMsg },
        ],
    });
    if (!res) return back();
    if (!requireAdmin(player)) return undefined;
    setEvCfg({ tz: res.tz, startMsg: oneLine(res.startMsg, 300), endMsg: oneLine(res.endMsg, 300) });
    ok(player, "Event settings saved.");
    return back();
}

export function openEventsAdmin(player, back) {
    if (!isAdmin(player)) return err(player, "Admins only.");
    const again = () => openEventsAdmin(player, back);
    const running = activeEvents();
    return menu(player, {
        title: "Server Events",
        body:
            `${clockLine()}\n\n` +
            (running.length
                ? running.map((e) => `§a> §e${describeEvent(e.type, e.value)}§7 - ${duration(e.left)} left`).join("\n")
                : "§7No event is running.") +
            `\n§7Scheduled: §f${eventsData().schedule.length}` +
            "\n\n§8Gen Frenzy and Double Drops apply to hand-mined block gens; auto miners and drop machines keep their normal pace." +
            " Scoreboard: {event} and {eventtime}.",
        buttons: [
            { text: "§aStart an event", icon: "textures/items/nether_star", run: () => startForm(player, again) },
            ...running.map((e) => ({
                text: `§cStop ${describeEvent(e.type, e.value)}\n§8${duration(e.left)} left`,
                run: () => {
                    if (!requireAdmin(player)) return undefined;
                    stopEvent(e.type, true);
                    return again();
                },
            })),
            { text: "Weekly schedule", icon: "textures/ui/timer", run: () => openSchedule(player, again) },
            { text: "Settings", icon: "textures/ui/settings_glyph_color_2x", run: () => openSettings(player, again) },
        ],
        back,
    });
}

// Named /events because /event is a vanilla command. `console: true` lets a command block start
// one (cmd.js only lets the server console and command blocks through for admin commands).
command(
    {
        name: "events",
        description: "Start, stop or list server events (gen frenzy, double drops, sell boost, money rain)",
        permission: "admin",
        console: true,
        params: [
            { name: "action", type: "enum", values: ["start", "stop", "list", "menu"] },
            { name: "type", type: "enum", values: [...EVENT_IDS, "all"], optional: true },
            { name: "minutes", type: "int", optional: true },
            { name: "value", type: "float", optional: true },
        ],
    },
    (ctx, action, type, minutes, value) => {
        if (action === "menu") {
            if (!ctx.player) return ctx.fail("/events menu must be run by a player.");
            return flow(ctx.player, (p) => openEventsAdmin(p, undefined));
        }
        if (action === "list") {
            const list = activeEvents();
            const running = list.length ? list.map((e) => `§e${describeEvent(e.type, e.value)}§7 - ${duration(e.left)} left`).join("\n") : "§7No event is running.";
            const sched = eventsData().schedule.map(scheduleText).join("\n") || "§8nothing scheduled";
            return ctx.reply(`${running}\n${clockLine()}\n${sched}`);
        }
        if (action === "stop") {
            if (!type) return ctx.fail(`Usage: /events stop <${EVENT_IDS.join("|")}|all>`);
            const types = type === "all" ? Object.keys(eventsData().active) : [type];
            const stopped = types.filter((t) => stopEvent(t, true));
            return stopped.length ? ctx.reply(`Stopped ${stopped.map((t) => EVENT_TYPES[t].name).join(", ")}.`) : ctx.fail("That event is not running.");
        }
        if (!type || type === "all") return ctx.fail(`Usage: /events start <${EVENT_IDS.join("|")}> [minutes] [value]`);
        const res = startEvent(type, minutes ?? 30, value, ctx.player?.name ?? "console");
        if (!res.ok) return ctx.fail(res.error);
        return ctx.reply(`Started ${describeEvent(res.type, res.value)} for ${res.minutes} minutes.`);
    },
);
