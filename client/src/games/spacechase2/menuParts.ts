/** The menus' plain data and helpers, free of the browser and the synced state so tests can load them. */

/** Pictures the first screens need. The bar follows these for real. */
export const TITLE_ART = [
  "ui/logo.webp",
  "screens/loading{}.webp",
  "screens/press_start{}.webp",
  "screens/main_menu{}.webp",
  "screens/settings{}.webp",
  "screens/hangar{}.webp",
  "ui/btn_press_start.png",
  "ui/btn_play.png",
  "ui/btn_settings.png",
  "ui/btn_how_to_play.png",
  "ui/btn_quit.png",
  "ui/btn_launch.png",
  "ui/ui_panel.png",
  "ships/big/ship_star_lance_cobalt_dart.webp",
  "ui/ui_plate.png",
  "ui/ui_button_blank.png",
  "board/bg_space_far_portrait.webp",
  "board/bg_nebula_mid.webp",
  "cards/card_back.webp",
  "cards/card_frame.webp",
] as const;

/** The choice `by` steps away, around the end of the list. */
export function around<T>(list: readonly T[], from: T, by: number): T {
  const i = Math.max(0, list.indexOf(from));
  return list[(((i + by) % list.length) + list.length) % list.length]!;
}
