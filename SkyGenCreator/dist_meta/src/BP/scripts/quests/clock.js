// quests/clock.js - one replaceable clock for quests, redeem codes and daily rewards (tests inject
// time through setClock), plus the reset-boundary maths.
//
// "Server clock" is the script engine's local time: a dedicated server uses its machine's time
// zone, a Realm runs on UTC. Boundaries are built with local-time setters (setHours / setDate)
// rather than by adding milliseconds, so a daylight-saving change never shifts the reset hour.
export const MINUTE_MS = 60000;
export const HOUR_MS = 3600000;
export const DAY_MS = 86400000;
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

let source = () => Date.now();

export function now() {
    return source();
}

// fn() -> milliseconds since the epoch; anything that is not a function restores the real clock.
export function setClock(fn) {
    source = typeof fn === "function" ? fn : () => Date.now();
}

// The most recent `hour`:00 at or before t.
export function dayStart(t, hour) {
    const d = new Date(t);
    d.setHours(hour, 0, 0, 0);
    if (d.getTime() > t) d.setDate(d.getDate() - 1);
    return d;
}

// The most recent `weekday` (0 = Sunday) at `hour`:00 at or before t.
export function weekStart(t, hour, weekday) {
    const d = dayStart(t, hour);
    d.setDate(d.getDate() - ((d.getDay() - weekday + 7) % 7));
    return d;
}

function periodStart(period, t, cfg) {
    return period === "weekly" ? weekStart(t, cfg.resetHour, cfg.weeklyDay) : dayStart(t, cfg.resetHour);
}

// A stable name for the period containing t ("2026-9-22"): when it changes, quests re-roll.
export function periodKey(period, t, cfg) {
    const d = periodStart(period, t, cfg);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// When the period containing t ends.
export function nextReset(period, t, cfg) {
    const d = periodStart(period, t, cfg);
    d.setDate(d.getDate() + (period === "weekly" ? 7 : 1));
    return d.getTime();
}

function pad(n) {
    return n < 10 ? `0${n}` : String(n);
}

// "Tuesday 14:05" - shown to admins so they can see what the server clock says.
export function clockText(t) {
    const d = new Date(t);
    return `${WEEKDAYS[d.getDay()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
