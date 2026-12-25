import { WebSocketTransport } from "colyseus";

/**
 * Largest message a client may send. Colyseus's default is 4 KB, and it cuts
 * the connection above that. Loading a saved game is the one big message: a
 * long Space Chase race with its history is about 30 KB.
 */
export const MAX_MESSAGE_BYTES = 128 * 1024;

/**
 * WebSocket keepalive. Colyseus's default transport probes liveness with
 * WebSocket-level ping/pong *control frames* (every 3s) and terminates any
 * client that misses two pongs (~9s). Render's proxy does not relay those
 * control frames, so in production the server wrongly decides every client
 * is unresponsive and disconnects it a few seconds after it connects - an
 * instant, unrecoverable "Reconnecting..." for everyone. Disabling the
 * control-frame check (pingInterval: 0) stops the false terminations; the
 * connection is instead kept warm by app-level (data-frame) heartbeats that
 * proxies DO relay, sent in BOTH directions on a short interval - see
 * ConnectionMsg in shared/protocol.ts (client->server) and BaseGameRoom's
 * keepAlive broadcast (server->client).
 */
export const makeTransport = () => new WebSocketTransport({ pingInterval: 0, maxPayload: MAX_MESSAGE_BYTES });
