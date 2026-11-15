// Script-event framing between the link pack and the main pack (both directions, same format).
// A script-event message must stay <= 2000 characters (DISCORD_CONTRACT.md), so:
//   - a message that fits is sent as the JSON text itself (always starts with "{");
//   - a bigger one is split into frames "#<cid>:<i>/<n>:<slice>" - cid [0-9a-z]{1,12} unique per
//     sender, i = 0..n-1, n = 2..64 - and the slices joined in i order are the JSON text.
// The JSON is made pure ASCII first (every char >= 0x7f written as a \uXXXX escape, still valid
// JSON), so a slice can never cut a character in half and both ends see identical bytes.
// The main pack cannot import this file (separate pack); it carries its own copy of the format.

export const MAX_MESSAGE = 2000;
export const MAX_FRAMES = 64;
const FRAME_RE = /^#([0-9a-z]{1,12}):(\d{1,2})\/(\d{1,2}):/;

/** JSON.stringify with every non-ASCII / DEL character escaped as \uXXXX (output is pure ASCII). */
export function asciiJson(value) {
    const s = JSON.stringify(value);
    if (typeof s !== "string") return "null";
    return s.replace(/[\u007f-￿]/g, (c) => "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4));
}

/**
 * The script-event messages that carry `value`: one message when it fits, otherwise frames.
 * Returns null when it would need more than MAX_FRAMES frames (caller rejects the payload).
 */
export function encodeFrames(value, cid) {
    const text = asciiJson(value);
    if (text.length <= MAX_MESSAGE) return [text];
    if (!/^[0-9a-z]{1,12}$/.test(cid)) throw new Error(`bad frame id "${cid}"`);
    const size = MAX_MESSAGE - (cid.length + 8); // "#" cid ":" ii "/" nn ":"
    const n = Math.ceil(text.length / size);
    if (n > MAX_FRAMES) return null;
    const frames = [];
    for (let i = 0; i < n; i++) frames.push(`#${cid}:${i}/${n}:${text.slice(i * size, (i + 1) * size)}`);
    return frames;
}

/**
 * Collects frames back into JSON text. push() returns the complete text when a message is whole,
 * null while waiting for more frames or when the input is malformed (counted in .malformed).
 * Incomplete sets expire after maxAgeMs; at most maxOpen sets are buffered (oldest dropped).
 */
export class Reassembler {
    constructor({ maxAgeMs = 15000, maxOpen = 32 } = {}) {
        this.maxAgeMs = maxAgeMs;
        this.maxOpen = maxOpen;
        this.open = new Map();
        this.malformed = 0;
        this.expired = 0;
    }

    push(message, now) {
        this.prune(now);
        if (typeof message !== "string" || message.length === 0 || message.length > MAX_MESSAGE + 48) {
            this.malformed++;
            return null;
        }
        if (message[0] === "{") return message;
        const m = FRAME_RE.exec(message);
        if (!m) {
            this.malformed++;
            return null;
        }
        const cid = m[1];
        const i = Number(m[2]);
        const n = Number(m[3]);
        if (n < 2 || n > MAX_FRAMES || i >= n) {
            this.malformed++;
            return null;
        }
        let set = this.open.get(cid);
        if (set && set.n !== n) {
            this.open.delete(cid);
            this.malformed++;
            set = undefined;
        }
        if (!set) {
            if (this.open.size >= this.maxOpen) {
                this.open.delete(this.open.keys().next().value);
                this.expired++;
            }
            set = { n, at: now, parts: new Array(n), have: 0 };
            this.open.set(cid, set);
        }
        if (set.parts[i] === undefined) set.have++;
        set.parts[i] = message.slice(m[0].length);
        if (set.have < n) return null;
        this.open.delete(cid);
        return set.parts.join("");
    }

    prune(now) {
        for (const [cid, set] of this.open) {
            if (now - set.at <= this.maxAgeMs) continue;
            this.open.delete(cid);
            this.expired++;
        }
    }
}
