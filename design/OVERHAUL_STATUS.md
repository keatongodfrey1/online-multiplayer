# Game overhauls: where everything stands

Updated Dec 24, 2026. Read this first in a new chat that touches how a game looks or plays. Update it when something here changes.

## The goal

Every game in the arcade is being rebuilt to look and play like a real video game, one at a time.

## Standing decisions from the owner

- "All aspects of the game need to look like a real video game, not a vibe coded game." Text, buttons, panels and icons count as much as the art. More generated art is fine.
- Game Night's shared pages must not be the basis of any new or refreshed game. Each game gets its own full-screen screens, one step per screen, with choices swiped like a carousel. No long pages.
- Don't lean on old code. If there is a better way to do something, do it that way.
- Each game can have its own art style. Settle the style with the owner before writing screens or long art lists.
- Show options when something is a matter of taste.
- Players see things happen: they click to roll, and rolls, draws and hits are shown. Full-screen scenes are for big moments only.
- Rules text belongs to the owner. Don't reword it without asking.
- Rule changes and fixes from a review need the owner's yes first. Only the owner merges.
- In every game, nobody takes over a seat in a running game without the host's yes (or another player's, if the host is away). The exception is the seat's own player coming back on the same device. (ARCHITECTURE.md has the details.)

## The order that works

1. Review the rules and gameplay. The owner approves changes by number.
2. Choose an art direction from small style tests.
3. Build and merge the rules.
4. Make a moving sample of the look.
5. Generate the art. Build the screens at the same time with stand-ins.

## Where each game is

| Game | State |
|---|---|
| Space Chase (`spacechase2`) | Built, merged and in the arcade. A deep review on Dec 24 confirmed 22 bugs. The owner approved fixing all 22 plus four improvements (new history, board signs, looking around the board, bigger dice); merged as #67. Seven follow-up fixes merged as #75; see below. |
| Water Fight (`waterfight`) | New rules merged (#63). New comic-style screens and the 12 review fixes merged (#64). Not tried on a real phone or iPad yet. All the art is made and in the game. |
| Mah Jongg (`mahjongg`) | **Live in the arcade since Dec 26, 2026** (American mah jongg). Built and merged in steps (#81 to #88): rules with sources, two cards of our own, computer players, painted Palm Terrace screens, ten lessons with practice games and a coach, and a table for people who own the League card (never shown, behind the family password). Three first-time readers learned from the lessons. Not tried on a real phone or by a human beginner yet. Later: look back at a hand, keepsakes, sounds. See `mahjongg/SCREENS.md`, `mahjongg/RULES.md` and `mahjongg/checks/README.md`. |
| The Perfect Palace (`perfectpalace`) | Review finished. **Waiting for the owner's choices.** |
| Tic-Tac-Toe (`tictactoe`) | Reviewed Dec 24. Now plays **Fade**, with computer players. Look: Temple of Embers. The board is a stand-in; the style test, art and full-screen screens are next. |
| Catan, Splendor, Paper.io | Reviewed Dec 24, nothing chosen yet. Each needs its own name and world. They still open Game Night's old lobby after START. |
| Dot Arena (`arena`) | **Retired Dec 24, 2026** by the owner after its review. No arcade cabinet. The code, tests and cabinet art stay, because it is the framework's real-time example. Don't rebuild it unless the owner asks. |
| Old Space Chase (`spacechase`) | Kept on purpose, with no arcade cabinet. Don't delete it until the owner asks. |

## Space Chase: follow-up fixes (Dec 24, 2026)

A panel of seven reviewers looked at the merged version and listed 25 items (numbers 23 to 47).
The owner approved seven ("Make all seven") and, for 24, "Save when paused".

- **23** A rematch after a saved race no longer freezes when a computer had a player's color: people keep theirs.
- **24** A paused race holds everyone's ship for 2 hours. The free host sleeps after about 15 idle minutes and
  forgets every race, so each pause also saves the race on the host's device (one slot, replaced each time,
  cleared when the race ends). If the race is gone, the host's page offers it; it opens with a new code.
- **25** A saved race starts with people missing: a computer flies for them. The host is asked first.
- **27** Launching while someone is choosing asks "Start without them?". They are told, not pulled in.
- **30** The victory screen fits a sideways phone, with the reason and the finishing order.
- **31** The board rests when nothing moves, and stops while paused.
- **26** Nobody takes a ship without a yes, except its own player back on the same device. The host is asked; everyone
  racing is asked if the host is away or doesn't answer in 20 seconds, and after 45 seconds the person is told nobody
  answered. The framework does the asking for every game; Space Chase draws the question in its own style.

Not approved, don't build without asking: 28, 29, 32 to 47.

## Space Chase: fix round (Dec 24, 2026)

Approved by the owner: "fix all 22 bugs and make the four improvements". How each part works now is in `shared/src/games/spacechase2/README.md`.

- A race now goes on when someone leaves, even with 2 players: a computer flies their ship and they can come back with the code.
- A card someone is reading waits up to 8 seconds (6 on Fast, 4 on Turbo), and everyone waits together.
- Continue on the winner's screen moves on only the player who taps it.
- When you pick a player, your own ship is last in the list.
- Lost connections: every game now keeps trying for as long as the seat is held, then offers Rejoin.

Ideas from the review that are **not approved**: three zones on the board (needs new art), faster races with 5 or 6 players, a stronger Afterburner or Tube Rider, card and ability wording, rematch changes, invite links. Several of these change how the game plays.

## Tic-Tac-Toe becomes Fade: decided so far

- **Rules:** three marks each, and a fourth makes your oldest vanish. Three in a row wins the round, first to three rounds.
- **From round 2** each round opens with two X and two O already on the board, picked only from layouts the solver proved fair.
- **Quitting** gives the other player the win. Losing signal pauses your clock, up to two minutes in total per match.
- **Computer opponents:** easy, medium and hard, starting on easy.
- **Look:** Temple of Embers. X is two crossed fire swords, O is a water serpent biting its tail, and the oldest mark cracks and crumbles. The owner wants really good generated images. The style test prompts are in `art-prompts/fade-style-tests.md`.
- **Chosen while building, easy to change:** 15 seconds a turn (then the game places a mark for you), at most 30 marks a round, at most 7 rounds.
- **Next:** pick the painting style, write the art list, then Fade's own full-screen title, waiting, match and results screens. The arcade cabinet still shows neon machinery and will need a new picture.

## Water Fight: open items

- **Dodge card:** the owner chose `dodge_a3_slide_under`, "customized to each specific player rather than this generic player". Each card shows the player's own fighter dodging, built from art we have. A3 is the backup when there is no fighter. First mockup: `art-prompts/images/personal_dodge_mockup.webp`. Built on pull request 64 from each fighter's dodge pose; a painted `card_dodge_<fighter>` would replace it. The rules keep it secret whether a block was a Dodge or a Wild, so other players see the same picture for both.
- **Art:** all of it is in: every card, 19 event scenes, every action word, the card back, the splash cards and the shop. `waterfight/ART_NEEDED.md` says how to replace a picture.
- **Font:** the owner picked option A, Knewave for headings and Barlow Condensed for small text. It's in the game.
- **Review fixes (Dec 24):** the owner approved numbers 1 to 8, 10, 12, 13 and 16 of the independent review, and they are built on pull request 64. That includes one rule change (no Triple Splash or Splash Zone with 2 players) and an Easy computer player. Numbers 9, 11, 14, 15 and 17 to 28 are not approved.
- **Long saves** open again now that the server takes bigger messages (pull request 67).
- **Not checked:** a real phone or iPad mini.

## The Perfect Palace: decided so far

- It was designed by a father and daughter. Protect its ideas and characters.
- Buying is too slow: "you have to purchase tons of items so we need to figure out how to make that faster". Direction the owner likes: pick the thing you want to build, and the game buys and builds everything under it in one tap, hiring missing staff right there. What you can afford comes first.
- Only a maybe: smaller numbers all around. That is a rule change to test first.
