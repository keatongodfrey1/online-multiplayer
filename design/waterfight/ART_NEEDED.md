# Water Fight: art still needed

Everything here has a clean inked stand-in today, so nothing is broken without it. Upload to
`spacechase-art-incoming/` on main (loose files, or a zip or folder named `water_fight_<anything>`), then run
`npm run art:waterfight`. The names below are the ones the game looks for, so no code changes are needed.
If a picture is uploaded twice, the newest wins.

Already in and used: all six fighters with every pose, the logo, fighter names, moves, modes, STORM CLOUD,
ten action words, the arena, the main-deck cards, every Defense and Mischief card, two Attack cards, hearts, the coin and the Storm Cloud.

## 1. Seven Attack cards to upload again

The pictures in `water_fight_cards_attack.zip` look saved under the wrong names, so these seven still use inked
stand-ins. `card_launcher` and `card_rapidfire` are in and look right. Every Defense and Mischief card is in.

| File | What is in the zip under that name |
|---|---|
| `card_mega` | Three balloons on a splash (looks like Triple Splash) |
| `card_triplesplash` | Two orange balloons with lightning (looks like a second Rapid Fire) |
| `card_golden` | The Storm Cloud (an exact copy of `storm_cloud`) |
| `card_soaker` | A golden balloon (looks like Golden) |
| `card_splashzone` | An exact copy of `card_wild` |
| `card_giant` | An exact copy of `card_power_throw` |
| `card_flashflood` | A big blue balloon in iron bands and a chain (this is the Mega picture) |

PNG, transparent, 1024 x 1024 or larger, one object, no frame, no words. Shown in the hand, in the shop, when
somebody plays the card, and in How to play. Upload the corrected files under these names and they go in by
themselves.

The balloons in the air match their cards: the basic one is blue (painted), Mega is red, Giant is purple and
Golden is gold. Keep those colors, or tell the code session which changed.

## 2. Events

Wide 3:2, 1536 x 1024 or larger, a full painted background (not transparent). Shown as a small comic panel next to
the event's name at the top of the screen, so one clear subject reads best. Names work with or without the
underscores between words.

`event_mudslide`, `event_storm_surge`, `event_heatwave`, `event_downpour`, `event_tidal_wave`, `event_lightning`, `event_targeted_storm`, `event_sunbreak`, `event_rainbow`, `event_water_park_pass`, `event_treasure_chest`, `event_supply_cache`, `event_supply_drop`, `event_leaky_bucket`, `event_spring_cleaning`, `event_lost_and_found`, `event_calm_waters`, `event_false_alarm`, `event_gentle_breeze`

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
