import { WORLD_HEIGHT, WORLD_WIDTH } from "../game/terrain";
import {
  WEAPON_IDS,
  type GameEvent,
  type Projectile,
  type Worm,
} from "../game/simulation";
import type { Aim, Frame, RoomStatus, ServerMessage, View } from "./protocol";

// PeerJS delivers data supplied by the other browser. Keep this validator
// deliberately boring and bounded. The guest applies a frame to a live Game,
// so accepting an object with an unexpected key or an oversized array would
// give an untrusted peer a direct path into rendering and simulation state.
const MAX_TERRAIN_CELLS = WORLD_WIDTH * WORLD_HEIGHT;
const MAX_TERRAIN_RUNS = 100_000;
const MAX_EVENTS = 512;
const MAX_PROJECTILES = 64;
const MAX_TRAIL = 35;
const MAX_WORMS = 6;
const projectileKinds = new Set([
  "rocket",
  "grenade",
  "cluster",
  "pear",
  "fragment",
  "dynamite",
  "mortar",
  "airstrike",
]);
const phases = new Set(["aim", "retreat", "settle", "over"]);
const statuses = new Set<RoomStatus>([
  "waiting",
  "searching",
  "playing",
  "opponent-away",
  "rematch",
  "invited",
]);
const eventTypes = new Set([
  "blast",
  "choir",
  "jump",
  "damage",
  "death",
  "splash",
  "fire",
  "bridge",
  "turn",
  "result",
  "shove",
  "bounce",
  "land",
  "step",
  "tracer",
  "teleport",
  "heal",
  "outcome",
]);
const outcomes = new Set([
  "hit",
  "miss",
  "friendly",
  "skip",
  "utility",
  "heal",
]);
const stateKeys = new Set([
  "ticks",
  "turnTicks",
  "retreatTicks",
  "settleTicks",
  "phase",
  "turn",
  "activeId",
  "winner",
  "wind",
  "water",
  "worms",
  "projectiles",
  "inventory",
  "stats",
]);
const wormKeys = new Set([
  "id",
  "name",
  "team",
  "x",
  "y",
  "vx",
  "vy",
  "hp",
  "facing",
  "grounded",
  "jumping",
  "drowned",
  "walk",
  "hurt",
  "fallStart",
]);
const projectileKeys = new Set([
  "x",
  "y",
  "vx",
  "vy",
  "kind",
  "owner",
  "age",
  "fuse",
  "resting",
  "clearedOwner",
  "submergedTicks",
  "trail",
]);
const eventKeys = new Set([
  "type",
  "x",
  "y",
  "value",
  "actor",
  "weapon",
  "endX",
  "endY",
  "outcome",
  "medium",
  "waterLevel",
]);

const frameKeys = new Set([
  "type",
  "match",
  "seed",
  "state",
  "aim",
  "events",
  "terrain",
]);
const aimKeys = new Set(["angle", "weapon", "power", "target"]);
const targetKeys = new Set(["x", "y"]);
const terrainKeys = new Set(["revision", "runs"]);
const statsKeys = new Set(["shots", "damage", "craters"]);

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return;
  return value as RecordValue;
}

function only(value: RecordValue, keys: Set<string>): boolean {
  return Object.keys(value).every((key) => keys.has(key));
}

function finite(
  value: unknown,
  min = -Infinity,
  max = Infinity,
): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

function integer(value: unknown, min: number, max: number): value is number {
  return Number.isInteger(value) && finite(value, min, max);
}

function text(value: unknown, max: number): value is string {
  return (
    typeof value === "string" &&
    value.length <= max &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function weapon(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (WEAPON_IDS as readonly string[]).includes(value)
  );
}

function aim(value: unknown): value is Aim {
  const item = record(value);
  const target = item && record(item.target);
  return (
    !!item &&
    only(item, aimKeys) &&
    finite(item.angle, -Math.PI * 2, Math.PI * 2) &&
    weapon(item.weapon) &&
    finite(item.power, 0, 1) &&
    !!target &&
    only(target, targetKeys) &&
    finite(target.x, -4000, 4000) &&
    finite(target.y, -4000, 4000)
  );
}

function worm(value: unknown): value is Worm {
  const item = record(value);
  return (
    !!item &&
    only(item, wormKeys) &&
    integer(item.id, 0, MAX_WORMS - 1) &&
    text(item.name, 32) &&
    integer(item.team, 0, 1) &&
    finite(item.x, -200, 1_800) &&
    finite(item.y, -1_000, 2_000) &&
    finite(item.vx, -100_000, 100_000) &&
    finite(item.vy, -100_000, 100_000) &&
    integer(item.hp, 0, 100) &&
    [-1, 1].includes(item.facing as number) &&
    typeof item.grounded === "boolean" &&
    typeof item.jumping === "boolean" &&
    typeof item.drowned === "boolean" &&
    finite(item.walk, 0, 1_000_000_000) &&
    finite(item.hurt, 0, 1) &&
    finite(item.fallStart, -1_000, 2_000)
  );
}

function point(value: unknown): boolean {
  const item = record(value);
  return (
    !!item &&
    only(item, targetKeys) &&
    finite(item.x, -1_000, 3_000) &&
    finite(item.y, -2_000, 3_000)
  );
}

function projectile(value: unknown): value is Projectile {
  const item = record(value);
  if (
    !item ||
    !only(item, projectileKeys) ||
    typeof item.kind !== "string" ||
    !projectileKinds.has(item.kind)
  )
    return false;
  return (
    finite(item.x, -1_000, 3_000) &&
    finite(item.y, -2_000, 3_000) &&
    finite(item.vx, -100_000, 100_000) &&
    finite(item.vy, -100_000, 100_000) &&
    integer(item.owner, 0, MAX_WORMS - 1) &&
    integer(item.age, 0, 10_000_000) &&
    integer(item.fuse, -1, 10_000_000) &&
    typeof item.resting === "boolean" &&
    typeof item.clearedOwner === "boolean" &&
    integer(item.submergedTicks, 0, 10_000_000) &&
    Array.isArray(item.trail) &&
    item.trail.length <= MAX_TRAIL &&
    item.trail.every(point)
  );
}

function gameEvent(value: unknown): value is GameEvent {
  const item = record(value);
  if (
    !item ||
    !only(item, eventKeys) ||
    typeof item.type !== "string" ||
    !eventTypes.has(item.type)
  )
    return false;
  if (!finite(item.x, -1_000, 3_000) || !finite(item.y, -2_000, 3_000))
    return false;
  if (
    Object.hasOwn(item, "value") &&
    !finite(item.value, -10_000_000, 10_000_000)
  )
    return false;
  if (Object.hasOwn(item, "actor") && !integer(item.actor, 0, MAX_WORMS - 1))
    return false;
  if (Object.hasOwn(item, "weapon") && !weapon(item.weapon)) return false;
  if (Object.hasOwn(item, "endX") && !finite(item.endX, -1_000, 3_000))
    return false;
  if (Object.hasOwn(item, "endY") && !finite(item.endY, -1_000, 3_000))
    return false;
  if (
    Object.hasOwn(item, "outcome") &&
    (typeof item.outcome !== "string" || !outcomes.has(item.outcome))
  )
    return false;
  if (Object.hasOwn(item, "medium") && item.medium !== "water") return false;
  return (
    !Object.hasOwn(item, "waterLevel") || finite(item.waterLevel, 0, 1_000)
  );
}

function worms(value: unknown): value is Worm[] {
  return (
    Array.isArray(value) &&
    value.length === MAX_WORMS &&
    value.every(
      (item, i) =>
        worm(item) && item.id === i && item.team === Math.floor(i / 3),
    )
  );
}

function projectiles(value: unknown): value is Projectile[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_PROJECTILES &&
    value.every(projectile)
  );
}

function inventory(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 2) return false;
  return value.every((entry) => {
    const item = record(entry);
    return (
      !!item &&
      Object.keys(item).length === WEAPON_IDS.length &&
      WEAPON_IDS.every(
        (id) => Object.hasOwn(item, id) && integer(item[id], -1, 1_000),
      )
    );
  });
}

function stats(value: unknown): boolean {
  const item = record(value);
  return (
    !!item &&
    only(item, statsKeys) &&
    integer(item.shots, 0, 10_000_000) &&
    integer(item.damage, 0, 10_000_000) &&
    integer(item.craters, 0, 10_000_000)
  );
}

function state(value: unknown): value is Partial<View> {
  const item = record(value);
  if (!item || !only(item, stateKeys)) return false;
  if (Object.hasOwn(item, "ticks") && !integer(item.ticks, 0, 10_000_000))
    return false;
  if (Object.hasOwn(item, "turnTicks") && !integer(item.turnTicks, 0, 2_700))
    return false;
  if (
    Object.hasOwn(item, "retreatTicks") &&
    !integer(item.retreatTicks, 0, 300)
  )
    return false;
  if (
    Object.hasOwn(item, "settleTicks") &&
    !integer(item.settleTicks, 0, 10_000)
  )
    return false;
  if (
    Object.hasOwn(item, "phase") &&
    (typeof item.phase !== "string" || !phases.has(item.phase))
  )
    return false;
  if (Object.hasOwn(item, "turn") && !integer(item.turn, 0, 10_000_000))
    return false;
  if (
    Object.hasOwn(item, "activeId") &&
    !integer(item.activeId, 0, MAX_WORMS - 1)
  )
    return false;
  if (
    Object.hasOwn(item, "winner") &&
    item.winner !== null &&
    ![-1, 0, 1].includes(item.winner as number)
  )
    return false;
  if (Object.hasOwn(item, "wind") && !finite(item.wind, -100, 100))
    return false;
  if (Object.hasOwn(item, "water") && !finite(item.water, -1_000, 1_000))
    return false;
  if (Object.hasOwn(item, "worms") && !worms(item.worms)) return false;
  if (Object.hasOwn(item, "projectiles") && !projectiles(item.projectiles))
    return false;
  if (Object.hasOwn(item, "inventory") && !inventory(item.inventory))
    return false;
  return !Object.hasOwn(item, "stats") || stats(item.stats);
}

function terrain(value: unknown): boolean {
  const item = record(value);
  if (
    !item ||
    !only(item, terrainKeys) ||
    !integer(item.revision, 0, 1_000_000) ||
    !Array.isArray(item.runs) ||
    item.runs.length === 0 ||
    item.runs.length > MAX_TERRAIN_RUNS
  )
    return false;
  let cells = 0;
  for (const run of item.runs) {
    if (!integer(run, 4, MAX_TERRAIN_CELLS * 4 + 3)) return false;
    cells += Math.floor(run / 4);
    if (cells > MAX_TERRAIN_CELLS) return false;
  }
  return cells === MAX_TERRAIN_CELLS;
}

function frame(value: unknown): value is Frame {
  const item = record(value);
  if (
    !item ||
    !only(item, frameKeys) ||
    item.type !== "frame" ||
    !integer(item.match, 1, 1_000) ||
    !integer(item.seed, 1, 999_999) ||
    !state(item.state)
  )
    return false;
  if (Object.hasOwn(item, "aim") && !aim(item.aim)) return false;
  if (
    Object.hasOwn(item, "events") &&
    (!Array.isArray(item.events) ||
      item.events.length > MAX_EVENTS ||
      !item.events.every(gameEvent))
  )
    return false;
  return !Object.hasOwn(item, "terrain") || terrain(item.terrain);
}

export function isServerMessage(value: unknown): value is ServerMessage {
  try {
    const item = record(value);
    if (!item || typeof item.type !== "string") return false;
    if (item.type === "seat")
      return (
        only(item, new Set(["type", "code", "token", "team"])) &&
        typeof item.code === "string" &&
        /^[A-Z0-9]{6}$/.test(item.code) &&
        typeof item.token === "string" &&
        /^[A-Za-z0-9_-]{1,128}$/.test(item.token) &&
        (item.team === 0 || item.team === 1)
      );
    if (item.type === "status")
      return (
        only(item, new Set(["type", "status"])) &&
        typeof item.status === "string" &&
        statuses.has(item.status as RoomStatus)
      );
    if (item.type === "frame") return frame(item);
    if (item.type === "notice" || item.type === "left" || item.type === "error")
      return (
        only(item, new Set(["type", "message"])) && text(item.message, 500)
      );
    // LAN discovery is a local Node-server hint, never a peer wire message.
    return false;
  } catch {
    return false;
  }
}
