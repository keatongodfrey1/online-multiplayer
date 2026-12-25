# Water Fight rules

2 to 5 players, about 6 to 15 minutes. **Be the last player with hearts.** Card, event and fighter
wording lives in `constants.ts`, and the in-game ❓ help shows all of it.

## Modes (the host picks)

| | Lives | Event cards | Free shop cards each | Shop price |
|---|---|---|---|---|
| Quick | 3 | 6 | 1 | 4 coins |
| **Normal** (default) | 4 | 8 | 1 | 4 coins |
| Chaos | 4 | all 19 | 3 | 3 coins |

Fighters are on by default and can be turned off.

## Setup

- Everyone starts with 4 cards, always including a Balloon and a Dodge, plus the free shop cards.
- Everyone rolls 2 dice. The highest goes first; ties roll again. Everyone except the first player
  gets 1 extra card.
- With 2 players, Triple Splash and Splash Zone are left out, both dealt and in the shop: they need two
  opponents.

## Your turn

1. Draw 2 cards. An Event happens as soon as you draw it.
2. In any order, you may play one Support card, visit the shop once, and use your fighter's move once.
3. Attack, or pass and draw 1 card. That ends your turn.
4. Discard down to 8 cards.

## Attacking

- Throw a Balloon at someone, then draw a splash card: it says hit or miss.
- On a miss you may play a Power Throw or Wild to turn it into a hit.
- On a hit the target may block with a Dodge, Umbrella, Wild or Water Wall. You may push through a
  block with a Power Throw or Wild, and they may block again. Nothing
  answers a Wild or a Water Wall.
- If a throw is Redirected back at the thrower they may block it, but they are never asked to push
  through their own block or to rescue the throw.
- Big attacks (Mega, Giant, Golden) and Flash Flood skip the splash draw.
- Soaker, Launcher, Triple Splash and Splash Zone are added to a throw. All but the Launcher also
  work with big attacks.

## Shop

- Two cards from each of the three stalls are face up for everyone. A bought card is replaced.
- Pay by selling cards from your hand: Treasure 2 coins, Balloon 1, Wild 5. You choose what to sell
  and there is no change.

## Storm Clouds

Lose your last heart and you become a Storm Cloud. Each turn you throw a free balloon at a random
player. Land 2 hits and you return with 1 heart, once per game.

## Sudden-Death

If one Event would knock out everyone left at once, those players stay in with 1 heart and
only single-target hits count from then on.

## Fighters

Each fighter goes to one player. Anyone who doesn't pick gets a random one. In a 2-player game every
move works once.

| Fighter | Move | Uses (3+ players) |
|---|---|---|
| Striker | Cannonball | 2 |
| Guardian | Water Wall (on defense) | 1 |
| Trickster | Sticky Fingers | 2 |
| Speedster | Quick Hands | 2 |
| Survivor | Second Wind | 1 |
| Tycoon | VIP Pass | 2 |

## Clock

45 seconds for a turn, 15 for an answer. When it runs out the game picks the gentlest choice.
Other people dropping out or coming back never changes the clock.

## Leaving and computer players

- Lose your connection and the table waits about 15 seconds before passing for you. Your cards stay yours.
- Leave for good and a computer player takes your seat, with 2 players too. Come back with the code and
  you get your own seat back. The fight ends when nobody is left, and a win already won is kept.
- Computer players lean toward whoever has the most hearts, with some luck. The host can add an Easy one,
  which shops, blocks and uses its fighter's move less often.

## Checking the balance

Change a number and re-run many games with `SmartPolicy` (`engine/policies.ts`) in every seat. At the
time of writing each fighter wins 22 to 28% of 4-player Normal games (25% is even) and 45 to 55% of
2-player ones. The first knock-out comes around turn 17 of 24 with 4 players.
