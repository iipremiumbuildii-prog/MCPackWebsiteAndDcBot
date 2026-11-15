// Node module customization hook (see register.mjs). Three jobs:
//  1. Redirect the bare specifiers "@minecraft/server" / "@minecraft/server-ui" to our mocks - the
//     pack's own files live outside harness/, so plain node_modules resolution would never find them.
//  2. Force ESM parsing for every plain .js file under ROOT (BP/scripts/** and harness/mock/**),
//     since none of them ship a package.json with "type": "module" - Bedrock's own bundler doesn't
//     care, but plain Node defaults bare .js to CommonJS and would choke on `import`/`export`.
//  3. Stub out a feature module's "./<mod>/index.js" when that module hasn't been written yet, so
//     main.js can still be boot-tested while other builders are still working - printing SKIP <mod>
//     instead of letting the whole boot test die on a module-not-found.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT_URL = new URL("../", import.meta.url).href; // harness/ is directly under ROOT
const MOCKS = {
    "@minecraft/server": new URL("./mock/server.js", import.meta.url).href,
    "@minecraft/server-ui": new URL("./mock/server-ui.js", import.meta.url).href,
};
const STUB_SCHEME = "skygen-stub:";
const announced = new Set();

export async function resolve(specifier, context, nextResolve) {
    if (MOCKS[specifier]) return { url: MOCKS[specifier], shortCircuit: true };

    // Restart simulation: a test importing a BP script as "...?sgreload=2" gets a whole FRESH
    // module graph (the query is carried down every relative import), while @minecraft/server
    // stays the one mock instance - so the world's dynamic properties, structures and blocks are
    // exactly the ones the previous graph left behind, which is what a server restart looks like.
    if (specifier.startsWith(".") && context.parentURL?.includes("sgreload=")) {
        const target = new URL(specifier, context.parentURL);
        if (!target.search) target.search = new URL(context.parentURL).search;
        return { url: target.href, shortCircuit: true };
    }

    const indexImport = /^\.\/(\w+)\/index\.js$/.exec(specifier);
    if (indexImport && context.parentURL) {
        const target = new URL(specifier, context.parentURL);
        if (!existsSync(fileURLToPath(target))) {
            const mod = indexImport[1];
            if (!announced.has(mod)) {
                announced.add(mod);
                console.log(`SKIP ${mod} (no BP/scripts/${mod}/index.js yet)`);
            }
            return { url: `${STUB_SCHEME}${mod}`, shortCircuit: true };
        }
    }
    return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
    if (url.startsWith(STUB_SCHEME)) {
        return { format: "module", source: "export default {};", shortCircuit: true };
    }
    const plain = url.split("?")[0]; // a ?sgreload= reload query is not part of the path
    if (plain.endsWith(".js") && plain.startsWith(ROOT_URL)) {
        const source = readFileSync(fileURLToPath(plain));
        return { format: "module", source, shortCircuit: true };
    }
    return nextLoad(url, context);
}
