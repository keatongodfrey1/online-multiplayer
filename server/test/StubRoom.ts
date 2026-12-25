/**
 * Minimal game room used only by the framework tests.
 * Also serves as the schema-inheritance smoke test: StubState/StubPlayer
 * extend the base classes and add fields of their own.
 */
import assert from "node:assert";
import { randomBytes } from "node:crypto";
import { type } from "@colyseus/schema";
import { defineRoom, defineServer } from "colyseus";
import { BasePlayer, BaseState, JoinError, LobbyMsg, type SeatRequestPayload, ServerMsg } from "@backbone/shared";
import { BaseGameRoom } from "../src/framework/BaseGameRoom.js";

export class StubPlayer extends BasePlayer {
  @type("uint16") score = 0;
}

export class StubState extends BaseState {
  @type("uint8") startCount = 0;
}

export class StubRoom extends BaseGameRoom<StubState> {
  state = new StubState();
  minPlayers = 2;
  maxPlayers = 3;
  // Short grace periods so reconnection-expiry tests run fast.
  override reconnectionGraceSeconds = 1;
  override lobbyGraceSeconds = 1;

  protected createPlayer(seat: number): StubPlayer {
    return new StubPlayer();
  }

  protected onGameStart(): void {
    this.state.startCount += 1;
  }

  // A handler that always throws — used by the crash-safety test to prove an
  // uncaught exception in a message handler is caught by onUncaughtException
  // and does NOT tear the room down.
  protected onRoomCreate(): void {
    this.onMessage("boom", () => {
      throw new Error("boom: simulated handler crash");
    });
  }
}

/**
 * Factory rather than a shared instance: defineServer() holds internal
 * router state, so booting one instance from two test files breaks the
 * second boot. Each suite boots its own config.
 */
export function makeTestAppConfig() {
  return defineServer({
    rooms: {
      stub: defineRoom(StubRoom),
    },
  });
}

/** Wait until a condition holds (polling), failing after ~2s. */
export async function until(fn: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!fn()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error("until(): condition not met within timeout");
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Join a running game the way a stranger does: ask for the empty seat, have
 * `host` (an SDK room) say yes, come in. See seatReturn.test.ts for the rules.
 */
export async function letIn(sdk: any, room: any, host: any, nickname: string, seat: number): Promise<any> {
  const askId = randomBytes(16).toString("hex");
  let question: SeatRequestPayload | undefined;
  host.onMessage(ServerMsg.SEAT_REQUEST, (ask: SeatRequestPayload) => (question = ask));
  const ask = () => sdk.joinById(room.roomId, { nickname, askId });
  await assert.rejects(ask, (e: any) => e.code === JoinError.SEAT_WAITING);
  await until(() => question !== undefined);
  assert.ok(question!.seats?.some((s) => s.index === seat), "that seat is on offer");
  host.send(LobbyMsg.SEAT_ANSWER, { id: question!.id, allow: true, seat });
  await sleep(60);
  return ask();
}
