import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { defineRoom, defineServer, monitor, playground } from "colyseus";
import { ARENA, CATAN, MAHJONGG, PAPERIO, PERFECT_PALACE, SPACE_CHASE, SPACE_CHASE_2, SPLENDOR, TICTACTOE, WATER_FIGHT } from "@backbone/shared";
import { makeTransport } from "./transport.js";
import { ArenaRoom } from "./games/arena/ArenaRoom.js";
import { CatanRoom } from "./games/catan/CatanRoom.js";
import { MahjonggRoom } from "./games/mahjongg/MahjonggRoom.js";
import { PaperIoRoom } from "./games/paperio/PaperIoRoom.js";
import { PerfectPalaceRoom } from "./games/perfectpalace/PerfectPalaceRoom.js";
import { SpaceChaseRoom } from "./games/spacechase/SpaceChaseRoom.js";
import { SpaceChase2Room } from "./games/spacechase2/SpaceChase2Room.js";
import { SplendorRoom } from "./games/splendor/SplendorRoom.js";
import { TicTacToeRoom } from "./games/tictactoe/TicTacToeRoom.js";
import { WaterFightRoom } from "./games/waterfight/WaterFightRoom.js";

const isProduction = process.env.NODE_ENV === "production";

/** repo-root/client/dist - the built client served in production. */
const clientDist = path.resolve(
  fileURLToPath(import.meta.url),
  "../../../client/dist"
);

const server = defineServer({
  /** Keepalive and message size: see transport.ts. */
  transport: makeTransport(),

  /**
   * Game rooms. Every game registers itself here with one line - see
   * ADDING_A_GAME.md.
   */
  rooms: {
    [TICTACTOE]: defineRoom(TicTacToeRoom),
    [ARENA]: defineRoom(ArenaRoom),
    [SPLENDOR]: defineRoom(SplendorRoom),
    [CATAN]: defineRoom(CatanRoom),
    [SPACE_CHASE]: defineRoom(SpaceChaseRoom),
    [PERFECT_PALACE]: defineRoom(PerfectPalaceRoom),
    [PAPERIO]: defineRoom(PaperIoRoom),
    [WATER_FIGHT]: defineRoom(WaterFightRoom),
    [SPACE_CHASE_2]: defineRoom(SpaceChase2Room),
    [MAHJONGG]: defineRoom(MahjonggRoom),
  },

  express: (app) => {
    /** Health check used by the hosting provider. */
    app.get("/healthz", (req, res) => {
      res.json({ ok: true });
    });

    if (isProduction) {
      // One service serves both the WebSocket endpoint and the built
      // client, so there is a single URL and no CORS configuration.
      app.use(express.static(clientDist));
      // SPA fallback: any other GET serves the client app.
      app.get("*", (req, res) => {
        res.sendFile(path.join(clientDist, "index.html"));
      });
    } else {
      // Dev-only debug panels. Never exposed in production: the
      // playground allows joining arbitrary rooms and the monitor shows
      // (and can dispose) every live game.
      app.use("/monitor", monitor());
      app.use("/", playground());
    }
  },
});

export default server;
