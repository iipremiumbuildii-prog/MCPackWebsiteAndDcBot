// Line-scan parser for the comment-stripped .d.ts typings SkyGen ships in ROOT/../typings.
// This is what keeps the mock honest: nobody hand-types event names, enum values or which members
// are read-only-safe. If Mojang renumbers an enum or renames an event, re-running the mock against
// the same typings file picks it up automatically instead of silently staying wrong.
//
// Format contract (see ROOT/../typings/api-server-2.1.0.d.ts):
//   /*NO-READONLY*/  directly above a member  -> throws inside a before-event / command callback
//   /*EARLY-OK*/     directly above a member  -> callable at module top level (and system.beforeEvents.startup)
//   export enum Name { Member = 'value' | number, ... }
//   export class WorldAfterEvents/WorldBeforeEvents/SystemAfterEvents/SystemBeforeEvents { readonly x: SignalType; }
import { readFileSync } from "node:fs";

const EVENT_HOLDERS = new Set(["WorldAfterEvents", "WorldBeforeEvents", "SystemAfterEvents", "SystemBeforeEvents"]);

// Parses one @minecraft/server-shaped .d.ts file into:
//   enums        Map<enumName, Map<memberName, value>>
//   noReadonly   Set<"ClassName.memberName">   (annotated /*NO-READONLY*/)
//   earlyOk      Set<"ClassName.memberName">   (annotated /*EARLY-OK*/)
//   eventHolders Map<holderClassName, Map<eventName, signalClassName>>
export function parseTypings(path) {
    const lines = readFileSync(path, "utf8").split(/\r?\n/);

    const enums = new Map();
    const noReadonly = new Set();
    const earlyOk = new Set();
    const eventHolders = new Map();

    let depth = 0;
    let currentClass = null;
    let pending = null; // "NO-READONLY" | "EARLY-OK" | null, set by the marker line, consumed by the next line
    let enumName = null;
    let enumBuf = null;

    for (const raw of lines) {
        const line = raw.trim();

        const enumStart = /^export enum (\w+)\s*\{/.exec(line);
        if (enumStart) {
            enumName = enumStart[1];
            enumBuf = new Map();
        }
        if (enumName) {
            const member = /^(\w+)\s*=\s*(-?\d+|'[^']*')\s*,?$/.exec(line);
            if (member) enumBuf.set(member[1], member[2].startsWith("'") ? member[2].slice(1, -1) : Number(member[2]));
            if (line === "}") {
                enums.set(enumName, enumBuf);
                enumName = null;
                enumBuf = null;
            }
        }

        if (depth === 0) {
            const classStart = /^export class (\w+)/.exec(line);
            if (classStart) {
                currentClass = classStart[1];
                if (EVENT_HOLDERS.has(currentClass)) eventHolders.set(currentClass, new Map());
            }
        }

        if (line === "/*NO-READONLY*/") {
            pending = "NO-READONLY";
            continue; // marker lines carry no braces and no member of their own
        }
        if (line === "/*EARLY-OK*/") {
            pending = "EARLY-OK";
            continue;
        }

        if (currentClass && depth === 1) {
            if (EVENT_HOLDERS.has(currentClass)) {
                const ev = /^readonly (\w+):\s*(\w+);?$/.exec(line);
                if (ev) eventHolders.get(currentClass).set(ev[1], ev[2]);
            }
            if (pending) {
                const name = /^(?:static\s+)?(?:readonly\s+)?(\[Symbol\.iterator\]|\w+)\s*[(:]/.exec(line);
                if (name) (pending === "NO-READONLY" ? noReadonly : earlyOk).add(`${currentClass}.${name[1]}`);
            }
        }
        pending = null;

        const opens = (raw.match(/\{/g) || []).length;
        const closes = (raw.match(/\}/g) || []).length;
        depth += opens - closes;
        if (depth <= 0) {
            depth = 0;
            currentClass = null;
        }
    }

    return { enums, noReadonly, earlyOk, eventHolders };
}

// A real vanilla id-list file (@minecraft/vanilla-data's mojang-block.d.ts / mojang-item.d.ts) is
// just `Name = "minecraft:id",` lines. Reused as-is so BlockPermutation.resolve() and BlockTypes /
// ItemTypes can honestly reject an id Mojang never shipped, without us hand-typing thousands of ids.
export function parseVanillaIds(path) {
    const text = readFileSync(path, "utf8");
    const ids = new Set();
    for (const m of text.matchAll(/=\s*"([^"]+)"/g)) ids.add(m[1]);
    return ids;
}
