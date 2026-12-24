# Water Fight: new screens

The rules are finished and merged (`shared/src/games/waterfight/RULES.md`). The screens are still the old plain ones. This job replaces every Water Fight screen with a real video game.

## What the owner has asked for

- "All aspects of the game need to look like a real video game, not a vibe coded game." Check text, buttons, panels and icons as hard as the art.
- Game Night's look and layout must not be the basis of any new or refreshed game. No shared lobby page, no cards on a dark page, no long scrolling forms.
- One step per screen, full screen. Choices are swiped through like a carousel, one big thing at a time.
- Don't lean on old view code. If there is a better way, do it that way. `WaterFightView.ts` is a record of what the game must be able to do, not a template.
- Tone: teens about 15 in a closed water park at sunset. Cool, cocky and having fun. Not childish, not grim.
- Players see things happen: rolls, draws, hits and blocks are shown. A player clicks to roll for who goes first.
- Full-screen cutscenes are for big moments only.
- Rules wording for cards, events and fighters belongs to the owner. Don't reword it without asking.
- Audience: boys 9 to 12 and their families, on phones, an iPad mini and laptops.

## The look

A printed comic in motion. Open `sample/` first (`python3 build.py`, then open `index.html`): the owner has seen it and asked for the game screens to go ahead. It shows:

- Characters and effects move on about 12 drawings a second. The camera and the interface stay smooth.
- Halftone dots locked to the screen, and cyan and pink color splits at the edges and on impacts.
- A hit: brief freeze, two-color flash, then the screen cracks into comic panels with a huge word.
- A dodge: colored copies trail behind.
- Shapes are slanted, inked and cut, never rounded web cards. Colors: ink #150628, pink #ff2f7d, orange #ff8a1e, purple #6a1fc4, cyan #00e5ff, yellow #ffe14a.

The sample is a proof of the look, not production code. Honor `prefers-reduced-motion`, avoid repeated flashing, and keep it smooth on an iPad mini.

Never name the film that inspired the style anywhere, and add no masks, webs or superhero costumes.

## Art

Raw art arrives in `spacechase-art-incoming/` on main. The owner uploads there, so don't move, rename or delete anything in it. Merge main often; more is coming.

| What | Where | State |
|---|---|---|
| Arena background, big hit, six-fighter lineup | `water_fight_style_round2.zip` | ready |
| Striker, 10 poses | `water_fight_striker.zip` | ready; wind-up, fire and dodge will be replaced, and a special move added |
| Move names, mode names, STORM CLOUD | `water_fight_lettering_moves.zip` | ready |
| Action words (`word_*.png`) | loose files | arriving |
| Logo (`logo_stacked`, `logo_wide`) and fighter names (`name_*`) | loose files | arriving |
| Guardian, Trickster, Speedster, Survivor, Tycoon, 10 poses each | `water_fight_<fighter>.zip` or loose files | arriving |
| Cards, balloons, splashes, shop, icons | none | not made yet |

- Pose files are named `<fighter>_<pose>.png`: ready, windup, throw or fire, special, dodge, dodge_smear, hit, soaked, win, portrait. Striker also has recoil. All face LEFT; mirror them to face right.
- Make a repeatable import script that trims, resizes and converts to WebP under `client/public/games/waterfight/`, so new or redone art drops in with one command. Never let a missing pose break a screen: fall back to the fighter's ready pose, then to `references/`.
- `references/` has one picture per fighter and the approved lettering style. The jacket in `striker.webp` is the right one. Trickster's glass tubes and Survivor's army-style pants and pouches are being removed in the final art.
- The painted lettering is for the logo, big action words, fighter names, moves and modes. Small or changing text (rules, numbers, player names, buttons) needs a readable font that matches it. Pick one with an open license, bundle it, and show the owner two or three options on a real card.
- Where art is missing, build a clean inked stand-in that fits the style, never emoji. Keep a list in `design/waterfight/ART_NEEDED.md`: file name, size, transparent or not, where it is used. Don't write image prompts; the main chat does that.

## Screens

1. **Title:** arena, logo, press start.
2. **Menu:** create a game, join with a code, how to play, settings.
3. **Mode** (host): swipe Quick, Normal, Chaos.
4. **Fighter select:** swipe through the six, each filling the screen, with the name, the move, and a short live demo of what the move does. A fighter already taken shows who has it.
5. **Ready room:** everyone's fighter standing in the arena, room code, add computer players, start.
6. **Roll for first:** each player clicks to roll.
7. **The fight:** see below.
8. **Winner and results:** a big moment, then the final standings and rematch.
9. **Pause, settings, how to play**, in the same look.

### The fight

- 2 to 5 players. Fighters stand in the arena, not in boxes. Your own is largest; everyone's hearts, card count and whose turn it is are clear at a glance.
- Your hand is the main control. Throwing should be as simple as picking a balloon and tapping a target. Only show choices that matter now.
- The shop, big hands (up to 8 cards), blocks, Power Throws, supports, events, Storm Clouds, Sudden-Death and the clocks all need a place that works on a 390 px wide phone, held either way.
- Knowing what a card does takes one tap and never plays it by accident.
- Match the size of the moment: a normal throw is quick, a big attack or a last heart gets the panels.
- Hidden information stays hidden. Nothing secret goes in the shared log.

## How it plugs in

- Read `CLAUDE.md`, `GAME_BUILD_PLAYBOOK.md` and `ADDING_A_GAME.md`. This is a refresh with its own look, so where the playbook's dark theme tokens and shared page layout conflict with this brief, follow this brief.
- Use `openTitleScreen` and `ownScreens` in `client/src/framework/GameView.ts`. `client/src/games/spacechase2/` shows how a game plugs into them. Copy how it connects, not how it looks.
- `client/src/games/waterfight/turn.ts` is the tested turn logic. `flourish.ts` picks which event to show.
- The rules engine and the room should not need rule changes. If a screen needs new public data, add it without changing rules, and cover it with a room test.
- Leave the other games, the arcade and the old Space Chase alone.

## Done means

- `npm run typecheck`, all tests and `npm run build` pass.
- Whole games played in a real browser with computer players in all three modes, and with two browser windows including a mid-game refresh, at 390x844, 844x390, 1180x820 and 1440x900. No page errors, sideways scrolling, cut-off text or covered buttons.
- Screenshots looked at, not only taken.
