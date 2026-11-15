// Honest mock of @minecraft/server-ui 2.0.0. The important behaviour is the test contract, not the
// widget rendering: every form declared must either be answered by the test or fail the test (an
// auto-cancelling mock once hid a whole UI layer of real bugs), and the 2.0.0 option-object
// signatures are enforced so a 1.x-shaped call (a bare string third argument) throws like the real
// engine would reject it.
import { parseTypings } from "./typings.mjs";
import { fileURLToPath } from "node:url";

const T = parseTypings(fileURLToPath(new URL("../../check_beta/api-ui-2.3.0-beta.d.ts", import.meta.url)));
function E(name) {
    const members = T.enums.get(name);
    if (!members) throw new Error(`[mock] ui typings parse found no enum "${name}"`);
    return Object.freeze(Object.fromEntries(members));
}
export const FormCancelationReason = E("FormCancelationReason");
export const FormRejectReason = E("FormRejectReason");

// Queue of answers, keyed by player id: each queued answer is consumed by the next form shown to
// that player. A form shown with nothing queued is a test bug, not something we quietly resolve.
const queues = new Map(); // playerId -> [{...}]
const pendingForms = []; // forms currently awaiting show() resolution, for "unanswered form" detection
let unansweredFailure = null;

function queueFor(player) {
    if (!queues.has(player.id)) queues.set(player.id, []);
    return queues.get(player.id);
}

function textOf(x) {
    return typeof x === "string" ? x : (x?.text ?? JSON.stringify(x));
}

// --- form text rules (policy and reporting: harness/tests/formtext_lib.mjs) ----------------------
// Forms are drawn dark, so BP/scripts/core/ui.js swaps the colours that cannot be read there
// (DARK_SWAPS) and every button line is written to fit FORM_TEXT_BUDGET visible characters (the
// game-side safety net only cuts past 32). Recorded here: any unreadable colour, and any button
// line over the budget, that reaches a form. lib.mjs run() drains the list after each test and
// fails that test.
const FORM_TEXT_BUDGET = 24; // = BUTTON_LINE_MAX in core/ui.js
const DARK_SWAPS = { 0: "7", 8: "7", 1: "9", 4: "c", 5: "d" }; // = DARK_SWAPS in core/ui.js
const formTextViolations = [];
const expectedLong = []; // text a test deliberately makes too long (a very long custom name)

function stackNow() {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const stack = new Error().stack;
    Error.stackTraceLimit = limit;
    return stack;
}
function visibleLength(line) {
    return Array.from(String(line).replace(/§[\s\S]?/g, "")).length;
}
// The first unreadable colour code as the game reads codes (pairs, left to right), or null
function darkCodeIn(text) {
    for (const m of String(text).matchAll(/§([\s\S])/g)) if (DARK_SWAPS[m[1]]) return m[0];
    return null;
}
function darkNormalized(text) {
    return typeof text === "string" ? text.replace(/§([\s\S])/g, (all, c) => (DARK_SWAPS[c] ? `§${DARK_SWAPS[c]}` : all)) : text;
}

function checkFormText(declared, stack) {
    const form = textOf(declared.title);
    const dark = (where, text) => {
        if (text === undefined || text === null) return;
        const code = darkCodeIn(textOf(text));
        if (code) formTextViolations.push({ kind: "dark", where, code, text: textOf(text), form, stack });
    };
    const button = (where, text) => {
        if (text === undefined || text === null) return;
        dark(where, text);
        for (const line of textOf(text).split("\n")) {
            if (visibleLength(line) <= FORM_TEXT_BUDGET || expectedLong.some((part) => line.includes(part))) continue;
            formTextViolations.push({ kind: "long", where, text: line, form, stack });
        }
    };
    dark("title", declared.title);
    dark("body", declared.body);
    if (declared.kind === "action") {
        for (const b of declared.buttons) {
            if (b.header !== undefined) dark("header", b.header);
            else if (b.label !== undefined) dark("label", b.label);
            else if (!b.divider) button("button", b.text);
        }
    } else if (declared.kind === "message") {
        button("button1", declared.button1);
        button("button2", declared.button2);
    } else if (declared.kind === "modal") {
        for (const f of declared.fields) {
            dark(`${f.kind} label`, f.label);
            if (f.kind === "text") dark("text placeholder", f.placeholder); // the default value is the player's data, not ours
            if (f.kind === "dropdown") for (const item of f.items ?? []) dark("dropdown option", item);
        }
        button("submit button", declared.submit);
    }
}

const spies = new Map(); // player.id -> resolve(declared), for non-destructive button discovery

function showForm(player, declared) {
    checkFormText(declared, stackNow());
    const spy = spies.get(player.id);
    if (spy) {
        spies.delete(player.id);
        spy(declared);
        return Promise.resolve({ canceled: true, cancelationReason: FormCancelationReason.UserClosed });
    }
    const record = { player, declared, resolved: false };
    pendingForms.push(record);
    return new Promise((resolve) => {
        const q = queueFor(player);
        const answer = q.shift();
        record.resolved = true;
        const idx = pendingForms.indexOf(record);
        if (idx >= 0) pendingForms.splice(idx, 1);
        if (!answer) {
            unansweredFailure = `An unanswered form was shown to "${player.name}" (title: ${JSON.stringify(declared.title)}). ` +
                `Queue an answer first with ui.respond()/ui.pick() - an auto-cancel would hide the bug.`;
            resolve({ canceled: true, cancelationReason: FormCancelationReason.UserClosed });
            return;
        }
        if (answer.canceled) {
            resolve({ canceled: true, cancelationReason: answer.reason ?? FormCancelationReason.UserClosed });
            return;
        }
        if (declared.kind === "action") {
            if (typeof answer.selection === "number") {
                resolve({ canceled: false, selection: answer.selection });
                return;
            }
            if (typeof answer.text === "string") {
                // A pick written with the source colours (§8 subtext) still finds its button after
                // core/ui.js swapped the unreadable colours for the dark forms.
                let i = declared.buttons.findIndex((b) => textOf(b) === answer.text);
                if (i < 0) i = declared.buttons.findIndex((b) => textOf(b) === darkNormalized(answer.text));
                if (i < 0) throw new Error(`[mock] ui.pick: no button with text ${JSON.stringify(answer.text)} on form ${JSON.stringify(declared.title)}`);
                resolve({ canceled: false, selection: i });
                return;
            }
            throw new Error("[mock] ui.respond: an ActionFormData answer needs { selection } or a pick() text match");
        }
        if (declared.kind === "message") {
            resolve({ canceled: false, selection: answer.selection ?? 1 });
            return;
        }
        if (declared.kind === "modal") {
            const values = declared.fields.map((f, i) => answer.formValues?.[i]);
            resolve({ canceled: false, formValues: values });
            return;
        }
    });
}

function assertOptionsObject(method, arg, position) {
    if (arg !== undefined && typeof arg !== "object") {
        throw new Error(`[mock] ${method}: the ${position} argument must be an options object in server-ui 2.0.0 (got a bare ${typeof arg} - that was the 1.x signature)`);
    }
}

// What the player sees: the game's text formatter turns "%%" into "%" and drops a lone "%"
// (in game "3% of the damage" showed as "3 of the damage"). Tests read form text as shown.
function shown(t) {
    return typeof t === "string" ? t.replace(/%%|%/g, (m) => (m === "%%" ? "%" : "")) : t;
}

export class ActionFormData {
    constructor() {
        this._title = "";
        this._body = undefined;
        this._buttons = [];
    }
    title(t) {
        this._title = shown(t);
        return this;
    }
    body(t) {
        this._body = shown(t);
        return this;
    }
    button(text, icon) {
        this._buttons.push({ text: shown(text), icon });
        return this;
    }
    header(t) {
        this._buttons.push({ header: shown(t) });
        return this;
    }
    label(t) {
        this._buttons.push({ label: shown(t) });
        return this;
    }
    divider() {
        this._buttons.push({ divider: true });
        return this;
    }
    show(player) {
        return showForm(player, { kind: "action", title: this._title, body: this._body, buttons: this._buttons });
    }
}
export class MessageFormData {
    constructor() {
        this._title = "";
        this._body = undefined;
        this._button1 = "Cancel";
        this._button2 = "OK";
    }
    title(t) {
        this._title = shown(t);
        return this;
    }
    body(t) {
        this._body = shown(t);
        return this;
    }
    button1(t) {
        this._button1 = shown(t);
        return this;
    }
    button2(t) {
        this._button2 = shown(t);
        return this;
    }
    show(player) {
        return showForm(player, { kind: "message", title: this._title, body: this._body, button1: this._button1, button2: this._button2 });
    }
}
export class ModalFormData {
    constructor() {
        this._title = "";
        this._fields = [];
    }
    title(t) {
        this._title = shown(t);
        return this;
    }
    submitButton(t) {
        this._submit = t;
        return this;
    }
    header(t) {
        this._fields.push({ kind: "header", label: shown(t) });
        return this;
    }
    label(t) {
        this._fields.push({ kind: "label", label: shown(t) });
        return this;
    }
    divider() {
        this._fields.push({ kind: "divider" });
        return this;
    }
    textField(label, placeholder, options) {
        assertOptionsObject("ModalFormData.textField", options, "third");
        this._fields.push({ kind: "text", label: shown(label), placeholder: shown(placeholder), defaultValue: options?.defaultValue ?? "" });
        return this;
    }
    toggle(label, options) {
        assertOptionsObject("ModalFormData.toggle", options, "second");
        this._fields.push({ kind: "toggle", label: shown(label), defaultValue: !!options?.defaultValue });
        return this;
    }
    slider(label, min, max, options) {
        assertOptionsObject("ModalFormData.slider", options, "fourth");
        this._fields.push({ kind: "slider", label: shown(label), min, max, valueStep: options?.valueStep ?? 1, defaultValue: options?.defaultValue ?? min });
        return this;
    }
    dropdown(label, items, options) {
        assertOptionsObject("ModalFormData.dropdown", options, "third");
        this._fields.push({ kind: "dropdown", label: shown(label), items: Array.isArray(items) ? items.map(shown) : items, defaultValueIndex: options?.defaultValueIndex ?? 0 });
        return this;
    }
    show(player) {
        return showForm(player, { kind: "modal", title: this._title, fields: this._fields, submit: this._submit });
    }
}
export const uiManager = {
    closeAllForms(player) {
        for (const q of queues.get(player.id) ?? []) void q;
        queues.set(player.id, []);
    },
};

// --- test driver --------------------------------------------------------------------------------
export const __uiHarness = {
    // ui.respond(player, { selection }) | { formValues } | { canceled: true }
    respond(player, answer) {
        queueFor(player).push(answer);
    },
    // ui.pick(player, "Button text") - resolves against whatever ActionFormData is shown next
    pick(player, text) {
        queueFor(player).push({ text });
    },
    hasUnansweredForm: () => unansweredFailure !== null,
    takeUnansweredFailure: () => {
        const f = unansweredFailure;
        unansweredFailure = null;
        return f;
    },
    pendingCount: () => pendingForms.length,
    // The declared form currently awaiting an answer for this player (title/body/buttons/fields),
    // or undefined - lets a test discover an ActionFormData's button texts before answering it.
    peek: (player) => pendingForms.find((f) => f.player === player)?.declared,
    // Non-destructively see the NEXT form shown to this player: it resolves to that form's
    // declaration and auto-cancels the form (does not consume the answer queue, does not count as
    // an unanswered-form failure) - a menu-walking test uses this to discover button text, then
    // opens the menu again for real with a queued answer for one specific button.
    discover(player) {
        return new Promise((resolve) => spies.set(player.id, resolve));
    },
    clear: () => {
        queues.clear();
        unansweredFailure = null;
    },
    // Form text rules: what reached a form since the last take (lib.mjs run() drains this after
    // every test; see harness/tests/formtext_lib.mjs for how each entry is judged and reported).
    FORM_TEXT_BUDGET,
    DARK_SWAPS,
    takeFormTextViolations: () => formTextViolations.splice(0),
    // A test that deliberately feeds text too long to fit (a very long custom name) declares it, so
    // a button line holding it is expected to run over rather than a label that needs rewriting.
    expectLong(part) {
        expectedLong.push(part);
    },
};
