// Shared definition of the SkyGen dark UI theme (used by make_dark_ui.mjs, verify_ui.mjs, preview).
// Every texture listed here is regenerated FROM THE VANILLA PNG of the same name, keeping its exact
// size and alpha, and the vanilla nine-slice sidecar (.json) is copied next to it unchanged.
//
// Modes
//   surface  classic light-grey GUI palette -> dark grey (panels, slots, tabs, pocket buttons);
//            coloured pixels (green hover tabs, red error slot) are left exactly as vanilla
//   ghost    dark "empty slot" silhouettes -> lighter than the (now dark) slot they sit on
//   glyph    dark glyph on a transparent background (close X, ?, chevron) -> light glyph
//   glyphbox hover/pressed boxes of those glyph buttons: background -> dark, glyph -> light
//   button   hand-made 4x4 light-button family (the buttons of every server form)
//   solid    every opaque pixel -> one colour

// Cool, very slightly blue-tinted greys (reads as "dark mode", keeps colour codes neutral).
export function tint(g) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return [c(g * 0.97), c(g), c(g * 1.07)];
}

// Grey remap for the classic palette: 0 outline, 55/85 shadows, 139 slot fill, 198 panel fill, 255 highlight.
const SURFACE_KNOTS = [[0, 0], [55, 18], [85, 26], [139, 40], [198, 60], [255, 96]];
export function surfaceMap(L) {
  for (let i = 1; i < SURFACE_KNOTS.length; i++) {
    const [x0, y0] = SURFACE_KNOTS[i - 1], [x1, y1] = SURFACE_KNOTS[i];
    if (L <= x1) return y0 + ((L - x0) * (y1 - y0)) / (x1 - x0);
  }
  return 96;
}
// Silhouettes: vanilla draws them darker than the 139 slot; dark mode draws them lighter than the 40 slot.
export function ghostMap(L) {
  return Math.max(0, Math.min(255, 40 + (139 - L) * 0.7));
}

export const PANEL_FILL = 60;   // surfaceMap(198)
export const SLOT_FILL = 40;    // surfaceMap(139)
export const BTN = { fill: 52, hover: 80, pressed: 36, checked: 38, locked: 40 };
export const GLYPH_LIGHT = 232;

const TABS = [
  'TabLeftBack', 'TabLeftBackBottomMost', 'TabLeftBackBottomMostHover', 'TabLeftBackHover', 'TabLeftBackTopMost', 'TabLeftBackTopMostHover',
  'TabLeftFront', 'TabLeftFrontBottomMost', 'TabLeftFrontBottomMostHover', 'TabLeftFrontHover', 'TabLeftFrontTopMost', 'TabLeftFrontTopMostHover',
  'TabRightBack', 'TabRightBackBottomMost', 'TabRightBackBottomMostHover', 'TabRightBackHover', 'TabRightBackTopMost', 'TabRightBackTopMostHover',
  'TabRightFront', 'TabRightFrontBottomMost', 'TabRightFrontBottomMostHover', 'TabRightFrontHover', 'TabRightFrontTopMost', 'TabRightFrontTopMostHover',
  'TabTopBack', 'TabTopBackHover', 'TabTopBackLeftMost', 'TabTopBackLeftMostHover', 'TabTopBackRightMost', 'TabTopBackRightMostHover',
  'TabTopFront', 'TabTopFrontHover', 'TabTopFrontLeftMost', 'TabTopFrontLeftMostHover', 'TabTopFrontRightMost', 'TabTopFrontRightMostHover',
];

export const TEXTURES = {
  // --- form / dialog frames (server forms use dialog_background_hollow_3) ---
  dialog_background_hollow_1: 'surface', dialog_background_hollow_2: 'surface', dialog_background_hollow_3: 'surface',
  dialog_background_hollow_4: 'surface', dialog_background_hollow_4_thin: 'surface', dialog_background_hollow_5: 'surface',
  dialog_background_hollow_6: 'surface', dialog_background_hollow_7: 'surface', dialog_background_hollow_8: 'surface',
  dialog_background_opaque: 'surface', dialog_background_opaque_overlap_bottom: 'surface', thin_dialog: 'surface',
  dialog_divider: 'surface',
  // --- the light button family (every form button, dropdown, light toggle) ---
  button_borderless_light: 'button', button_borderless_lighthover: 'button',
  button_borderless_lightpressed: 'button', button_borderless_lightpressednohover: 'button',
  disabledButtonNoBorder: 'solid', disabledButton: 'surface',
  dropdown_background: 'surface', dropdown_chevron: 'glyph',
  list_item_divider_line_light: 'solid',
  ScrollGutterWithBG: 'surface',
  // header bar of the chat screen / how-to-play / permissions (its title uses $title_text_color)
  StoreTopBar: 'surface', StoreTopBarFiller: 'surface',
  // --- close / help / back / minimise glyph buttons that sit on the (now dark) frames ---
  close_button_default: 'glyph', close_button_default_compact: 'glyph', how_to_play_button_default: 'glyph',
  legacy_pocket_close_button_default: 'glyph', back_button_default: 'glyph', minimize: 'glyph',
  close_button_hover: 'glyphbox', close_button_hover_compact: 'glyphbox', how_to_play_button_hover: 'glyphbox',
  back_button_hover: 'glyphbox', minimizeHover: 'glyphbox',
  close_button_pressed: 'glyphbox', close_button_pressed_compact: 'glyphbox', how_to_play_button_pressed: 'glyphbox',
  back_button_pressed: 'glyphbox', minimizePress: 'glyphbox', legacy_pocket_close_button_pressed: 'glyphbox',
  // --- container panels (classic + pocket) ---
  background_panel: 'surface', background_image: 'surface', header_bar: 'surface', header_bar_2: 'surface',
  mob_effect_background: 'surface', pocket_tab_left_side: 'surface', pocket_tab_right_side: 'surface',
  // --- slots ---
  cell_image: 'surface', cell_image_normal: 'surface', cell_image_invert: 'surface', cell_image_darkgrey: 'surface',
  cell_image_red: 'surface', cell_image_lock: 'surface', item_cell: 'surface', recipe_book_item_bg: 'surface',
  player_preview_border: 'surface', slot_disabled: 'surface', slot_disabled_pocket: 'surface',
  slot_enabled: 'surface', slot_enabled_pocket: 'surface',
  // --- other light container buttons / bars ---
  pocket_button_default: 'surface', pocket_button_hover: 'surface', pocket_button_pressed: 'surface',
  beacon_default_button_pocket: 'surface', beacon_selected_button_pocket: 'surface',
  beacon_button_default: 'surface', beacon_button_pressed: 'surface',
  recipe_book_button_borderless_light: 'surface', recipe_book_button_borderless_lightpressednohover: 'surface',
  recipe_book_light_button: 'surface', recipe_book_light_button_pressed: 'surface', recipe_book_group_bg: 'surface',
  recipe_book_pane_bg: 'surface',
  brewing_fuel_bar_empty: 'surface',
  // --- empty-slot silhouettes ---
  empty_armor_slot_boots: 'ghost', empty_armor_slot_chestplate: 'ghost', empty_armor_slot_helmet: 'ghost',
  empty_armor_slot_leggings: 'ghost', empty_armor_slot_shield: 'ghost', empty_horse_slot_armor: 'ghost',
  empty_horse_slot_saddle: 'ghost', empty_llama_slot_carpet: 'ghost', empty_nautilus_slot_armor: 'ghost',
  bottle_empty: 'ghost', brewing_fuel_empty: 'ghost', loom_banner_empty: 'ghost', loom_dye_empty: 'ghost',
  loom_pattern_item_empty: 'ghost', armors_slot_overlay: 'ghost', armors_and_tools_slot_overlay: 'ghost',
  smithing_material_slot_overlay: 'ghost', templates_slot_overlay: 'ghost', lapis_image: 'ghost', ingot_image: 'ghost',
};
for (const t of TABS) TEXTURES[t] = 'surface';

// glyphbox background targets
export const GLYPHBOX_BG = (name) => (/pressed|press/i.test(name) ? BTN.pressed : BTN.hover);

// solid colours
export const SOLID = {
  disabledButtonNoBorder: tint(BTN.locked),
  list_item_divider_line_light: tint(96),
};

// Hand-made 4x4 light-button family, same layouts as vanilla (nineslice 1, base 4x4).
// Letters index the palette of each texture; layout copied from the vanilla PNGs.
export const BUTTONS = {
  // vanilla: highlight top-left, fill, shadow bottom-right
  button_borderless_light: {
    layout: ['ABBC', 'BDDE', 'BDDE', 'CEEF'],
    pal: { A: 98, B: 86, C: 56, D: BTN.fill, E: 34, F: 30 },
  },
  // vanilla hover was bright green; dark mode uses a lighter neutral grey (the white hover border stays)
  button_borderless_lighthover: {
    layout: ['AAAB', 'ABBC', 'ABBC', 'BCCC'],
    pal: { A: 118, B: BTN.hover, C: 50 },
  },
  // pressed: inset (dark top-left, light bottom-right)
  button_borderless_lightpressed: {
    layout: ['AAAB', 'ABBC', 'ABBC', 'BCCC'],
    pal: { A: 20, B: BTN.pressed, C: 66 },
  },
  // checked toggle / open dropdown: inset, darker than the default button
  button_borderless_lightpressednohover: {
    layout: ['ABBC', 'BDDE', 'BDDE', 'CEEF'],
    pal: { A: 18, B: 22, C: 40, D: BTN.checked, E: 62, F: 66 },
  },
};

// Text colour variables changed in ui/_global_variables.json (full faithful copy of vanilla + these).
export const GLOBAL_VARS = {
  $light_button_default_text_color: [0.94, 0.94, 0.94],
  $light_button_locked_text_color: [0.56, 0.56, 0.56],
  $light_toggle_default_text_color: [0.94, 0.94, 0.94],
  $light_toggle_checked_default_text_color: [1, 1, 1],
  $title_text_color: [0.96, 0.96, 0.96],
  $pocket_title_text_color: [0.96, 0.96, 0.96],
  $light_glyph_default_color: [0.86, 0.86, 0.86],
  $light_glyph_toggle_default_color: [0.9, 0.9, 0.9],
  $light_glyph_toggle_checked_default_color: [1, 1, 1],
  $tab_checked_text_color: [1, 1, 1],
  $tab_checked_locked_text_color: [0.6, 0.6, 0.6],
  $tab_checked_locked_hover_text_color: [0.6, 0.6, 0.6],
  $tab_unchecked_glyph_color: [0.9, 0.9, 0.9],
  $tab_unchecked_hover_glyph_color: [0.9, 0.9, 0.9],
  $tab_unchecked_locked_glyph_color: [0.6, 0.6, 0.6],
  $tab_unchecked_locked_hover_glyph_color: [0.6, 0.6, 0.6],
  $tab_checked_glyph_color: [0.9, 0.9, 0.9],
  $tab_checked_hover_glyph_color: [0.9, 0.9, 0.9],
  $tab_checked_locked_glyph_color: [0.6, 0.6, 0.6],
  $tab_checked_locked_hover_glyph_color: [0.6, 0.6, 0.6],
  $smithing_table_cost_fail_text_color: [1, 0.35, 0.35],
};
