// Mutation check for the crate tests: apply one deliberate bug at a time, run the crate test
// files, and report whether the tests caught it. The original file is always restored.
// Run from ROOT:  node tools/crates_mutants.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const DIR = "BP/scripts/crates/";
const TESTS = ["scenario.crates_spin", "scenario.crates_codes", "scenario.crates"];
const MUTANTS = [
    ["codes.js", "if (code.once && used.includes(code.u))", "if (false)"],
    ["codes.js", 'if (status === "used up")', "if (false)"],
    ["codes.js", 'if (status === "expired")', "if (false)"],
    ["codes.js", "const left = strike(player, t);", "const left = 5;"],
    ["codes.js", "CODE_RE.test(typed) ? findCode(crateId, typed) : undefined", "Object.values(data().crates).flat().find((c) => c.code === typed)"],
    ["codes.js", "return String(text ?? \"\").trim().toUpperCase();", "return String(text ?? \"\").trim();"],
    ["redeem.js", "const problem = codeProblem(player, crate);", "const problem = undefined;"],
    ["buy.js", "if (crate.keyPrice !== seenPrice) return", "if (false) return"],
    ["buy.js", "if (!withMoneyReason(\"crate keys\", () => takeMoney(player, total))) {", "if ((withMoneyReason(\"crate keys\", () => takeMoney(player, total)), false)) {"],
    ["blocks.js", "ev.cancel = true; // the block's own use", "// the block's own use"],
    ["blocks.js", "if (previewing.has(player.id) || now - (lastHit.get(player.id) ?? -1000) < HIT_COOLDOWN) return;", ""],
    ["labels.js", "return extra?.size ? `${base}\\n${[...extra.values()].join(\"\\n\")}` : base;", "return base;"],
    ["labels.js", "const line = { id: ++lineSeq, key", "const line = { id: 1, key"],
    ["spin.js", "setSpinLine(line, landLine(name, reward));", "setSpinLine(line, landLine(name, next()));"],
    ["spin.js", "system.runTimeout(() => removeSpinLine(line), HOLD_TICKS);\n    };", "};"],
    ["open.js", "if (crate.comingSoon) return `The ${plainName(crate)} crate is coming soon", "if (false) return `"],
    ["open.js", "if (!acceptsKeys(crate)) return", "if (false) return"],
];

function runTests() {
    const res = spawnSync(process.execPath, ["harness/runall.mjs", ...TESTS], { encoding: "utf8" });
    return res.status === 0;
}

let survived = 0;
for (const [file, from, to] of MUTANTS) {
    const path = DIR + file;
    const original = readFileSync(path, "utf8");
    if (!original.includes(from)) {
        console.log(`?? pattern not found in ${file}: ${from.slice(0, 60)}`);
        survived++;
        continue;
    }
    try {
        writeFileSync(path, original.replace(from, to));
        const passed = runTests();
        console.log(`${passed ? "SURVIVED" : "caught  "}  ${file}: ${from.slice(0, 70)}`);
        if (passed) survived++;
    } finally {
        writeFileSync(path, original);
    }
}
console.log(survived ? `${survived} mutant(s) not caught` : "every mutant was caught");
