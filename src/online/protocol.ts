import type { Game, GameEvent, Weapon } from "../game/simulation";

export type Team = 0 | 1;
export type RoomStatus =
  "waiting" | "searching" | "playing" | "opponent-away" | "rematch" | "invited";

export interface Aim {
  angle: number;
  weapon: Weapon;
  power: number;
  target: { x: number; y: number };
}

export function defaultAim(facing = 1): Aim {
  return {
    angle: facing > 0 ? -Math.PI / 4 : (-3 * Math.PI) / 4,
    weapon: "rocket",
    power: 0.7,
    target: { x: 800, y: 450 },
  };
}

export type Entry =
  | { type: "create" | "quick" }
  | { type: "join"; code: string; token?: string; resume?: boolean };

export type Command =
  | { type: "input"; direction: number; aim: Aim }
  | { type: "jump"; direction: number; backflip: boolean }
  | { type: "attack"; aim: Aim }
  | { type: "skip" | "stop" | "rematch" };

export type ClientMessage =
  Entry | { type: "leave" } | (Command & { turn: number; match: number });

// Only the match host runs physics. Clients keep a renderable Game with the latest
// public state. Each ordered update can omit unchanged groups of fields.
export type View = Pick<
  Game,
  | "ticks"
  | "turnTicks"
  | "retreatTicks"
  | "settleTicks"
  | "phase"
  | "turn"
  | "activeId"
  | "winner"
  | "wind"
  | "water"
  | "worms"
  | "projectiles"
  | "inventory"
  | "stats"
>;

export interface Frame {
  type: "frame";
  match: number;
  seed: number;
  state: Partial<View>;
  aim?: Aim;
  events?: GameEvent[];
  terrain?: { revision: number; runs: number[] };
}

export type ServerMessage =
  | { type: "lan"; address: string }
  | { type: "seat"; code: string; token: string; team: Team }
  | { type: "status"; status: RoomStatus }
  | { type: "notice" | "left" | "error"; message: string }
  | Frame;
