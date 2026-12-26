# Game-build playbook — start here for any new game

This is the single home for the **UI/UX house rules and protocol/architecture
gotchas** that aren't obvious from the framework code and that have cost real
rework. `CLAUDE.md`, `ADDING_A_GAME.md`, and `ARCHITECTURE.md` point here; they
don't restate it.

Why this exists: Water Fight needed two painful rounds of cleanup (PR #35, #36)
because the original build missed conventions that live in the codebase but
weren't written down — light text on a dark app, cramped layout on tablets,
a new engine action silently dropped by the sanitize whitelist, "seat 1" in the
log instead of names. **Every fix already had a pattern in the repo to copy.**
This doc points at those patterns so the next game is right the first time.

> Read this alongside `ADDING_A_GAME.md` (the exact five-place recipe) and
> `ARCHITECTURE.md` (framework lifecycle + API gotchas). This doc is the
> *conventions* layer on top of those two.

---

## Table of contents

1. [Kickoff brief — paste this to start a build](#1-kickoff-brief)
2. [UI/UX house rules](#2-uiux-house-rules)
3. [Show, don't hide — and respect secrecy](#3-show-dont-hide)
4. [Architecture rework-savers](#4-architecture-rework-savers)
5. [Cross-game gotchas already paid for](#5-cross-game-gotchas)
6. [Copy-from reference table](#6-copy-from-reference-table)
7. [Pre-flight checklist](#7-pre-flight-checklist)
8. [Keeping this current (living doc)](#8-keeping-this-current)

---

<a id="1-kickoff-brief"></a>
## 1. Kickoff brief — paste this to start a build

Fill in the blanks and hand this to the agent at the start of a new game. It
front-loads the four locked decisions (`CLAUDE.md`) plus the device target —
the things that shape the schema and room and are a rewrite to change later.

> Build a new game in this monorepo: **\<NAME\>** — \<one-line pitch\>.
>
> Locked decisions:
> - Players: **\<min\>–\<max\>** (is there a 2-player edge case — abandon vs. play on?)
> - AI bots: **\<yes / no\>** (difficulty levels?)
> - Hidden information: **\<none / private hands / secret roles\>**
> - Device target: **iPad mini + larger tablets + laptops + phones** (the owner
>   plays on an iPad mini — tablet-wide layout AND phone-narrow both matter)
>
> Follow `ADDING_A_GAME.md` (the five places, literally) and
> `GAME_BUILD_PLAYBOOK.md` (UI house rules + protocol rework-savers). For a
> rules-heavy game, **port the rules as a pure engine first**
> (`shared/src/games/<game>/engine/`, no Colyseus imports), unit-test the
> engine, then write the room as a thin adapter (copy `SplendorRoom`/`CatanRoom`,
> not the thin TicTacToe room).
>
> **Show AND explain every beat (see §3):** make every consequential moment — dice
> roll, card drawn, card played, card bought, attack, block, life/coin change,
> turn-order, triggered event — instantly obvious AND explained (what the card/event
> does, not just its name), held long enough to read. Audit for silent actions that
> change state but show nothing. Build this in from the first commit — it is part of
> the definition of done, not a later polish pass.
>
> **The ending is part of the game:** at game-over, show who won, why, and the
> deciding move *before* the standings screen (a held reveal beat — see §3). Build
> it from the start; don't ship a bare standings card and wait to be asked.
>
> Verify in two browser windows at **tablet (~1024) AND phone (~390)** widths,
> including a mid-game refresh, and **send screenshots** (the owner is a
> non-coder; the screenshot is how they confirm it works).

---

<a id="2-uiux-house-rules"></a>
## 2. UI/UX house rules

The app is a **dark theme** played on **tablets and phones** by a non-coder.
Every rule below has a copy-from reference — open it, don't reinvent it.

- **Dark theme tokens only.** Use the CSS variables from `:root`
  (`client/src/style.css:2`): `--bg --card --text --muted --accent --accent-press
  --danger --ok --warn`. Never hardcode a light color (`#fff`, `white`,
  `background: none`). The single biggest Water Fight bug was light text that was
  invisible on the dark app. A faint **tinted** background pulled from a token (a
  "your move" highlight, a status pill) must be **derived** —
  `color-mix(in srgb, var(--token) N%, transparent)` — never a hardcoded
  `rgba(r,g,b,a)` copy of the token's channels. The copy silently drifts if the
  token is ever retuned; the PR #47 review caught `.catan-status-mine` hardcoding
  `rgba(65,201,138,0.12)`, a literal copy of `--ok`, inside a token-conformance PR.

- **Mobile-first AND tablet/laptop-wide.** The base `#app` column is capped near
  480px. Break out of it for your game root with a `:has()` rule keyed on the
  game's root class — copy `#app:has(.spl)` (`style.css:246`).
  Give the game root a short class (`.spl`, `.pp`). (Full-screen games like Water
  Fight skip this: their root is `position: fixed; inset: 0`.) On wide
  screens use a **two-column dashboard**; collapse to a single flex column on a
  phone. Don't grid a flat list of children — wrap them into two explicit
  containers (e.g. `.catan-main` / `.catan-side`).

- **Board games: landscape board + side-rail (a variation of the two-column
  dashboard).** A game whose centrepiece is a full-bleed SVG board
  (`.catan-board-wrap` uses `margin: 0 calc(50% - 50vw)` to span the viewport)
  should, in landscape on a tablet, put the board in a **left grid column** and the
  controls / hand / opponents / log in a **right rail** — wrap them into
  `.catan-main` / `.catan-side` in `mount()` so **portrait keeps the exact stacked
  order** (the wrappers are plain flex columns until the grid turns on). Three
  gotchas that bite: (1) **cancel the full-bleed** (`.catan-board-wrap { margin: 0 }`)
  *inside* the grid, or the board blows out of its cell and reintroduces horizontal
  scroll; (2) gate the grid on
  `@media (min-width:900px) and (min-height:600px) and (orientation:landscape)` —
  the **`min-height:600` is load-bearing**: it keeps a landscape *phone* (short, but
  ≥900px wide) on the single-column stack instead of a cramped two-column; (3) the
  board is **height-gated** in landscape, so a bigger `max-height` (vh) is the real
  size lever — a wider column alone just letterboxes. Copy from the `.catan`
  landscape grid (`style.css`) + `CatanView` `mount()` (PR #47).

- **44px minimum touch targets.** The owner plays on an iPad mini. The default
  `button { padding: 12px }` is ~44px — don't override it smaller. Icon buttons
  get an explicit `width/height: 44px` (see `.wf-iconbtn`, 52px).

- **No `title` tooltips — they never appear on touch.** To explain a control,
  use the shared tap-popover: `infoButton(hint, label)` renders an ⓘ button and
  `wireInfoButtons(container)` wires the popover (`client/src/framework/infoPopover.ts`).
  The popover lives on `document.body`, so a re-render of the surrounding subtree
  can't destroy it mid-open. For card meanings, also offer a tappable card → a
  detail modal (below). When you **replace** a `title=` on an interactive element
  (a colour swatch, an icon button) with an ⓘ, that element loses its only
  accessible name — add an **`aria-label`** (and `escapeAttr` any user-controlled
  text like a nickname in it) or you ship a nameless button. The lobby and PR #47
  reviews both flagged this exact a11y-name regression.

- **Offer a few named modes, not a page of number settings.** Water Fight had 13
  dials; players now pick Quick, Normal or Chaos (`WF_MODES` in
  `shared/src/games/waterfight/constants.ts`), and each mode sets the numbers.
  **Lobby CSS MUST be global** in `client/src/style.css` — the lobby renders the
  game's settings while the in-game view (and its injected `<style>`) is
  unmounted, so an in-game `<style>` block won't apply.

- **One shared card/piece-info table = single source of truth.** Put labels +
  one-line descriptions in `shared/src/games/<game>/constants.ts` typed as
  `Record<Kind, {label; desc; …}>` (copy `CARD_INFO`,
  `shared/src/games/waterfight/constants.ts:28`; import the `Kind` type-only).
  `Record<Kind>` gives **compile-time completeness** (a missing kind won't
  compile), and a cross-check test (in the engine test file) keeps it from
  drifting against the deck/stack data. The hand tiles, the tap-to-review modal,
  and the Help legend all read this one table.

- **Animated / scrollable overlays go in a guarded sibling host node.** The view
  rebuilds its `innerHTML` on every `onStateChange`; an overlay painted inside
  that subtree flickers, restarts its animation, and loses scroll position every
  sync. Paint it into a **sibling host** of the game root and only repaint when
  identity changes. Copy Water Fight's `FightView` `mount()` (tags, controls and
  announcements are sibling layers) + `overlay()`, and `paint()` in its `ui.ts`
  (repaints only when the HTML changed). Author **dark** modal styles — reuse
  `.pp-modal-backdrop` STRUCTURE
  but NOT Perfect Palace's light/serif `.pp-modal` skin (it reads as a different
  app on the dark theme). Keep z-index below the turn-toast and reconnect overlay.

- **Stacked fixed overlays: check their EXTENTS overlap, not just their anchors.**
  Two `position: fixed` overlays with different `top` anchors can still collide once
  you add their rendered height. Water Fight's first flourish (`top:35%`) and the personal
  turn-toast (`top:45%`, `translate(-50%,-50%)`) had non-overlapping anchors but
  overlapping *bands* (~35–51% vs ~41–49%), so the opaque toast painted over the
  flourish's effect line. Compute the pixel band (anchor ± half-height) for each and
  keep them disjoint (the fix: move the flourish band wholly above the toast).

- **Interpolate a JS constant into CSS-in-JS, never duplicate the number.** When a
  duration/size lives in both a JS constant (a `setTimeout`, a queue tick) and a CSS
  string built as a template literal, inject it — `animation: … ${FLOURISH_TOTAL_MS}ms`
  — so the two can't silently drift (a CSS animation longer than the JS timer repaints
  over a still-animating node; shorter leaves a gap). Hardcoding `2580ms` in both is a
  latent bug.

#### Added after the Water Fight screens (PR #64)

- **Check every screen at its worst, by script.** Mount the real view on a made-up
  state and measure it: the fullest hand, the most players, the longest list of
  choices, the longest names (16 letters) and words, at 375x667, 390x664 (a phone with
  the browser's bars showing), 667x375 (sideways), 750x340, 768x1024, 1180x820 and
  1440x900. Look for buttons off the screen or covered, cut words, names over the wrong
  player and targets under 44px. Put long lists in columns, and cap the panel so the
  board and Pause always stay on screen (`client/src/style.css:3205`). Then look at the
  pictures too: a script can't see that a painted title is cut off. Copy from `client/test/waterfightShop.test.ts` (runs in headless
  Chrome on CI). (Buy was unreachable on iPhones, at sizes nobody had tried. With 5
  players, three names sat over the wrong fighters, and nobody had measured that. In
  Space Chase with 6 ships, the choices pushed the board and Pause off the screen, PR #67.)

- **A button never appears where another one just was.** Keep the same buttons in the
  same places and gray out what can't be used. Ignore taps that decide something for
  half a second after a new question. Copy from `sideHtml()` and `TOO_SOON_MS` in
  `client/src/games/waterfight/prompt.ts`. (A quick second tap on "Let it through"
  landed on "Take the hit" and cost 2 hearts.)

- **Measure flashing, and stay under 3 a second.** Step the big scenes frame by frame
  and count how often any patch of about 3% of the screen swings by 10% in brightness.
  The usual causes: big shapes redrawn at random 12 times a second, a black screen
  between two bright ones, white edges sweeping past, and playing it all faster to
  catch up. Show one big effect per chain, and offer "Less motion and flashing", which
  follows the device until the player chooses. Copy from `pagedAfter()` in
  `shared/src/games/waterfight/show.ts` and `client/src/games/waterfight/motion.ts`.
  (Chains of hits reached 5.5 a second.)

---

<a id="3-show-dont-hide"></a>
## 3. Show, don't hide — and respect secrecy

**THE rule this app keeps relearning the hard way: make every consequential beat
instantly OBVIOUS and UNDERSTANDABLE — and EXPLAIN what it does, don't just name
it.** A player who sees "Mudslide" or "Sabotage" learns nothing; show **what the
card/event IS and what it DOES to whom** ("🌊 Mudslide — everyone takes 1 damage").
Three non-negotiables:

1. **Cover EVERY consequential beat** — dice roll, card drawn, card played, **card
   bought**, attack, **block**, hit/miss or splash flip, turn-order being decided, a
   life/coin change, a triggered event. **Audit for silent ones:** an action that
   changes state but emits nothing on the event stream is invisible (Water Fight's
   shop/buy and in-turn block emitted nothing until PR2 — the audit is what caught
   them). The synced **log is a backup, never the only feedback** — if a player must
   scroll the log or already know the cards to follow the game, the design has failed.
   **When you surface a CATEGORY of action, key on the OUTCOME, not a subset predicate,
   and enumerate every variant.** Water Fight's "blocked!" flourish was gated on
   `isBlocked` (umbrella or enough Miss cards) — a Wild-as-Miss block sets neither, so
   that block was silently invisible. The fix keyed it on the real outcome (any
   ladder resolution that isn't a hit is a block). A gate on a partial condition drops
   the variants it forgot, silently — the exact failure this whole section is about.
2. **EXPLAIN it, with readable pacing.** Each beat gets an **interactive action**
   (the player triggers it) or an **animated/centered reveal that STATES the effect**,
   held long enough to read (~2.6s for a sentence — NOT a ~0.9s toast flash), PLUS a
   transient **toast** naming who did what to whom. Reuse `flashToast` / `turnChime`
   (`client/src/framework/turnAlert.ts`) and pull the effect text from the **shared
   card-info table** (`CARD_INFO[kind].desc` + an events-effect table) so the reveal,
   the help screen, and the toast never drift.
3. **Build it in from the first commit** — like the end-of-game reveal (below). This
   is a from-kickoff design requirement and part of the definition of done, **not a
   polish pass** bolted on after the owner asks. (On Water Fight the owner had to ask
   for this repeatedly across the audit, the ending beat, and the explanatory
   flourishes — don't make them ask.)

**Reference implementation = Space Chase** (`SpaceChaseView`, PR #17). Copy its
reveal mechanics exactly:
- The player who **triggered** the reveal (the drawer/roller) gets a blocking
  overlay and **taps OK to dismiss** — they study it as long as they like.
- **Everyone else's** copy **auto-closes ~2.6s** with a **~12s safety timeout**,
  so a walked-away player can't stall the table.
- A roll/flip must **linger long enough to read** (Space Chase holds the die
  ~1.75s).
- The **first** action of a game must animate. Beware a "skip the first / cold
  reveal" optimization — instead **prime `lastSeq` to the newest event on mount**
  (`SpaceChaseView` sets `this.lastSeq = this.maxSeq()` in `mount`) so a fresh
  mount/refresh doesn't *replay* history, rather than skipping the first reveal.

**…but respect the secret/public boundary.** Show the SPECIFIC detail only to
the player who should know it; everyone else sees a GENERIC version that conveys
the action without leaking the secret. This mirrors the existing `@view()`
private hands + `grantPrivateView` (`server/src/framework/privateState.ts:24`) +
the per-client private message channel (`WaterFightMsg.REVEAL`).

- Buyer's own toast: **"Keaton bought Goggles."**
- Every other player's toast: **"Keaton bought a card from the Mischief Market."**

**Never put secret info in the synced `log` — it is public to every client.**
So:
- The **public** log/toast carries the generic event (the engine's blind-shop
  log is already generic — e.g. "…buys [mischief]", naming the stack, not the
  card).
- The **specific** detail is delivered to the owner from their OWN private state
  (their `@view()` hand) or via the private `REVEAL` message — **never broadcast**.

### The ending is a moment too — show it, by default

**Every game's game-over must show who won, why it ended, and the deciding move —
build this from the start, don't wait to be asked.** A bare framework standings
card is not enough; the ending is the payoff and belongs to "Show, don't hide."

The catch (and the reusable pattern): **the framework UNMOUNTS the whole game view
the instant `state.phase` flips PLAYING→ENDED** and swaps in the standings/rematch
card (`RoomScreen.renderEnded`). So the game has no chance to show anything *after*
the fact. The only way to show a result moment is for the **server to hold
`phase=PLAYING` for a brief "reveal beat" before declaring the game over.**

This is a room-level hold — **no framework / engine-await / sanitize / new save-kind
edits** (the engine already reaches a terminal `GAME_OVER` state, and every input/
auto path already no-ops on `engine.over`). Copy-from **Water Fight's result-reveal
beat**:
- The room enters the beat once in `afterApply` (`beginResultReveal`): keep
  `phase=PLAYING`, project the outcome to a synced result sub-object
  (`result.pending=true`), arm a **public** `revealHoldMs` timer.
- **Any seated player taps "Continue →"** (a plain `CONTINUE` `onMessage` →
  `handleContinue` → `finishGame`), OR the server timer auto-advances (so a
  walked-away tablet never stalls the table). `finishGame` is **idempotent** (the
  Continue-vs-timer race) and clears the timer on every end path incl. `onGameEnded`.
- The view renders the ending (`endHtml()` in Water Fight's `FightView`) off the `result.pending`
  **level** (so a mid-beat refresh reconstructs it; no rising-edge latch). It plays
  the finishing splash first, then the victory card (`ending()` in its `table.ts` names the
  deciding card). Reset every result field in `syncFromEngine` when `!over` (the
  unconditional-projection rework-saver — see §4).
- To NAME the deciding move, the engine records a `finalBlow {attacker, victim,
  means}` at the elimination site — captured at the damage **callers** (see §4
  "attribute at the callers").

---

<a id="4-architecture-rework-savers"></a>
## 4. Architecture rework-savers

These caused silent failures in Water Fight. Each has a copy-from.

- **A new engine `Move` / `Resolution` kind MUST be whitelisted in the room's
  `sanitize.ts`** (`parseMove` / `parseResolution`,
  `server/src/games/waterfight/sanitize.ts`) — the switch has `default: return
  null`, and `handleMove` / `handleResolve` drop a null parse. A kind that isn't
  added is **silently dropped over the wire**. The trap: **bots bypass sanitize**
  (they call the engine directly via the policy), so AI/self-play tests pass
  while human play fails. **Always cover a new action with a wire-level *room*
  test, not just an engine test.** (Water Fight's interactive splash-draw button
  was dead until `DRAW_SPLASH` was added to `parseResolution`.)

- **`syncFromEngine` mirrors engine→schema UNCONDITIONALLY.** Write every derived
  field every sync, and **reset to default (0 / "") when the engine value is
  null** (`WaterFightRoom.syncFromEngine`, `server/src/games/waterfight/WaterFightRoom.ts:433`).
  "Engine is source of truth; the schema is a top-down projection." A field
  written only `if (engineValue)` keeps the **prior game's value across a
  rematch** — the `State` instance is reused — silently breaking the next game.
  (Water Fight's splash reveal stayed suppressed into the next game this way.)

- **Save/resume completeness.** If `supportsSaves`: add any new await kind to the
  `AWAIT_KINDS` set (`server/src/games/waterfight/save.ts:52`) and any new engine
  state field to a `rebuild*` validator + the awaiting/turn cross-checks, or the
  blob is **silently rejected**. Keep OLD saves loadable: an absent field →
  null/default. The save blob is UNTRUSTED — `parseSave` rebuilds field-by-field
  and re-validates (it calls `assertInvariants`; don't inline phase-aware checks
  — see §5).

- **Log player NAMES, not seat indices.** The pure engine logs by seat number;
  the room must populate `PlayerState.name`. Pass names into `createGame(...)` so
  even the opening draw logs correctly, and add an `applyEngineNames()` helper
  called on **start, load, AND reclaim** (`applyEngineNames`
  in `WaterFightRoom.ts`). On the client, **never blind substring-replace a name
  into already-escaped HTML** — that corrupts markup for short/substring
  nicknames ("b", "amp"). Escape the name and the words around it separately, then
  join them.

- **Attribute at the CALLERS, not inside a shared mutator.** When you need to name
  *who/what* caused an event that a shared low-level function produces (e.g. one
  `damageSeat` called from a thrown balloon, a storm Event, a bounce), capture the
  attribution **at each caller — where the context lives** — gated on the real
  state transition (a player went `out` false→true, so a non-fatal hit or a
  Lifeguard save records nothing). Putting the capture *inside* the shared mutator
  records the wrong thing (it can't see the attacker/means) or nothing. Copy-from
  Water Fight's `finalBlow` capture (`recordSoak`/`damageAndRecord` at the
  `damageSeat` callers in `engine.ts`). Keep the mutator pure (`seat, dmg`).

---

<a id="5-cross-game-gotchas"></a>
## 5. Cross-game gotchas already paid for

Most engine/transport safety nets are **already documented** — inherit them, don't
re-derive them.

### Already in `ARCHITECTURE.md` / `ADDING_A_GAME.md` — link, don't restate
- **Crash-safety** (always on): `BaseGameRoom.onUncaughtException`
  (`ARCHITECTURE.md:132`).
- **The four engine safety nets** for engine-backed games: `engine/invariants.ts`
  (`assertInvariants` — conservation + a **phase-aware** soft-lock detector),
  `validateData.ts`, a version-gated `parseSave` that **calls** `assertInvariants`
  (do **not** copy the phase-aware cross-checks inline — a non-phase-aware copy
  false-rejected a legit mid-setup save, PR #32), and a **fuzz suite** asserting
  invariants after every reduce (`ARCHITECTURE.md:252-280`,
  `ADDING_A_GAME.md:219-231`, `:244-256`).
- **Reconnection (180s grace) + host migration** — automatic (`ARCHITECTURE.md`
  capabilities section, `:104`).
- **`@view()` private state** + the schema-v4 per-item gating gotcha — read it
  *before* designing a schema with hidden info (`ARCHITECTURE.md:187-205`).
- **`npm run typecheck` is the type authority** — tsx tests do NOT type-check, so
  green tests can hide type errors (`ADDING_A_GAME.md:242`).
- **Real-time input must be throttled to the tick rate** (`ARCHITECTURE.md:176`,
  `ArenaView.sendInput`) — see below.

### NOT documented elsewhere — captured here
- **Test real-time movement per tick, not by the clock.** The number of 50 ms ticks
  that land in a `sleep(250)` varies with timer jitter and CPU load, so
  distance ÷ sleep time fails at random in CI. Divide each tick's movement by that
  tick's `dt`. **And break the game on purpose to prove a cheat test can fail**: the
  old speed test also passed "if at the wall", which is exactly where a cheating
  player ends up. Copy from `server/test/arena.test.ts` ("normalizes forged fast
  inputs") (PR #66).
- **Audio is gesture-gated.** Reuse the shared chime
  (`client/src/framework/turnAlert.ts` `turnChime`) — it unlocks the
  `AudioContext` on the **first real gesture** (pointerdown / keydown /
  touchstart). **Never `resume()` or play sound from a network/turn callback** or
  before the first gesture — the browser autoplay policy rejects it (silent
  failure; PR #30/#34).
- **Seeded RNG correctness.** Use the shared `engine/rng.ts` (mulberry32 carried
  in `GameState`, save-resumable; e.g. `shared/src/games/waterfight/engine/rng.ts`).
  If you write engine RNG, **carry the full 32-bit accumulator** in `rngState` —
  **never re-seed the PRNG from its own output**. Re-seeding traps a short cycle
  and **biases dice** (the die formula isn't the bug — PR #20). Bump
  `ENGINE_VERSION` if you change a shuffle.
  **If the game hides cards or tiles, mulberry32 is too weak**: see "Hidden tiles or
  cards need a strong shuffle" below.
- **Transport heartbeat** keeps the socket warm both directions (~4s) — handled
  by the framework (`GameClient` `ConnectionMsg.HEARTBEAT` + `BaseGameRoom`
  keepalive). Production proxies idle-close quiet sockets in ~5–15s (PR #3/#4).
  **Don't disable it.**
- **Real-time `touchmove` floods get you force-disconnected.** A phone dragging
  sends a flood that trips the server's `maxMessagesPerSecond` and disconnects
  the *phone*. Throttle outbound input to the tick rate, leading+trailing (copy
  `ArenaView.sendInput`; PR #7). Real-time games only.
- **`[hidden]` needs `!important`.** `[hidden] { display: none !important }`
  (`style.css:29`) is required so a `[hidden]` element beats a class's `display`
  (equal specificity). Without it, a `.overlay { display: flex }[hidden]` element
  (the "Reconnecting…" overlay) stays visible (PR #5).
- **Schema-v4 caps a structure at ~63 `@type` fields.** When a `State` class nears
  the cap (Water Fight was ~53/63), **nest related fields into a sub-schema**
  referenced by one `@type` field, instead of adding flat fields — exceeding the
  cap is a confusing crash, not a clear error, and a near-full state blocks future
  features. Copy-from the `WaterFightResult` sub-schema (8 reveal fields → 1 field
  on `WaterFightState`). Bonus: a sub-object is also one tidy thing to reset.
- **Big synced state overflows the default encode buffer.** A data-heavy game (a
  capped log + every seat's hand) can exceed `@colyseus/schema`'s default 8 KB
  buffer on a full sync (e.g. at game-over) — it prints a `buffer overflow` warning
  and auto-grows (works, but noisy + a little slower). Set it once at server boot:
  `import { Encoder } from "@colyseus/schema"; Encoder.BUFFER_SIZE = 16 * 1024;`.
  (A framework/boot change, not per-game.)

#### The synced event stream — the engine behind "show, don't hide" (Water Fight PR1/PR2)
- **A seq'd synced event list is the canonical "show, don't hide" enabler.** Copy
  Space Chase: a `<Game>Event` sub-schema `{seq, kind, seat, target, amount, text,
  detailKind}`, a room-owned monotonic `eventSeq` + `appendEvents` (capped, FIFO
  trim), and a client that primes `lastSeq = maxSeq()` on mount, diffs `seq > lastSeq`
  each sync, and **burst-snaps on reconnect** (>N new at once → advance the seq, no
  replay storm). Toasts (PR1) and animated flourishes (PR2) both ride this one diff.
- **Never put a raw `Move`/`Resolution` (or any input object) into a synced event or
  `log`.** Water Fight's first cut stored the whole move (`detail = move`) — it carried
  exact `cardId`s and the defense played, so the synced stream would have broadcast
  every player's secret cards. A synced PUBLIC payload is **flat primitives + an
  engine-built GENERIC `text`**; the SPECIFIC secret goes only via the private `REVEAL`
  channel. (Two-tier: public generic event + private specific; a before/after hand-diff
  to capture "what you lost/drew" only works for **one-directional** effects — exclude
  2-way / whole-hand swaps like cardSwap/switcheroo, where the diff is ambiguous.)
- **Capture engine output at the SINGLE apply funnel, not per call-site.** A game
  applies the engine at several sites (human move, resolve, bot move, gentle/auto-pass).
  Patch only the human ones and **every bot/auto-pass action silently emits nothing** —
  the same blind spot as "bots bypass sanitize". Drain `engine.events` once in the
  shared `afterApply`.
- **Transient channels need a capped queue + a multi-target collapse.** The shared
  `flashToast` (and any single centered reveal host) is a singleton that overwrites, so
  rapid moments lose all but the last and a slow drip (bots act faster than a toast
  drains) lags arbitrarily behind real state. Add a small queue with a **cap +
  drop-oldest**, and collapse a multi-target reduce (Flash Flood hitting everyone) to
  **ONE summary**, not N — pick the highest-priority event per reduce.
- **A new synced field must be copied in `appendEvents` AND survive a refresh.** When
  you add a field to the event sub-schema (e.g. `detailKind`), copy it in the room's
  `appendEvents`, and remember the client diff is reconnection-safe only because
  `lastSeq` is primed on mount — verify a mid-game refresh neither replays nor storms.

#### Added after Space Chase (v2) phase 2
- **Simultaneous choices need a countdown per player:** when several players act at
  once (a roll-off, a secret vote, everyone drafting), keep a deadline for each player
  and restart it only when that player acts; one shared timer that restarts whenever
  anyone acts hands the slowest player a fresh full clock again and again, and can
  leave a computer player waiting behind a human. Copy from
  `server/src/games/spacechase2/SpaceChase2Room.ts:410` (`scheduleAuto` + `dueAt`).
  (Space Chase roll-off, PR #52)
- **A private message arrives before the state update that goes with it:** the room
  sends the private message (`client.send`) straight away, but the matching state
  change only reaches clients on the next patch. So a view must not throw away private
  data because the synced state hasn't caught up yet; clear it on a later, definite
  signal (the event that ends the choice). Copy from
  `client/src/games/spacechase2/SpaceChase2View.ts:176` (the Satellite peek is cleared
  on `SATELLITE_REORDERED`, not when the prompt kind differs). (Caught before testing
  in PR #52: the first version dropped the peek the moment it arrived.)

#### Added after the Space Chase (v2) reviews (#67, #75)

- **Keep a copy when a long game pauses** — the free host sleeps after ~15 idle minutes
  and forgets every room, so holding seats longer is not enough for a dinner break. On
  pause, the host's page saves the game to one slot of its own (never over a hand-made
  save), says plainly if the device couldn't keep it, and offers it when the game is gone.
  Test it for real: pause, close every page, restart the server, reopen. Copy from
  `client/src/games/spacechase2/saves.ts` + `keepPausedRace`
  (`client/src/games/spacechase2/SpaceChase2View.ts:1268`) + `hasCopy`/`goneNotice` in
  `client/src/framework/GameView.ts`. (A paused race was lost for good, PR #75.)
- **Play every card and choice in a real browser** — one run per card, tapping only what a
  player can see, and fail if a timeout had to finish the turn. Engine and room tests can't
  see a prompt that never appears, and a script that just waits is rescued by the turn
  timer. (Satellite's private cards arrived before the prompt they belong to and the view
  threw them away, so nobody could ever choose; every test was green, PR #67.)
- **Let the screen rest** — draw only while something moves: write an attribute only if it
  changed, stop the `requestAnimationFrame` loop after a few still frames, wake it on state
  changes, input and resize, and stop while paused. Move looping art in `steps()`, and not
  off screen. Copy from `frame`/`wake`/`put` (`client/src/games/spacechase2/SpaceChase2View.ts:551`). Measure
  before and after with CDP `Performance.getMetrics`. (Waiting used 37% of a processor,
  paused 34%; now about 10% and 0 to 2%, PR #75.)

#### Added after the Water Fight review (PR #64)

- **Dropping out must not spoil the game for anyone.** Work out each deadline from when
  the question was asked, so other people coming and going never restart the clock. Wait
  about 15 seconds for someone whose connection dropped, show them as away, then pass
  for them so their cards stay theirs. When someone leaves for good, a real computer
  player takes the seat (`endsWhenPlayerLeaves()`), and a win already won is kept. Copy
  from `actsAt()`, `isComputer()` and `endGame()` in
  `server/src/games/waterfight/WaterFightRoom.ts`. (Turns were passed in under a second,
  and a winner could see "Fight over!" because the loser left.)

#### Added after American mah jongg (PRs #81 to #88)

- **One module decides the player's plan** - when a coach, a counter and a card all talk
  about what the player is going for, they must all ask the same function. Copy from
  `goalOf` in `client/src/games/mahjongg/aim.ts`. (The coach judged a move by every hand
  still possible and the counter by the pinned one, so "this brings you closer" appeared
  while the number went up, PR #84.)
- **Fresh buttons ignore the first half second** - when a new question replaces the
  buttons under a finger, a tap meant for the old ones must not press a new one. Copy from
  `newButtons` in `client/src/games/mahjongg/TableView.ts`. (A fast second tap called a tile
  nobody wanted and ruined the hand, PR #85.)
- **Undo until somebody else acts, not a fixed pause** - keep a slip undoable until the
  next player moves, instead of holding everybody up after every move. Copy from
  `TAKE_BACK` and `UNCALL` in `shared/src/games/mahjongg/engine/engine.ts`. (A pause of about
  four seconds after each discard made a five-minute game last eight, PR #85.)
- **Try the teaching on a reader who knows nothing** - they see only the screen, play the
  lessons, and answer a short quiz afterwards. Do it again after each round of fixes. A
  fresh AI agent works, but isn't a human beginner; say so. (Three readers found about 45
  confusions that no test had, PRs #84 and #85.)
- **Check screens with the real extremes** - the longest names, computer players with
  their portraits, full racks and the smallest phone, all in one script that measures
  overlaps. Copy from `design/mahjongg/checks/menus.js` and `full.js`. (Portraits on the score
  card were several times too big; the check had only used people's names, PR #85.)
- **Look at paintings with the contrast turned up** - equalize a screenshot before you
  call a picture finished. Faint shadow edges, seams and fog hide from a normal look.
  (A palm shadow ended in a hard line across the sky, PR #85.)
- **Saved ids need their own names** - put a prefix on each kind of thing you store in one
  list. Copy from `practice:` in `client/src/games/mahjongg/school.ts`. (A lesson and a
  practice game were both saved as "call", so finishing one stamped the other, PR #84.)
- **Hidden tiles or cards need a strong shuffle** - mulberry32 has one 32-bit seed, so a
  player can try every seed until one gives what they've already seen, and then knows every
  other hand and the deck. Use ChaCha20 with a 256-bit key made by the server
  (`randomBytes`), and never send or log the key. Copy from `roll` in
  `shared/src/games/mahjongg/engine/rng.ts`. (Found while building the rules, PR #82.)
- **Test secrecy on the bytes** - record every message the server sends while a client
  plays and asks for things it shouldn't get, then search the recording for the secrets.
  Reading the code isn't enough. Copy from `design/mahjongg/checks/league.js`. Do it once more
  against a production build. (That's how the League table was checked, PR #87.)
- **Refusals before joining need a code from 400 to 599** - an error thrown in a static
  `onAuth` travels as an HTTP status. With any other code the browser sees a plain 500 and
  the player only a vague message. Copy from `JoinError.PASSWORD_NEEDED` in
  `shared/src/protocol.ts` and `server/src/games/mahjongg/password.ts`.

---

<a id="6-copy-from-reference-table"></a>
## 6. Copy-from reference table

The highest-value section — open these files. Line numbers drift; the symbol /
selector name is the durable anchor.

| Pattern | Copy from | Notes |
|---|---|---|
| Dark theme tokens | `client/src/style.css:2` (`:root`) | `--bg --card --text --muted --accent --accent-press --danger --ok --warn`. Every game uses these. |
| Width breakout (tablet/laptop) | `#app:has(.spl)` `style.css:246` | Game root gets a short class; `:has()` lifts the ~480px `#app` cap. |
| Full-screen game layouts | `client/src/games/waterfight/waterfight.css` (`.wf-fight`, `.wf-dock`, `.wf-tag`) | One screen per step. Separate layouts for a phone upright, a phone sideways (`max-height: 500px`) and bigger screens, plus one for a full table (`.many`). |
| Landscape board + side-rail (board games) | `.catan` landscape grid (`style.css`, `@media (min-width:900) and (min-height:600) and (orientation:landscape)`) + `CatanView` `mount()` (`.catan-main`/`.catan-side` wrap) (PR #47) | Full-bleed SVG board → board left, controls/info rail right. **Cancel** the `calc(50%-50vw)` full-bleed inside the grid; `min-height:600` keeps landscape *phones* stacked; board is height-gated so `max-height:vh` is the size lever, not width. Portrait unchanged. |
| −/+ steppers | `openSettings()` in `client/src/games/waterfight/sheets.ts` (`.wf-step`) | Native `<input type=number>` shows no arrows on mobile. On the older shared lobby page, CSS MUST be global. |
| Tap-popover (replaces `title`) | `infoButton(hint,label)` + `wireInfoButtons(container)` (`client/src/framework/infoPopover.ts`) | `title=` never shows on touch. Popover lives on `document.body` so a re-render can't kill it mid-open. |
| 44px touch targets | `.wf-iconbtn` in `waterfight.css`; default `button{padding:12px}` | Owner tests on iPad mini. Don't override smaller. |
| Card/piece-info single source | `CARD_INFO: Record<Kind,…>` (`shared/.../waterfight/constants.ts:28`) | Drives hand tiles + tap-review modal + Help legend. `Record<Kind>` = compile-time completeness; cross-check test against deck/stack data. |
| Guarded sibling-host overlay | Water Fight `FightView` `mount()` + `overlay()`; `paint()` in its `ui.ts` | Overlays inside a subtree that is rebuilt each sync flicker / restart / lose scroll. |
| Full-screen sheet | `openSheet()` in `client/src/games/waterfight/sheets.ts` | Escape, focus, swiping and stacking are handled. NOT Perfect Palace's light/Cinzel `.pp-modal` skin. |
| Show-don't-hide reveal | `SpaceChaseView` `revealCard` / `dismissReveal` + `sc-reveal` CSS (PR #17) | Actor taps OK; watchers auto-close ~2.6s + ~12s safety; rolls linger ~1.75s; prime `lastSeq = maxSeq()` on mount (don't replay/skip cold). |
| End-of-game reveal beat | `WaterFightRoom` `beginResultReveal` / `handleContinue` (public `revealHoldMs` timer) + `WaterFightResult` sub-schema + `ending()` in the client's `table.ts` (PR #40) | The view is unmounted on the PLAYING→ENDED flip, so the server holds `phase=PLAYING` for a beat to show winner/why/finishing-move first. Any-tap or timer advances; `finishGame` idempotent; reset result fields on `!over`. |
| Schema field-cap → nest | `WaterFightResult` sub-schema (`shared/.../waterfight/index.ts`) — 8 fields behind one `@type(WaterFightResult) result` | schema-v4 caps a structure at ~63 `@type` fields; nest when nearing it. |
| Attribute at the callers | `recordSoak` / `damageAndRecord` at the `damageSeat` callers (`engine.ts`) | Capture who/what at the caller (context lives there), on the `out` false→true transition; keep the shared mutator pure. |
| Toast helper | `client/src/framework/turnAlert.ts` `flashToast` / `turnChime` | Who-did-what toasts + the turn chime. Audio gesture-gated (see §5). |
| Secrecy boundary | `@view()` hands + `grantPrivateView` (`server/src/framework/privateState.ts:24`) + private `WaterFightMsg.REVEAL` channel (`shared/.../waterfight/index.ts:27`, sent per-client in `WaterFightRoom`) | Specific detail → owner only; generic event → public log/toast. Never put secrets in the synced log. |
| Sanitize whitelist | `parseMove` / `parseResolution` (`server/.../waterfight/sanitize.ts`, `default: return null`) | A new Move/Resolution kind not added here is silently dropped over the wire. |
| Bots bypass sanitize | `WaterFightRoom` autoPlay → policy → `WF.applyMove/applyResolution` directly | AI tests pass while human play fails. Always add a wire-level room test for a new action. |
| Save/resume completeness | `server/.../waterfight/save.ts` `AWAIT_KINDS` (`:52`) + `rebuild*` validators (`:298`, `:317`) + awaiting/turn cross-checks; `supportsSaves=true` | New await kind → add to `AWAIT_KINDS`. New field → `rebuild*` + return it. Old saves: absent → null. |
| Engine→schema projection | `WaterFightRoom.syncFromEngine()` (`:433`) | Mirror EVERY derived field every sync (reset to default when null) — a conditional write keeps the prior game's value on rematch (State is reused). |
| Names in the log | `who(s,i)` (`engine/engine.ts`); `createGame(playerCount,seed,opts?,names?)` (`engine/setup.ts`); `applyEngineNames()` (`WaterFightRoom.ts`, start+load+reclaim) | Engine logs by seat; room populates `PlayerState.name`. Never blind substring-replace a name into escaped HTML. |
| Framework flags | `server/src/framework/BaseGameRoom.ts:56-87`; `WaterFightRoom.ts:44-47` | `supportsBots / allowLateJoin / supportsReclaim / supportsSaves / reconnectionGraceSeconds`. |
| Per-game client surface | `client/src/framework/GameView.ts:26` (`GameDefinition`: `openTitleScreen?`, `ownScreens?`, `createView`) + `client/src/games/registry.ts` | One registry entry per game. New and refreshed games draw every screen themselves, full screen (see [ADDING_A_GAME.md](ADDING_A_GAME.md)). `renderLobbySettings?` / `renderGameSummary?` are for older games on the shared lobby page. |
| Pure engine + saves UI | `shared/src/games/splendor/` & `catan/` (engine reference); client `framework/saveSlots.ts`, `turnAlert.ts`, `wakeUp.ts` | Port rules as a pure engine first; room is a thin adapter. |
| Engine safety nets | `engine/invariants.ts` (`assertInvariants`, phase-aware) + `validateData.ts` + version-gated `parseSave` + fuzz block; `BaseGameRoom.onUncaughtException`. Docs: `ARCHITECTURE.md:252-280`, `ADDING_A_GAME.md:219-231` | Required for engine-backed games. Don't inline phase-aware checks in `parseSave` (PR #32). |
| Seeded RNG (unbiased) | `shared/src/games/*/engine/rng.ts` (mulberry32, full 32-bit `rngState`) | Never re-seed the PRNG from its own output (biases dice — PR #20). Save-resumable; bump `ENGINE_VERSION` on change. |
| Strong shuffle for hidden tiles | `shared/src/games/mahjongg/engine/rng.ts` `roll` (ChaCha20, 256-bit key in `GameState`) | For any game with secret hands or a secret deck. The key never leaves the server; saves are locked (`server/src/games/mahjongg/save.ts`). |
| One plan for coach, counter and card | `client/src/games/mahjongg/aim.ts` `goalOf` / `aimed` | Everything that comments on the player's plan asks here. No DOM, tested against the engine. |
| Password in front of a game | `server/src/games/mahjongg/password.ts` + static `onAuth` in `MahjonggRoom.ts`; box in `client/src/framework/password.ts` | Codes 400-599 only. Each look dresses the box from its own stylesheet. |
| Browser checks at many sizes | `design/mahjongg/checks/` (`README.md` first) | Menus, full tables, wins, wild tapping, two people, and a search of everything the server sent. |
| Audio gesture-unlock | `turnAlert.ts` `turnChime` (first pointerdown/keydown/touchstart unlocks `AudioContext`) | Never play/`resume()` from a network callback or before the first gesture (PR #30/#34). |
| Real-time input throttle | `client/src/games/arena/ArenaView.ts` `sendInput` (throttle to tick rate, leading+trailing) | Real-time only: a phone `touchmove` flood trips `maxMessagesPerSecond` → force-disconnect (PR #7). `ARCHITECTURE.md:176`. |
| Transport heartbeat | `GameClient` `ConnectionMsg.HEARTBEAT` + `BaseGameRoom` keepalive (~4s both ways) | Framework-handled; proxies idle-close quiet sockets in 5–15s (PR #3/#4). Don't disable. |
| `[hidden]` CSS win | `client/src/style.css:29` `[hidden]{display:none!important}` | Beats a class's `display` (equal specificity) — kept the "Reconnecting…" overlay stuck (PR #5). |

---

<a id="7-pre-flight-checklist"></a>
## 7. Pre-flight checklist — before declaring a game done

- [ ] `npm run typecheck && npm test && npm run build` all green (typecheck is the
      type authority — tsx tests don't type-check).
- [ ] **Two-window browser smoke at tablet (~1024) AND phone (~390)** widths,
      including a **mid-game refresh** (and, for drop-in games, a fresh-browser rejoin).
- [ ] **Every screen measured at its worst** (fullest hand, most players, most choices,
      longest names) at small phone sizes both ways up, not only the main sizes: nothing
      cut off or covered, and the board and Pause still on screen (§2).
- [ ] **Every card and choice played in a browser**, with no turn finished by the timer (§5).
- [ ] Idle and paused screens **use almost no processor** (§5).
- [ ] Long games: **pause, close every page, restart the server, carry on** (§5).
- [ ] Buttons keep their places; a quick double tap can't decide anything (§2).
- [ ] Big moments stay under 3 flashes a second, and there is a "less motion" setting (§2).
- [ ] Someone dropping out, leaving, and coming back was tried with two windows (§5).
- [ ] Dark-theme legibility: no light-on-dark text anywhere; every color is a `:root` token.
- [ ] 44px touch targets; lobby uses `−`/`+` steppers with ⓘ hints, not number inputs.
- [ ] The game **log shows player names**, not "seat N".
- [ ] Every random/consequential event is **shown** (interactive or animated) +
      toasted — not log-only; secrets stay owner-only and out of the synced log.
- [ ] **Game-over shows who won, why, and the deciding move** *before* the standings
      screen (a held reveal beat — §3), not a bare standings card.
- [ ] The reveal/modal **survives opponents' turns** (guarded sibling host; no flicker).
- [ ] The seats row **wraps at max players**.
- [ ] A new engine action has a **wire-level room test** (not just an engine test).
- [ ] **Send the owner screenshots** of the real result (non-coder — the screenshot
      is how they confirm it works). Never declare a UI change done on green tests alone.

---

<a id="8-keeping-this-current"></a>
## 8. Keeping this current (living doc)

This playbook only stays valuable if it grows with each game. **The owner decides
what gets added — the agent never edits it silently.**

At the end of **a game build, a non-trivial game fix, or a `/review` that
surfaces a real class of bug**, the agent:
1. Identifies the **durable** learnings — a bug class, a convention, or a gotcha
   that cost rework. NOT one-off facts about a single game.
2. Proposes them to the owner via an **AskUserQuestion** (Add to playbook / Skip,
   per item).
3. Appends each approved learning using this **entry template**:

   > **\<short title\>** — \<the rule, one or two sentences\>. Copy from
   > `\<file:line\>`. (\<why it bit us / PR #N\>)

(This is enforced by the standing instruction in `CLAUDE.md`, so it happens
proactively — not only when the owner asks.)
