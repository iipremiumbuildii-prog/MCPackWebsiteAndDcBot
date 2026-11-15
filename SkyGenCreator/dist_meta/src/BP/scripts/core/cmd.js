import {
    CommandPermissionLevel,
    CustomCommandParamType,
    CustomCommandSource,
    CustomCommandStatus,
    system,
} from "@minecraft/server";
import { hasPermission } from "./perm.js";
import { err, PREFIX } from "./ui.js";

export const NAMESPACE = "sg";

const TYPES = {
    string: CustomCommandParamType.String,
    int: CustomCommandParamType.Integer,
    float: CustomCommandParamType.Float,
    bool: CustomCommandParamType.Boolean,
    block: CustomCommandParamType.BlockType,
    item: CustomCommandParamType.ItemType,
    player: CustomCommandParamType.PlayerSelector,
    location: CustomCommandParamType.Location,
    enum: CustomCommandParamType.Enum,
};

const defs = [];

// Declare a slash command. Call at module top level; registration happens once at startup.
//   def = {
//     name: "set",                         -> registered as sg:set (the game requires a namespace) and
//                                             typed as plain /set: the game adds that alias itself. Never
//                                             use a built-in command's name (the plain alias would be
//                                             the game's) or put "sg" in the name.
//     description: "...",
//     permission: "any" | "builder" | "admin"   (default "any")
//     console: false,                      -> true lets command blocks / the server run it (ctx.player undefined)
//     visible: (player) => bool,           -> optional: hides it from /commands for players it says false for
//                                             (a command that checks its own rule, e.g. /money's ranks)
//     params: [{ name, type, optional?, values? }]   type: string|int|float|bool|block|item|player|location|enum
//   }                                      enum params need `values: [...]`; optional params must come last
//   handler(ctx, ...args)  ctx = { player, origin, reply(text), fail(text) }
// The handler runs on the next tick, outside the read-only command context, so it may change the
// world. Arguments arrive as the game parsed them: block/item -> BlockType/ItemType objects,
// player -> Player[], location -> Vector3, enum -> string. Missing optionals are undefined.
export function command(def, handler) {
    defs.push({ def, handler });
}

export function listCommands() {
    return defs.map((d) => d.def);
}

// Observers (the staff command log) hear about every command that passed its permission checks,
// on the tick its handler runs and just before it: listener({ name, player, origin, args }).
// A listener that throws is logged and skipped - it can never stop the command itself.
const runListeners = [];

export function onCommandRun(listener) {
    runListeners.push(listener);
}

// The anti-cheat command-spam check (anticheat/chat.js): gate(def, player, origin, args) runs in the
// read-only command callback after the permission checks; a returned message refuses the command
// (args as parsed: /team chat <text> gets the chat mute and links rule).
let gate;

export function setCommandGate(fn) {
    gate = fn;
}

function usage(def) {
    const parts = (def.params ?? []).map((p) => {
        const inner = p.type === "enum" ? p.values.join("|") : `${p.name}: ${p.type}`;
        return p.optional ? `[${inner}]` : `<${inner}>`;
    });
    return `/${def.name} ${parts.join(" ")}`.trim();
}

export function usageOf(name) {
    const d = defs.find((x) => x.def.name === name);
    return d ? usage(d.def) : `/${name}`;
}

function toParam(def, p) {
    if (p.type === "enum") return { name: `${NAMESPACE}:${def.name}_${p.name}`, type: TYPES.enum };
    return { name: p.name, type: TYPES[p.type] ?? TYPES.string };
}

// A `console: true` command has nobody to check hasPermission() against, so the ORIGIN has to
// carry the trust instead. The server console and a command block are things only an operator can
// set up. An NPC's command button is not: any player can walk up and tap it, and a non-player
// entity running the command through /execute is the same problem. Those two may only reach
// commands that a plain player could have typed anyway.
const TRUSTED_SOURCES = new Set([CustomCommandSource.Server, CustomCommandSource.Block]);

function originAllowed(def, origin) {
    if ((def.permission ?? "any") === "any") return true;
    return TRUSTED_SOURCES.has(origin?.sourceType);
}

function execute(entry, origin, args) {
    const { def, handler } = entry;
    const source = origin.sourceEntity;
    const player = source?.typeId === "minecraft:player" ? source : undefined;
    if (!player && !def.console) {
        return { status: CustomCommandStatus.Failure, message: `/${def.name} must be run by a player.` };
    }
    if (player && !hasPermission(player, def.permission ?? "any")) {
        return { status: CustomCommandStatus.Failure, message: "You do not have permission to use this command." };
    }
    const refused = player && gate ? gate(def, player, origin, args) : undefined;
    if (refused) return { status: CustomCommandStatus.Failure, message: refused };
    if (!player && !originAllowed(def, origin)) {
        console.warn(`[SkyGen] blocked /${def.name} from an untrusted origin (${origin?.sourceType})`);
        return { status: CustomCommandStatus.Failure, message: `/${def.name} cannot be run from there.` };
    }
    const ctx = {
        player,
        origin,
        reply: (text) => player?.sendMessage(`${PREFIX}§7${text}`),
        fail: (text) => (player ? err(player, text) : console.warn(`[SkyGen] /${def.name}: ${text}`)),
    };
    system.run(() => {
        for (const listener of runListeners) {
            try {
                listener({ name: def.name, player, origin, args });
            } catch (e) {
                console.warn(`[SkyGen] command listener threw on /${def.name}: ${e}`);
            }
        }
        try {
            const out = handler(ctx, ...args);
            if (out && typeof out.catch === "function") out.catch((e) => report(ctx, def, e));
        } catch (e) {
            report(ctx, def, e);
        }
    });
    return { status: CustomCommandStatus.Success };
}

function report(ctx, def, e) {
    console.warn(`[SkyGen] /${def.name} failed: ${e}\n${e?.stack ?? ""}`);
    ctx.fail(`/${def.name} failed: ${e?.message ?? e}`);
}

let registered = false;

// Called from the startup event. Each command registers on its own so one rejected name (for
// example a clash with another add-on) cannot take the rest down with it.
export function registerAll(registry) {
    if (registered) return;
    registered = true;
    for (const entry of defs) {
        const { def } = entry;
        try {
            const params = def.params ?? [];
            for (const p of params) {
                if (p.type === "enum") registry.registerEnum(`${NAMESPACE}:${def.name}_${p.name}`, p.values);
            }
            registry.registerCommand(
                {
                    name: `${NAMESPACE}:${def.name}`,
                    description: def.description,
                    permissionLevel:
                        (def.permission ?? "any") === "any"
                            ? CommandPermissionLevel.Any
                            : CommandPermissionLevel.GameDirectors,
                    cheatsRequired: false,
                    mandatoryParameters: params.filter((p) => !p.optional).map((p) => toParam(def, p)),
                    optionalParameters: params.filter((p) => p.optional).map((p) => toParam(def, p)),
                },
                (origin, ...args) => execute(entry, origin, args),
            );
        } catch (e) {
            console.warn(`[SkyGen] could not register /${def.name}: ${e}`);
        }
    }
}
