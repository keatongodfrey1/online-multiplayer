# American mah jongg: the rules we play

This is the rule book for the game in `shared/src/games/mahjongg/`. If the code and this page disagree, one of them is wrong: fix it.

**The official rules are the game.** A table is set to **Learning** or **Official rules**. Both play the same game; Learning adds help on top (section 12). Where a screen makes an official rule impossible or unfair, section 13 says what we do instead and why. Everything else that differs is a bug.

**Not affiliated.** This game isn't affiliated with, or endorsed by, the National Mah Jongg League. The League's yearly card is copyrighted. No hand from it is in this file, the code, the tests or anywhere else in this repository. The cards here are our own. A card the owner may use privately is read by the running server alone (`server/src/games/mahjongg/privateCard.ts`).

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

**A limit to know about:** SLO, LIFE, AMA, SCH and ORD were read first-hand on Dec 25, 2026, after a first version made from search summaries, and this page was corrected. TOUR and the League's own site refuse automated visitors, so what is said about TOUR is second-hand. The League's printed rule book was not read directly; we have it as quoted by SLO, LIFE and ORD. Entries marked **⚖** are where sources differ.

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

Here the computer shuffles and deals, so nobody can build, peek or miscount. The dice are rolled and shown.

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
- Several players may do it at once. If nobody passes three of their own, real tables use an "IOU" that is settled when the tiles come round (*LIFE art. 152, ORD*). Here everybody chooses at the same time, so nobody goes first and there's nobody to owe: the IOUs cancel, and everybody passes as many tiles as the player who offered the most (section 13).
- If nobody has a single tile to pass on the **last right**, the Charleston ends and play begins, without a courtesy pass. *AMA, ORD*

## 4. A turn

1. Draw a tile from the wall yourself (or take the discard, section 5).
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

**In our game** nobody has to be fast, because a slow phone must never cost anybody a tile:
- Every discard lies on the table for the same short moment, whoever can use it.
- The next player taps the wall to draw. Tapping early means "I don't want it": the tile comes as soon as the discard is settled.
- **Anybody may say "Wait"**, once per discard, whether or not they can use it. That holds the tile for 15 seconds, or until they decide. *AMA has the same "wait".*
- At an Official table everybody is asked about every discard. At a Learning table only people who could use it are.

### Two players want it ⚖

1. **Mah jongg beats an exposure**, even one that is already being laid down. *SLO, AMA, ORD, M4F*
2. Two mah jonggs, or two exposures: **the player whose turn would come first after the discarder gets it.** *LIFE art. 92 and 93, SLO, ORD*

The League has an exception: a player further away keeps the tile if they had already put it on their rack or shown tiles from their hand (*LIFE art. 92 and 93, SLO*). ORD doesn't accept it for mah jongg. It rewards speed, so it can't come up here: answers are collected first and then decided by rules 1 and 2 (section 13).

### Changing your mind

- You may take back a call until the discard is on your rack or you have shown tiles. After that you must make the exposure. *LIFE art. 21, AMA.* Here that moment is when it's settled who gets the tile.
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
- But if the tile you **called** had already completed your hand, it isn't self-picked, whatever you exchange before you declare. Its discarder pays as usual. *SCH*
- Never the other way round: you can't take a tile and leave a joker. *SLO*
- You may still change the exposure you called this turn, with tiles you had before. **The joker you have just exchanged can't go into it.** *ORD C-6 and J-15, quoting the League's rule book and its January 2025 bulletin.* ⚖ AMA fixes the whole exposure once you exchange.

**From a dead hand:** until somebody declares a hand dead, every joker on it can be exchanged, and an exchange already made stands. Afterwards, jokers in exposures that were right can still be exchanged. The exposure that was wrong goes back into the rack, and its jokers are gone. A right exposure stays up even if it was made after the wrong one. *ORD; LIFE art. 38, 180 and 303 (a League letter of Dec 10, 2026); SLO columns 783 and 798.* ⚖ SLO and AMA send later ones back too when together they fit no hand.

## 8. Winning

- Your 14 tiles must match one hand on the card **exactly**: right tiles, right group sizes, right suits. Different colours on the card mean different suits, whichever you like.
- A hand marked **X (exposed)** may have called groups. It may also be all hidden; that pays nothing extra. A hand marked **C (concealed)** may only call its last tile. *SCH, M4F*
- The winner names the hand. With jokers, 14 tiles can match two; you get the one you named. If you name none, you get the one worth more.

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
- It doesn't count either for a hand that needs jokers (some quints), but such a hand can't be made without one. *SLO*
- **The winner must announce "jokerless"**, or it isn't paid. *M4F, LIFE.* A Learning table notices it for you.
- **A dead hand pays like everybody else.** *ORD, AMA*
- East pays and earns the same as the others. *M4F*
- Tournaments score differently (25 points a win and so on, *TOUR*). We play the home rules.

## 10. No winner

If the wall is empty and the last discard isn't called, it's a **wall game**. Nobody pays. *LIFE art. 302, SCH.* The last discard can be called like any other. *LIFE art. 107*

"Hot wall" and "cold wall" rules, near the end of the wall, are table customs, not League rules (*SLO FAQ 19*). We don't use them. Neither do we use a "pie" (a limit on losses), a kitty, or betting.

## 11. Who is East next

**The deal moves to the right after every game**, whoever won, East included, and after a wall game. *LIFE art. 302, SCH, M4F.* ⚖ Some web pages say East keeps the deal after a win. That's the Chinese and Japanese rule.

A **match** is a set number of hands: 1, 4 (everyone is East once), 8 or 16. Most points wins. A tie goes to the player with more mah jonggs, and then it's shared.

## 12. Learning, or Official rules

One switch per table.

### Learning (the default)

The official rules, with a helping hand. The game doesn't let you do something illegal, and says why in plain words, so no hand is ever declared dead. In particular it stops:
- a joker in a pass, a pair or a single
- a call without enough matching tiles
- **an exposure that no hand on the card can use**, or that only a concealed hand could use
- "mah jongg" when it isn't

It also notices "jokerless", tells you alone when your hand can't be finished any more, and lets you take back your discard once a turn, until somebody calls it or the next player draws. A computer waits about two and a half seconds before it draws after a person's discard, whoever could use the tile. It also lets you let go of a tile you have just called, until you put one down: the group goes back into your rack, and the others may still have the tile. At a real table, that would be too late (see section 6), and with Official rules it is.

### Official rules

The game lets you make these mistakes, and they cost what they cost at a table:

- **A wrong exposure**: tiles that don't match, or that fit no hand you could still make. You can put it right until you discard, and nobody can challenge it before that.
- **Declared dead.** Any other player whose hand is alive may challenge a hand, using only what everyone can see. You can't declare your own hand dead. *AMA, ORD, TOUR.* A hand is dead when:
  - its exposures are wrong, or fit no hand on the card together, or
  - **every** hand they fit still needs a **pair or a single** that can't be made: three of the four tiles are already face up for a pair, all four for a single (for flowers, all but one, or all). *SCH, ORD.* Groups of three or more never count, because jokers could fill them. A tile that was just discarded isn't gone until that's settled.
  - A player who shows nothing can't be challenged.
- **A wrong challenge** costs the challenger **twice the cheapest hand on the card**, paid to the other player. *SLO, SCH.* With 25 as the cheapest that's the 50 that *AMA and ORD* name. After three wrong ones in a hand you can't challenge any more (ours, against pestering).
- **A dead player** doesn't draw, discard, call, exchange or win, and still pays the winner. *AMA, ORD.* The others play on.
- **False mah jongg.** Declaring shows your hand. If it's wrong your hand is dead. Your tiles go back into the rack, correct earlier exposures stay up, and play goes on to your right. *LIFE art. 55 and 197, AMA, ORD.* (Saying it and taking it back **before** showing any tile costs nothing. Here that is the "are you sure?" step.)
  - If it was called on a discard, another player who needs that tile for mah jongg may still have it. It can't be taken for an exposure any more. *LIFE art. 197*
- **Only one live hand left.** After a false mah jongg, the player who made it pays the last one double the value of the hand they were trying for (*ORD, AMA*); we use the hand on the card closest to their tiles, the cheapest if several are. If the hands died by challenge, the game ends and nobody pays. *AMA*

**The wrong number of tiles.** At a table, holding too many or too few once East has discarded makes a hand dead (*SLO, ORD, AMA*). Here the computer hands out the tiles, so it can't happen. The game still teaches it.

## 13. Where we differ from a table, and why

| At a table | Here | Why |
|---|---|---|
| The next player closes the chance to call by racking | Every discard lies there for the same moment, everybody's answer is collected, "Wait" holds it. Then the next player gets the tile they tapped for | Otherwise the better connection would win the tile |
| Of two equal callers, one who already laid tiles down keeps it | The one whose turn comes first gets it, always | The same: it's a rule about who was faster |
| Racking is a step of its own | Drawing racks the tile | Racking only matters for closing the call, which is already settled when you draw |
| A blind pass with nobody going first is settled with an IOU | The IOUs cancel | All four choose at once. Everyone ends with the same number of tiles |
| You can hold the wrong number of tiles, misname a tile, drop or peek at one, draw ahead, throw in your hand | None of that can happen | The computer deals and draws |
| People build and break the wall | Dice are rolled for East and for the break, and shown; the tiles are shuffled by the computer | So nobody can know where a tile is |
| A match has no fixed length | 1, 4, 8 or 16 hands, points added up | A game has to end somewhere |
| No clocks | Optional clocks, off by default. Somebody who loses the connection is played for after 15 seconds | So that one person can't stop the game |

**What a pause can still tell you.** When everybody has answered, a discard is settled after the same moment, whether nobody could use it, a computer could, or a person answered quickly. But at a Learning table without a clock the game waits for a person who could use the tile, so a longer pause means somebody is thinking about it. The same is true at a real table. "Wait" is there for everybody, so it needn't mean anything. At an Official table everybody is asked every time, so there a pause tells you nothing.
