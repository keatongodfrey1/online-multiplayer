# Building the sample's art and engine

The painted pieces are in `spacechase-art-incoming/mahjongg_palm_terrace_1.zip` on main. When a picture is redone, run the same steps again.

1. Unzip the pictures into a folder, then in this folder: `python3 import_art.py <folder> ../art pieces`. It evens out the cloth, makes the terrace for each kind of screen, trims the cut-outs, lengthens the rack so it fits any width, and prepares the pictures for the tile faces.
2. `node sprites.js` (needs Playwright and web fonts) draws every tile face into `shots/`, then `python3 pack.py` packs them into `../art/`.
3. `npx esbuild entry.ts --bundle --format=iife --global-name=MJ --outfile=../engine.js` bundles the real rules engine. It needs `shared/src/games/mahjongg`.

What was changed on the painted pieces, and why: tile faces are a touch brighter than the cloth they lie on; the bamboo uses the stalk without its leaves, filled with a light tint and with stronger lines; medallions are filled the same way; bird and joker are lighter, because they closed up on a phone; the leaf on the tile back is a little deeper.

`terrace_low.webp` (sideways phones) is still cut from the wide terrace, until its own painting arrives.

Counts and arrangements of sticks and rings are the traditional ones. Numbers, letters, words and Chinese characters are printed by the game, never painted. Fonts: Bodoni Moda, Jost and LXGW WenKai TC, all under the Open Font License.

## The second run

The paintings are in `spacechase-art-incoming/mahjongg_palm_terrace_2.zip` on main. `python3 import_art2.py <run 2> <run 1> ../../../../client/public/games/mahjongg` makes everything from them: the garden steps for the title, the table for sideways phones, the evening (put together for phones and upright iPads exactly like the day, so one fades into the other), four moods each of Junie, Mae and Otis, stationery, petals, bell, marker, and dice with our own pips on the painted ivory.
