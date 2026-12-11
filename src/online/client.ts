import { Game, type Weapon } from "../game/simulation";
import {
  defaultAim,
  type Aim,
  type ClientMessage,
  type Command,
  type Entry,
  type Frame,
  type RoomStatus,
  type ServerMessage,
  type Team,
} from "./protocol";
import { PeerSocket } from "./peer";

export type OnlineStatus =
  RoomStatus | "connecting" | "reconnecting" | "error" | "left";

interface Callbacks {
  onStatus(status: OnlineStatus, message: string): void;
  onStart(game: Game, team: Team): void;
  onNotice(message: string): void;
}

type TokenStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const storageKey = (code: string) => "burrow-seat:" + code;

function tabStorage(): TokenStore | undefined {
  try {
    return sessionStorage;
  } catch {
    // Rooms still work in memory when the browser disallows storage.
  }
}

function socketURL(): string {
  const url = new URL("/rooms", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

const messages: Record<RoomStatus, string> = {
  waiting: "Waiting for a friend to join…",
  searching: "Looking for an opponent…",
  playing: "Both players are connected.",
  "opponent-away":
    "Your opponent disconnected. The match is paused for up to 45 seconds.",
  invited: "Your opponent wants a rematch!",
  rematch: "Waiting for your opponent to accept the rematch…",
};

export class OnlineClient {
  code = "";
  lanAddress = "";
  team: Team = 0;
  connected = false;
  aim = defaultAim();
  private ws?: WebSocket | PeerSocket;
  private token?: string;
  private match = 0;
  private game?: Game;
  private timer?: ReturnType<typeof setTimeout>;
  private retryUntil = 0;
  private lastInput = "";
  private sentAt = 0;
  private direction = 0;

  constructor(
    private readonly hooks: Callbacks,
    private readonly url = socketURL(),
    private readonly store = tabStorage(),
  ) {}

  create(): void {
    this.enter({ type: "create" });
  }
  quick(): void {
    this.enter({ type: "quick" });
  }
  join(value: string): void {
    const code = value.trim().toUpperCase();
    let token: string | undefined;
    try {
      token = this.store?.getItem(storageKey(code)) ?? undefined;
    } catch {}
    // Opening an invite in a second tab can clone the host's sessionStorage.
    // Only an actual reload may replace a seat whose socket is still alive.
    const navigation = performance.getEntriesByType("navigation")[0] as
      PerformanceNavigationTiming | undefined;
    this.enter({
      type: "join",
      code,
      token,
      resume: navigation?.type === "reload",
    });
  }

  private enter(request: Entry): void {
    this.leave();
    this.hooks.onStatus(
      "connecting",
      this.url === "peer"
        ? "Connecting to the room…"
        : "Connecting to the game server…",
    );
    this.connect(request);
  }

  private connect(request: Entry): void {
    let ws: WebSocket | PeerSocket;
    try {
      ws = this.url === "peer" ? new PeerSocket() : new WebSocket(this.url);
    } catch {
      this.fail("error", "Could not reach the game server.");
      return;
    }
    this.ws = ws;
    this.timer = setTimeout(
      () => {
        if (this.ws === ws) {
          this.ws = undefined;
          ws.close();
          this.disconnected();
        }
      },
      this.url === "peer" ? 28000 : 7500,
    );
    ws.onopen = () => {
      if (this.ws === ws) this.send(request);
    };
    ws.onmessage = ({ data }: { data: string }) => {
      if (this.ws !== ws) return;
      const message: ServerMessage = JSON.parse(data);
      switch (message.type) {
        case "lan":
          this.lanAddress = message.address;
          break;
        case "seat":
          clearTimeout(this.timer);
          this.retryUntil = 0;
          this.code = message.code;
          this.token = message.token;
          this.team = message.team;
          try {
            this.store?.setItem(storageKey(this.code), this.token);
          } catch {}
          break;
        case "status":
          this.connected =
            message.status === "playing" || message.status === "invited";
          this.lastInput = "";
          this.direction = 0;
          this.hooks.onStatus(message.status, messages[message.status]);
          break;
        case "frame":
          this.applyFrame(message);
          break;
        case "notice":
          this.hooks.onNotice(message.message);
          break;
        case "error":
        case "left":
          this.fail(message.type, message.message);
          break;
      }
    };
    ws.onclose = () => {
      if (this.ws === ws) {
        clearTimeout(this.timer);
        this.ws = undefined;
        this.disconnected();
      }
    };
  }

  private disconnected(): void {
    this.connected = false;
    if (!this.token) {
      this.fail(
        "error",
        "Online rooms are unavailable. Check your connection or try again later.",
      );
      return;
    }
    if (!this.retryUntil) {
      this.retryUntil = Date.now() + 42_000;
      this.hooks.onStatus("reconnecting", "Connection lost. Trying to rejoin…");
    }
    if (Date.now() >= this.retryUntil) {
      this.fail("error", "The connection timed out. Please start a new room.");
      return;
    }
    this.timer = setTimeout(() => {
      this.connect({
        type: "join",
        code: this.code,
        token: this.token,
        resume: true,
      });
    }, 1000);
  }

  private applyFrame(frame: Frame): void {
    const starting = this.match !== frame.match;
    if (starting) {
      this.game = new Game(frame.seed);
      this.match = frame.match;
      this.lastInput = "";
    }
    const game = this.game!;
    Object.assign(game, frame.state);
    if (frame.aim) this.aim = frame.aim;
    if (frame.events) game.events.push(...frame.events);
    if (frame.terrain) {
      const t = game.terrain;
      let offset = 0;
      t.tops.fill(t.height);
      for (const run of frame.terrain.runs) {
        const end = offset + Math.floor(run / 4);
        t.cells.fill(run % 4, offset, end);
        // Rows are decoded top to bottom. A contiguous solid run can span
        // multiple rows, but only its first full width affects column tops.
        if (run % 4) {
          const limit = Math.min(end, offset + t.width);
          for (let i = offset; i < limit; i++) {
            const x = i % t.width;
            if (t.tops[x] === t.height) t.tops[x] = Math.floor(i / t.width);
          }
        }
        offset = end;
      }
      t.revision = frame.terrain.revision;
    }
    if (starting) this.hooks.onStart(game, this.team);
  }

  private send(message: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }

  private command(message: Command): boolean {
    const game = this.game;
    if (!game || !this.connected) return false;
    if (
      message.type !== "rematch" &&
      (game.active.team !== this.team || !game.acting)
    )
      return false;
    return this.send({ ...message, turn: game.turn, match: this.match });
  }

  input(
    direction: number,
    angle: number,
    weapon: Weapon,
    target: Aim["target"],
    power: number,
  ): void {
    const now = performance.now();
    const moving = this.direction !== direction;
    if (!moving && now - this.sentAt < 1000 / 30) return;
    const aim = { angle, weapon, target, power };
    const next = JSON.stringify([this.game?.turn, direction, aim]);
    // Repeat held movement so the server can stop a stalled browser safely.
    if (
      !moving &&
      next === this.lastInput &&
      (!direction || now - this.sentAt < 250)
    )
      return;
    if (this.command({ type: "input", direction, aim })) {
      this.lastInput = next;
      this.sentAt = now;
      this.direction = direction;
    }
  }

  jump(direction: number, backflip: boolean): boolean {
    return this.command({ type: "jump", direction, backflip });
  }

  attack(
    weapon: Weapon,
    angle: number,
    power: number,
    target: Aim["target"],
  ): boolean {
    return (
      this.game?.phase === "aim" &&
      this.command({ type: "attack", aim: { weapon, angle, power, target } })
    );
  }

  skip(): boolean {
    return this.game?.phase === "aim" && this.command({ type: "skip" });
  }

  stop(): void {
    this.direction = 0;
    this.lastInput = "";
    this.command({ type: "stop" });
  }

  rematch(): boolean {
    return this.game?.phase === "over" && this.command({ type: "rematch" });
  }

  private fail(status: "left" | "error", message: string): void {
    this.leave();
    this.hooks.onStatus(status, message);
  }

  leave(): void {
    clearTimeout(this.timer);
    if (this.ws) {
      this.send({ type: "leave" });
      this.ws.close();
      this.ws = undefined;
    }
    if (this.code) {
      try {
        this.store?.removeItem(storageKey(this.code));
      } catch {}
    }
    this.retryUntil = this.match = this.direction = this.sentAt = 0;
    this.code = this.lanAddress = this.lastInput = "";
    this.token = this.game = undefined;
    this.connected = false;
    this.aim = defaultAim();
  }
}

export function createClient(hooks: Callbacks) {
  return new OnlineClient(
    hooks,
    import.meta.env.VITE_PEER_ROOMS === "1" ? "peer" : socketURL(),
  );
}
