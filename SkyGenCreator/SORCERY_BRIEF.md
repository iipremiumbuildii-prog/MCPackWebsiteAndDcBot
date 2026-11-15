# Sorcery weapon set - shared brief for the 5 model agents

The owner wants a 5-piece "sorcery" weapon set (staff, scythe, bow, blade, axe) as 3D held models in the SkyGen
Bedrock pack (game 1.26.51), each later given a unique power. The owner pointed at a Sketchfab set by
EliteCreatures, but it is view-only and someone else's work: DO NOT try to copy or imitate that set. Design an
ORIGINAL weapon of your type, in the same general style: low-poly, cube-based (Blockbench-like), pixel-art
texture, a clear silhouette, glowing "sorcery" accents (rune gems, crystals, emissive-looking bright pixels).

Each weapon belongs to a SkyGen class. Read its lore first (BP/scripts/classes/data_free.js and data_paid.js;
names, colours, themes) and make the weapon look like it belongs to that class. Give it an original name.

ROOT (the pack): C:\Users\Jordan\AppData\Local\Temp\claude\C--Users-Jordan-AppData-Roaming-Minecraft-Bedrock-Users-Shared-games-com-mojang\ef4fe26d-9b3e-4894-93d5-a952e35e34b6\scratchpad\skygen\

## What each agent makes (ONLY these new files, for its own weapon `<w>` = staff | scythe | bow | blade | axe)
- `RP/models/entity/sorc/sorc_<w>.geo.json` - Bedrock geometry (format 1.12.0+), cubes only (no poly_mesh),
  identifier `geometry.sg_sorc_<w>`, sensible texture_width/height (32x32 or 64x64), a bone layout that the hold
  animations can pivot. Keep it under ~60 cubes.
- `RP/textures/sorc/sorc_<w>.png` - the model's texture (pixel art), drawn by a small generator script you write in
  `tools/sorcery/draw_<w>.mjs` using `tools/img.mjs` (encodePNG and friends; read it). Palette-based, shaded, with
  highlights/outlines - make it look good, not flat.
- `RP/textures/items/sorc/sorc_<w>.png` - a 16x16 (or 32x32) inventory icon of the same weapon, pixel art, drawn by
  the same script.
- `RP/attachables/sorc_<w>.json` - attachable for `sg:sorc_<w>` (render controller controller.render.item_default,
  materials entity_alphatest / entity_alphatest_glint, the texture + glint, the geometry), with first- and
  third-person hold animations in `RP/animations/sorc/sorc_<w>.animation.json`. Working references for the exact
  shapes: the Crusader set (scratchpad\crusader\rp\Crusader Set RP\attachables + animations) and SkyGen's existing
  RP/attachables. Make the weapon sit properly in the hand in both views (scale/rotation/offset), like those do.
- `BP/items/sorc_<w>.json` - the item `sg:sorc_<w>` in the format the pack's items use (look at BP/items/*.json;
  format 1.21.60): max stack 1, menu category "equipment", icon key `sg_sorc_<w>` (the item_texture entry is added
  later by the integrator - just reference the key), durability ~1000, enchantable (right slot), modest damage:
  blade 7, scythe 7, axe 8, staff 5 (melee), bow = a real bow (minecraft:shooter with arrows as ammunition,
  minecraft:use_modifiers / charge like the pack's or vanilla-style custom bows; check what 1.21.60 needs), no
  recipe. `"minecraft:can_destroy_in_creative": false`.
- `tools/sorcery/sorc_<w>.meta.json` - `{ "id": "sg:sorc_<w>", "name": "<display name>", "iconKey": "sg_sorc_<w>",
  "iconPath": "textures/items/sorc/sorc_<w>", "lore": ["one line", "one line"], "class": "<class id>",
  "look": "one sentence describing the design" }`. The integrator merges item_texture.json and en_US.lang from these.

## Rules
- Do NOT edit any existing/shared file (RP/textures/item_texture.json, RP/texts/en_US.lang, BP/scripts/**, other
  agents' files). Four other agents are working in the pack right now.
- Quality check: write `tools/sorcery/render_<w>.mjs` that renders the geo+texture to a PNG preview (a simple
  orthographic side view and a 3/4 view by drawing each cube face with its UV'd texture is enough) into
  `tools/sorcery/preview_<w>.png`, LOOK at it (Read the PNG) and at the icon, and fix anything ugly or broken
  (missing faces, UV off the texture, wrong proportions). Iterate at least once.
- Validate: the geo JSON parses, every cube UV fits inside the texture, the attachable references existing
  geometry/texture/animation names, the item JSON parses. Run `node harness/guard.mjs` (0 problems).
- Never put JavaScript inline on a command line (no node -e) and never use ">" in shell commands. Do not run install.mjs.
- Aim for ~20 minutes. REPORT in 5 lines: the weapon's name, the look in one sentence, the files, the check results.
