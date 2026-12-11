import { Game, WEAPONS } from "../game/simulation";
import { JumpBuffer } from "../input";
import {
  defaultAim,
  type Aim,
  type ClientMessage,
  type RoomStatus,
  type ServerMessage,
  type Team,
} from "./protocol";
import { Frames } from "./frames";

const GRACE_MS = 45_000;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
// Small ordered channel interface implemented by ws and by browser hosts.
export interface RoomSocket {
  readonly readyState: number;
  readonly bufferedAmount: number;
  send(data: string): void;
  close(): void;
  terminate(): void;
}

function randomInt(max: number) {
  return Math.floor(
    (crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * max,
  );
}

export function newCode(): string {
  return Array.from(
    { length: 6 },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join("");
}

export interface Player {
  token: string;
  socket?: RoomSocket;
  awayUntil: number;
  rematch: boolean;
}

export function send(ws: RoomSocket | undefined, message: ServerMessage): void {
  if (ws?.readyState !== 1) return;
  if (ws.bufferedAmount > 512_000) {
    ws.terminate(); // The reconnect path sends a fresh frame.
    return;
  }
  ws.send(JSON.stringify(message));
}

export function reject(ws: RoomSocket, message: string): void {
  send(ws, { type: "error", message });
  ws.close();
}

function readAim(aim: Aim | undefined): Aim | null {
  if (
    !aim ||
    typeof aim.weapon !== "string" ||
    !Object.hasOwn(WEAPONS, aim.weapon) ||
    !Number.isFinite(aim.angle) ||
    Math.abs(aim.angle) > Math.PI * 2 ||
    !Number.isFinite(aim.power) ||
    aim.power < 0 ||
    aim.power > 1 ||
    !Number.isFinite(aim.target?.x) ||
    !Number.isFinite(aim.target?.y) ||
    Math.abs(aim.target.x) > 4000 ||
    Math.abs(aim.target.y) > 4000
  )
    return null;
  const {
    angle,
    weapon,
    power,
    target: { x, y },
  } = aim;
  return { angle, weapon, power, target: { x, y } };
}

export class Room {
  players: Player[] = [];
  private game?: Game;
  private match = 0;
  private frames = new Frames();
  private aim = defaultAim();
  private jump = new JumpBuffer();
  private direction = 0;
  private moveUntil = 0;
  private expires = Date.now() + 15 * 60_000;

  constructor(
    readonly code: string,
    readonly quick: boolean,
    private readonly rooms: Map<string, Room>,
  ) {}

  get available(): boolean {
    return this.players.length === 1 && !!this.players[0].socket;
  }

  private get ready(): boolean {
    return (
      this.players.length === 2 && this.players.every((player) => player.socket)
    );
  }

  join(ws: RoomSocket, token?: string, resume = false): Player | undefined {
    let player = this.players.find(
      (p) => p.token === token && (!p.socket || resume),
    );
    if (!player) {
      if (this.players.length >= 2) {
        reject(ws, "This room already has two players.");
        return;
      }
      if (this.players.length && !this.available) {
        reject(ws, "The host is reconnecting. Try the link again shortly.");
        return;
      }
      player = {
        token: Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join(""),
        rematch: false,
        awayUntil: 0,
      };
      this.players.push(player);
    }
    const previous = player.socket;
    player.socket = ws;
    player.awayUntil = 0;
    if (previous) reject(previous, "Your seat was reconnected in another tab.");
    if (!this.game && this.ready) this.begin();
    else {
      this.identify(player);
      if (this.game) {
        this.frames = new Frames();
        this.publish();
      }
      this.status();
    }
    return player;
  }

  private identify(player: Player): void {
    send(player.socket, {
      type: "seat",
      token: player.token,
      code: this.code,
      team: this.players.indexOf(player) as Team,
    });
  }

  private status(): void {
    for (const p of this.players) {
      const status: RoomStatus = !this.game
        ? this.quick
          ? "searching"
          : "waiting"
        : !this.ready
          ? "opponent-away"
          : p.rematch
            ? "rematch"
            : this.players.some((other) => other.rematch)
              ? "invited"
              : "playing";
      send(p.socket, { type: "status", status });
    }
  }

  private begin(): void {
    if (this.match) this.players.reverse(); // Alternate who starts a rematch.
    this.match++;
    this.game = new Game(1 + randomInt(999_999));
    this.aim = defaultAim(this.game.active.facing);
    this.frames = new Frames();
    this.stop();
    for (const player of this.players) {
      player.rematch = false;
      this.identify(player);
    }
    this.publish();
    this.status();
  }

  private publish(): void {
    const frame = this.frames.next(this.game!, this.aim, this.match);
    for (const p of this.players) send(p.socket, frame);
  }

  private stop(): void {
    this.direction = 0;
    this.jump.clear();
  }

  disconnect(player: Player): void {
    player.socket = undefined;
    player.awayUntil = Date.now() + GRACE_MS;
    this.stop();
    this.status();
  }

  close(message: string): void {
    this.rooms.delete(this.code);
    for (const p of this.players) {
      send(p.socket, { type: "left", message });
      p.socket?.close();
      p.socket = undefined;
    }
  }

  handle(player: Player, input: ClientMessage): void {
    if (input.type === "leave") {
      this.close("Your opponent left the room.");
      return;
    }
    const game = this.game;
    if (
      !this.ready ||
      !game ||
      !("turn" in input) ||
      input.turn !== game.turn ||
      input.match !== this.match
    )
      return;
    if (input.type === "rematch") {
      if (game.phase !== "over" || player.rematch) return;
      player.rematch = true;
      const rival = this.players.find((p) => p !== player)!;
      if (rival.rematch) this.begin();
      else this.status();
      return;
    }
    if (
      !game.acting ||
      this.players[game.active.team] !== player ||
      game.active.hp <= 0
    )
      return;
    switch (input.type) {
      case "stop":
        this.stop();
        break;
      case "input": {
        const aim = readAim(input.aim);
        if (!aim || ![-1, 0, 1].includes(input.direction)) return;
        this.direction = input.direction;
        this.moveUntil = game.ticks + 45;
        if (game.phase === "aim") {
          this.aim = aim;
          if (!this.direction && game.active.grounded)
            game.active.facing = Math.cos(aim.angle) < 0 ? -1 : 1;
        }
        break;
      }
      case "jump":
        if (
          [-1, 0, 1].includes(input.direction) &&
          typeof input.backflip === "boolean"
        )
          this.jump.request(game, input.direction, input.backflip);
        break;
      case "attack": {
        const aim = readAim(input.aim);
        if (!aim || game.phase !== "aim") return;
        if (game.attack(aim.weapon, aim.angle, aim.power, aim.target)) {
          this.stop();
          this.aim = aim;
          this.publish();
        } else {
          send(player.socket, {
            type: "notice",
            message: "That move is unavailable. Try another.",
          });
        }
        break;
      }
      case "skip":
        if (game.phase === "aim") {
          this.stop();
          game.endTurn();
          this.publish();
        }
        break;
    }
  }

  tick(now: number): void {
    const game = this.game;
    if (this.players.some((p) => p.awayUntil && now >= p.awayUntil)) {
      this.close("Your opponent couldn’t reconnect. The room has closed.");
      return;
    }
    if (!game || game.phase === "over") {
      if (now >= this.expires)
        this.close("This room expired. Start a new room to play.");
      return;
    }
    if (!this.ready) return;
    const turn = game.turn;
    if (game.ticks >= this.moveUntil) this.direction = 0;
    if (game.acting) game.move(this.direction);
    this.jump.tick(game);
    game.tick();
    if (game.turn !== turn) {
      this.stop();
      this.aim = defaultAim(game.active.facing);
    }
    if (game.winner !== null) this.expires = now + 5 * 60_000;
    if (game.ticks % 2 === 0 || game.events.length) this.publish();
  }
}
