// JavaScript side of the dist build: module scanning (imports, exports, string references) with
// acorn, and the terser configuration.
import { parse } from "acorn";
import { full } from "acorn-walk";
import { minify } from "terser";

// ES2022 is what the game's QuickJS is fed today (class fields, ??=, optional chaining...). Parsing
// with a FIXED version (not "latest") means newer-than-2022 syntax in a dist file fails verify.
export const PARSE_OPTS = { ecmaVersion: 2022, sourceType: "module", allowHashBang: false };

const REL_JS = /^\.\.?\/.*\.js$/;

// -> { imports: [spec], softRefs: [spec], computedImports: n, exports: [name], strings: [text] }
//   imports    - static import/export-from sources and literal dynamic import("...") specifiers
//   softRefs   - any other string literal that looks like a relative .js path (e.g. wizard.js passes
//                "./world/warps.js" into a helper that calls import(path)) - treated as an edge too
//   strings    - every string literal and template-literal chunk, for texture-path scanning
export function scanModule(src) {
    const ast = parse(src, PARSE_OPTS);
    const imports = new Set();
    const softRefs = new Set();
    const exports = new Set();
    const strings = [];
    let computedImports = 0;
    const exportedName = (n) => (n.type === "Literal" ? String(n.value) : n.name);
    full(ast, (node) => {
        switch (node.type) {
            case "ImportDeclaration":
            case "ExportAllDeclaration":
                imports.add(node.source.value);
                if (node.type === "ExportAllDeclaration") exports.add(node.exported ? exportedName(node.exported) : "*");
                break;
            case "ExportNamedDeclaration":
                if (node.source) imports.add(node.source.value);
                for (const s of node.specifiers) exports.add(exportedName(s.exported));
                if (node.declaration) {
                    const d = node.declaration;
                    if (d.id) exports.add(d.id.name);
                    for (const decl of d.declarations ?? []) collectPatternNames(decl.id, exports);
                }
                break;
            case "ExportDefaultDeclaration":
                exports.add("default");
                break;
            case "ImportExpression":
                if (node.source.type === "Literal" && typeof node.source.value === "string") imports.add(node.source.value);
                else if (node.source.type === "TemplateLiteral" && node.source.expressions.length === 0) imports.add(node.source.quasis[0].value.cooked);
                else computedImports++;
                break;
            case "Literal":
                if (typeof node.value === "string") {
                    strings.push(node.value);
                    if (REL_JS.test(node.value)) softRefs.add(node.value);
                }
                break;
            case "TemplateElement":
                if (node.value.cooked != null) strings.push(node.value.cooked);
                break;
        }
    });
    for (const i of imports) softRefs.delete(i);
    return { imports: [...imports], softRefs: [...softRefs], computedImports, exports: [...exports].sort(), strings };
}

// The syntax a module uses, as a set of feature keys ("CatchClause:no-param", "Logical:??",
// "Assign:??=", "Chain", "Property:shorthand", ...). The source pack already runs in game, so any
// feature the minified output uses that the source never did is a QuickJS risk - verify fails on it.
export function syntaxFeatures(src) {
    const out = new Set();
    full(parse(src, PARSE_OPTS), (n) => {
        let k = n.type;
        if (n.operator && /Expression$/.test(n.type)) k += `:${n.operator}`;
        if (n.type === "CatchClause" && !n.param) k += ":no-param";
        if (n.type === "Property") k += `:${n.kind}${n.shorthand ? ":shorthand" : ""}${n.method ? ":method" : ""}${n.computed ? ":computed" : ""}`;
        if (n.type === "MethodDefinition" || n.type === "PropertyDefinition") k += `${n.static ? ":static" : ""}${n.computed ? ":computed" : ""}`;
        // A declaration and an expression go through the same function parser, so async/generator
        // are tracked for "Function" as a family (terser turns a once-used `async function f` into
        // an inline `async function(){}(...)`); arrows are their own parse path.
        if (n.type === "FunctionDeclaration" || n.type === "FunctionExpression") {
            if (n.async || n.generator) out.add(`Function${n.async ? ":async" : ""}${n.generator ? ":generator" : ""}`);
        } else if (n.type === "ArrowFunctionExpression" && n.async) k += ":async";
        if (n.type === "Literal" && n.regex) k += `:regex/${n.regex.flags}`;
        if (n.type === "Literal" && typeof n.bigint === "string") k += ":bigint";
        if (n.type === "ForOfStatement" && n.await) k += ":await";
        if ((n.type === "MemberExpression" || n.type === "CallExpression") && n.optional) k += ":optional";
        out.add(k);
    });
    return out;
}

function collectPatternNames(p, out) {
    if (!p) return;
    if (p.type === "Identifier") out.add(p.name);
    else if (p.type === "ObjectPattern") for (const prop of p.properties) collectPatternNames(prop.value ?? prop.argument, out);
    else if (p.type === "ArrayPattern") for (const el of p.elements) collectPatternNames(el, out);
    else if (p.type === "RestElement") collectPatternNames(p.argument, out);
    else if (p.type === "AssignmentPattern") collectPatternNames(p.left, out);
}

// Terser, configured for "smaller but provably the same program":
//  - module:true - strict ESM; exported names are never renamed (a local may be, then re-exported
//    under its original name), imports are untouched.
//  - Only terser's SAFE compress set: every unsafe* option stays off (no unsafe math, no == vs ===
//    rewrites that change semantics, no arrow conversion of plain functions), keep_fargs keeps
//    Function#length, pure_getters:false because Minecraft API getters (entity.location, ...) can
//    throw on an invalid entity or in read-only mode - a bare property read is never dropped as
//    "side-effect free". Terser has no switch for its /*@__PURE__*/-style comment annotations, so
//    the build warns if one ever appears in the source (none today) - see ANNOTATION below.
//  - Names: nothing in BP/scripts reads fn.name / constructor.name / Function#toString (checked:
//    see install_patch.md), so locals and non-exported top-level names are mangled.
//  - format.semicolons:false puts a newline wherever a statement semicolon would go (same byte
//    count) - the game's content log reports script errors by LINE, so a one-line file would make
//    every stack trace point at line 1. Paired with the source maps in dist_meta/maps.
export const TERSER_OPTS = {
    module: true,
    ecma: 2020,
    compress: {
        ecma: 2020,
        module: true,
        toplevel: true,
        passes: 2,
        pure_getters: false,
        keep_fargs: true,
        unsafe: false,
        unsafe_arrows: false,
        unsafe_comps: false,
        unsafe_Function: false,
        unsafe_math: false,
        unsafe_methods: false,
        unsafe_proto: false,
        unsafe_regexp: false,
        unsafe_symbols: false,
        unsafe_undefined: false,
        drop_console: false,
    },
    mangle: { module: true, toplevel: true, keep_classnames: false, keep_fnames: false, properties: false },
    format: { comments: false, ecma: 2020, ascii_only: false, semicolons: false },
};

// Fallback (build_dist --js-strip): comments and whitespace only - no compress, no renaming. About
// 8% bigger zipped than the full setting; for when an in-game problem is suspected of coming from
// the optimiser.
export const TERSER_STRIP_OPTS = {
    module: true,
    ecma: 2020,
    compress: false,
    mangle: false,
    format: { comments: false, ecma: 2020, ascii_only: false, semicolons: false },
};

// Comment annotations terser would act on (dropping a "pure" call, forcing inlining...).
export const ANNOTATION = /[@#]__(PURE|INLINE|NOINLINE|KEY|MANGLE_PROP)__/;

// Raw control bytes other than tab/LF/CR. Terser (ascii_only:false) re-encodes a source escape such
// as "\u0001" as the RAW byte 0x01 - same string value, but raw control bytes in a shipped script
// are exactly what tools/fix_control_chars.mjs removed from the pack. ascii_only:true would fix it
// too but would also turn every UTF-8 "§" into a 4-byte "\xa7", so escape just these instead.
export const CONTROL = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const CONTROL_G = new RegExp(CONTROL.source, "g");

function escapeControls(raw) {
    let out = "";
    let slashes = 0;
    for (const ch of raw) {
        if (CONTROL.test(ch)) {
            const hex = ch.charCodeAt(0).toString(16).padStart(2, "0");
            // After an odd run of backslashes the byte was an identity escape ("\<0x01>"): finish it
            // as \x01. Otherwise add the whole escape.
            out += slashes % 2 ? `x${hex}` : `\\x${hex}`;
            slashes = 0;
            continue;
        }
        slashes = ch === "\\" ? slashes + 1 : 0;
        out += ch;
    }
    return out;
}

// Rewrites raw control bytes inside string literals, untagged template chunks and regex literals as
// \xNN escapes (identical values). A tagged template exposes its raw text, so one of those is left
// alone and reported instead. -> { code, fixed, left }
export function escapeControlBytes(code) {
    if (!CONTROL.test(code)) return { code, fixed: 0, left: 0 };
    const ast = parse(code, PARSE_OPTS);
    const tagged = new Set();
    const edits = [];
    let left = 0;
    full(ast, (node) => {
        if (node.type === "TaggedTemplateExpression") tagged.add(node.quasi);
    });
    full(ast, (node) => {
        if (node.type === "Literal" || node.type === "TemplateElement") {
            const raw = code.slice(node.start, node.end);
            if (CONTROL.test(raw)) edits.push({ start: node.start, end: node.end, text: escapeControls(raw) });
        } else if (node.type === "TemplateLiteral" && tagged.has(node)) {
            for (const q of node.quasis) if (CONTROL.test(code.slice(q.start, q.end))) left++;
        }
    });
    const skip = new Set();
    for (const t of tagged) for (const q of t.quasis) skip.add(q.start);
    let outCode = code;
    let fixed = 0;
    for (const e of edits.sort((a, b) => b.start - a.start)) {
        if (skip.has(e.start)) continue;
        outCode = outCode.slice(0, e.start) + e.text + outCode.slice(e.end);
        fixed++;
    }
    parse(outCode, PARSE_OPTS); // still a valid module
    const stray = (outCode.match(CONTROL_G) ?? []).length;
    return { code: outCode, fixed, left: Math.max(left, stray) };
}

// -> { code, map, controlFixed, controlLeft }
export async function minifyModule(rel, src, withMap = true, stripOnly = false) {
    // Maps embed the source text (they never ship, so size does not matter) - self-contained for
    // tools/build/unmap.mjs whatever happens to BP/ afterwards.
    const opts = stripOnly ? TERSER_STRIP_OPTS : TERSER_OPTS;
    const r = await minify({ [rel]: src }, withMap ? { ...opts, sourceMap: { includeSources: true } } : opts);
    const c = escapeControlBytes(r.code);
    return { code: c.code, map: r.map, controlFixed: c.fixed, controlLeft: c.left };
}
