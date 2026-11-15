// discord/frames.js - the script-event framing shared with the SkyGen Discord Link pack (both
// directions, same format; the link pack's reference copy is link_pack/scripts/frames.js - two packs
// cannot import each other, so each carries its own). A script-event message stays <= 2000 characters:
//   - a message that fits is the JSON text itself (it starts with "{");
//   - a bigger one is cut into frames "#<cid>:<i>/<n>:<slice>" - cid [0-9a-z]{1,12} unique per sender,
//     i = 0..n-1, n = 2..64 - and the slices joined in i order are the JSON text.
// The JSON is made pure ASCII first (every character >= 0x7f written as a \uXXXX escape, still valid
// JSON), so a cut never splits a character and both packs see the same text.

export const MAX_MESSAGE = 2000;
export const MAX_FRAMES = 64;
export const FRAME_MAX_AGE_MS = 15000; // an incomplete set is dropped after this
const FRAME_RE = /^#([0-9a-z]{1,12}):(\d{1,2})\/(\d{1,2}):/;
const CID_RE = /^[0-9a-z]{1,12}$/;

/** JSON.stringify with every non-ASCII / DEL character escaped as \uXXXX (the result is pure ASCII). */
export function asciiJson(value) {
    const s = JSON.stringify(value);
    if (typeof s !== "string") return "null";
    return s.replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/**
 * The messages that carry one JSON text: [text] when it fits, else its frames. undefined when it would
 * need more than MAX_FRAMES frames (the caller does not send it).
 */
export function frameText(text, cid) {
    if (text.length <= MAX_MESSAGE) return [text];
    if (!CID_RE.test(cid)) throw new Error(`bad frame id "${cid}"`);
    const size = MAX_MESSAGE - (cid.length + 8); // "#" cid ":" ii "/" nn ":"
    const n = Math.ceil(text.length / size);
    if (n > MAX_FRAMES) return undefined;
    const frames = [];
    for (let i = 0; i < n; i++) frames.push(`#${cid}:${i}/${n}:${text.slice(i * size, (i + 1) * size)}`);
    return frames;
}

/**
 * Puts frames back together. push(message, now) -> the whole JSON text once a message is complete,
 * or undefined (waiting for more frames, or malformed - counted in .malformed). An incomplete set is
 * dropped after FRAME_MAX_AGE_MS; at most maxOpen sets wait at once (the oldest goes first).
 */
export class Reassembler {
    constructor({ maxAgeMs = FRAME_MAX_AGE_MS, maxOpen = 16 } = {}) {
        this.maxAgeMs = maxAgeMs;
        this.maxOpen = maxOpen;
        this.open = new Map(); // cid -> { n, at, parts, have }
        this.malformed = 0;
        this.expired = 0;
    }

    push(message, now) {
        this.prune(now);
        if (typeof message !== "string" || !message || message.length > MAX_MESSAGE + 48) {
            this.malformed++;
            return undefined;
        }
        if (message[0] === "{") return message;
        const m = FRAME_RE.exec(message);
        const n = m ? Number(m[3]) : 0;
        const i = m ? Number(m[2]) : 0;
        if (!m || n < 2 || n > MAX_FRAMES || i >= n) {
            this.malformed++;
            return undefined;
        }
        const cid = m[1];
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
        if (set.have < n) return undefined;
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
