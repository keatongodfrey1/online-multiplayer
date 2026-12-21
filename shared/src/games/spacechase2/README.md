# Space Chase (v2): `spacechase2`

The rules engine for the new Space Chase. The game design lives in a separate repo, **keatongodfrey1/Space-Chase**. Attach it when working on this game:

- `design/GAME_DESIGN.md`: source of truth for rules, settings, board, cards, abilities, ships and color schemes, and the status / next steps list
- `design/STYLE_GUIDE.md`, `design/ASSET_CHECKLIST.md`, `design/prompts/`: art style, the list of images still needed, image-generator prompts
- `design/balance-sim/`: Python simulator used to balance cards, board and abilities

Rule rulings decided with the owner (Dec 20, 2026), beyond the design doc:
- Shield Generator is a block-or-keep choice (prompt), never automatic; it can block any black hole, including one you land on with your own roll.
- Fighter Jet: if the target blocks, the target stays put but the attacker still goes forward 3.
- Space Suit doubles only the holder's own movement from their next card (not attacks they play, not dice).
- Tractor Beam, Warp Swap and EMP Blast: free action, once per turn, before rolling or drawing; doubles and extra turns count as new turns.

Online-play decisions (Dec 21, 2026), for the room (phase 2):
- A player who leaves and doesn't reconnect within the framework's grace period is taken over by an Easy bot; if they rejoin they get their ship back.
- Choice timer defaults to 60 s (options Off/10/20/30/45/60; the host can change it). On timeout the game plays for that player: it rolls, picks a random legal target/option, and answers Shield prompts with Keep (`defaultAction`).
- Satellite's peek and the deck order are private to the drawer (others only see that the deck is being rearranged).
- The game ends as soon as one ship reaches 100; everyone else is ranked by position (`standings`).

The old game (`spacechase`, and `Space Chase/` at the repo root) is reference only and will be removed once this one is playable.
