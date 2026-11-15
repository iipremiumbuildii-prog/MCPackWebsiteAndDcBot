// Review slice 4: enlarge arbitrary PNG/TGA files side by side (read-only helper).
// node tools/review/peek_4.mjs out.png scale file1 file2 ...  (paths relative to the scratchpad dir)
import { readFileSync, writeFileSync } from "node:fs";
import { decodeImage, encodePNG, blit, filled } from "../img.mjs";

const scratch = new URL("../../../", import.meta.url);
const [outName, scaleArg, ...files] = process.argv.slice(2);
const S = Number(scaleArg);
const imgs = files.map((f) => decodeImage(readFileSync(new URL(f, scratch)), f));
const W = imgs.reduce((a, i) => a + i.w * S + 8, 8), H = Math.max(...imgs.map((i) => i.h * S)) + 16;
const out = filled(W, H, [200, 0, 200, 255]);
let x = 8;
for (const i of imgs) {
    blit(out, i, x, 8, S);
    x += i.w * S + 8;
}
writeFileSync(new URL(`skygen/tools/review/${outName}`, scratch), encodePNG(out));
console.log(imgs.map((i, k) => `${files[k]} ${i.w}x${i.h}`).join("\n"));
