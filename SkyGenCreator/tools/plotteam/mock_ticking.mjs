// One-shot, minimal, additive edit of harness/mock/server.js: `tickingarea add/remove` through
// Dimension.runCommand, and chunks covered by a ticking area count as loaded. Refuses to run if
// any anchor it needs is not exactly where it was read.
import { readFileSync, writeFileSync } from "node:fs";

const f = process.argv[2];
let s = readFileSync(f, "utf8");
function rep(a, b, all = false) {
    if (!s.includes(a)) throw new Error(`anchor missing: ${a}`);
    s = all ? s.split(a).join(b) : s.replace(a, b);
}

rep(
    `const unloadedChunks = new Set(); // "dimId,cx,cz"
function chunkKey(dimId, x, z) {
    return \`\${dimId},\${Math.floor(x / 16)},\${Math.floor(z / 16)}\`;
}
`,
    `const unloadedChunks = new Set(); // "dimId,cx,cz"
function chunkKey(dimId, x, z) {
    return \`\${dimId},\${Math.floor(x / 16)},\${Math.floor(z / 16)}\`;
}

// Ticking areas, driven by Dimension.runCommand("tickingarea add|remove ..."): the only command
// the pack needs to see work (plots/forceload.js). A chunk inside an area counts as loaded,
// whatever markUnloaded() says, once \`tickingAreaDelay\` ticks have passed - the time a real
// server takes to bring the chunks in (setTickingAreaDelay(Infinity) = they never arrive).
// Bedrock allows 10 per world: adding an 11th fails the command, and so does removing a name
// that does not exist - runCommand throws a CommandError for both, as the typings document for
// "erroneous cases". Every other command is still the do-nothing stub. Areas are WORLD state, so
// reloadScripts() keeps them, like a real restart.
const TICKING_AREA_LIMIT = 10;
const tickingAreas = []; // { name, dimId, cx0, cx1, cz0, cz1, readyAt }
let tickingAreaDelay = 2;
function chunkUnloaded(dimId, x, z) {
    if (!unloadedChunks.has(chunkKey(dimId, x, z))) return false;
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    return !tickingAreas.some((a) => a.dimId === dimId && currentTick >= a.readyAt && cx >= a.cx0 && cx <= a.cx1 && cz >= a.cz0 && cz <= a.cz1);
}
function runDimensionCommand(dimId, cmd) {
    const t = String(cmd).trim().split(/\\s+/);
    if (t[0] !== "tickingarea") return { successCount: 0 };
    if (t[1] === "add" && t.length >= 9) {
        const n = t.slice(2, 8).map(Number);
        if (n.some((v) => !Number.isFinite(v))) throw new Error(\`[mock] CommandError: bad coordinates in "\${cmd}"\`);
        if (tickingAreas.length >= TICKING_AREA_LIMIT) throw new Error("[mock] CommandError: the maximum number of ticking areas has been reached");
        const [x0, , z0, x1, , z1] = n;
        tickingAreas.push({
            name: t[8],
            dimId,
            cx0: Math.floor(Math.min(x0, x1) / 16),
            cx1: Math.floor(Math.max(x0, x1) / 16),
            cz0: Math.floor(Math.min(z0, z1) / 16),
            cz1: Math.floor(Math.max(z0, z1) / 16),
            readyAt: currentTick + tickingAreaDelay,
        });
        return { successCount: 1 };
    }
    if (t[1] === "remove" && t[2]) {
        const before = tickingAreas.length;
        for (let i = tickingAreas.length - 1; i >= 0; i--) {
            if (tickingAreas[i].name === t[2] && tickingAreas[i].dimId === dimId) tickingAreas.splice(i, 1);
        }
        if (tickingAreas.length === before) throw new Error(\`[mock] CommandError: no ticking area named "\${t[2]}"\`);
        return { successCount: before - tickingAreas.length };
    }
    throw new Error(\`[mock] CommandError: unsupported tickingarea syntax "\${cmd}"\`);
}
`,
);
rep("if (unloadedChunks.has(chunkKey(id, loc.x, loc.z)))", "if (chunkUnloaded(id, loc.x, loc.z))", true);
rep("const unloaded = unloadedChunks.has(chunkKey(id, loc.x, loc.z));", "const unloaded = chunkUnloaded(id, loc.x, loc.z);");
rep("if (unloadedChunks.has(chunkKey(id, locationXZ.x, locationXZ.z)))", "if (chunkUnloaded(id, locationXZ.x, locationXZ.z))");
rep(
    `runCommand: guard("Dimension", "runCommand", () => ({ successCount: 0 })),
        containsBlock`,
    `runCommand: guard("Dimension", "runCommand", (cmd) => runDimensionCommand(id, cmd)),
        containsBlock`,
);
rep(
    `    markLoaded: (dimId, chunkX, chunkZ) => unloadedChunks.delete(\`\${dimId},\${chunkX},\${chunkZ}\`),
`,
    `    markLoaded: (dimId, chunkX, chunkZ) => unloadedChunks.delete(\`\${dimId},\${chunkX},\${chunkZ}\`),
    // Ticking areas made through Dimension.runCommand (see runDimensionCommand).
    tickingAreas: () => tickingAreas.map((a) => ({ ...a })),
    setTickingAreaDelay: (ticks) => (tickingAreaDelay = ticks),
`,
);
if (s.includes("unloadedChunks.has(chunkKey(id")) throw new Error("an unloaded-chunk check was missed");
writeFileSync(f, s);
console.log("mock updated");
