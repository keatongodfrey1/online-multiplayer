# Mah Jongg: every screen, and the art it needs

Status, Dec 25, 2026: the owner approved the Palm Terrace sample. **Steps 1 to 4 of "Building it" are built** (`client/src/games/mahjongg/`). The game stays out of the live arcade until steps 1 to 4 are done. Rules for how things look are in `DESIGN.md`; what the server offers is in `shared/src/games/mahjongg/index.ts` on the rules branch.

One idea holds it together: **an afternoon at the terrace.** You arrive, you're handed an invitation, you sit down with a place card in front of you, you play while the light changes, and you go home with your score card. Every menu is a piece of 1960s resort stationery lying on that table, never a panel on a page.

Everywhere: one question per screen, full screen, choices swiped one at a time with small arrows too. Back is always top left, help top right. 390 x 664, sideways phones, iPad both ways and laptops, down to 1180 x 620.

## The way through

```
Title ─ Teach me ─────────────── Lessons ─ Little hand ─ First real hand ─ Look back
  │
  ├─ Play ─ Start a table ─ Which card? ─ How official? ─ How long? ─ The table is set ─ Roll for East ─ Table
  │          └ (League card: password, "I have my card", credit)                              ┌───────────┘
  ├─ Join with a code ─────────────────────────────────── The table is set        Win ─ Look back ─ next hand
  │                                                                                          └ Score card
  └─ The card · Practice · Settings · About
```

## Arriving

| Screen | The one thing on it | Notes |
|---|---|---|
| **Password** | One line to write on, on an envelope | Only if the server asks; once per device. Wrong password: the envelope stays shut, with plain words |
| **Title** | The terrace from the steps, the name, "Sit down" | A slow breeze in the palms. "Not affiliated with the National Mah Jongg League" in small type |
| **What brings you here?** | Three cards to swipe: Teach me, Play, Join with a code | First visit opens on Teach me. After that it opens on what you did last. An unfinished or saved game comes first: "Your table is still set" |
| **Your name** | A place card you write on, and a small engraved tile as your emblem | Remembered. Emblems are our own tiles (bird, flower, joker, dragons, winds), so people need no portraits |

## Setting a table (the host)

Good defaults mean the host can tap straight through: our small card, Learning, one hand, no clock, gentle opponents.

| Screen | Choices |
|---|---|
| **Which card?** | The First Light Card (14 hands), The Lantern Card (50 hands), Our own League cards. Each is drawn as a folded card you turn over to read about |
| **League only** | Three steps: which year, "I have a current League card" (each person, on their own device), then credit, "not affiliated or endorsed" and the store link. Shown only if the server has a card; otherwise the choice isn't there |
| **How official?** | Learning or Official rules, two cards side by side, each with three plain lines. "Set each help yourself" opens the separate switches |
| **How long?** | One hand (about 15 minutes with three computers), four hands (everyone is East once), 8 or 16. Clock: none, relaxed, quick |

## The table is set (lobby)

The table seen from your chair, with four place cards. An invitation in the middle carries the code in large type. Empty chairs say "Mae will play" until a person sits down. Tap a chair to choose who plays there: Junie (gentle), Mae (steady), Otis (sharp). League table: each place card shows whether that person has their card. "Start" belongs to the host; if a person isn't ready the game asks first.

## Learning

All lessons happen on the same table, closer to the tiles, so they need no pictures of their own.

| Screen | What you do |
|---|---|
| **Lesson card** | A row of stamps on one postcard, one per lesson; done ones are stamped. Any can be repeated |
| **See a win** | Tip over a finished hand |
| **Meet the tiles** | Slide a spilled handful into three rows; the bird and the soap get a moment |
| **Groups and jokers** | Build a pair, a three, a four; the joker slides back out of the pair |
| **A little hand** | Real engine, prepared deal: any four groups and a pair |
| **Read one line** | Six taps, then build the line in two suits |
| **The first pass** | Keep, Maybe, Go, then right, across, left |
| **First real hand** | Prepared deal, named as such, with three hands to aim for |
| **Practice** | May I call this? Joker or no joker? What's missing? Keep, Maybe, Go |
| **Ready for a real card** | What's the same, what's new; leads to a no-help game |

## The table

The approved sample, plus everything it doesn't show yet:

| Moment | What it looks like |
|---|---|
| **Roll for East** | Everyone taps; two ivory dice roll beside each place card; the highest gets the East marker |
| **The walls** | Four walls slide in, East's dice break one, tiles come off in fours |
| **Second Charleston?** | One question, answered privately; the table hears "stop" or "again" |
| **Blind pass** | Choose 0 to 2 of your own; the rest go on face down with a small ribbon, "unseen" |
| **Courtesy** | Offer 0 to 3 across; both numbers are shown, the smaller goes |
| **"Wait"** | A small brass bell by the speaker, with a thin line of time |
| **Joker swap** | Tap the rack; your tile and the joker change places in an arc |
| **Change a call** | Tap tiles in or out of the group until you put one down |
| **Two people want it** | Both speak; the tile goes to the one with the better right, and one line says why |
| **Official only** | "That hand is dead": name a hand, are you sure?, both sides shown; false mah jongg; "jokerless" to say yourself |
| **Paused, away, back** | "Mae's phone is resting. The computer plays for now." Somebody asking for a seat is a place card held out to the host |
| **The wall is empty** | A quiet moment, not a failure: "Nobody won. You were two tiles away." |

## The card

Opened from the table or the menu; always comes back to the same place.

- **Our cards:** closest first, filters, one or two pins; and the whole card, folded, three panels. Help comes off in layers: real tiles, hand names, how many to go, suit underlines.
- **League table:** a blank card with one panel and one line lit, the place in words, "3 to go", and "Which of your tiles fit?" Never a line, a note or a missing tile.

## After a hand

| Screen | The one thing |
|---|---|
| **Win** | As in the sample: golden light, the hand laid down. Somebody else's win gets the same moment, a little shorter, with their name. "Show me on the card" |
| **Look back** | Yours alone. At most three moments, each with the table as you saw it. Choice and luck kept apart |
| **Next hand** | East moves to the right; scores on the place cards. Everyone says ready |
| **Score card (results)** | A resort score card with the four names and every hand, written in as you watch. "Play again" and "Leave" |
| **Hands I've won** | A keepsake page of the card with your own wins stamped. On this device only |

## Always there

Quick help (opens on the right page), settings (words on tiles, coach, used tiles sorted or loose, sound, calmer movement, larger text), save and leave, connection lost.
**About:** the game's Chinese origin, the American version since the 1920s, our own cards, the League credit, fonts.

## People to play with

Three characters whose habits match how they play. Names and looks are for the owner to approve.

| | Level | Habit | Looks |
|---|---|---|---|
| **Junie** | easy | Thinks aloud, loves flowers, is happy for you when you win | About 20, sun hat pushed back, freckles, quick smile |
| **Mae** | medium | Unhurried, hums, rarely calls without a reason | About 70, silver hair, reading glasses on a chain, linen dress |
| **Otis** | hard | Says little, watches the used tiles, raises one eyebrow | About 45, short beard, open-collar shirt, straw hat on his knee |

Computers never pretend to be people: the place card says "computer". No cheating, no rigged tiles.

# Art

## First run (done, in the sample)

terrace_wide, terrace_tall, tile_front, tile_back, rack, art_bird, art_flower, art_joker, art_pieces, ui_pieces.

## Second run: ten pictures (done; evening_tall is made from evening_wide)

In order of how much they matter. All in the light, materials and brushwork of `palm_terrace.png`, with no words, numbers or logos.

| # | File | Size, transparent? | Shows | Used by |
|---|---|---|---|---|
| 1 | `terrace_low` | 2400 x 1100, no | The same empty table for sideways phones: a thin strip of terrace and sea, then cloth. Far table edge clear | Table |
| 2 | `arrive_wide` | 1920 x 1080, no | The terrace from the garden steps: the set table further away under the awning, sea behind. Calm upper middle for the name | Title, menus |
| 3 | `arrive_tall` | 1080 x 1920, no | The same view, upright | Title, menus on phones |
| 4 | `evening_wide` | 1920 x 1080, no | `terrace_wide` in the last golden light, same camera and same empty table, lantern lit | Win, look back, score card |
| 5 | `evening_tall` | 1080 x 1920, no | The same, upright | Win on phones |
| 6 | `junie` | 1920 x 1080, yes | Four portraits in a row, head and shoulders: calm, thinking, delighted, rueful | Lobby, table, win |
| 7 | `mae` | same | The same four | same |
| 8 | `otis` | same | The same four | same |
| 9 | `stationery` | 1920 x 1080, yes | Blank, apart from each other: folded card closed, the same card open in three panels, invitation with envelope, place card, postcard, score card | Every menu, lobby, card, lessons, results |
| 10 | `small_things` | 1920 x 1080, yes | Two blank ivory dice, brass bell, round East marker (blank), pencil, loose hibiscus petals, a coral ribbon | Rolling, Wait, blind pass, win |

Notes for the prompt:
- 2 to 5 must be the same place as the chosen painting: same awning, tiles, planters and sea.
- 4 and 5 should line up with `terrace_wide` and `terrace_tall`, so the light can change slowly without anything moving.
- 5 (and any new upright terrace): far table edge about a sixth of the way down, awning and sea above it. The first `terrace_tall` has it more than a third down, which leaves too little table on a phone.
- 1, 4 and 5 need the far edge of the table empty: Otis's rack stands there.
- 6 to 8: everyday clothes of about 1962, different family backgrounds, painted with dignity. No costumes, no cigarettes or drinks.
- 9 and 10: seen from slightly above, light from the upper left, soft short shadows that can be cut away, clear gaps, nothing cropped. Blank, because the game prints all words, pips and numbers.

If only five can be made first: 2, 3, 9, 10 and 1. Everything else has a stand-in that is already good enough to build with.

## Doesn't need painting

The name (set in Bodoni Moda, as in the sample), every tile face, walls, buttons, dividers, lesson pictures, emblems, avatars for people, icons.

## Sounds

`sounds.ts` makes them all in the browser, so there are no files and no licences: a tile on the cloth, a tile on the rack, a group, a soft shuffle for the deal, dice, a small bell for Wait, one clear note when it's up to you, four warm notes for a win. A tile is a short breath of noise and three quick tones, a little different every time. The loudest (a tile on the cloth) peaks at about -19 dB. The Sound switch in the table's menu turns them off, and it's the same switch as in every game. Nothing is set up before the first tap. Where the browser can (iPhone, iPad), they are declared "ambient": they mix with music that's playing. When movements are skipped, they go by silently. No surf in the background: it would be in the way of somebody's own music.

# Building it

Look back (`lookback.ts`): after a hand the server sends each player their own record, and the browser replays it into the views they had at every choice. At most three moments: choices that cost the most, a good call, and how it ended. A choice is judged only by what could be known then, and choosing the safer tile is never called a slip. Not at League tables, where the browser doesn't know the card. What went well comes first, luck is only called luck when you were close, and a choice shows two tiles, one reason and your line of the card; the rest is folded away (two fresh readers felt told off by, or lost in, more).

Hands I've won (`keepsakes.ts`, `albumPage.ts`): an album on this device only, on the menu once there's something in it, with a way to empty it. A League win keeps only where the line stands. Full or blocked storage is passed over quietly.

How the table works, for whoever continues: the server's events wait in a queue and `TableView.ts` plays them one by one. `picture.ts` holds what is on the screen, and after the last event it is made equal to the state. `layout.ts` says where everything lies for each kind of screen, `controls.ts` what I may do now, `coach.ts` what the coach says, `scene.ts` and `sheets.ts` draw. All but the last two and `TableView.ts` are tested without a screen in `server/test/mahjonggScreens.test.ts`.

The card is `cardPaper.ts` (what you see) and `cardText.ts` (reading a line in plain words, filters, folding; tested against every hand of both cards). Each person takes help off the card layer by layer, and can pin two hands to the top of the table. At official tables the card shows no counts and no "closest". Quick help is in `sheets.ts` and opens on the page for the moment.

The lessons: `lessons.ts` holds everything that's said and what counts as right, `practice.ts` makes questions from real positions, `school.ts` draws them, and `localRoom.ts` runs the first real hand without a server, on the same table. `aim.ts` decides which hand everything is about: the one you pinned, or as long as you have not, the one your tiles suit best. The pin, the card, the coach and the choice after the passing all ask it, so they cannot contradict each other. It also says why a spare tile goes first, asks before a tile your hand needs is put down, and tells you when your hand gets harder because tiles are used up. `firsts.ts` holds the papers that explain something the first time it comes up. `server/test/mahjonggLessons.test.ts` checks every claim against the engine and plays the first hand by the coach's advice. That hand's deal was picked by trying thousands: after the passing two hands are equally close, and a learner who follows the coach wins with either, with a call and a joker swap on the way.

Different from the plan above, on purpose:
- Ten lessons and four practice games. "Taking a tile" (calling and joker swaps) became a lesson of its own, and the last one explains points: a first-time reader missed both.
- A free chair says who will play there, and one choice sets how all of them play. A computer that already sits down can be set by itself.
- A drawn tile lies in front of you for a moment and then goes on the rack by itself. A tap makes it go at once.
- Leaving a table alone offers "Keep it for later"; pausing keeps a copy too. It waits first on the menu as "Your table is still set".

1. The table on the real room, replacing `PlainView.ts`, with the painted pieces from the first run.
2. Arriving, setting a table, the lobby, results: a whole game with friends and computers.
3. The card in both forms, and quick help.
4. The lessons and practice.
5. The League table, once the owner's card is on the server.
6. Sounds, look back, keepsakes (done).

After each: two real browsers with a refresh in the middle, the fast-tap test, the fullest table at every size, and pictures for the owner.

**No shared framework change expected.** `openTitleScreen`, `ownScreens` and `drawSeatRequest` cover it. The password already exists on the rules branch.

# For the owner, after the sample

1. Junie, Mae and Otis: names and looks as above?
2. Painted portraits for the computer players only, and an engraved tile as each person's emblem. Recommended, so nobody has to pick a face.
