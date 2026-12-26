# Water Fight: art

**Nothing is missing.** Every card, event, splash card, word, fighter pose and background is painted and in the game.
The buttons (shop, pause, dice and so on) and the six fighters' moves use inked drawings on purpose.

To replace a picture, upload it to `spacechase-art-incoming/` on main under the same name (a loose file, or a zip or
folder named `water_fight_<anything>`), then run `npm run art:waterfight`. If a picture is uploaded twice, the newest
wins. Never rename or remove the old uploads: the importer knows that some files in `water_fight_cards_attack.zip` have
the wrong names, and sorts them out.

| Names | Shape | Where |
|---|---|---|
| `card_<name>` | 1024 x 1024 or larger, transparent, one object, no words | Hand, shop, when it's played, How to play |
| `card_dodge_<fighter>` | the same | That fighter's own Dodge card. Today the importer builds these from the `<fighter>_dodge` pose and the balloon in `dodge_a3_slide_under`. |
| `card_back` | 5:7, 1024 x 1434 or larger, not transparent, with its own border | Any card seen from behind |
| `splash_hit`, `splash_miss` | 1024 x 1024 or larger, transparent | The two faces of the splash card: pink for a hit, blue for a miss |
| `event_<name>` | 3:2, 1536 x 1024 or larger, full scene | A big comic panel. The caption only touches the bottom edge, or the right edge on a phone held sideways. |
| `word_<name>` | 2048 wide or larger, transparent | Shouted over the fight |
| `shop_background` | 3:2, 2048 x 1366 or larger, dark | Behind the shop: Defense left, Mischief middle, Attack right. Held upright, only the middle half is shown. |

The balloons in the air match their cards: the basic one is blue (painted), Mega is blue with steel bands, Giant is
purple and Golden is gold. Keep those colors, or tell the code session which changed.
