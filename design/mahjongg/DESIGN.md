# American Mah Jongg: design

Status: plan sent to the owner on Dec 25, 2026. **The look is Palm Terrace. No other screens until the owner approves the sample table.** The rules are in `RULES.md` (rules branch). If the two disagree, `RULES.md` wins.

Open `prototype/index.html` through any local web server to try the ideas: a playable coached hand, the card tools, quick help, and six screen sizes. It is a sketch of how things work, not production code, and its looks were turned down.

## The idea in five lines

1. You learn by playing. There is a real little game about six minutes in, and a first full hand in under half an hour.
2. Help belongs to a person, not to the table. A beginner and an expert can share a game.
3. The coach asks, then shows, and always answers "Why?".
4. The card of winning hands is a tool you can sort, filter and pin, not a wall of numbers.
5. The game never hides what happened, and never uses hidden tiles to help anyone.

Not affiliated with the National Mah Jongg League; the game says so on its title, on the card screen and on the printed sheet. Points only, never money. Our own card never copies a published card, its hands, layout or colors.

## Official game, help on top

The owner: "Make it as similar to the official game as possible... there is absolutely no reason to change anything from the official rules and card." So the official rules are the game. Everything for beginners is a layer that can be switched off.

One switch per table, **Learning** or **Official rules**:

| | Learning | Official rules |
|---|---|---|
| Calling a tile | The game asks whoever could use it, then waits | Everybody is asked about every tile, after the same short moment |
| Mistakes | Stopped, with the reason | They count, and a hand can be declared dead |
| No jokers | The game notices | The winner announces "jokerless", or isn't paid for it |
| Changing your mind | Take back your discard once a turn, until somebody reacts | Not once the tile is down |
| Help | Coach, closest hands, words on tiles | Rules help only |

Tiles, card, Charleston, calls, jokers and points are the same in both. At a Learning table each person still sets their own help, and each kind switches off alone.

Settled in `RULES.md`: speed never wins a tile. Every discard lies there for the same moment, all answers are collected, and anybody may say "Wait" once per discard, which holds it for 15 seconds. The next player taps the wall to draw, and the tile arrives once the discard is settled.

### The rituals

They are part of the game, so they stay, quick and lovely. Each takes a second or two, a tap hurries it, and reduced motion replaces movement with a short fade.

| Ritual | What you do or see |
|---|---|
| Roll for East | Everyone taps to throw two dice; highest is East |
| The walls | Four walls slide in; East's throw breaks one and the tiles come off from there |
| Draw and rack | Tap the wall, then slide or tap the tile onto your rack. The engine racks as it draws, so the screen shows two steps and sends one |
| Name the tile | The player's bubble says "two bam"; optional voices later |
| Pass | You push three tiles; all four passes glide at once |
| "Wait" and "I want that" | Two buttons that speak in your bubble |
| Lay it down | Groups tip over one by one, the hand is named, "jokerless" is called |

## The first evening

Times are estimates to test with the family. Everything can be stopped and resumed, and "I know how to play" skips it.

| Time | Step | What the player does |
|---|---|---|
| 0:00 | Two doors | "Teach me" or "I know how to play", chosen on each device |
| 0:30 | See a win | Tips over a finished hand: 14 tiles matching one pattern |
| 1:30 | Meet the tiles | Sorts a spilled handful by suit. The bird (1 Bam) and soap get their own moment |
| 4:00 | Groups and jokers | Builds a pair, a three and a four; a joker hops out of a pair |
| 6:00 | A little hand | Any four groups and a pair. No card, no Charleston, no calls |
| 11:00 | Read one line | Builds one line of the card in two different suits |
| 13:30 | The first pass | Keep, Maybe, Go; then right, across, left |
| 16:00 | First real hand | Prepared deal with three hands to aim for: Charleston, a call, a joker swap, mah jongg. The game says the deal is prepared |
| 26:00 | Look back | Three choices that mattered |
| 28:00 | The family table | No clocks, take-backs, the First Light Card (14 hands), a coach per person |
| Later | Your own League card | After a few wins: what is new on the real card, then a table for it |

Left out of the little hand on purpose: the card, Charleston, calling, joker swaps, scoring, hidden hands. Taught only when they first come up: stopping the second Charleston, blind passes, the courtesy pass, concealed hands, singles and pairs.

### The coach

| Setting | What it does |
|---|---|
| Guide me | Asks a question at each choice. "Show me" sorts tiles into Keep, Maybe, Go. "Why?" gives the reason |
| Hints only | Quiet until you tap "Hint" |
| Off | Says nothing. Illegal moves are still stopped and explained, unless the table is Strict |

- One idea at a time, about 15 words, about tiles you can see. Never "wrong", "you should have" or a win percentage.
- Buttons stay neutral until you ask for help. A bright "right" button gives the answer away.
- It works from one player's own view (`SeatView`), so it can't cheat.
- Mistakes are never shown to the table. The setting is private too.
- It offers less help as you need less (for example fewer suggested hands), but always asks first.
- It says "good choice, unlucky tile" when that is true.
- If you let go of a tile you could have used, it can tell you afterwards, once, with a reason why letting go might be right.

### The learning table

No clocks. You may take back your own last choice if no hidden tile was revealed and nobody has acted on it. In the solo prepared hand you may step back freely. Words on tiles start on, for each person, and the game offers to turn them off after about 20 quick, correct picks.

### Look back

At most three moments, each showing what you knew then. Choice and luck are kept apart. A wall game says how close you came. Your look back is private; you may share one moment with the table.

## Quick help

Always one tap away, as a sheet over the table. Closing it returns you to exactly the same place, with your selected tiles still selected. It opens on the page for the moment:

| At the table | Opens on |
|---|---|
| Charleston, vote, courtesy | Charleston |
| Somebody put a tile down | Calling |
| Your turn | My turn |
| Your turn and a joker can be swapped | Jokers |
| Hand over | Points |

Other pages: Tiles, Table talk.  `reference-sheet.pdf` is the version to print for a real table.

## The card

What makes real cards hard: tiny print, codes, and colors that look like suits but aren't.

The owner's direction: "Our card should be as close to the league card as possible." So our card speaks the game's ordinary language: the usual section names, digits, F, D, 0 and NEWS, spaces between groups, up to three colors, a short note in brackets, X or C, and points. The hands, layout, type and colors are our own. Never compare them with, or fill them from, a League card.

1. **Learn one line** in six taps: 14 tiles; groups; color means "same suit"; numbers can slide; where jokers fit; then the note, X or C, and the points.
2. **Color means "different suits", never which suit.** Our inks are purple, orange and teal, never the red, green and blue of the tiles. Each ink also has its own underline (single, double, dotted), so a line works without color.
3. **Help comes in layers over the plain line:** real tiles, hand names, how many to go, suit underlines. Each switches off by itself, per person, so a player ends up reading the plain line alone. The game may suggest taking one off; it never does it for you. Underlines can stay on for good, because for some people they are not training wheels.
4. **The whole card, folded.** Three panels, swiped on a phone and side by side on a tablet, with every section and the plain lines. The printed numbers are one example, as on a real card; the tiles below show your best version.
5. **Closest first.** Hands are sorted by tiles still needed. Hands that can't be called, or can't use jokers, rank lower because the count alone makes them look too easy. The real version should also use how many of the needed tiles are already gone.
6. **Filter** by one suit, several suits, flowers, winds and dragons, may call, pinned.
7. **Pin one or two.** The pin sits at the top of the table with its count. Tapping it shows solid tiles you have and faded ones you need.
8. **No single "best hand"** when several are close. The coach offers two and lets you choose.
9. Three hands in the first guided game, then the First Light Card (14), then the full card when a player asks. (The card is being rewritten in the rules chat; the prototype uses its first version of the learning card.).

## Two kinds of table

The owner wants both in the first complete version: our own cards, and a table where everyone holds a League card they bought.

**Choosing.** One question when a table is made, two big cards to swipe between:

- **Play with our card.** "The game shows every winning hand and can help you choose. Computer players can join."
- **Play with your own League cards.** "Each person needs a card they bought from the National Mah Jongg League. The game never shows its hands. You read your own card, and the coach can point you to the right place on it." Everybody who joins confirms "I have my card" before the deal.

**The bridge.** After a few wins with our cards, a short lesson: what stays the same (14 tiles, groups, one color for one suit, where jokers fit), what is new (many more hands in small print, notes beside lines, X or C, a new card each year), and what is now up to you (you find the line yourself). It uses our own hands as examples and never shows or describes a League hand. A no-help game with our card is the last step before it.

### The League table

The owner has the League's permission to use its cards' hands in this private, password-protected family game only. The game never shows the card. **No League hand goes into this repository**, its history, pictures, tests, logs or messages.

| | People judge (fallback) | The game judges (the plan) |
|---|---|---|
| Who checks a win | Each player, with their own card | The server |
| Computer players | No | Yes |
| Coach | Rules only | Rules, and directions to a line on your card |
| The card on screen | Never | **Never** |
| Our own small card | First lessons, lines shown in full | The same |

**Before the table opens,** one step per screen: the game's password (once per device), "I have a current League card" with a picture of a plain card in a hand, then a credit to the League, "not affiliated with or endorsed by the National Mah Jongg League", and a link to its store. The year of the card is named, so everyone holds the same one.

**Finding a line on a paper card.** The screen gives directions; the player reads the line. That trains the skill they need at a real table. Each step is one tap further, and any of them can be the last:

1. **Your tiles:** "You have a lot of even numbers." No section named yet.
2. **Which section:** "Look for a section about even numbers. Can you find it?"
3. **Which line:** "Third line down in that section." A plain drawing shows a blank card with one panel and one bar lit up. It holds no digits, colors or notes from the card.
4. **Check yourself:** "Read the line. Which of your tiles fit it?" The player taps the tiles they would keep. The coach says how many they found, and which of their own tiles they missed.

Then "Pin this line" keeps only its place ("Consecutive Run, line 3") and how close you are.

**What the coach may say**

- Which of *your own* tiles to keep, how close you are, and where to look on your card.
- "Your card says whether this hand may call. Look for the X or C at the end of the line."
- Why a call or a win is refused, by the rule and the place: "That group isn't in line 3. Count it again on your card."

**What it never does:** write out a line, its note or its points in advance; draw the full hand; or list the tiles you still need. Those lists would rebuild the card on the screen. "Two more to go" is enough, and the player finds which two on the card. After a win, the winner's own 14 tiles, the section and line, and the points are shown, as they would be at a real table.

**Less help over time:** place and count, then section only, then "Is there a better line?", then nothing. As everywhere, the player decides.

**Winning** keeps the ritual: lay it down, name it, call "jokerless". Others can still tap "Show me on my card", which gives the section and line. A refused win must say exactly why, because a wrongly refused win destroys trust.

**For the engineers to settle first**

- This repository is public. League hands can't be in it, in its history, in tests or in logs. They would live only on the server, supplied privately.
- The browser never receives the card data. The coach for this table therefore runs on the server and sends one player only the short answers above. (With our own card it can keep running in the browser.)
- Repeated questions must not add up to the whole card: hints only about tiles you really hold in a real game, and none for made-up hands.
- The password is checked by the server, not just hidden by the page. If it needs shared framework code, it goes to the main chat first.
- If the permission ever ends, the table goes back to people judging (below).

### Fallback: people judge the win

Only if the permission ever ends. People only, because computer players can't play a card they can't know.

**Winning there.** It should feel like laying your hand down, not filling in a form.

1. The winner's 14 tiles come forward. They tap between tiles to split them into groups, as on their card, and set the points with − and +.
2. The game checks only what it can know without the card: 14 tiles, groups already showing stay as they are, no joker in a pair or single.
3. "Lay it down": the groups tip over in front of everyone. Each player compares with their own card and answers "That's on my card" or "Can we look at that?" and may point at a group.
4. A question is friendly: talk, sort again, or take the win back. When everyone accepts, the game does the sums and notices a hand without jokers. The winner says whether it is a singles and pairs hand, where that pays nothing extra.

**Help there covers rules only.** The coach says: "I don't know what's on your card, so I can't tell you which hand to play. Ask me about any rule." Quick help works as usual. No closest hands, no pins, no Keep/Maybe/Go. The look back shows what happened, without judging choices.

## Practice

Kept: Keep, Maybe, Go; May I call this?; Joker or no joker?; What's missing? Each takes one to three minutes. "Name the tile" lives inside the Meet the tiles lesson.
Also kept: a gentle first opponent (slow, says tiles aloud, rarely calls, deals never rigged); a no-help game (no highlights, you spot your own calls and joker swaps).

Left out: vocabulary quizzes and speed matching (feel like school), streaks, coins and daily rewards (wrong reason to return), win percentages (beginners can't use them), side bets, a separate children's version.

Reasons to play again: a match of four hands so everyone is East once, a page of the hands you have won so far, opponents with habits to learn, and the bigger card.

## The table

`prototype/table.js` and `style.css` hold one layout that rearranges itself. Fullest case tested: 14 tiles in hand, four groups on every rack, a nearly full floor, coach open. That is more than the rules allow.

| Screen | Your tiles | Groups on racks | Layout |
|---|---|---|---|
| 375 x 667 | 47 px, two rows | 22 px | stacked |
| 390 x 664 | 47 px, two rows | 22 px | stacked |
| 667 x 375 | 44 px, one row | 20 px | racks left, floor right |
| 844 x 390 | 57 px, one row | 23 px | racks left, floor right |
| 768 x 1024 | 49 px, one row | 40 px | stacked, roomy |
| 1180 x 820 | 76 px, one row | 36 to 46 px | players around the floor |

- **Sorted floor.** A used tile lands in the middle, is named, then slides to its own place: Bams, Craks and Dots in rows with their matching dragons, then winds, flowers and jokers. Four small dots show how many of that tile everybody can see. A real loose pile of 90 tiles isn't readable on a phone.
- **Small tiles, large targets.** The whole rack row is the button. It opens the groups large, and swaps a joker when that is possible.
- **Suits have shapes:** two sticks, a cracked diamond, a ring. The number and shape are always in the corner. Color is never the only clue.
- To check on real devices: 844 x 390 loses width to the camera notch on some phones. The hand needs `env(safe-area-inset-*)` on both sides and still 44 px tiles, so there are about 180 px to spare.

## Who paints what

The image generator paints pictures: the bird, flowers, joker, bamboo, rings, cracks, tile backs, racks, places and people. **The game prints every number, letter, word and Chinese character.** Generators often draw those wrong, which would be both incorrect and careless. Craks, winds, and the red and green dragons therefore get a plain painted face with their traditional characters printed on it; the cracked diamond is only our extra corner mark for telling suits apart. The painted part must leave the top quarter of each tile face plain.

No dragons, lanterns, pagodas, brush lettering, "oriental" patterns or costumes. The game came from China, and the American version grew here from the 1920s: the looks draw on that American story, and the About page should tell both parts honestly.

## The look: Palm Terrace

Chosen by the owner on Dec 25, 2026: "I love palm terrace". The painting is `spacechase-art-incoming/palm_terrace.png`: a coral stucco terrace over the sea in the early 1960s, a scalloped awning, cane chairs, a woven table top, rattan racks with brass ends and ivory tiles with coral backs.

**Next step for the owner:** approve one sample table before anything else is built. It is in `sample/` and plays a real hand with the rules engine: a pass, drawing and racking, a call, and laying down the win.

| Part | Choice |
|---|---|
| Display type | Bodoni Moda italic: hand names, what players say, the win |
| Everything else | Jost, a Futura-like face from the same years, 13 px at the smallest |
| Tile numbers | Bodoni Moda in its sturdy small-size cut |
| Characters | LXGW WenKai TC, printed by the game |
| Colors | Ivory, warm linen, coral, brass, deep sea ink; green, blue and coral inks on tiles |
| Tile art | Traditional counts and arrangements, built from single sticks and rings |

All other screens and their art are planned in `SCREENS.md`.

Settled as defaults unless the owner says otherwise: used tiles sorted while learning and on phones, loose at official tables on iPads and laptops; named players with habits; the name Mah Jongg.

## Rules for everything that isn't a painting

The test for every screen: would it look at home on a beautiful real table set, and could a ten-year-old still play it without help?

**Type**
- Two families: one refined display face with real contrast between thick and thin, used large and seldom (title, hand names, the winning moment); one clear, quiet face for everything else.
- Display type never goes under 24 px, where thin strokes break up. Text people must read is 16 px or more, and tile numbers are always the clear face.
- Regular and medium weights. No heavy black lettering, outlines, drop shadows on words or all-capitals sentences.

**Color**
- One ground, one deep color for text, one soft support and one metal or jewel accent. The accent appears in one or two places on a screen, usually the thing to do next.
- Muted and slightly warm or cool, never candy-bright. Feminine comes from softness, proportion and detail, not from pink.
- Quiet never means faint: 4.5 to 1 for text, 3 to 1 for shapes that matter.

**Lines and surfaces**
- Hairlines of 1 to 1.5 px, and space, do the separating. No thick borders, no stacks of rounded boxes, no chunky bottom edges.
- Real materials where something is held: linen, glass, lacquer, porcelain, paper with a fine edge. One light direction for the whole screen, with soft, close shadows.
- Ornament is rare and fine: one engraved corner or a thin vine at a title, never a pattern behind text.

**Space**
- Let the table breathe. Player strips lose their boxes: a name, a thin line, and tiles resting on the table.
- Show less at once. The used-tile counts stay calm until a tile matters to you, then only that place comes forward.

**Buttons**
- Slim to look at, generous to touch: about 36 px tall drawn, 48 px to tap.
- One filled button at most; other choices are a fine outline or plain words with a hairline. Pressing softens the light a little; nothing bounces.
- When a filled button would give away an answer, both choices look the same.

**Tiles**
- Porcelain or ivory-toned faces, slim bodies, gently rounded corners, a soft highlight along the top edge and a beautiful back.
- Fine engraving filled with ink: slender bamboo with leaves, delicate rings, botanical flowers, an elegant bird, a joker drawn as an ornament and not a clown. Traditional characters for craks, winds and dragons.
- Suit colors are deep and refined, still clearly different in lightness, and shapes still tell suits apart. The corner number stays large. If elegance and reading disagree, reading wins.
- A chosen tile lifts and catches the light. No thick glowing outline; a fine gold edge and the lift together are enough.

**Movement**
- Slow to settle, never slow to answer: a tap responds at once, then things glide for 250 to 450 ms and ease out softly. No bounce, shake, pop or confetti.
- Passes glide like cards on linen. Tiles tip over one after another like a wave. The win is light moving through the room, petals or a glow, and the hand itself.
- Reduced motion uses short fades.

**The coach**
- No face, mascot or speech balloon. It is a small handwritten-feeling note, or a line of text with a fine ornament, that arrives beside the thing it talks about.
- Same words and steps as before: ask, show, why. Hints show as a small ribbon or thin mark on a tile, not a colored badge.
- Warm, short and grown-up. It talks to a child exactly as it talks to an adult.

**People and sound**
- Opponents are painted portraits with small changes of expression, in fine frames or none.
- Soft real sounds: porcelain on wood, a quiet shuffle, one clear note for your turn.

**Never**
- Pink for its own sake, hearts, bows, lace, glitter, curly script for things people must read, cute animals, cartoon faces.
- Anything that looks like a web page: rows of pills, cards with shadows, tabs across the top, long scrolling panels.
- Dragons, lanterns, brush lettering or costume (see "Who paints what").

## The points of view

The league player, the teacher, the first-time player (with a child) and the accessibility check were done as separate, independent reviews. The other five are this chat's own notes, taken one at a time.

- **Teacher.** Play within ten minutes. No timers. Don't light up the right tile. A wall game isn't failure.
- **League player.** Teach the League's rules, not house habits. A wrongly refused win or wrongly allowed call destroys trust. Beginners' worst habits: jokers in pairs, calling for a pair, showing tiles on a hidden hand.
- **Game designer.** The dull parts are waiting and wide-open choice. Keep computer turns short but visible, give each opponent a habit, and make the Charleston feel like a gift arriving. Match of 1 or 4 hands on a family evening.
- **UI and UX.** One question on screen at a time. The same action is always in the same place, above the hand. Never move the hand while someone is reaching for it.
- **Art director.** Tiles must be the brightest thing on screen. One material and one place, done well, beats five props. Show real wear, paint and light.
- **Children's learning.** Sorting and spotting come before words. Short turns. Give children an equal game with private help, never a baby version.
- **Accessibility.** Shape before color, words that can be turned on, no speed tests, 44 px targets, respect reduced motion, and spoken names for tiles.
- **Software engineer.** The server decides every rule. Coach, hints and look back come from one player's view, and can run in the browser. Teaching settings stay on the device; only "no clocks" and "take-backs" belong to the table.
- **First-time player.** Show me what winning looks like before I do anything. Explain each word where I meet it. Let me watch the other players' turns. Don't freeze after telling me off.

### Where they disagreed

| Question | Views | Settled as |
|---|---|---|
| When does the Charleston appear? | Teacher: after a simple hand. Brief and league player: it's part of the game | Little hand without it, then a guided hand with everything |
| Should the coach point at the tile? | First-time player: yes. Teacher: never | Ask first; "Show me" sorts groups of tiles, not one glowing answer |
| How do used tiles look? | League player and art director: a loose pile. UX and accessibility: can't be read | Sorted with counts. Owner may want a pile on iPad |
| A clock on calls? | League player: calls are quick. Teacher, engineer: no | The game asks and waits. A normal table may set a clock |
| Does waiting give away that someone can call? | League player: yes, it's a tell. Engineer: unavoidable if we only ask some | Same short beat after every discard, and "Waiting" never says for whom or why |
| How many hands on the first card? | Teacher: 3, then 8. Designer: enough to feel free | 3 in the guided hand, 14 at the family table |
| Stop illegal moves? | Teacher: yes, with the reason. League player: mistakes teach | Safety net is the default; Strict tables exist |
| Labels on tiles | Art director: clutter. First-time player: needed | On at first, per person, easy to turn off |

## Other apps

Read through search summaries only, not first hand, so treat this as a guide. Good: spare seats filled by computer players, suggested hands, short lessons, asking when a discard could help. Weak for beginners: coaches that name a tile without a reason, tiny tiles, short call windows, pressing Skip all the time, and lessons that are separate from the real game. Reviews also mention missed joker swaps going unmentioned and correct wins being refused.

## What the rules engine gives the screens

All of it is on the rules branch (checked at d67a91d):

- `help(view)`: suggestion, closest hands, a verdict and reason for each tile, call advice, joker swaps and risks. In the browser with our card; on the server, with short answers only, at a League table.
- `whyNot(view, action)`: the reason for every refused action, before sending it.
- Prepared deals, take-back, "Wait", drawing, the rolls for East and the break, and a private look back.
- For each hand: the plain line in pieces with suit letters, the bracket note, section, name and tip.

No shared framework change is needed for this plan so far. Any that appears goes to the main chat first.

## Choices waiting for the owner

1. The look: chosen, Palm Terrace. The sample table is waiting for the owner's approval.
2. How used tiles are shown. Recommended: sorted while learning and on phones; a loose pile at official tables on an iPad or laptop; a switch for either. (The page still shows the earlier pick.)
3. Characters or plain computer players. Recommended: three characters whose habits match how they play.
4. The name of the game. Recommended: Mah Jongg, with its own logo.
5. No longer needed: the game judges wins at League tables. (The fallback: everyone accepts, or the winner takes it back.)

## Next

The owner approves the sample table → the painted pieces drop in → screens, with stand-ins where art is missing.
