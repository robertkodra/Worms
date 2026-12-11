import { Peer } from "peerjs";
import { Room, newCode, type RoomSocket, type Player } from "./room";
import type { ClientMessage, Entry, ServerMessage } from "./protocol";
import { findTab, inviteTabs, TabLink } from "./tabs";
import { isServerMessage } from "./validate";

// A browser host runs precisely the same room as the Node server. Signaling
// introduces two peers. The reliable data channel then carries normal frames.
function namespace() {
  const name = location.host + location.pathname;
  let hash = 0;
  for (const char of name)
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  // An older client cannot validate a room with a singing pear.
  return "burrow-v2-" + hash.toString(36) + "-";
}

const options = {
  secure: true,
  debug: 0 as const,
  config: {
    iceServers: [
      {
        urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"],
      },
    ],
  },
};
interface Link {
  readonly label: string;
  readonly serialization: string;
  readonly dataChannel?: { readonly bufferedAmount: number };
  readonly peerConnection?: RTCPeerConnection;
  readonly open: boolean;
  send(data: string): void;
  close(): void;
  on(event: "open" | "close" | "error", fn: () => void): void;
  on(event: "data", fn: (data: unknown) => void): void;
}

// A transport can fail while PeerJS still reports an open data channel.
// Route terminal failures through the normal pause and seat recovery path.
export function watchTransport(
  link: Pick<Link, "peerConnection" | "open" | "close">,
) {
  const pc = link.peerConnection;
  if (!pc) return;
  const check = () => {
    if (pc.connectionState !== "failed" && pc.connectionState !== "closed")
      return;
    pc.removeEventListener("connectionstatechange", check);
    if (link.open) link.close();
  };
  pc.addEventListener("connectionstatechange", check);
}

export class PeerSocket {
  readyState = 1;
  onopen?: () => void;
  onmessage?: (event: { data: string }) => void;
  onclose?: () => void;
  private peer?: Peer;
  private queue?: Peer;
  private room?: Room;
  private host?: Player;
  private channel?: Link;
  private tabs?: BroadcastChannel;
  private waitingTabs?: BroadcastChannel;
  private clock?: ReturnType<typeof setInterval>;
  private attempt?: ReturnType<typeof setTimeout>;
  private prefix = namespace();
  private started = false;

  constructor() {
    queueMicrotask(() => this.onopen?.());
  }

  send(data: string) {
    if (this.readyState !== 1) return;
    if (this.channel?.open) {
      this.channel.send(data);
    } else if (this.host && this.room) {
      this.room.handle(this.host, JSON.parse(data));
    } else if (!this.started) {
      this.started = true;
      try {
        this.open(JSON.parse(data));
      } catch {
        this.fail(
          "This browser couldn't start an online room. Try a different browser.",
        );
      }
    }
  }

  private notify(message: ServerMessage) {
    if (this.readyState === 1)
      this.onmessage?.({ data: JSON.stringify(message) });
  }

  private fail(message: string) {
    this.notify({ type: "error", message });
    this.close();
  }

  private open(request: Entry) {
    const code = newCode();
    const peer = (this.peer = new Peer(this.prefix + code, options));
    peer.on("error", (err) => {
      if (this.readyState !== 1 || peer !== this.peer) return;
      if (err.type === "peer-unavailable") {
        if (request.type === "quick" && !this.room) {
          this.channel = undefined;
          clearTimeout(this.attempt);
          this.findPlayer(code);
        } else if (!this.host)
          this.fail("Room not found. Ask your friend for a fresh invite.");
      } else if (!this.room && !this.channel?.open) {
        this.fail("Couldn't reach the room service. Please try again.");
      }
    });
    peer.on("connection", (channel) => this.accept(channel));
    peer.on("open", () => {
      if (this.readyState !== 1 || this.room || this.channel) return;
      if (request.type === "join") this.dial(request.code, request);
      else if (request.type === "quick") this.findPlayer(code);
      else this.hostRoom(code, false);
    });
    peer.on("disconnected", () => {
      if (this.readyState === 1 && this.room && !peer.destroyed) {
        setTimeout(() => {
          if (this.readyState === 1 && peer.disconnected && !peer.destroyed)
            peer.reconnect();
        }, 1000);
      }
    });
  }

  // The first player holds a short-lived second ID while waiting. The next
  // player connects to that ID. Releasing it leaves their data channel alive
  // and lets another pair find each other immediately.
  private findPlayer(code: string) {
    if (this.readyState !== 1 || this.room) return;
    const queue = (this.queue = new Peer(this.prefix + "queue", options));
    queue.on("open", () => {
      if (this.readyState === 1 && this.queue === queue && !this.room)
        this.hostRoom(code, true);
    });
    queue.on("connection", (channel) => this.accept(channel));
    queue.on("error", (err) => {
      if (this.readyState !== 1 || this.queue !== queue) return;
      if (err.type === "unavailable-id") {
        this.queue = undefined;
        queue.destroy();
        this.dial("queue", { type: "quick" });
      } else if (!this.channel?.open && !this.room)
        this.fail("Matchmaking is unavailable. Try a private invite.");
    });
  }

  private hostRoom(code: string, quick: boolean) {
    const room = (this.room = new Room(code, quick, new Map()));
    // Deliver via a microtask so a local leave/turn never re-enters the client
    // partway through an input handler.
    const hostSocket: RoomSocket = {
      readyState: 1,
      bufferedAmount: 0,
      send: (data) => queueMicrotask(() => this.onmessage?.({ data })),
      close: () => queueMicrotask(() => this.close()),
      terminate: () => this.close(),
    };
    this.host = room.join(hostSocket);
    const accept = (link: TabLink) => this.accept(link);
    this.tabs = inviteTabs(this.prefix + code, accept);
    if (quick) this.waitingTabs = inviteTabs(this.prefix + "queue", accept);
    let previous = performance.now(),
      pending = 0;
    this.clock = setInterval(() => {
      const now = performance.now();
      pending += Math.min(now - previous, 250) * 0.06;
      previous = now;
      while (pending >= 1 && this.readyState === 1) {
        room.tick(Date.now());
        pending--;
      }
    }, 8);
  }

  private accept(connection: Link) {
    const room = this.room;
    if (
      !room ||
      this.readyState !== 1 ||
      connection.label !== "burrow" ||
      connection.serialization !== "binary"
    ) {
      connection.close();
      return;
    }
    const socket: RoomSocket = {
      get readyState() {
        return connection.open ? 1 : 3;
      },
      get bufferedAmount() {
        return connection.dataChannel?.bufferedAmount ?? 0;
      },
      send: (data) => connection.send(data),
      close: () => setTimeout(() => connection.close(), 100),
      terminate: () => connection.close(),
    };
    let player: Player | undefined;
    let budget = 120,
      since = performance.now();
    const timeout = setTimeout(() => {
      if (!player) connection.close();
    }, 26000);
    connection.on("close", () => {
      clearTimeout(timeout);
      if (player?.socket === socket && this.readyState === 1)
        room.disconnect(player);
    });
    connection.on("error", () => connection.close());
    watchTransport(connection);
    connection.on("data", (data) => {
      if (this.readyState !== 1 || !connection.open) return;
      const now = performance.now();
      budget = Math.min(120, budget + (now - since) * 0.06) - 1;
      since = now;
      if (budget < 0 || typeof data !== "string" || data.length > 2048)
        return connection.close();
      let message: ClientMessage;
      try {
        message = JSON.parse(data);
      } catch {
        return connection.close();
      }
      if (!message || typeof message !== "object") return;
      if (player) {
        if (player.socket === socket) room.handle(player, message);
        return;
      }
      const join = message.type === "join" && message.code === room.code;
      if (!join && !(message.type === "quick" && room.quick))
        return connection.close();
      const token =
        message.type === "join" &&
        typeof message.token === "string" &&
        message.token !== this.host?.token
          ? message.token
          : undefined;
      player = room.join(
        socket,
        token,
        message.type === "join" && message.resume === true,
      );
      if (player) {
        clearTimeout(timeout);
        this.waitingTabs?.close();
        this.queue?.disconnect();
      }
    });
  }

  private async dial(target: string, request: Entry, tries = 0) {
    if (!this.peer || this.readyState !== 1) return;
    clearTimeout(this.attempt);
    const previous = this.channel;
    this.channel = undefined;
    previous?.close();
    const local = await findTab(this.prefix + target);
    if (this.readyState !== 1) return local?.close();
    const channel: Link = (this.channel =
      local ??
      this.peer.connect(this.prefix + target, {
        label: "burrow",
        serialization: "binary",
        reliable: true,
      }));
    let seated = false;
    const retry = () => {
      if (this.channel !== channel || this.readyState !== 1 || seated) return;
      if (tries < 2) this.dial(target, request, tries + 1);
      else
        this.fail(
          "Couldn't connect directly. Try another network or play on one device.",
        );
    };
    this.attempt = setTimeout(retry, 8200);
    channel.on("open", () => {
      if (this.channel === channel) channel.send(JSON.stringify(request));
    });
    channel.on("data", (data) => {
      if (this.channel !== channel || this.readyState !== 1) return;
      if (typeof data !== "string" || data.length > 512000)
        return this.fail("Invalid room data.");
      let message: unknown;
      try {
        message = JSON.parse(data);
      } catch {
        return this.fail("Invalid room data.");
      }
      if (!isServerMessage(message))
        return this.fail("Unexpected match data. Ask for a new invite.");
      if (message.type === "seat") {
        seated = true;
        clearTimeout(this.attempt);
      }
      this.onmessage?.({ data });
    });
    channel.on("close", () => {
      if (this.channel !== channel || this.readyState !== 1) return;
      if (!seated) return retry();
      this.close();
      this.onclose?.();
    });
    channel.on("error", () => channel.close());
    watchTransport(channel);
  }

  close() {
    if (this.readyState !== 1) return;
    this.readyState = 3;
    clearInterval(this.clock);
    clearTimeout(this.attempt);
    // Let the ordered channel flush the final leave message before teardown.
    const { queue, peer, channel } = this;
    this.tabs?.close();
    this.waitingTabs?.close();
    if (channel instanceof TabLink) channel.close();
    setTimeout(() => {
      queue?.destroy();
      peer?.destroy();
    }, 120);
  }
}
