import { system } from "@minecraft/server";
import { ActionFormData, FormCancelationReason, MessageFormData, ModalFormData } from "@minecraft/server-ui";

export const PREFIX = "§8[§bSkyGen§8]§r ";

export function ok(player, text) {
    player.sendMessage(`${PREFIX}§a${text}`);
    sound(player, "random.orb");
}

export function info(player, text) {
    player.sendMessage(`${PREFIX}§7${text}`);
}

export function err(player, text) {
    player.sendMessage(`${PREFIX}§c${text}`);
    sound(player, "note.bass");
}

export function sound(player, id, pitch = 1) {
    try {
        player.playSound(id, { pitch });
    } catch {
        // sounds are decoration; a bad id must never break the action that asked for one
    }
}

// ---------------------------------------------------------------------------------------------
// Form text. Every form below is drawn dark (see RP/ui), so all form text goes through these on
// its way to the screen (chat messages above are left alone - chat is already dark):
//  - darkText(): colours that cannot be read on a dark form are swapped for a light one of the
//    same kind (DARK_SWAPS: black and dark grey become grey, dark blue blue, dark red red, dark
//    purple pink).
//  - buttonText(): also the safety net for long lines. Button text is written to fit
//    BUTTON_LINE_MAX visible characters a line (colour codes do not count), which reads well on
//    every screen; only a line longer than BUTTON_TRIM_AT - a very long name or number - is cut,
//    ending in "...".
//  - clip(): cuts a line to BUTTON_LINE_MAX on purpose, for a button that shows text that is often
//    longer (a block id, a rule the owner wrote, a scoreboard line).
// The offline test harness holds every button line to BUTTON_LINE_MAX.
// ---------------------------------------------------------------------------------------------
export const BUTTON_LINE_MAX = 24;
export const BUTTON_TRIM_AT = 32;
export const DARK_SWAPS = { 0: "7", 8: "7", 1: "9", 4: "c", 5: "d" };

/** Characters a line shows on screen: a § and the character after it are never drawn. */
export function visibleLength(line) {
    return Array.from(String(line).replace(/§[\s\S]?/g, "")).length;
}

/** @template T @param {T} text @returns {T} */
export function darkText(text) {
    if (typeof text !== "string") return text;
    // Codes are read in pairs from the left, exactly as the game does. Form text goes through the
    // game's text formatter, which drops a lone "%" ("3% of" showed as "3 of"): "%%" shows one.
    return /** @type {any} */ (text.replace(/§([\s\S])/g, (code, c) => (DARK_SWAPS[c] ? `§${DARK_SWAPS[c]}` : code)).replace(/%/g, "%%"));
}

/** One line cut to `max` visible characters, ending in "..." when it had to be cut. */
export function clip(line, max = BUTTON_LINE_MAX) {
    line = String(line);
    if (visibleLength(line) <= max) return line;
    const chars = Array.from(line);
    let out = "";
    let shown = 0;
    for (let i = 0; i < chars.length && shown < max - 3; i++) {
        out += chars[i];
        if (chars[i] === "§") out += chars[++i] ?? "";
        else shown++;
    }
    return `${out.replace(/\s+$/, "")}...`;
}

/** Button text ready for a dark form: colours swapped, and any line over BUTTON_TRIM_AT cut. */
export function buttonText(text) {
    if (typeof text !== "string") return text;
    // clipped before darkText doubles each "%", so a "%" counts as one character and is never cut in half
    return darkText(
        text
            .split("\n")
            .map((line) => clip(line, BUTTON_TRIM_AT))
            .join("\n"),
    );
}

// Forms each player has on screen, and the tick their last one closed. The double-tap-sneak gesture
// (world/menu_gesture.js) reads this: it must not open the menu over a form, nor straight after one
// closed, because a controller's B button both backs out of forms and is the sneak button.
const formState = new Map(); // player id -> { open, closedAt }
let tryOnceFor; // player id whose next form is tried once (see tryOnce)

/** True while `player` has a form open, or closed one less than `graceTicks` ago. */
export function formBusy(player, graceTicks = 0) {
    const s = formState.get(player.id);
    return !!s && (s.open > 0 || system.currentTick - s.closedAt < graceTicks);
}

export function forgetForms(playerId) {
    formState.delete(playerId);
}

// Run fn(player) so that the first form it shows is tried once: when another screen is up
// (UserBusy) it is dropped instead of retried, so a gesture never pops a menu up seconds later.
export function tryOnce(player, fn) {
    tryOnceFor = player.id;
    try {
        return fn(player);
    } finally {
        tryOnceFor = undefined;
    }
}

// A form opened from a slash command arrives while the chat screen is still up, which the game
// reports as UserBusy. Keep retrying for a few seconds until the player has closed chat.
export async function show(player, form, maxWaitTicks = 200) {
    const id = player.id;
    if (tryOnceFor === id) {
        tryOnceFor = undefined;
        maxWaitTicks = -1;
    }
    const state = formState.get(id) ?? { open: 0, closedAt: -Infinity };
    formState.set(id, state);
    state.open++;
    const start = system.currentTick;
    try {
        for (;;) {
            const res = await form.show(player);
            if (res.cancelationReason !== FormCancelationReason.UserBusy) return res;
            if (system.currentTick - start > maxWaitTicks || !player.isValid) return res;
            await system.waitTicks(10);
        }
    } finally {
        state.open--;
        state.closedAt = system.currentTick;
    }
}

// Button menu. `buttons`: [{ text, icon?, run?(player) }]; falsy entries are skipped so callers
// can write `cond && {...}`. `back` adds a final "Back" button; without one, `closeText` adds a
// final button that just closes the form ("Close"). Resolves to the chosen button
// (after running it) or undefined when the form was closed. `wait` = show()'s maxWaitTicks, for a
// menu that opens while another screen may still be up (echest/click.js: the ender chest).
/**
 * @param {import("@minecraft/server").Player} player
 * @param {{ title: any, body?: any, buttons: any[], back?: Function, closeText?: string, wait?: number }} options
 */
export async function menu(player, { title, body, buttons, back, closeText, wait }) {
    const list = buttons.filter(Boolean);
    if (back) list.push({ text: "§l« Back", icon: "textures/ui/arrow_left", run: back });
    else if (closeText) list.push({ text: closeText });
    const form = new ActionFormData().title(darkText(title));
    if (body) form.body(darkText(body));
    for (const b of list) form.button(buttonText(b.text), b.icon);
    const res = await show(player, form, wait);
    if (res.canceled || res.selection === undefined) return undefined;
    const chosen = list[res.selection];
    if (chosen?.run) await chosen.run(player);
    return chosen;
}

// Input form. `fields`: [{ key, type: "text"|"toggle"|"slider"|"dropdown", label, ... }]
//   text:     placeholder?, value?
//   toggle:   value?
//   slider:   min, max, step?, value?
//   dropdown: options: string[], value? (index)
// Resolves to { key: value } (dropdown gives the index) or undefined when closed. Only value
// controls are used, so formValues always lines up with `fields`.
/**
 * @param {import("@minecraft/server").Player} player
 * @param {{ title: any, fields: any[], submit?: any }} options
 * @returns {Promise<Record<string, any> | undefined>}
 */
export async function modal(player, { title, fields, submit }) {
    const list = fields.filter(Boolean);
    const form = new ModalFormData().title(darkText(title));
    for (const f of list) {
        const label = darkText(f.label);
        if (f.type === "toggle") form.toggle(label, { defaultValue: !!f.value });
        else if (f.type === "slider") {
            form.slider(label, f.min, f.max, { valueStep: f.step ?? 1, defaultValue: f.value ?? f.min });
        } else if (f.type === "dropdown") {
            form.dropdown(label, f.options.map(darkText), { defaultValueIndex: f.value ?? 0 });
        } else {
            // the default value is the player's own text and comes back as typed: never remapped
            form.textField(label, darkText(f.placeholder ?? ""), { defaultValue: String(f.value ?? "") });
        }
    }
    if (submit) form.submitButton(buttonText(submit));
    const res = await show(player, form);
    if (res.canceled || !res.formValues) return undefined;
    const out = {};
    list.forEach((f, i) => {
        const v = res.formValues[i];
        out[f.key] = f.type === "text" || f.type === undefined ? String(v ?? "").trim() : v;
    });
    return out;
}

export async function confirm(player, title, body, yes = "Confirm", no = "Cancel") {
    const form = new MessageFormData().title(darkText(title)).body(darkText(body)).button1(buttonText(no)).button2(buttonText(yes));
    const res = await show(player, form);
    return !res.canceled && res.selection === 1;
}

// Run an async UI flow without leaking rejections (a player quitting mid-form rejects the promise).
export function flow(player, fn) {
    Promise.resolve()
        .then(() => fn(player))
        .catch((e) => {
            if (String(e).includes("PlayerQuit") || !player.isValid) return;
            console.warn(`[SkyGen] menu error: ${e}\n${e?.stack ?? ""}`);
            try {
                err(player, "That menu hit an error. Check the content log.");
            } catch {
                // player left
            }
        });
}
