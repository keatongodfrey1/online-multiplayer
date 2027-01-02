# Checking the table in a browser

Start the game with `npm run dev`, then run these with Node (they need Playwright). Pictures land in `shots/`.

- `node fuzz.js 390x664 '{"seed":4,"official":true,"resize":true}'`: an impatient player taps everything, about twenty times a second, while the screen turns and changes size. Fails loudly on an error, says STUCK if the game stops, and at the end `same` must be true: the screen shows what the game holds.
- `node full.js 0 4` (then 1, 2 and 3): the fullest table, more than a real game allows, at 24 screen sizes. Nothing may overlap or leave the screen. Known and accepted: a few pixels between place cards at 320 and 360 wide and at 375x553.
- `node menus.js 0 4` (then 1, 2 and 3): every menu, lobby and score card screen at the same sizes, with 13-letter names. No button may lie on another, leave the screen or be squashed. Add `bad` at the end for pictures of the ones that fail.
- `node wins.js 0 3` (then 1 and 2): each player wins while the others show four groups, at 21 sizes. The winning hand, the words and the button stay clear of everything.
- `node coach.js`: the ten longest questions and the ten longest reasons the coach can give, at nine sizes. The words stay inside their paper.
- `node school.js 390x664` (or another size): every step of every lesson and practice game, with one slip in each. `node guided.js 390x664`: the first real hand by the coach's advice, to the end.
- `node weight.js`: how much a device fetches for the title and the menu, and whether anything shifts while pictures are slow.
- `PAINTED=1` before `full.js` or `wins.js` uses the computers' names, so their portraits are there.
- `node league.js`: two people at a table with the made-up card (see the first lines of the file for how to start the server). It also listens to everything the server sends and fails to find any line of the card in it.
- `node sounds.js`: the table is silent before the first tap and when switched off, and closes its sound when you leave.
- `node lookback.js 390x664`: plays the first hand badly on purpose, then goes through its look back.
- `node slip.js 1900`: takes a discard back after that many milliseconds, on the real server (without a password).
- `node two.js 1180x820 390x664`: two people on the real server. Set a table, join by code, play, refresh in the middle, lose the network, pause.

`fuzz.js` and `full.js` use `fake.js`: the real screens and the real rules engine in one page, without a server.
