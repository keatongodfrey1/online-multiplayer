/**
 * Four small icons drawn in code, in the kit's steel and cyan, until the
 * artist's versions arrive (then delete this and use `icon("...")`).
 * Letters: # dark outline, s steel, h highlight, c cyan.
 */
const COLORS: Record<string, string> = { "#": "#1a2130", s: "#7c8ba1", h: "#dfe8f3", c: "#4ce6ff" };

const ICONS = {
  save: ["##############", "#ss#hhhhh#ss##", "#ss#hh##h#sss#", "#ss#hh##h#sss#", "#ss#hhhhh#sss#", "#ss########ss#", "#ssssssssssss#", "#ss########ss#", "#ss#cccccc#ss#", "#ss#c####c#ss#", "#ss#cccccc#ss#", "#ss#c####c#ss#", "#ss#cccccc#ss#", "##############"],
  bell_on: ["......##......", ".....#hh#.....", "....######....", "...#hsssss#...", "..#hsssssss#..", "..#hsssssss#..", "..#hsssssss#..", "..#hsssssss#..", ".#hsssssssss#.", "#hsssssssssss#", "##############", ".....#cc#.....", ".....#cc#.....", "......##......"],
  bell_off: ["##....##......", "#c#..#hh#.....", ".#c######.....", "..#c#ssss#....", "..##c#ssss#...", "..#s#c#sss#...", "..#ss#c#ss#...", "..#sss#c#s#...", ".#sssss#c#ss#.", "#sssssss#c#ss#", "##########c###", ".....#ss##c#..", ".....#ss#.#c#.", "......##...##."],
  timer: ["....######....", "....#hsss#....", ".....#ss#.....", "...########...", "..#ss####ss#..", ".#s##hhhh##s#.", ".#s#hhhchh#s#.", "#s#hhhhchhh#s#", "#s#hhhhchhh#s#", "#s#hhhhccch#s#", ".#s#hhhhhh#s#.", ".#s##hhhh##s#.", "..#ss####ss#..", "...########..."],
} as const;
export type PixelIcon = keyof typeof ICONS;

export function pixelIcon(name: PixelIcon, size = 28): string {
  const rows = ICONS[name];
  const px = rows
    .flatMap((r, y) => [...r].map((ch, x) => (COLORS[ch] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${COLORS[ch]}"/>` : "")))
    .join("");
  return `<svg class="sc2-icon" viewBox="0 0 14 14" width="${size}" height="${size}" aria-hidden="true" shape-rendering="crispEdges">${px}</svg>`;
}
