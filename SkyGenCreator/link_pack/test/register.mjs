// Usage (from the project root): node --import ./link_pack/test/register.mjs link_pack/test/<file>.test.mjs
// or simply: node link_pack/test/run.mjs
//
// In-thread module hooks so the link pack's own scripts load unchanged under Node:
//  1. the bare specifiers "@minecraft/server", "@minecraft/server-net" and "@minecraft/server-admin"
//     resolve to the fakes in test/fake/ (server-net does REAL HTTP, so signing is tested end to end);
//  2. every plain .js file under link_pack/ is parsed as an ES module (the pack has no package.json,
//     Bedrock does not need one, Node would otherwise guess).
import { registerHooks } from "node:module";

const PACK_URL = new URL("../", import.meta.url).href;
const FAKES = {
    "@minecraft/server": new URL("./fake/server.js", import.meta.url).href,
    "@minecraft/server-net": new URL("./fake/server-net.js", import.meta.url).href,
    "@minecraft/server-admin": new URL("./fake/server-admin.js", import.meta.url).href,
};

registerHooks({
    resolve(specifier, context, nextResolve) {
        if (FAKES[specifier]) return { url: FAKES[specifier], shortCircuit: true };
        return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
        const plain = url.split("?")[0];
        if (plain.startsWith(PACK_URL) && plain.endsWith(".js")) {
            return { ...nextLoad(url, { ...context, format: "module" }), format: "module" };
        }
        return nextLoad(url, context);
    },
});
