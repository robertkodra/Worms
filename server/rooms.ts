import type { EventEmitter } from "node:events";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { Room, send, reject, newCode, type Player } from "../src/online/room";
import type { ClientMessage } from "../src/online/protocol";

function sameOrigin(request: IncomingMessage): boolean {
  const { origin, host } = request.headers;
  if (!origin) return true; // Non-browser clients need no ambient credentials.
  try {
    const url = new URL(origin);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.host === host
    );
  } catch {
    return false;
  }
}

export function attachRooms(
  server: EventEmitter,
  getLanAddress?: () => string | undefined,
): () => void {
  const rooms = new Map<string, Room>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
  const heartbeat = new Set<WebSocket>();

  function accept(ws: WebSocket, request: IncomingMessage): void {
    const lanAddress = getLanAddress?.();
    // Only the person on this computer needs an alternative to localhost.
    if (
      lanAddress &&
      ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        request.socket.remoteAddress ?? "",
      ) &&
      /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(
        request.headers.host ?? "",
      )
    ) {
      send(ws, { type: "lan", address: lanAddress });
    }
    let room: Room | undefined;
    let player: Player | undefined;
    let budget = 120,
      since = performance.now();
    const timeout = setTimeout(() => ws.close(), 8000);
    ws.on("error", () => ws.terminate());
    ws.on("pong", () => heartbeat.delete(ws));
    ws.on("close", () => {
      clearTimeout(timeout);
      heartbeat.delete(ws);
      if (player?.socket === ws) room?.disconnect(player);
    });
    ws.on("message", (data, binary) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const now = performance.now();
      budget = Math.min(120, budget + (now - since) * 0.06) - 1;
      since = now;
      if (budget < 0 || binary) {
        reject(ws, "Please reconnect to play.");
        return;
      }
      let input: ClientMessage;
      try {
        input = JSON.parse(data.toString());
      } catch {
        reject(ws, "Invalid room request.");
        return;
      }
      if (typeof input !== "object" || input === null) return;
      if (room && player) {
        if (player.socket === ws) room.handle(player, input);
        return;
      }
      if (input.type === "leave") {
        ws.close();
        return;
      }
      if (input.type === "join") {
        room = rooms.get(input.code);
        if (!room) {
          reject(ws, "Room not found. Check the code or ask for a new invite.");
          return;
        }
        player = room.join(ws, input.token, input.resume === true);
      } else if (input.type === "create" || input.type === "quick") {
        if (input.type === "quick")
          room = Array.from(rooms.values()).find((r) => r.quick && r.available);
        if (!room) {
          let code = newCode();
          while (rooms.has(code)) code = newCode();
          room = new Room(code, input.type === "quick", rooms);
          rooms.set(code, room);
        }
        player = room.join(ws);
      } else {
        reject(ws, "Choose a room before playing.");
        return;
      }
      clearTimeout(timeout);
    });
  }

  function upgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): void {
    if (request.url !== "/rooms") return; // Let Vite handle its HMR connection.
    if (!sameOrigin(request) || wss.clients.size >= 256) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, accept);
  }
  server.on("upgrade", upgrade);

  // A fixed 60 Hz simulation independent of browser focus and client clocks.
  let previous = performance.now(),
    pending = 0;
  const loop = setInterval(() => {
    const current = performance.now();
    pending += Math.min(current - previous, 250) * 0.06;
    previous = current;
    const now = Date.now();
    while (pending >= 1) {
      for (const room of rooms.values()) room.tick(now);
      pending--;
    }
  }, 8);
  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (heartbeat.has(ws)) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) {
        heartbeat.add(ws);
        ws.ping();
      }
    }
  }, 10_000);
  function cleanup(): void {
    server.off("upgrade", upgrade);
    server.off("close", cleanup);
    clearInterval(loop);
    clearInterval(ping);
    for (const ws of wss.clients) ws.terminate();
    wss.close();
  }
  server.once("close", cleanup);
  return cleanup;
}
