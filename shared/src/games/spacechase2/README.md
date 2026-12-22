# Space Chase (v2): `spacechase2`

The new Space Chase: a pure rules engine (`engine/`), the synced schema (`index.ts`), the room (`server/src/games/spacechase2/`) and the view (`client/src/games/spacechase2/`). The game design lives in a separate repo, **keatongodfrey1/Space-Chase**. Attach it when working on this game:

- `design/GAME_DESIGN.md`: source of truth for rules, settings, board, cards, abilities, ships and color schemes, and the status / next steps list
- `design/STYLE_GUIDE.md`, `design/ASSET_CHECKLIST.md`, `design/prompts/`: art style, the list of images still needed, image-generator prompts
- `design/balance-sim/`: Python simulator used to balance cards, board and abilities

Rule rulings decided with the owner (Dec 20, 2026), beyond the design doc:
- Shield Generator is a block-or-keep choice (prompt), never automatic; it can block any black hole, including one you land on with your own roll.
- Fighter Jet: if the target blocks, the target stays put but the attacker still goes forward 3.
- Space Suit doubles only the holder's own movement from their next card (not attacks they play, not dice).
- Tractor Beam, Warp Swap and EMP Blast: free action, once per turn, before rolling or drawing; doubles and extra turns count as new turns.

Online-play decisions (Dec 21, 2026), for the room (phase 2):
- A player who leaves and doesn't reconnect within the framework's grace period is taken over by an Easy bot; anyone who joins with the room code can take that ship back. A player whose connection drops is flown by the bot after 8 s until they reconnect.
- Choice timer defaults to 60 s (options Off/10/20/30/45/60; the host can change it). On timeout the game plays for that player: it rolls, picks a legal target/option for them, and answers Shield prompts with Keep (`defaultAction`).
- Satellite's peek and the deck order are private to the drawer (others only see that the deck is being rearranged).
- The game ends as soon as one ship reaches 100; everyone else is ranked by position (`standings`).

How the room works (phase 2):
- The room is a thin adapter: it routes `SC2Msg.ACTION` to whoever the engine is waiting on (`playersToAct`) and runs one timer for bots, dropped players and timeouts. New engine action types must be added to `server/src/games/spacechase2/sanitize.ts` (and new prompt kinds to `AWAIT_KINDS` in `save.ts`); `server/test/spacechase2.test.ts` sends every action type from a real client.
- Lobby: each player picks design, color (one per player) and ability (one per player unless Duplicate abilities is on) with `SC2Msg.PICK`; the host changes settings with `SC2Msg.CONFIG`, checked against `SC2_SETTINGS`.
- Engine player ids are `p0`..`p5` in seat order; events and the prompt refer to ships by these ids.
- Show, don't hide: every engine event becomes a public `SC2Event` with a ready-made line naming the players. The Satellite peek is sent only to the drawer (`SC2Msg.PEEK`) and re-sent after a refresh.
- Phase 3 view (`client/src/games/spacechase2/`): `track.ts` lays 100 pads along a winding route that climbs up the screen (tested: pads never overlap, the route always climbs); `boardSvg.ts` lays the artist's tiles, tubes, trails, dock and gate along it (split into bands so the view can hide what's off screen); `SpaceChase2View.ts` plays every public event in order from a queue (dice tumble, hop-by-hop moves, tube and black-hole flights, warps, CRASH!, card flips) with a camera that follows the action; `sfx.ts` synthesizes the sound effects and music (per-device switches, unlocked by the first tap).
- Timing is one shared table, `pacing.ts`: the client paces each animation by it, and the room waits that long (`busyUntil`) before a computer acts or a countdown starts, so nobody's clock runs while the board is still moving. Ships are drawn from the animation's positions, and your own prompt appears only once the queue has finished.

How it looks (Dec 22, 2026): everything on this game's screens should look like a pixel-art video game, never a plain web page. The owner picked the "Big Move" card style.
- Type is three pixel fonts in `client/public/games/spacechase2/fonts/` (Jersey 25 for titles and big numbers, 15 for text, 10 for small print; SIL Open Font License). `.sc2-chrome` is the metal title style.
- `cardFace.ts` holds each card's big result ("ALL SHIPS +3") and colors the key words of the owner's rule text without changing it. A test keeps the two in agreement. Text shrinks to fit the frame's windows in code (`fitCard`).
- `cutscene.ts` plays full-screen scenes for big moments only (bumped to Start, swaps, EMP Blast, losing 2+ turns, tube rides and black holes of 20+ spaces). `sc2CutsceneFor` in `pacing.ts` decides, so the room waits for the scene too; Turbo skips them. Other events slam a title banner onto the board (`bannerFor`).
- `fx.ts` plays the effect strips on the board; `howToPlay.ts` is the five-panel guide, opened from the lobby and in game.
- The shared lobby, header and results are restyled by CSS only, scoped with `:has(.sc2, .sc2-lobby, .sc2-summary)` so no other game changes. No emoji: use the kit's icons. `pixelIcons.ts` draws four stand-ins (save, bell on, bell off, timer) until the artist's versions arrive.

The old game (`spacechase`, and `Space Chase/` at the repo root) is reference only. It stays, with its menu entry, until the owner asks to retire it.
