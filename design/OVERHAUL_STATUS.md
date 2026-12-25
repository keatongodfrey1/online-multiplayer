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

## The order that works

1. Review the rules and gameplay. The owner approves changes by number.
2. Choose an art direction from small style tests.
3. Build and merge the rules.
4. Make a moving sample of the look.
5. Generate the art. Build the screens at the same time with stand-ins.

## Where each game is

| Game | State |
|---|---|
| Space Chase (`spacechase2`) | Built, merged and in the arcade. A deep review on Dec 24 confirmed 22 bugs, none of which crash or freeze a race. **Waiting for the owner to choose what gets fixed.** |
| Water Fight (`waterfight`) | New rules merged (#63). New comic-style screens are on pull request 64, with the 12 review fixes the owner approved. It merges after 71 and 67. Five art runs are left. |
| The Perfect Palace (`perfectpalace`) | Gameplay review in progress. Likely the next overhaul. |
| Tic-Tac-Toe (`tictactoe`) | Reviewed Dec 24. The owner chose a new version, **Fade**. Shared bugs first, then its rules. Look not chosen yet. |
| Catan, Splendor, Paper.io, Arena | Not started. They open Game Night's old lobby after START. |
| Old Space Chase (`spacechase`) | Kept on purpose, with no arcade cabinet. Don't delete it until the owner asks. |

## Space Chase: suggested next round

Not approved yet. None of it needs new art.

- Fix the 22 bugs. The biggest: the top bar and history reveal a roll before the dice land; the history is hidden with 6 players and on phones; one player leaving ends a 2-player race; the winner can miss the victory screen; a minute offline drops players at the menu with no message; a save can't be opened after one player draws a third 6-7 card.
- Rebuild the history: ship pictures, dice, from and to spaces, and "Since your last turn" at the top.
- Put signs on the board showing where each tube and black hole leads.
- Let players drag the board to look around, or tap a pilot to jump to their ship.
- Give the dice a bigger moment, with the total shown.

Later ideas: three zones on the board (needs new art), faster races with 5 or 6 players, a stronger Afterburner. The last two change how the game plays.

## Tic-Tac-Toe becomes Fade: decided so far

- **Rules:** three marks each, and a fourth makes your oldest vanish. Three in a row wins the round, first to three rounds.
- **From round 2** each round opens with two X and two O already on the board, picked only from layouts the solver proved fair.
- **Quitting** gives the other player the win. Losing signal pauses your clock, up to two minutes in total per match.
- **Computer opponents:** easy, medium and hard, starting on easy.
- **Order:** the shared bugs from the review, then the rules and computer players, then the look.
- **Still open:** the look. Mockups of Reactor, Monster Lockers and Temple of Embers are with the owner.

## Water Fight: open items

- **Dodge card:** the owner chose `dodge_a3_slide_under`, "customized to each specific player rather than this generic player". Each card shows the player's own fighter dodging, built from art we have. A3 is the backup when there is no fighter. First mockup: `art-prompts/images/personal_dodge_mockup.webp`. Built on pull request 64 from each fighter's dodge pose; a painted `card_dodge_<fighter>` would replace it. The rules keep it secret whether a block was a Dodge or a Wild, so other players see the same picture for both.
- **Attack cards:** Splash Zone, Giant, Soaker and Flash Flood still need pictures. Mega, Triple Splash and Golden are in.
- **Still to generate:** 19 event scenes, six action words, card back, two splash cards, shop background. Prompts are ready in `art-prompts/water-fight-cards-events.md`. The image generator hit its usage limit on Dec 24.
- **Font:** the owner picked option A, Knewave for headings and Barlow Condensed for small text. It's in the game.
- **Review fixes (Dec 24):** the owner approved numbers 1 to 8, 10, 12, 13 and 16 of the independent review, and they are built on pull request 64. That includes one rule change (no Triple Splash or Splash Zone with 2 players) and an Easy computer player. Numbers 9, 11, 14, 15 and 17 to 28 are not approved.
- **Long saves** open only once pull request 67 is in: it raises the server's message size. Every other change works without it.
- **Not checked:** a real phone or iPad mini.

## The Perfect Palace: decided so far

- It was designed by a father and daughter. Protect its ideas and characters.
- Buying is too slow: "you have to purchase tons of items so we need to figure out how to make that faster". Direction the owner likes: pick the thing you want to build, and the game buys and builds everything under it in one tap, hiring missing staff right there. What you can afford comes first.
- Only a maybe: smaller numbers all around. That is a rule change to test first.
