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
- Choice timer defaults to 60 s (options Off/10/20/30/45/60; the host can change it). On timeout the game plays for that player: it rolls, goes itself on a "you or send" card only if that moves it forward, picks a random other player for everything else, and answers Shield prompts with Keep (`defaultAction`).
- Satellite's peek and the deck order are private to the drawer (others only see that the deck is being rearranged).
- The game ends as soon as one ship reaches 100; everyone else is ranked by position (`standings`).

How the room works (phase 2):
- The room is a thin adapter: it routes `SC2Msg.ACTION` to whoever the engine is waiting on (`playersToAct`) and runs one timer for bots, dropped players and timeouts. New engine action types must be added to `server/src/games/spacechase2/sanitize.ts` (and new prompt kinds to `AWAIT_KINDS` in `save.ts`); `server/test/spacechase2.test.ts` sends every action type from a real client.
- Before the race: each player picks design, color (one per player) and ability (one per player unless Duplicate abilities is on) with `SC2Msg.PICK`; the host changes settings with `SC2Msg.CONFIG`, checked against `SC2_SETTINGS`.
- Engine player ids are `p0`..`p5` in seat order; events and the prompt refer to ships by these ids.
- Show, don't hide: every engine event becomes a public `SC2Event` with a ready-made line naming the players. The Satellite peek is sent only to the drawer (`SC2Msg.PEEK`) and re-sent after a refresh.
- Phase 3 view (`client/src/games/spacechase2/`): `track.ts` lays 100 pads along a winding route that climbs up the screen (tested: pads never overlap, the route always climbs); `boardSvg.ts` lays the artist's tiles, tubes, trails, dock and gate along it (split into bands so the view can hide what's off screen); `SpaceChase2View.ts` plays every public event in order from a queue (dice tumble, hop-by-hop moves, tube and black-hole flights, warps, CRASH!, card flips) with a camera that follows the action; `sfx.ts` synthesizes the sound effects and music (per-device switches, unlocked by the first tap).
- Timing is one shared table, `pacing.ts`: the client paces each animation by it, and the room waits that long (`busyUntil`) before a computer acts or a countdown starts, so nobody's clock runs while the board is still moving. Ships are drawn from the animation's positions, and your own prompt appears only once the queue has finished.

Fix round (Dec 24, 2026):
- **Never ahead of the board.** The panels draw from `seen` and `playedSeq` in the view (the race as of the last event played), not from live state. A new badge or counter must be read from `seen` and updated in `see()`, or it will give away a roll before the dice land.
- **History** (`history.ts`) is built from `state.history` (`SC2HistoryEntry`: public facts, no text), filed by round and turn. It travels in the save as an optional, checked field; a bad one is dropped and the race still loads. A new event type that belongs there goes in `SC2_HISTORY_TYPES`.
- **Reading a card**: `CARD_DRAWN.amount` is how long a person may read (`SC2_CARD_WAIT_MS`), 0 for a computer. OK sends `SC2Msg.CARD_OK`; the room then pulls `busyUntil` and every deadline in, and `cardOkSeq` lets the other screens move on. A card always shows for at least `sc2CardMinMs`.
- The Satellite's cards (`SC2Msg.PEEK`) arrive *before* the prompt that asks about them, so the view must not clear them while it waits.
- A save with a full history is far over Colyseus's 4 KB message limit; `server/src/transport.ts` raises it.
- **Pause** stops `clock.ts`, which every animation on the board runs on. Use `this.clock`, never `setTimeout` or `performance.now()`, for anything that plays on the board.
- **Winner's screen**: the time starts once the last move has been shown. Continue counts per player; the race ends when every connected person has tapped it or the time runs out.
- **Leaving**: the race goes on while one person is still in it (`endsWhenPlayerLeaves`).
- **Signs** (`signs.ts`) place the tube and black hole signs and the name tags; tests check none covers a space number. The board can be dragged; `look` in the view holds where the player is looking, and their own move brings the camera back.
- Tests script the dice with the room's `seed` option, which only works when `SpaceChase2Room.allowSeed` is on.

How it looks (Dec 22, 2026): everything on this game's screens should look like a pixel-art video game, never a plain web page. The owner picked the "Big Move" card style.
- Type is three pixel fonts in `client/public/games/spacechase2/fonts/` (Jersey 25 for titles and big numbers, 15 for text, 10 for small print; SIL Open Font License). `.sc2-chrome` is the metal title style.
- `cardFace.ts` holds each card's big result ("ALL SHIPS +3") and colors the key words of the owner's rule text without changing it. A test keeps the two in agreement. Text shrinks to fit the frame's windows in code (`fitCard`).
- `cutscene.ts` plays full-screen scenes for big moments only (bumped to Start, swaps, EMP Blast, losing 2+ turns, tube rides and black holes of 20+ spaces). `sc2CutsceneFor` in `pacing.ts` decides, so the room waits for the scene too; Turbo skips them. Other events slam a title banner onto the board (`bannerFor`).
- `fx.ts` plays the effect strips on the board; `howToPlay.ts` is the five-panel guide, opened from the main menu and the pause menu.
- No emoji: use the kit's icons. `icon("...")` in `menuButton.ts` draws one.

Its own screens, start to finish (Dec 22, 2026). The owner rejected the old one-page lobby ("this long page is all wrong"): the game never shows Game Night's pages, fills the window, and has one step per screen.
- `titleScreen.ts`: loading, press start, main menu, and play (name, new game or a friend's code). `settings.ts`: music and effects volume, turn chime, full screen (per device). `menuParts.ts` lists the art the loading screen waits for.
- `hangar.ts`: pick the ship, then its color, then its ability, one at a time in the big bay (swipe, wheel, arrow keys or buttons) with the next five in the small bays. The big bay is a carousel that follows the finger. The ability step plays each ability as a looping scene in the big bay (`abilityDemo.ts`: a drawing plus timed keys per part) starring the player's own ship, with its uses as lights. The color step shows only the ships: no color name and no swatches (owner's call, Dec 22, 2026). Then the launch bay: everyone's ships, the code, CPUs, and the host's rules, card deck and saved races. A pick is sent on Select; `ready` tells the others who is still choosing. The room won't launch while a person isn't ready, or (with a saved race loaded) has no ship in it: the host's page asks "Start without them?" and sends `SC2Msg.LEAVE_BEHIND`, then START. Pilots missing from a saved race are flown by a computer.
- `saves.ts`: races kept on the host's device. Saves made by hand use the framework's slots. Each pause also stores one "paused race" (its own key, replaced each time, cleared when that race ends), because the host server forgets everything when it sleeps. `titleScreen.ts` offers it when the page can't get back into that race.
- `SpaceChase2View.frame()` draws only while something moves, then rests. Anything new that moves the board outside the event queue must call `wake()`.
- `seatAsk.ts`: how "Zoe wants to fly Ben's empty ship." looks. The framework decides who is asked and when (`SeatAsks.ts`); the room lists the ships in `claimableSeats()`. It must stay clear of Settings, Pause, Roll Dice and the pause menu's buttons.
- `pauseMenu.ts` and `SC2Msg.PAUSE`: any player can pause the race for everyone, and any player can resume it. The room stops its clocks, ignores actions, and moves every deadline back by the length of the pause. While paused, disconnected people keep their ship for `pauseGraceSeconds` (2 hours).
- `results.ts`: the podium, rematch and main menu.
- Placing things on painted rooms: the room is a box with the art's own shape, and everything in it is placed by percent (`.sc2-bays-stage`, `.sc2-podium-stage`, `.sc2-console` in `style.css`). The hangar art has SELECT SHIP painted in, so a sign covers it on the other steps.

The old game (`spacechase`, and `Space Chase/` at the repo root) is reference only. It stays, with its menu entry, until the owner asks to retire it.
