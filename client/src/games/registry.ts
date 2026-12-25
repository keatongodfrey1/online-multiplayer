/**
 * Every game registers itself here with one entry.
 * The arcade gives each one a machine; its painting is listed in ../arcade/cabinets.ts.
 */
import { ARENA, CATAN, MAHJONGG, PAPERIO, PERFECT_PALACE, SC2_DESCRIPTION, SC_PLAYER_COLORS, SPACE_CHASE, SPACE_CHASE_2, SPLENDOR, TICTACTOE, WATER_FIGHT } from "@backbone/shared";
import type { GameDefinition } from "../framework/GameView.js";
import { FightView } from "./waterfight/FightView.js";
import { LobbyScreen } from "./waterfight/lobbyScreen.js";
import { ResultsScreen as WaterFightResults } from "./waterfight/results.js";
import { drawSeatRequest as drawWaterFightSeatRequest } from "./waterfight/seatAsk.js";
import { openTitleScreen as openWaterFightTitle } from "./waterfight/titleScreen.js";
import { LobbyScreen as MahjonggLobby } from "./mahjongg/lobbyScreen.js";
import { ResultsScreen as MahjonggResults } from "./mahjongg/results.js";
import { keptTable } from "./mahjongg/saves.js";
import { drawSeatRequest as drawMahjonggSeatRequest } from "./mahjongg/seatAsk.js";
import { TableView } from "./mahjongg/TableView.js";
import { openTitleScreen as openMahjonggTitle } from "./mahjongg/titleScreen.js";
import { ArenaView } from "./arena/ArenaView.js";
import { PaperIoView, paperIoSeatColor, renderPaperIoGameSummary, renderPaperIoLobbySettings } from "./paperio/PaperIoView.js";
import { CatanView, renderCatanGameSummary, renderCatanLobbySettings } from "./catan/CatanView.js";
import {
  PerfectPalaceView,
  renderPerfectPalaceGameSummary,
  renderPerfectPalaceLobbySettings,
} from "./perfectpalace/PerfectPalaceView.js";
import {
  renderSpaceChaseGameSummary,
  renderSpaceChaseLobbySettings,
  SpaceChaseView,
} from "./spacechase/SpaceChaseView.js";
import { HangarScreen } from "./spacechase2/hangar.js";
import { ResultsScreen } from "./spacechase2/results.js";
import { loadPausedRace } from "./spacechase2/saves.js";
import { drawSeatRequest as drawSpaceChase2SeatRequest } from "./spacechase2/seatAsk.js";
import { SpaceChase2View } from "./spacechase2/SpaceChase2View.js";
import { openTitleScreen as openSpaceChase2Title } from "./spacechase2/titleScreen.js";
import {
  renderSplendorGameSummary,
  renderSplendorLobbySettings,
  SplendorView,
} from "./splendor/SplendorView.js";
import { renderTicTacToeLobbySettings, renderTicTacToeSummary, TicTacToeView } from "./tictactoe/TicTacToeView.js";

export const games: GameDefinition[] = [
  {
    gameType: TICTACTOE,
    displayName: "Tic-Tac-Toe",
    renderLobbySettings: renderTicTacToeLobbySettings,
    renderGameSummary: renderTicTacToeSummary,
    description: "2 players, or play the computer",
    endingHoldMs: 2600,
    createView: () => new TicTacToeView(),
  },
  {
    gameType: ARENA,
    displayName: "Dot Arena",
    description: "2-8 players, real-time",
    createView: () => new ArenaView(),
  },
  {
    gameType: SPLENDOR,
    displayName: "Splendor",
    description: "2-4 players",
    createView: () => new SplendorView(),
    renderLobbySettings: renderSplendorLobbySettings,
    renderGameSummary: renderSplendorGameSummary,
  },
  {
    gameType: CATAN,
    displayName: "Catan",
    description: "2-4 players (2p = official variant)",
    createView: () => new CatanView(),
    renderLobbySettings: renderCatanLobbySettings,
    renderGameSummary: renderCatanGameSummary,
  },
  {
    gameType: SPACE_CHASE,
    displayName: "Space Chase",
    description: "2-5 players",
    seatColor: (_seat, index) => SC_PLAYER_COLORS[index % SC_PLAYER_COLORS.length]!,
    createView: () => new SpaceChaseView(),
    renderLobbySettings: renderSpaceChaseLobbySettings,
    renderGameSummary: renderSpaceChaseGameSummary,
  },
  {
    gameType: SPACE_CHASE_2,
    // "(new)" while the old Space Chase is still listed; drop it when that one is removed.
    displayName: "Space Chase (new)",
    description: `${SC2_DESCRIPTION} 2-6 players.`,
    openTitleScreen: openSpaceChase2Title,
    hasCopy: (code) => loadPausedRace()?.code === code,
    drawSeatRequest: drawSpaceChase2SeatRequest,
    goneNotice: "That race is gone from the site. If it was paused, the host can bring it back: ask them for the new code.",
    ownScreens: { lobby: () => new HangarScreen(), results: () => new ResultsScreen() },
    createView: () => new SpaceChase2View(),
  },
  {
    gameType: PERFECT_PALACE,
    displayName: "The Perfect Palace",
    description: "A regal, Monopoly-style race to build palaces — 2–6 players.",
    createView: () => new PerfectPalaceView(),
    renderLobbySettings: renderPerfectPalaceLobbySettings,
    renderGameSummary: renderPerfectPalaceGameSummary,
  },
  {
    gameType: PAPERIO,
    displayName: "Paper.io",
    description: "2–8 players, real-time — grab territory, cut off rivals.",
    seatColor: paperIoSeatColor,
    createView: () => new PaperIoView(),
    renderLobbySettings: renderPaperIoLobbySettings,
    renderGameSummary: renderPaperIoGameSummary,
  },
  {
    gameType: WATER_FIGHT,
    displayName: "Water Fight",
    description: "2–5 players — throw balloons, block, and soak the table.",
    openTitleScreen: openWaterFightTitle,
    drawSeatRequest: drawWaterFightSeatRequest,
    ownScreens: { lobby: () => new LobbyScreen(), results: () => new WaterFightResults() },
    createView: () => new FightView(),
  },
  // Not for players yet: only on development servers, until the lessons and the card are done.
  ...(import.meta.env.DEV
    ? [{
        gameType: MAHJONGG,
        displayName: "Mah Jongg",
        description: "American mah jongg, 1-4 players",
        openTitleScreen: openMahjonggTitle,
        hasCopy: (code: string) => !!keptTable(code),
        goneNotice: "The server no longer has that table. You can set a new one.",
        ownScreens: { lobby: () => new MahjonggLobby(), results: () => new MahjonggResults() },
        createView: () => new TableView(),
        drawSeatRequest: drawMahjonggSeatRequest,
      }]
    : []),
];

export function getGame(gameType: string): GameDefinition | undefined {
  return games.find((g) => g.gameType === gameType);
}
