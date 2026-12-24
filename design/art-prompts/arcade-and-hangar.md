# Arcade home screen and Space Chase hangar: art prompts

Prompts from Dec 22, 2026. All of this art has been made and is in the games. Kept so new cabinets can match: every overhauled game may want a new one.

## Small icons for Space Chase

Result: small_icons.zip.

**Prompt**

```text
SPACE CHASE: UI KIT: SMALL ICONS

STYLE (applies to every image in this chat):
Moody, high-stakes retro 16-bit arcade pixel art (SNES/Genesis era): crisp dark pixel
outlines, beveled riveted gunmetal and slate-silver plating with crisp specular edges,
high-contrast glowing plasma accents with white-hot centers and sharp pixel glows.
Light comes from the top-left.
Palette: Midnight Void #10101A, Station Steel #64748B, Electric Cyan #4CE6FF accents.
Crimson Hazard #E63E31 is ONLY for the slash on the "off" icon.
NEVER: blur, anti-aliasing, smooth gradients, 3D-render look, painterly texture, pastels,
candy colors, outer frames or borders, or any text, letters or numbers.

NOTES: Small, bold, readable at tiny sizes. Match the chunky metal style of the existing
icons (speaker, music note, gear, robot head). Each icon is centered and fills about 85%
of the image.

Generate these 4 images now, one image per row. Every image is square with a
transparent background.

| # | File | Target size | Background | What to draw |
|---|---|---|---|---|
| 1 | icon_save.png | 64x64 | transparent | Chunky metal UI icon: floppy disk with a small cyan label |
| 2 | icon_bell_on.png | 64x64 | transparent | Chunky metal UI icon: bell with a cyan clapper and two small cyan ring lines |
| 3 | icon_bell_off.png | 64x64 | transparent | Chunky metal UI icon: the same bell, dimmed, no ring lines, with a red diagonal slash |
| 4 | icon_timer.png | 64x64 | transparent | Chunky metal UI icon: stopwatch with a dark face and glowing cyan hands |

When all 4 are done, resize each to exactly 64x64 with hard pixel edges, keep the
transparent backgrounds, and give me one ZIP named small_icons.zip containing the 4 files
with exactly these names.
```

## Hangar with a blank sign, first version

Replaced by the shorter prompt below.

**Images**

```text
SPACE CHASE: HANGAR WITH A BLANK SIGN + SMALL ICONS

STYLE (applies to every image in this chat):
Moody, high-stakes retro 16-bit arcade pixel art (SNES/Genesis era): crisp dark pixel
outlines, beveled riveted gunmetal and slate-silver plating with crisp specular edges,
pixel-dithered deep-space nebulae, high-contrast glowing plasma accents with white-hot
centers and sharp pixel glows. Light comes from the top-left.
Palette: Midnight Void #10101A, Cosmic Purple #4B2671, Station Steel #64748B.
Electric Cyan #4CE6FF is ONLY for boosts, warps, shields and helpful tech.
Crimson Hazard #E63E31, lava orange and amber stripes are ONLY for dangers.
NEVER: blur, anti-aliasing, smooth gradients, 3D-render look, painterly texture, pastels,
candy colors, daytime skies, honeycomb/hexagon patterns, player ships, or any text,
letters or numbers.

NOTES:
Images 1-2 are EDITS of the attached hangar_wide.png and hangar_tall.png. Change ONLY the
SELECT SHIP lettering: remove it completely and put a blank metal sign in the same spot.
The sign is a wide riveted gunmetal frame with a thin glowing cyan inner border and an
empty, flat, near-black center. No letters on it. Every bay, wall, window, crane, floor
panel and light must stay in EXACTLY the same position and at the same size as in the
attached picture, because the game places ships inside those bays.
Images 3-6 are new icons that must look like one set with the attached icon_pause.png and
icon_settings.png: same outline thickness, same metal, same cyan accents, same margins.

Generate images 1-6 of 6 now, one image per row below. Do not create a ZIP yet.

Every image: exactly the aspect ratio of its target size (larger is fine, the ZIP turn
resizes); transparent background where it says "transparent".

| # | File | Target size | Background | What to draw |
|---|---|---|---|---|
| 1 | screen_hangar_blank.png | 1920x1080 | opaque | Edit hangar_wide.png: replace the SELECT SHIP lettering with the blank metal sign; change nothing else |
| 2 | screen_hangar_blank_portrait.png | 1080x1920 | opaque | Edit hangar_tall.png: replace the SELECT SHIP lettering with the blank metal sign; change nothing else |
| 3 | icon_save.png | 64x64 | transparent | Save icon: a chunky metal data cartridge (floppy-disk shape) with a cyan glowing window |
| 4 | icon_bell_on.png | 64x64 | transparent | Bell icon: a metal alert bell, lit, with small cyan sound waves on both sides |
| 5 | icon_bell_off.png | 64x64 | transparent | The same bell, dark and unlit, no sound waves, with a crimson slash across it |
| 6 | icon_timer.png | 64x64 | transparent | Timer icon: a round metal stopwatch with a glowing cyan dial and one hand, no numbers |
```

**Zip**

```text
SPACE CHASE (final turn): Do NOT generate any new images in this turn.

Run Python to do all of this, then attach hangar_and_icons.zip. Actually build the file; do not just describe it.
1. For every file below, resize to its EXACT target size using NEAREST-neighbor resampling only
   (never smooth/bilinear/bicubic). If the aspect ratio is off, pad with transparent pixels
   (icons) or crop the edges (opaque screens); never stretch.
2. Check each file and print a table:
   | file | size | mode | transparent corners (transparent items only) | PASS/FAIL |
   - size must equal the target size exactly
   - transparent items must be RGBA with all 4 corner pixels fully transparent
   - every file below must be present, none missing or extra
3. If any file FAILS, fix it (or regenerate only that one) and re-run the check until all PASS.
4. Zip all files at the top level of hangar_and_icons.zip and attach it.

File | Target size | Mode
screen_hangar_blank.png | 1920x1080 | RGB or RGBA
screen_hangar_blank_portrait.png | 1080x1920 | RGB or RGBA
icon_save.png | 64x64 | RGBA, transparent
icon_bell_on.png | 64x64 | RGBA, transparent
icon_bell_off.png | 64x64 | RGBA, transparent
icon_timer.png | 64x64 | RGBA, transparent
```

## Hangar with a blank sign

Attach the wide and tall hangar pictures. Result: hangar_and_icons.zip.

**Images**

```text
SPACE CHASE: HANGAR WITH A BLANK SIGN

STYLE (applies to every image in this chat):
Moody, high-stakes retro 16-bit arcade pixel art (SNES/Genesis era): crisp dark pixel
outlines, beveled riveted gunmetal and slate-silver plating with crisp specular edges,
pixel-dithered deep-space nebulae, high-contrast glowing plasma accents with white-hot
centers and sharp pixel glows. Light comes from the top-left.
Palette: Midnight Void #10101A, Cosmic Purple #4B2671, Station Steel #64748B.
Electric Cyan #4CE6FF is ONLY for boosts, warps, shields and helpful tech.
Crimson Hazard #E63E31, lava orange and amber stripes are ONLY for dangers.
NEVER: blur, anti-aliasing, smooth gradients, 3D-render look, painterly texture, pastels,
candy colors, daytime skies, honeycomb/hexagon patterns, player ships, or any text,
letters or numbers.

NOTES:
Both images are EDITS of the attached hangar_wide.png and hangar_tall.png. Change ONLY the
SELECT SHIP lettering: remove it completely and put a blank metal sign in the same spot.
The sign is a wide riveted gunmetal frame with a thin glowing cyan inner border and an
empty, flat, near-black center. No letters on it. Every bay, wall, window, crane, floor
panel and light must stay in EXACTLY the same position and at the same size as in the
attached picture, because the game places ships inside those bays.

Generate images 1-2 of 2 now, one image per row below. Do not create a ZIP yet.

Every image: exactly the aspect ratio of its target size (larger is fine, the ZIP turn
resizes).

| # | File | Target size | Background | What to draw |
|---|---|---|---|---|
| 1 | screen_hangar_blank.png | 1920x1080 | opaque | Edit hangar_wide.png: replace the SELECT SHIP lettering with the blank metal sign; change nothing else |
| 2 | screen_hangar_blank_portrait.png | 1080x1920 | opaque | Edit hangar_tall.png: replace the SELECT SHIP lettering with the blank metal sign; change nothing else |
```

**Zip**

```text
SPACE CHASE (final turn): Do NOT generate any new images in this turn.

Run Python to do all of this, then attach hangar_blank.zip. Actually build the file; do not just describe it.
1. For both files below, resize to the EXACT target size using NEAREST-neighbor resampling only
   (never smooth/bilinear/bicubic). If the aspect ratio is off, crop the edges; never stretch.
2. Check each file and print a table: | file | size | mode | PASS/FAIL |
   Size must equal the target size exactly, and both files must be present.
3. If a file FAILS, fix it and re-run the check until both PASS.
4. Zip both files at the top level of hangar_blank.zip and attach it.

File | Target size | Mode
screen_hangar_blank.png | 1920x1080 | RGB or RGBA
screen_hangar_blank_portrait.png | 1080x1920 | RGB or RGBA
```

## Arcade room, sign, buttons and first cabinet

Result: arcade_1.zip.

**Images**

```text
GAME NIGHT ARCADE: ROOM, SIGN, BUTTONS AND FIRST CABINET

STYLE (applies to every image in this chat):
Rich, highly detailed retro 16-bit arcade pixel art (SNES/Genesis era), the same level of
detail and finish as the attached hangar_wide.png: crisp dark pixel outlines, beveled
materials with sharp highlights, deep shadows, pixel dithering, glowing neon with white-hot
centers and sharp pixel glows. Moody, cool and exciting, like the best arcade in town at
midnight. It must look like a finished commercial video game, never like flat clip art.
Palette: Midnight #0E0B1E, Deep Violet #2B1555, dark steel #3A4258. Neon accents: hot
magenta #FF3DA5, electric cyan #4CE6FF, warm amber #FFB13D.
NEVER: flat empty shapes, plain one-color cabinets, blur, anti-aliasing, smooth gradients,
3D-render look, painterly texture, pastels, daytime, people, brand names or real game
logos, or any text, letters or numbers unless the item asks for them.

NOTES:
- Camera: straight-on front view at eye level for everything. No tilt, no angle, so the
  cabinets sit naturally in the room.
- The cabinet's SCREEN must be one solid, flat, pure green #00FF00 rectangle: no glow, no
  reflections, no pixels of any other color inside it, and no green anywhere else on the
  cabinet. The game plays its own picture there.
- Attached space_chase_logo.png is the logo for the Space Chase cabinet's marquee.

Generate images 1-7 of 7 now, one image per row below. Do not create a ZIP yet.

Every image: exactly the aspect ratio of its target size (larger is fine, the ZIP turn
resizes); transparent background where it says "transparent".

| # | File | Target size | Background | What to draw |
|---|---|---|---|---|
| 1 | arcade_room.png | 1920x1080 | opaque | The inside of an amazing arcade at night. Far back: two long rows of glowing arcade machines fading into the dark, small and out of focus by detail only (no blur). Dark brick and steel walls with magenta and cyan neon tubes, ceiling beams with hanging lamps, cables and vents, a prize counter glowing far off on one side. Glossy dark floor with neon reflections. The wall meets the floor about 60% of the way down. The whole front half of the floor is EMPTY (big cabinets are placed there by the game). The top center of the wall is a plain dark area with nothing on it (a sign hangs there) |
| 2 | arcade_room_portrait.png | 1080x1920 | opaque | The same arcade in portrait: same walls, neon, lamps and glossy floor. The wall meets the floor about 60% of the way down, the front floor is EMPTY, the top fifth is a plain dark area for the sign, and the bottom fifth is dark empty floor for buttons |
| 3 | cabinet_space_chase.png | 832x1248 | transparent | A full-height arcade cabinet, straight-on, filling the image from top to bottom. It looks built from a space station: riveted gunmetal and slate armor, glowing cyan seams, small antenna and vents on top, portal-ring details on the lower front, side edges painted with a nebula. Lit marquee at the top with the attached SPACE CHASE logo. Large landscape 4:3 screen in solid #00FF00. Angled control panel with a chunky glowing joystick and big lit buttons. Coin door with two glowing orange coin slots near the bottom |
| 4 | sign_game_night.png | 1200x480 | transparent | A big hanging neon sign that says exactly GAME NIGHT on two lines: thick chrome letters outlined with magenta and cyan neon tubes, mounted on a dark steel frame with small amber chaser bulbs around the edge and two short chains at the top |
| 5 | panel_code.png | 1200x360 | transparent | A wide riveted steel panel like the front of a coin machine. In the middle, FOUR identical empty square windows in a row with near-black centers and thin glowing amber borders, evenly spaced. One small amber lamp in each corner. No text |
| 6 | btn_arcade_start.png | 640x200 | transparent | A big chunky arcade button with a thick chrome rim and glowing hot-magenta face, with the word START in bold white pixel letters |
| 7 | btn_arcade_start_pressed.png | 640x200 | transparent | The same button pushed in: face lower inside the rim, brighter glow, same word START in the same place |
```

**Zip**

```text
GAME NIGHT ARCADE (final turn): Do NOT generate any new images in this turn.

Run Python to do all of this, then attach arcade_1.zip. Actually build the file; do not just describe it.
1. For every file below, resize to its EXACT target size using NEAREST-neighbor resampling only
   (never smooth/bilinear/bicubic). If the aspect ratio is off, pad with transparent pixels
   (transparent items) or crop the edges (opaque rooms); never stretch.
2. In cabinet_space_chase.png, make every pixel of the green screen exactly #00FF00, with
   straight edges and no greenish pixels left outside the rectangle.
3. Check each file and print a table:
   | file | size | mode | transparent corners (transparent items only) | PASS/FAIL |
   - size must equal the target size exactly
   - transparent items must be RGBA with all 4 corner pixels fully transparent
   - every file below must be present, none missing or extra
4. If any file FAILS, fix it (or regenerate only that one) and re-run the check until all PASS.
5. Zip all files at the top level of arcade_1.zip and attach it.

File | Target size | Mode
arcade_room.png | 1920x1080 | RGB or RGBA
arcade_room_portrait.png | 1080x1920 | RGB or RGBA
cabinet_space_chase.png | 832x1248 | RGBA, transparent
sign_game_night.png | 1200x480 | RGBA, transparent
panel_code.png | 1200x360 | RGBA, transparent
btn_arcade_start.png | 640x200 | RGBA, transparent
btn_arcade_start_pressed.png | 640x200 | RGBA, transparent
```

## Seven more cabinets, screens and buttons

Attach `cabinet_space_chase.png` from arcade_1.zip. Result: arcade_2.zip.

**Images, part 1**

```text
GAME NIGHT ARCADE, BATCH 2: SEVEN CABINETS

STYLE (applies to every image in this chat):
Rich, highly detailed retro 16-bit arcade pixel art (SNES/Genesis era), exactly the same
style, detail and finish as the attached cabinet_space_chase.png: crisp dark pixel
outlines, beveled materials with sharp highlights, deep shadows, pixel dithering, glowing
neon with sharp pixel glows. Moody and exciting, like a finished commercial video game.
NEVER: flat empty shapes, plain one-color cabinets, blur, anti-aliasing, smooth gradients,
3D-render look, pastels, people, brand names, existing game logos or box art, or any text
except the marquee title listed for each cabinet. All artwork and lettering is original.

CABINET RULES (all seven):
- Same camera, canvas size, cabinet height and width, and position as the attached cabinet:
  straight-on front view, cabinet running to the very bottom edge of the image.
- The SCREEN is one solid, flat, pure #00FF00 rectangle in EXACTLY the same place and size as
  the attached cabinet: left 216, top 421, right 615, bottom 717 on an 832x1248 canvas.
  Nothing overlaps it, and there is no #00FF00 anywhere else.
- Everything else changes with the theme: materials, colors, side edges, topper, control
  panel, joystick and lower front. Each must be recognizable from its shape and colors
  alone. Do not just recolor the attached cabinet.
- Lit marquee at the top with the title in big, thick, themed lettering that is easy to read
  at small size.

Generate images 1-7 of 7 now, one image per row below. Do not create a ZIP yet.
Every image: 832x1248, transparent background.

| # | File | Marquee title | What the cabinet looks like |
|---|---|---|---|
| 1 | cabinet_water_fight.png | WATER FIGHT | Blue and teal metal like a water tower: pipes, valves and pressure gauges on the sides, water dripping and splashing off the edges, a pile of colorful water balloons on top, small glowing porthole tank on the lower front |
| 2 | cabinet_perfect_palace.png | THE PERFECT PALACE | A royal castle: carved stone blocks, gold trim, purple velvet panels, small towers with flags on top, jeweled buttons, a glowing castle gate on the lower front |
| 3 | cabinet_paper_io.png | PAPER.IO | Built from layers of thick folded and cut paper in bright red, blue, yellow and green, with crisp fold shadows, torn edges, folded paper shapes on top, and glowing color trails running down the front |
| 4 | cabinet_catan.png | CATAN | A rugged island settlement: carved wood planks, rope and iron bands, a small lighthouse and pine trees on top, hexagon tiles of wheat, forest, brick, sheep pasture and stone set into the lower front, warm lantern light |
| 5 | cabinet_splendor.png | SPLENDOR | A dark treasure vault: black marble and polished gold, large glowing ruby, sapphire, emerald, diamond and onyx gems set into the frame, a heap of cut gems on top, a round vault door on the lower front |
| 6 | cabinet_dot_arena.png | DOT ARENA | A black neon battle arena: glossy black panels, glowing grid lines, big glowing orbs in magenta, cyan and lime (not #00FF00) on the sides, stadium spotlights on top, an orb core on the lower front |
| 7 | cabinet_tic_tac_toe.png | TIC-TAC-TOE | Chunky and bold: orange on one side and cyan on the other, a giant glowing neon X and O on top, a glowing 3x3 grid with neon X and O pieces on the lower front |
```

**Images, part 2**

```text
GAME NIGHT ARCADE, BATCH 2: SCREENS AND BUTTONS

Same style as before. Generate images 1-9 of 9 now, one image per row below. Do not create a
ZIP yet.

Images 1-7 are the exciting action picture that shows on each cabinet's screen. Each is
960x712, fully painted edge to edge, with one big clear subject that reads well when tiny,
bright colors against a dark background, no border and no text, letters or numbers.

| # | File | Target size | Background | What to draw |
|---|---|---|---|---|
| 1 | attract_water_fight.png | 960x712 | opaque | A huge water balloon bursting in mid-air with a dramatic splash, more balloons flying in from both sides, backyard at dusk behind |
| 2 | attract_perfect_palace.png | 960x712 | opaque | A grand glowing palace on a hill at twilight, gold light in every window, flags flying, stacks of gold coins in front |
| 3 | attract_paper_io.png | 960x712 | opaque | Seen from above at an angle: four bright square paper pieces racing across a dark board, each leaving a trail and claiming big areas of its own color, two about to collide |
| 4 | attract_catan.png | 960x712 | opaque | An island made of large hexagon tiles (wheat, forest, brick, pasture, mountain) in a dark sea at sunset, with small wooden houses and roads |
| 5 | attract_splendor.png | 960x712 | opaque | A burst of giant glowing cut gems, ruby, sapphire, emerald, diamond and onyx, over a dark pile of gold tokens |
| 6 | attract_dot_arena.png | 960x712 | opaque | A dark neon grid arena with one huge glowing orb chasing several smaller glowing orbs, bright motion trails |
| 7 | attract_tic_tac_toe.png | 960x712 | opaque | A giant glowing neon 3x3 grid with orange X and cyan O pieces, a winning line of three X pieces exploding with light |
| 8 | btn_arcade_blank.png | 640x200 | transparent | A chunky arcade button with a thick steel rim and a glowing electric-cyan face, completely blank, no text |
| 9 | btn_arcade_blank_pressed.png | 640x200 | transparent | The same button pushed in: face lower inside the rim, brighter glow, no text |
```

**Zip**

```text
GAME NIGHT ARCADE, BATCH 2 (final turn): Do NOT generate any new images in this turn.

Run Python to do all of this, then attach arcade_2.zip. Actually build the file; do not just
describe it.
1. For every file below, resize to its EXACT target size using NEAREST-neighbor resampling only
   (never smooth/bilinear/bicubic). If the aspect ratio is off, pad with transparent pixels
   (transparent items) or crop the edges (opaque items); never stretch.
2. In every cabinet, find the green screen, then make the rectangle left 216, top 421,
   right 615, bottom 717 exactly #00FF00. If the painted screen is somewhere else, move or
   scale the whole cabinet to line it up first. Leave no greenish pixels outside the rectangle.
3. Check each file and print a table:
   | file | size | mode | transparent top corners (transparent items) | green rectangle (cabinets) | PASS/FAIL |
   - size must equal the target size exactly
   - transparent items must be RGBA with both top corner pixels fully transparent
   - every file below must be present, none missing or extra
4. If any file FAILS, fix it (or regenerate only that one) and re-run the check until all PASS.
5. Zip all files at the top level of arcade_2.zip and attach it.

File | Target size | Mode
cabinet_water_fight.png | 832x1248 | RGBA, transparent
cabinet_perfect_palace.png | 832x1248 | RGBA, transparent
cabinet_paper_io.png | 832x1248 | RGBA, transparent
cabinet_catan.png | 832x1248 | RGBA, transparent
cabinet_splendor.png | 832x1248 | RGBA, transparent
cabinet_dot_arena.png | 832x1248 | RGBA, transparent
cabinet_tic_tac_toe.png | 832x1248 | RGBA, transparent
attract_water_fight.png | 960x712 | RGB or RGBA
attract_perfect_palace.png | 960x712 | RGB or RGBA
attract_paper_io.png | 960x712 | RGB or RGBA
attract_catan.png | 960x712 | RGB or RGBA
attract_splendor.png | 960x712 | RGB or RGBA
attract_dot_arena.png | 960x712 | RGB or RGBA
attract_tic_tac_toe.png | 960x712 | RGB or RGBA
btn_arcade_blank.png | 640x200 | RGBA, transparent
btn_arcade_blank_pressed.png | 640x200 | RGBA, transparent
```
