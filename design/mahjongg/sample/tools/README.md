# Building the sample's art and engine

Stand-ins made from the chosen painting, until the painted pieces arrive. Replace the inputs, run the same steps.

1. `python3 assets.py` clears the table in `palm_terrace.png` and makes the terrace for each kind of screen, the woven cloth and the rack strip.
2. `node sprites.js` (needs Playwright and web fonts) draws every tile face, the blank tile bodies, brass and palm shadow into `shots/`. Then `python3 pack.py` packs them into `../art/`.
3. `npx esbuild entry.ts --bundle --format=iife --global-name=MJ --outfile=../engine.js` bundles the real rules engine. It needs `shared/src/games/mahjongg` from the rules branch.

Counts and arrangements of sticks and rings are the traditional ones. Numbers, letters, words and Chinese characters are printed by the game, never painted. Fonts: Bodoni Moda, Jost and LXGW WenKai TC, all under the Open Font License.
