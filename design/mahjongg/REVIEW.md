# Mah jongg rules half: what each reviewer said, and the numbers

Dec 25, 2026. Rules: `RULES.md`. Code: `shared/src/games/mahjongg/`, `server/src/games/mahjongg/`. Numbers come from `npx tsx scripts/mahjongg-sim.mts`, 23,500 hands.

## The league tournament director (is it right?)

- Every rule was checked against at least two sources. The five sources that open to machines were read first-hand; what changed because of it is in `RULES.md`.
- Corrected on the way: a called win can't be turned into a self-picked one by a joker exchange; only the wrong exposure goes back from a dead hand; when a missing pair or single makes a hand dead; nobody pays when three hands die by challenge; no courtesy pass when nobody passes on the last right.
- Eight differences from a table remain, each with its reason (`RULES.md`, section 13).
- Not checked: the League's printed rule book itself.

## The game designer (is the card fun, balanced, learnable?)

First version: one hand (Spiral Stairs) won 30% of all games and a dozen almost never. It was all groups of three, which are by far the easiest. 14 hands were changed.

**The Lantern Card**, 4,500 hands between four hard computers:

| Section | Hands | Concealed | Points | Wins |
|---|---|---|---|---|
| 2027 | 3 | 1 | 35 to 50 | 5.6% |
| 2468 | 6 | 1 | 25 to 40 | 9.3% |
| Any Like Numbers | 5 | 1 | 25 to 45 | 18.2% |
| Quints | 5 | 0 | 40 to 50 | 0.8% |
| Consecutive Run | 8 | 1 | 25 to 40 | 34.2% |
| 13579 | 6 | 1 | 25 to 50 | 11.8% |
| Winds and Dragons | 7 | 1 | 25 to 45 | 12.7% |
| 369 | 5 | 1 | 25 to 50 | 5.2% |
| Singles and Pairs | 5 | 5 | 60 to 75 | 1.6% |

0.8% ended with an empty wall. The most common hand, Petals and Steps, won 15.5%. 47 of 50 hands were won at least once. Even Pour, Odd Ladder and The Bridge weren't: they can be made (tests prove it), but the computers rarely find them worth trying. 12 hands (24%) are concealed.

**The First Light Card**, 1,500 hands: 0.4% empty walls, all 14 hands won. The most common won 21%, the pairs hand 0.4%.

How a hand goes:

| Four players | Nobody wins | Discards in a hand (middle 80%) | Self-picked | Jokerless |
|---|---|---|---|---|
| hard | 0.8% | 61 (37 to 86) | 50% | 2.6% |
| medium | 4.3% | 69 (41 to 98) | 42% | 2.3% |
| easy | 29.6% | 89 (62 to 108) | 29% | 0.9% |

**How long:** an estimate, not measured with people. Reckoning 15 seconds for a person's turn, 20 for a pass, 5 to decide about a tile, and the computers' real pace of about 2.7 seconds: one person with three computers takes 12 to 15 minutes a hand, four calm beginners 25 to 30, four quick players about 15.

## The software engineer (correct, safe from cheating and lost connections?)

- The matcher agrees with a slow second version, written separately, on 6,000 random racks against every hand (192,000 comparisons), and on 160 more in every test run.
- An outside reader looked for ways to break it and found 12 things, all fixed. The three that mattered:
  - **Every tile could be worked out.** The shuffle came from a small seed; the public dice and your own rack were enough to find it in 42 seconds. It now uses ChaCha20 with a 256-bit random key.
  - **An answer could be noticed.** Everybody received an update when somebody answered about a discard. Now not a single byte goes to the others, and a test checks that.
  - **An Official table could freeze** when somebody had shown all their tiles.
- Checking what really goes over the wire found one more: help at a League table carried whole card lines. Fixed, with a test that records every byte.
- Saved games are locked, so the host's device can't read other racks. The password is checked before a room exists.

## The teacher (can a complete beginner get anywhere?)

- **Advice works.** A stand-in beginner goes for the hand they have most tiles for, ignores the discards and overlooks 3 calls in 10. The same player following the helper 9 times in 10:

| Card and the three computers | Alone | With advice |
|---|---|---|
| First Light, easy | wins 20.5% | **44.3%** |
| Lantern, easy | 12.2% | 41.8% |
| Lantern, medium | 10.0% | 32.4% |
| Lantern, hard | 7.2% | 24.2% |

- With four equal players everyone wins 25% at most, so on the First Light Card a beginner without help holds their own against easy computers (they win 16% each). 69% of those hands end with a winner, 86% with advice. Four such beginners together: 70%.
- **The advice doesn't jump about.** After the Charleston, the hand it names first changes about once in a whole hand.
- Reasons name tiles you can see and never blame. When no hand can be finished any more, it says so.
- **One language.** Both cards use the everyday section names and the usual way of writing hands, so nothing has to be unlearned for a real card. Our hand names are extra and can be switched off.

## Computer players

One seat easy, one hard and two medium, 3,000 hands: easy won about 10%, medium 17 to 24%, hard 34 to 37%. They get exactly what a person in that seat sees. A test shuffles everything hidden and checks that no computer, advice or reason changes.

## The tester (what about everything going wrong?)

Tried in tests over real connections: refreshing, dropping, being away at the start, coming back on another device, leaving, a newcomer let in by the host, everyone gone, pausing, refreshing again and again to beat the clock, saving and loading at every step of whole games, damaged and forged saves, rubbish messages, a rematch. By hand: a whole hand in two browsers, tablet and phone size, with a refresh in the middle.

Not tried: real phones and tablets, a real League card file, Render itself, and real beginners.
