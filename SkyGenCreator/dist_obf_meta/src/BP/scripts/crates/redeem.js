// crates/redeem.js - a player typing a code to open a crate: at its block (a `code` crate asks at
// once; a `key or code` crate has an "Enter a code" button on its form) or with /crate redeem.
//
// The text box can sit open for minutes, so nothing seen before it counts: when it is submitted
// the crate is looked up again and every check runs again, then codes.js useCode() checks the
// code and writes its use to disk, and only then is the reward rolled (open.js).
import { err, modal } from "../core/ui.js";
import { lockedFor, lockText, releaseUse, useCode } from "./codes.js";
import { isOpening, openAnimated } from "./open.js";
import { acceptsCodes, getCrate, plainName } from "./store.js";

export const CODE_FIELD = { label: "Type your code (capitals do not matter)", placeholder: "ABCD-1234" };

/** Why this player cannot enter a code for this crate right now, or undefined. */
export function codeProblem(player, crate) {
    if (!crate) return "That crate no longer exists.";
    if (crate.comingSoon) return `The ${plainName(crate)} crate is coming soon.`;
    if (!acceptsCodes(crate)) return `The ${plainName(crate)} crate does not open with codes.`;
    if (!crate.rewards.length) return "This crate has no rewards yet.";
    if (isOpening(player)) return "Wait for your crate to finish opening.";
    const wait = lockedFor(player);
    if (wait > 0) return lockText(wait);
    return undefined;
}

/**
 * Ask for a code and open the crate with it. `at` = the crate block ({ dimension, location }) when
 * opened there, so the spin plays on its label. Resolves to true when a spin started.
 */
export async function enterCode(player, crateId, at) {
    const before = codeProblem(player, getCrate(crateId));
    if (before) {
        err(player, before);
        return false;
    }
    const res = await modal(player, {
        title: `${plainName(getCrate(crateId))} crate`,
        submit: "Open",
        fields: [{ key: "code", type: "text", ...CODE_FIELD }],
    });
    if (!res || !player.isValid) return false;
    const crate = getCrate(crateId);
    const problem = codeProblem(player, crate);
    if (problem) {
        err(player, problem);
        return false;
    }
    const used = useCode(player, crateId, res.code);
    if (!used.ok) {
        err(player, used.error);
        return false;
    }
    openAnimated(player, crate, { kind: "code", undo: () => releaseUse(player, crateId, used.uid) }, at);
    return true;
}
