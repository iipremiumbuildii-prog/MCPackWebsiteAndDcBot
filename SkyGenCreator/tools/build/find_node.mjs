// Print the source around every AST node of a given type: node tools/build/find_node.mjs <file.js> <NodeType>
import { readFileSync } from "node:fs";
import { parse } from "acorn";
import { full } from "acorn-walk";

const [file, type] = process.argv.slice(2);
const src = readFileSync(file, "utf8");
const ast = parse(src, { ecmaVersion: "latest", sourceType: "module" });
full(ast, (n) => {
    if (n.type === type) console.log(`${n.start}: ...${src.slice(Math.max(0, n.start - 120), n.end + 40)}...`);
});
