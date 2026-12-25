import assert from "node:assert/strict";
import { CatanEngine } from "@backbone/shared";

type GameState = CatanEngine.GameState;
const geo = CatanEngine.buildBoardGeometry();

/**
 * A copy of `state` with `seat` on exactly 10 points: a road long enough for
 * Longest Road, a city, a settlement and the five point cards. Every piece and
 * card is accounted for, so it can be saved. Call it after setup.
 */
export function onTenPoints(state: GameState, seat: number): GameState {
  const s = CatanEngine.cloneGameState(state);
  const p = s.players[seat]!;
  for (let n = 0; n < 12 && s.longestRoadHolder !== seat; n++) {
    // always the road that makes the longest line
    const best = CatanEngine.getValidRoads(geo, s.board, seat)
      .map((edge) => {
        s.board.edges[edge]!.road = { owner: seat };
        const length = CatanEngine.computeLongestRoadLength(geo, s.board, seat);
        s.board.edges[edge]!.road = null;
        return { edge, length };
      })
      .sort((a, b) => b.length - a.length)[0]!;
    s.board.edges[best.edge]!.road = { owner: seat };
    p.piecesLeft.roads--;
    CatanEngine.updateLongestRoad(s, geo);
  }
  const home = s.board.vertices.find((v) => v.building?.owner === seat)!;
  home.building = { owner: seat, type: "city" };
  p.piecesLeft.cities--;
  p.piecesLeft.settlements++;
  s.devDeck = s.devDeck.filter((type) => type !== "victoryPoint");
  for (let i = 0; i < 5; i++) p.devCards.push({ type: "victoryPoint", boughtThisTurn: false, played: false });
  assert.equal(CatanEngine.victoryPoints(s, seat), 10);
  return s;
}
