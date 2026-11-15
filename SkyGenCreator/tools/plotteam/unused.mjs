// Lists named imports that are never used again in their file (a quick lint for the plots work).
import { readFileSync } from "node:fs";

for (const f of process.argv.slice(2)) {
    const src = readFileSync(f, "utf8");
    const re = /import\s*\{([^}]*)\}\s*from/g;
    let m;
    while ((m = re.exec(src))) {
        for (const raw of m[1].split(",")) {
            const name = raw.trim().split(/\s+as\s+/).pop();
            if (!name) continue;
            const count = src.split(new RegExp(`\\b${name}\\b`)).length - 1;
            if (count < 2) console.log(`${f}: unused import ${name}`);
        }
    }
}
