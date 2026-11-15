// What the link pack still owes the bot: game Events and command acks. Bounded, so a long bot
// outage can never eat the server's memory - when full, the oldest low-priority event (chat,
// join/leave, status...) is dropped first and counted; priority events (cmd.result, link.*, unlink,
// ban, unban, code.redeemed, code.revoked) go only when nothing else is left to drop. Only the latest "status"
// event is kept.
// Priority events + acks are what persist across a restart (serialize/restore -> a world
// dynamic property, see main.js). Every change to them calls onDirty, and main.js saves on the
// next tick, so a clean stop right after a "delivered" result loses nothing.
import { asciiJson } from "./frames.js";

// code.redeemed: rewards were already given in game, so the bot's record of it must never be lost.
// code.revoked: otherwise the bot would keep listing a code an admin cancelled in game as open.
export const PRIORITY_TYPES = new Set(["cmd.result", "link.request", "unlink", "ban", "unban", "code.redeemed", "code.revoked"]);

/** Priority: never dropped while anything else can go, saved across a restart. Every link.* step
 * counts too (a player is waiting on it), including ones the main pack adds later. */
export const isPriority = (type) => PRIORITY_TYPES.has(type) || (typeof type === "string" && type.startsWith("link."));

export class Outbox {
    constructor({ maxEvents = 500, maxAcks = 2000, maxSavedChars = 30000, onDirty = null } = {}) {
        this.maxEvents = maxEvents;
        this.maxAcks = maxAcks;
        this.maxSavedChars = maxSavedChars;
        this.events = [];
        this.acks = new Set();
        this.dropped = 0;
        this.droppedAcks = 0;
        this.dirty = false;
        /** Called whenever the saved part (priority events, acks) changed; main.js saves soon after. */
        this.onDirty = onDirty;
    }

    get size() {
        return this.events.length;
    }

    markDirty() {
        this.dirty = true;
        if (typeof this.onDirty !== "function") return;
        try {
            this.onDirty();
        } catch {
            // a failing save hook must never break queueing; the 5 s save interval still runs
        }
    }

    push(event) {
        if (event.type === "status") this.events = this.events.filter((e) => e.type !== "status");
        this.events.push(event);
        if (isPriority(event.type)) this.markDirty();
        while (this.events.length > this.maxEvents) {
            let i = this.events.findIndex((e) => !isPriority(e.type));
            if (i < 0) i = 0;
            if (isPriority(this.events[i].type)) this.markDirty();
            this.events.splice(i, 1);
            this.dropped++;
        }
    }

    ack(cmdId) {
        this.acks.delete(cmdId);
        this.acks.add(cmdId);
        this.markDirty();
        while (this.acks.size > this.maxAcks) {
            this.acks.delete(this.acks.values().next().value);
            this.droppedAcks++;
        }
    }

    /** The next request's share, oldest first, without removing anything (see commit). */
    takeBatch({ maxEvents = 50, maxChars = 48000, maxAcks = 200 } = {}) {
        const events = [];
        let chars = 0;
        for (const e of this.events) {
            if (events.length >= maxEvents) break;
            const len = asciiJson(e).length + 1;
            if (events.length > 0 && chars + len > maxChars) break;
            events.push(e);
            chars += len;
        }
        const acks = [];
        for (const a of this.acks) {
            if (acks.length >= maxAcks) break;
            acks.push(a);
        }
        // more = something was left for the next request (the caller then syncs again quickly).
        return { events, acks, more: events.length < this.events.length || acks.length < this.acks.size };
    }

    /** The bot confirmed this batch (signed 2xx): forget exactly what it carried. */
    commit(batch) {
        if (batch.events.length) {
            const sent = new Set(batch.events);
            if (batch.events.some((e) => isPriority(e.type))) this.markDirty();
            this.events = this.events.filter((e) => !sent.has(e));
        }
        if (batch.acks.length) this.markDirty();
        for (const a of batch.acks) this.acks.delete(a);
    }

    /** Drop one event for good (it can never be sent, e.g. bigger than the server's body limit). */
    discard(event) {
        const i = this.events.indexOf(event);
        if (i < 0) return;
        this.events.splice(i, 1);
        this.dropped++;
        this.markDirty();
    }

    /** Priority events + acks as JSON, newest kept when over budget. */
    serialize() {
        const acks = [...this.acks].slice(-500);
        const kept = [];
        let chars = asciiJson({ v: 1, acks, events: [] }).length;
        const pri = this.events.filter((e) => isPriority(e.type));
        for (let i = pri.length - 1; i >= 0; i--) {
            const len = asciiJson(pri[i]).length + 1;
            if (chars + len > this.maxSavedChars) break;
            kept.unshift(pri[i]);
            chars += len;
        }
        return asciiJson({ v: 1, acks, events: kept });
    }

    /** Merge a serialize() result back in (after a restart). Bad input is ignored. -> events restored. */
    restore(text) {
        let data;
        try {
            data = JSON.parse(text);
        } catch {
            return 0;
        }
        if (typeof data !== "object" || data === null || data.v !== 1) return 0;
        const have = new Set(this.events.map((e) => e.id));
        const restored = (Array.isArray(data.events) ? data.events : []).filter(
            (e) => typeof e === "object" && e !== null && typeof e.type === "string" && typeof e.id === "string" && !have.has(e.id),
        );
        this.events = [...restored, ...this.events];
        for (const a of Array.isArray(data.acks) ? data.acks : []) if (typeof a === "string" && !this.acks.has(a)) this.acks.add(a);
        while (this.events.length > this.maxEvents) this.events.shift();
        return restored.length;
    }
}
