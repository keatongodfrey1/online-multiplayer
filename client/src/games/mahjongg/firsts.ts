/** The first time something comes up in the guided hand, a small paper says what it is. Once. */
import { MahjonggEngine as M } from "@backbone/shared";
import { passTo } from "./controls.js";
import { goneSoon } from "./picture.js";

export function firstTime(view: M.SeatView, win: boolean, told: (id: string) => boolean = () => false): { id: string; title: string; text: string } | null {
  const name = (seat: M.Seat) => view.seats[seat]!.name;
  // The empty table, just before the first tiles are put down.
  if (["TURN", "CALL", "DRAW"].includes(view.phase) && view.discards.length < 5 && !told("grid"))
    return { id: "grid", title: "The numbers on the table", text: "Every pale number is a place. A tile that's put down goes to its own place, so you can always see what's gone. A tile you're waiting for that lies there four times won't come any more." };
  switch (view.phase) {
    case "CHARLESTON":
      if (view.charlestonStep === 0)
        return { id: "pass", title: "First, everybody trades", text: `You hold 13 tiles. Tap three that don't go with the others, and they go to ${name(passTo(0, 0))}, on your right. New ones come from your left.<br><br>Not sure what goes together? The card, top right, shows the hands closest to your tiles.` };
      if (view.charlestonStep === 2) return { id: "blind", title: "The last pass of the round", text: "This one goes left. If you like your tiles, you don't have to break them up. For every tile of your own that you keep, one of the new ones goes straight on, and you never see it. That's called a blind pass." };
      return null;
    case "VOTE":
      return { id: "vote", title: "Three more passes?", text: "They go the other way round: left, across, right. But only if all four say yes. Say stop when you like your tiles, and nobody minds." };
    case "COURTESY":
      return { id: "courtesy", title: "One last trade", text: "The passing is over. With the player across, zero to three tiles. If one of you offers three and the other one, you trade one." };
    case "DRAW":
      return { id: "draw", title: "Your turn", text: "Take a tile from the wall, then put one down. You do this every turn, and after your turn it goes to the right." };
    case "TURN":
      if (win) return { id: "win", title: "Look at your tiles", text: "Fourteen of them, and they match a line on the card. Say it!" };
      if (M.exchangeOptions(view).length) return { id: "swap", title: "A joker for you", text: "Somebody shows a group with a joker in it, and you hold the real tile. On your turn you may trade the two. Tap “Swap a joker”." };
      if (view.turn.via === "CALL") return { id: "called", title: "Your group is on show", text: "Called tiles stay face up on your rack for everyone to see. You didn't draw, so just put one tile down." };
      if (told("down") && goneSoon(view)) return { id: "dots", title: "Brass dots", text: "The small brass dots beside a used tile show how many of it everyone can see, on racks too. Four dots: that tile is gone, so don't wait for it. Flowers and jokers have eight. Tap the used tiles to read this again." };
      return { id: "down", title: "Put one down", text: "Tap the tile that helps you least, then “Put it down”. The coach can show you one, and tell you why." };
    case "CALL":
      if (win) return { id: "wincall", title: "Count your tiles", text: `With ${name(view.window!.from)}'s ${M.tileName(view.window!.tile)} you'd have fourteen that match a line. For mah jongg you may take any tile.` };
      return { id: "call", title: "You could take that one", text: `${name(view.window!.from)} put down ${M.countName(view.window!.tile, 1)}. With yours, that makes a group of three or more. “Call it” if your hand needs it, or let it go. “Wait” only asks the others for a moment to think. It promises nothing.` };
    default:
      return null;
  }
}
