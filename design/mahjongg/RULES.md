# American mah jongg: the rules we play

This is the rule book for the game in `shared/src/games/mahjongg/`. If the code and this page disagree, one of them is wrong: fix it.

**Not affiliated.** This game isn't affiliated with, or endorsed by, the National Mah Jongg League. The League's yearly card is copyrighted. We don't use it or copy it, in this file, the code or the tests. We play with cards of our own.

## How the rules were checked

Each rule names at least two sources. The words in *italics* after a rule are the source codes below.

| Code | Source |
|---|---|
| **SLO** | Tom Sloper, FAQ 19 and his weekly column and Q&A board, which quote the League's rule book and yearly bulletins: `sloperama.com/mjfaq/mjfaq19.html`, `sloperama.com/mahjongg/` |
| **LIFE** | Mahj Life's numbered articles, which quote the League's written answers and *Mah Jongg Made Easy* (2024): `mahjlife.com/wiki/` |
| **AMA** | American Mah Jongg Association guide: `guide.americanmahjonggassociation.com` |
| **TOUR** | Standardized National Mah Jongg Tournament Rules, on `mahjongg.org` |
| **M4F** | Mahjong 4 Friends rule guides: `mahjong4friends.com/guides/` |
| **SCH** | School of Mahjong rule guides: `schoolofmahjong.com/guides/` |
| **ORD** | Order of the Tile, rules by number: `orderofthetile.com/rules/` |
| **WIKI** | Wikipedia, *American mahjong* |

**A limit to know about:** the work was done on a machine that couldn't open these sites directly. The sources were read through a search service that quotes and summarises the pages, on Dec 25, 2026. The League's own printed rule book was not read first hand; we have it as quoted by SLO and LIFE. Somebody who owns *Mah Jongg Made Easy* should check the entries marked **⚖ sources differ**.

## 1. The tiles

- **152 tiles.** Three suits (bams, craks, dots) numbered 1 to 9, four of each: 108. Four each of North, East, West and South: 16. Four each of the red, green and white dragon: 12. **8 flowers** and **8 jokers**. *SCH, LIFE art. 111, M4F*
- Flowers are all the same tile. Any pictures or numbers on them mean nothing, and they are played like any other tile. *SCH, M4F*
- Each dragon belongs to a suit: **red with craks, green with bams, white with dots.** *SCH, M4F*
- **The white dragon ("soap") is also the zero**, in year hands for example. As a zero it has no suit and goes with any suit. It's still one of the same four tiles. *SCH, ORD*

## 2. The deal

- Each player builds a wall 19 tiles long and 2 high (4 × 38 = 152). *SCH, SLO*
- East deals. Players take four tiles at a time, three times. Then East takes two (the first and third on the top) and everyone else takes one. **East has 14, the others 13.** *AMA "Dealing tiles", ORD, M4F*
- **East plays first by discarding, without drawing.** *AMA, ORD*
- The first East is chosen by dice, highest roll. *ORD, M4F*
- If East is dealt a complete hand, East may declare it before the Charleston and it pays as self-picked. *LIFE art. 41, ORD.* (Tournaments pay no bonus for it, *TOUR*.)

In our game the walls are shuffled and dealt by the computer from a seed, so nobody can build, peek or miscount.

## 3. The Charleston

Play goes to the **right** (counterclockwise): the player on your right plays after you.

1. **First Charleston, compulsory:** three tiles to the **right**, three **across**, three to the **left**. *AMA, LIFE, TOUR, WIKI*
2. **Second Charleston, optional:** **left, across, right**. It happens only if nobody objects. **Any one player can stop it**, needs no reason, and must say so before anyone looks at the tiles of the second Charleston. *LIFE art. 118 and 179, ORD, AMA.* (Some pages say "all four must agree". That's the same rule.)
   - We ask all four players after the first left pass, before any tile moves. One "stop" stops it. Once it starts it must be finished. *LIFE art. 193, AMA*
3. **Courtesy pass, optional:** you and the player across may swap 0 to 3 tiles. **The smaller number wins.** It's allowed even when the second Charleston was stopped. *LIFE art. 119, SCH, M4F*
   - You choose your tiles in order. If the other player wants fewer, only your first ones go.

**Jokers are never passed**, in any pass, including the courtesy. *WIKI, SCH, M4F, ORD*

**The blind pass** ("stealing"): on the **last pass of each Charleston** (first left, last right) you may pass 0, 1 or 2 of your own tiles and make up the three with tiles that are arriving, **without looking at them**. *LIFE art. 128, SCH, M4F, ORD*
- The computer picks which arriving tiles go on, at random. You never see them.
- Several players may do it at once. If nobody passes three of their own, real tables use an "IOU" that is settled when the tiles come round (*LIFE art. 152, ORD*). **Our way of settling it:** the IOUs cancel, so everybody simply passes as many tiles as the player who offered the most. If everyone passes everything blind, nothing moves. Each player ends with the same number of tiles as with the IOU.

## 4. A turn

1. Draw a tile from the wall (or take the discard, section 5).
2. If you like, exchange jokers (section 7).
3. Declare mah jongg, or discard one tile. You're back to 13.

The turn passes to the right. After a discard is called, play goes on from **the caller's** right, so players can be skipped. *AMA, WIKI*

## 5. Calling a discard

Only the **last** discard can be called.

**For an exposure**, to make a pung (3), kong (4), quint (5) or sextet (6) of the same tile:
- You use the discard and at least two tiles from your rack: matching tiles, jokers, or both. The discard and two jokers is allowed. *M4F, SCH, LIFE art. 4*
- The group goes face up on your rack and you discard. You don't draw.
- **Never for a pair, a single, or a mixed set** such as N-E-W-S or a year, unless that tile gives you mah jongg. *ORD, SCH, LIFE art. 178*
- **Never if your hand is concealed**, unless that tile gives you mah jongg. *SCH, LIFE art. 77, ORD*

**For mah jongg** you may call any discard, including one that finishes a pair, a single or a concealed hand. *LIFE art. 178, SCH, ORD*

**A discarded joker is dead.** Nobody can call it, not even for mah jongg. *AMA, SCH, SLO*

### Until when? ⚖

At a table, the chance to call opens when the tile is named or put down. It closes when the next player **racks** the tile they drew (on the slope of the rack, not tapped on it), **discards**, **declares mah jongg** or **exchanges a joker**. Drawing and looking doesn't close it. *SLO FAQ 19, AMA FAQs, TOUR*

**In our game** nobody has to be fast. After each discard the game asks everybody who could call it. The next player draws only when all of them have answered (or their clock, if the table has one, has run out). Speed and connection never matter.

### Two players want it ⚖

1. **Mah jongg beats an exposure**, even one that is already being laid down. *SLO, AMA, ORD, M4F*
2. Two mah jonggs, or two exposures: **the player whose turn would come first after the discarder gets it.** *LIFE art. 92 and 93, SLO, ORD*

The League has an exception: a player further away keeps the tile if they had already put it on their rack or shown tiles from their hand (*LIFE art. 92 and 93, SLO*). ORD doesn't accept it for mah jongg. It rewards speed, so it can't come up here: answers are collected first and then decided by rules 1 and 2.

### Changing your mind

- You may take back a call until the discard is on your rack or you have shown tiles. After that you must make the exposure. *LIFE art. 21, AMA.* In our game: until the game has settled who gets the tile.
- **You may change the exposure until you discard**: add or take back tiles from your rack, but the called tile stays. After your discard it's fixed for good: a pung never grows into a kong later. *LIFE art. 6, M4F, SCH*

## 6. Jokers

- A joker stands for any tile in a group of **three or more** of the same tile. **Never in a pair, never as a single tile** (so never in N-E-W-S or a year). *SLO, SCH, ORD, M4F*
- Any number of jokers may be in one group. *LIFE art. 4, SCH*
- You may discard a joker. It's then dead (section 5).

## 7. Exchanging a joker

- **On your turn**, after you have drawn, or after you have called a tile and made the exposure, you may give the real tile and take the joker from **any exposed group on the table: another player's or your own.** *SLO FAQ 19, LIFE art. 45, TOUR*
- As many as you like in one turn. *LIFE art. 78*
- Playing a concealed hand doesn't stop you from doing it. *LIFE art. 77*
- If it completes your hand, it counts as **self-picked**: everybody pays double and nobody counts as the discarder, even if you had called a tile that turn. *LIFE art. 45, ORD*
- Never the other way round: you can't take a tile and leave a joker. *SLO*
- **Our ruling ⚖:** a joker you exchange can't be added to the exposure you made this turn. SCH and AMA say so. One quiz of League rules lists the exchange before the exposure. So once you exchange, this turn's exposure is fixed.

**From a dead hand:** jokers in exposures that were right **before** the hand was declared dead can still be exchanged. The exposure that killed the hand goes back into the rack, and its jokers are gone. If the hand was a concealed one, all of it goes back. Until somebody declares it dead, everything on it can be exchanged. *SLO columns 783 and 798, LIFE art. 38 and 180, AMA*

## 8. Winning

- Your 14 tiles must match one hand on the card **exactly**: right tiles, right group sizes, right suits. Different colours on the card mean different suits, whichever you like.
- A hand marked **X (exposed)** may have called groups. It may also be all hidden; that pays nothing extra. A hand marked **C (concealed)** may only call its last tile. *SCH, M4F*
- With jokers, 14 tiles can sometimes match two hands. You get the one worth more. *(Our ruling: at a table the winner names the hand.)*

## 9. Points

We use points, never money. The card gives each hand a value.

| How it was won | The discarder | Each other player |
|---|---|---|
| On a discard | 2 × | 1 × |
| Self-picked (drawn or by joker exchange) | – | 2 × |
| **Jokerless** on a discard | 4 × | 2 × |
| **Jokerless** self-picked | – | 4 × |

*SLO, M4F, LIFE art. 151, WIKI "Scoring in Mahjong"*

- **Jokerless** means no joker in the finished hand. It counts even if you had one and exchanged it. *LIFE art. 151, M4F.* It **doesn't count** for hands that can't use jokers at all (singles and pairs). *M4F, LIFE, SCH*
- At a table you must announce it. The game does it for you.
- **A dead hand pays like everybody else.** *ORD, AMA*
- East pays and earns the same as the others. *M4F*
- Tournaments score differently (25 points a win and so on, *TOUR*). We play the home rules.

## 10. No winner

If the wall is empty and the last discard isn't called, it's a **wall game**. Nobody pays. *LIFE art. 302, SCH.* The last discard can be called like any other. *LIFE art. 107*

"Hot wall" and "cold wall" rules, near the end of the wall, are table customs, not League rules (*SLO FAQ 19*). We don't use them. Neither do we use a "pie" (a limit on losses), a kitty, or betting.

## 11. Who is East next

**The deal moves to the right after every game**, whoever won, East included, and after a wall game. *LIFE art. 302, SCH, M4F.* ⚖ Some web pages say East keeps the deal after a win. That's the Chinese and Japanese rule.

A **match** is a set number of hands: 1, 4 (everyone is East once), 8 or 16. Most points wins. A tie goes to the player with more mah jonggs, and then it's shared. *(Ours; the League has no rule for a match at home.)*

## 12. Mistakes

A table chooses one of two ways.

### Safety net (the default)

The game doesn't let you do something illegal, and says why in plain words. No hand is ever declared dead. In particular it stops:
- a joker in a pass, a pair or a single
- a call without enough matching tiles
- **an exposure that no hand on the card can use**, or that only a concealed hand could use
- "mah jongg" when it isn't

### Strict, like a real table

The game lets you make these mistakes:

- **A wrong exposure**: tiles that don't match, or that fit no hand you could still make. You can put it right until you discard.
- **Declared dead.** Any other player whose hand is alive may challenge a hand, using only what everyone can see. You can't declare your own hand dead. *AMA, ORD, TOUR*
  - Right: the hand is dead. The wrong exposure goes back into the rack (section 7).
  - Wrong: the challenger pays the other player **50 points**. ⚖ *AMA and ORD: 50 cents. TOUR: a zero score instead.*
- **A dead player** doesn't draw, discard, call, exchange or win, and still pays the winner. *AMA, ORD.* The others play on.
- **False mah jongg.** Declaring shows your hand. If it's wrong your hand is dead. Your tiles go back into the rack, correct earlier exposures stay up, and play goes on to your right. *LIFE art. 55 and 197, AMA, ORD.* (Saying it and taking it back **before** showing any tile costs nothing. In our game that is the "are you sure?" step.)
  - If it was called on a discard, another player who needs that tile for mah jongg may still have it. It can't be taken for an exposure any more. *LIFE art. 197*
- **Only one live hand left.** The player whose mistake it was pays that player double, and the game is over. ⚖ *ORD and AMA: double the value of the hand they were trying for.* We use the hand on the card closest to their tiles (the cheapest, if several are).

**The wrong number of tiles.** At a table, holding too many or too few once East has discarded makes a hand dead (*SLO, ORD, AMA*). Here the computer deals and draws, so it can't happen. The game still teaches it.

Also left out because they can't happen on a screen: misnaming a tile, dropping tiles, drawing ahead of your turn, looking at blind tiles, and throwing in your hand early.

## 13. How our game differs from a table, in one list

1. Calls are collected and then decided by the rules, not by who is first.
2. The blind-pass IOU is settled by cancelling (section 3).
3. You draw automatically once nobody wants the discard.
4. Jokerless is noticed for you, and you get the better of two matching hands.
5. Points instead of money.
6. The card is our own.
