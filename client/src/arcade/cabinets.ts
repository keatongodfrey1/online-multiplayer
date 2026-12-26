/**
 * The machines in the arcade: which games stand on the floor, in what order,
 * and where each one's screen is in its painting. No DOM in here.
 */

export interface Cabinet {
  gameType: string;
  /** The name on the machine. */
  name: string;
  /** How many can play, as "2-6". */
  players: string;
  /** Painted cabinet in /arcade/, with a see-through screen. Without one it borrows the stand-in. */
  art?: string;
  /** The picture on its screen, in /arcade/. */
  attract?: string;
  /** Real footage to play over that picture: the same name as .webm and .mp4. */
  clip?: true;
}

/** Every machine is this size without its trimmings, with the screen in the same place. */
export const BODY = { w: 652, h: 1229 };
/** The whole painting: pipes, lanterns and flags stick out past the machine. */
export const PAINTING = { x: -50, y: -19, w: 752, h: 1248 };
export const SCREEN = { x: 126, y: 402, w: 400, h: 297 };
/** The lit name board on the stand-in, covered with the game's own name. */
export const MARQUEE = { x: 76, y: 80, w: 505, h: 240 };

export const CABINETS: Cabinet[] = [
  { gameType: "spacechase2", name: "Space Chase", players: "2-6", art: "cabinet_space_chase", attract: "attract_space_chase", clip: true },
  { gameType: "waterfight", name: "Water Fight", players: "2-5", art: "cabinet_water_fight", attract: "attract_water_fight" },
  { gameType: "mahjongg", name: "Mah Jongg", players: "1-4", art: "cabinet_mahjongg", attract: "attract_mahjongg" },
  { gameType: "perfectpalace", name: "The Perfect Palace", players: "2-6", art: "cabinet_perfect_palace", attract: "attract_perfect_palace" },
  { gameType: "paperio", name: "Paper.io", players: "2-8", art: "cabinet_paper_io", attract: "attract_paper_io" },
  { gameType: "catan", name: "Catan", players: "2-4", art: "cabinet_catan", attract: "attract_catan" },
  { gameType: "splendor", name: "Splendor", players: "2-4", art: "cabinet_splendor", attract: "attract_splendor" },
  { gameType: "tictactoe", name: "Tic-Tac-Toe", players: "1-2", art: "cabinet_tic_tac_toe", attract: "attract_tic_tac_toe" },
];

/** Still in the code, still joinable by code, but without a machine of its own. */
const OFF_THE_FLOOR = ["spacechase", "arena"];

/** The machines to show. A game nobody made a cabinet for still gets the stand-in, so it can't go missing. */
export function machines(registered: { gameType: string; displayName: string }[]): Cabinet[] {
  const known = CABINETS.filter((c) => registered.some((g) => g.gameType === c.gameType));
  const extra = registered
    .filter((g) => !OFF_THE_FLOOR.includes(g.gameType) && !known.some((c) => c.gameType === g.gameType))
    .map((g) => ({ gameType: g.gameType, name: g.displayName, players: "" }));
  return [...known, ...extra];
}

/** How far machine `i` is from the middle of the row when the row is turned to `pos`; the row is a loop. */
export function offset(i: number, pos: number, count: number): number {
  const d = (((i - pos) % count) + count) % count;
  return d > count / 2 ? d - count : d;
}

/** Where a machine stands, `d` places from the middle: sideways and up in cabinet widths, size, and light. */
export function place(d: number, spread: number): { x: number; y: number; scale: number; light: number } {
  const near = Math.min(Math.abs(d), 1);
  const far = Math.max(Math.abs(d) - 1, 0);
  return {
    x: Math.sign(d) * (near * spread + far * 0.79),
    y: near * 0.1,
    scale: 1 - near * 0.26,
    light: 1 - near * 0.42 - Math.min(far, 1) * 0.14,
  };
}

/** The name in one or two even lines, and the letter size that fits the name board (in % of the cabinet's width). */
export function marquee(name: string): { lines: string[]; size: number } {
  const words = name.split(" ");
  let lines = [name];
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    if (longest(two) < longest(lines)) lines = two;
  }
  return { lines, size: Math.min(lines.length > 1 ? 15 : 19, 140 / longest(lines)) };
}

const longest = (lines: string[]) => Math.max(...lines.map((l) => l.length));

/** What a typed or pasted game code comes to: up to four capital letters. */
export const cleanCode = (text: string): string => text.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
