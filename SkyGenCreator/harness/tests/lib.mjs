// Tiny in-process test runner shared by harness/tests/*.test.mjs. Each test file runs in its own
// Node process (see runall.mjs), so this only ever needs to sequence tests within one file.
const tests = [];

export function test(name, fn) {
    tests.push({ name, fn });
}

// Form text rules (see formtext_lib.mjs): whatever the server-ui mock saw reach a form during a
// test - a colour that cannot be read on a dark form, a button line over the 24-character budget -
// fails that test. Problems in areas listed in ELSEWHERE are printed as notes instead, one example
// per place in the code.
async function formTextProblems(notes) {
    let ui;
    try {
        ui = await import("@minecraft/server-ui");
    } catch {
        return []; // not running under harness/register.mjs
    }
    const list = ui.__uiHarness?.takeFormTextViolations?.() ?? [];
    if (!list.length) return [];
    const ft = await import("./formtext_lib.mjs");
    const problems = new Set();
    for (const v of list) {
        v.caller = ft.callerOf(v.stack);
        const line = ft.describe(v);
        const place = `${v.kind} ${v.caller?.rel}:${v.caller?.line} ${ft.filesContaining(v.text).join(",")}`;
        if (!ft.ownedElsewhere(v)) problems.add(line);
        else if (!notes.has(place)) {
            notes.add(place);
            console.log(`# form text (left to that area's owner): ${line}`);
        }
    }
    return [...problems];
}

function report(name, text) {
    console.log(`not ok - ${name}`);
    console.log(
        text
            .split("\n")
            .map((l) => `    ${l}`)
            .join("\n"),
    );
}

export async function run() {
    let failed = 0;
    let total = tests.length;
    const notes = new Set();
    for (const { name, fn } of tests) {
        let error = null;
        try {
            await fn();
        } catch (e) {
            error = (e && e.stack) || String(e);
        }
        const problems = await formTextProblems(notes);
        if (problems.length) {
            const listing = `form text rules broken (harness/tests/formtext_lib.mjs):\n${problems.join("\n")}`;
            error = error ? `${error}\n${listing}` : listing;
        }
        if (!error) {
            console.log(`ok - ${name}`);
            continue;
        }
        failed++;
        report(name, error);
    }
    const late = await formTextProblems(notes); // a menu flow still running after the last test
    if (late.length) {
        total++;
        failed++;
        report("form text rules, after the last test", late.join("\n"));
    }
    console.log(`\n${total - failed}/${total} passed`);
    process.exitCode = failed ? 1 : 0;
}

export function assertThrows(fn, messagePart, label = "expected a throw") {
    try {
        fn();
    } catch (e) {
        if (messagePart && !String(e.message).includes(messagePart)) {
            throw new Error(`${label}: threw, but message did not contain "${messagePart}" - got: ${e.message}`);
        }
        return e;
    }
    throw new Error(label);
}

export async function assertRejects(promise, messagePart, label = "expected a rejection") {
    try {
        await promise;
    } catch (e) {
        if (messagePart && !String(e.message).includes(messagePart)) {
            throw new Error(`${label}: rejected, but message did not contain "${messagePart}" - got: ${e.message}`);
        }
        return e;
    }
    throw new Error(label);
}
