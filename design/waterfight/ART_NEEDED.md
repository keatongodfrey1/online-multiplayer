# Water Fight: art still needed

Everything here has a clean inked stand-in today, so nothing is broken without it. Upload to
`spacechase-art-incoming/` on main (loose files, or a zip named `water_fight_<anything>.zip`), then run
`npm run art:waterfight`. The names below are the ones the game looks for, so no code changes are needed.
If a picture is uploaded twice, the newest wins.

Already in and used: all six fighters with every pose, the logo, fighter names, moves, modes, STORM CLOUD,
ten action words, the arena, six main-deck cards, hearts, the coin and the Storm Cloud.

## 1. Cards (most seen, so most useful)

PNG, transparent, 1024 x 1024 or larger. One object, no frame, no words: the game draws the card around it.
Shown on cards in the hand, in the shop, when somebody plays one, and in How to play. In a hand they are about
as big as a thumbnail, so a bold single shape reads best.

| Shop | Files |
|---|---|
| Defense Depot | `card_umbrella`, `card_backpack`, `card_first_aid`, `card_towel`, `card_goggles`, `card_needle`, `card_lifeguard` |
| Mischief Market | `card_pickpocket`, `card_sabotage`, `card_card_swap`, `card_freeze_out`, `card_hidden_stash`, `card_redirect`, `card_lemonade_spill`, `card_sneaky_peek`, `card_water_trap`, `card_switcheroo` |
| Attack Arsenal | `card_mega`, `card_launcher`, `card_triple_splash`, `card_golden`, `card_rapid_fire`, `card_splash_zone`, `card_giant`, `card_soaker`, `card_flash_flood` |

The balloons in the air match their cards: the basic one is blue (painted), Mega is red, Giant is purple and
Golden is gold. Keep those colors, or tell the code session which changed.

## 2. Events

PNG, transparent, 1024 x 1024 or larger, one object or little scene each. Shown next to the event's name at the
top of the screen.

`event_mudslide`, `event_storm_surge`, `event_heatwave`, `event_downpour`, `event_tidal_wave`, `event_lightning`, `event_targeted_storm`, `event_sunbreak`, `event_rainbow`, `event_water_park_pass`, `event_treasure_chest`, `event_supply_cache`, `event_supply_drop`, `event_leaky_bucket`, `event_spring_cleaning`, `event_lost_found`, `event_calm_waters`, `event_false_alarm`, `event_gentle_breeze`

## 3. Action words

PNG, transparent, 2048 wide, same lettering style as SPLASH!. Shown big over the fight. Today they use the
brush font, which looks plainer than the painted words around them.

| File | Says | When |
|---|---|---|
| `word_saved` | SAVED! | A Lifeguard saves you from being soaked |
| `word_redirect` | REDIRECT! | An attack is sent at somebody else |
| `word_water_trap` | WATER TRAP! | An attack bounces back |
| `word_towel` | TOWEL! | A card is canceled |
| `word_brr` | BRR! | Freeze Out |
| `word_draw` | DRAW! | Nobody wins |

## 4. Nice to have

| File | Size | Transparent | Where |
|---|---|---|---|
| `card_back` | 1024 x 1434 | no | The back of the splash card before it flips. |
| `splash_hit`, `splash_miss` | 1024 x 1024 | yes | The two faces of the splash card, seen on almost every throw. |
| `shop_background` | 2048 x 1366 | no | Behind the shop, now flat color. Needs a small code change to use. |
