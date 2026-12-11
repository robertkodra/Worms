import { CHOIR_TICKS } from "./game/weapons";
import type { Game, GameEvent } from "./game/simulation";

// Short enough to land between turns. Each line is performed by every voice.
export const BANTER: Record<string, string[]> = {
  turn: ["My go!", "Right then!", "Out the way!", "Who, me?!"],
  hit: ["Nailed it!", "Post for you!", "Ha! No thumbs!", "Did you see that?!"],
  miss: ["What was that?", "Missed a bit!", "I'm over here!", "Nice sky!"],
  friendly: ["Same team!", "My best hat!", "Wrong worm!", "Oopsie!"],
  skip: ["Lunch break!", "Just resting.", "You first!", "I'm a potato."],
  utility: ["Ta-da!", "Catch me now!", "Mind the gap!", "Magic!"],
  heal: ["Much better!", "All fixed!", "Good as new!", "Strawberry!"],
  hurt: ["Ow!", "Oof!", "My ear!", "Oi!"],
  splash: ["Ten out of ten!", "Belly flop!", "Towel!", "Nice dive!"],
  jump: ["Whee!", "No feet!", "Hup!", "Woo-hoo!"],
  hurry: ["Tick, tock!", "Quick, quick!", "Any day now!", "I'm thinking!"],
  panic: ["Oh crumbs!", "Eek!", "Not here!", "Uh-oh!"],
  win: ["We won?!", "Snack time!", "Victory jig!", "I did it!"],
};

export type VoiceLine = { actor: number; line: string; url: string };
export const CAST = ["scout", "pip", "prof"] as const;

export function voiceLine(
  key: string,
  index: number,
  actor: number,
): VoiceLine {
  const role = CAST[actor % CAST.length];
  const number = index % BANTER[key].length;
  return {
    actor,
    line: BANTER[key][number],
    url: `./audio/voices/${role}/${key}-${number}.wav?v=2`,
  };
}

export function chatterEvent(events: GameEvent[]): GameEvent | undefined {
  return (
    events.find((e) => e.type === "result") ??
    events.find((e) => e.type === "splash" && e.actor !== undefined) ??
    events.find((e) => e.type === "outcome") ??
    events.find((e) => e.type === "damage") ??
    events.find((e) => e.type === "turn") ??
    events.find((e) => e.type === "jump")
  );
}
export function chatterKey(event: GameEvent): string {
  if (event.type === "damage") return "hurt";
  if (event.type === "result") return "win";
  return event.type === "outcome" ? (event.outcome ?? "skip") : event.type;
}

// Cosmetic state only. Use a separate line rotation so chatter never consumes
// simulation randomness or changes the opponent's next move.
export class Banter {
  private counts: Record<string, number> = {};
  private last = -Infinity;
  private hurryTurn = -1;
  private jumpTurn = -1;
  private lastJump = -Infinity;
  private panicTurn = -1;
  private tooSoon = -Infinity;

  private alarm(game: Game, now: number) {
    if (game.turn === this.panicTurn || now - this.last < 1250) return;
    for (const p of game.projectiles) {
      if (
        p.submergedTicks ||
        !["grenade", "dynamite", "cluster", "pear"].includes(p.kind)
      )
        continue;
      // Give a nearby worm time to squeal before the chorus or the impact.
      const left = p.fuse - (p.kind === "pear" ? CHOIR_TICKS : 0);
      if (left > 82 || left < 49) continue;
      let nearest = 94,
        actor = -1;
      for (const w of game.worms) {
        if (!w.hp) continue;
        const d = Math.hypot(w.x - p.x, w.y - 10 - p.y);
        if (d < nearest) {
          actor = w.id;
          nearest = d;
        }
      }
      if (actor !== -1) {
        this.panicTurn = game.turn;
        return { type: "panic" as const, actor };
      }
    }
  }

  react(game: Game, events: GameEvent[], now: number): VoiceLine | undefined {
    const event = chatterEvent(events);
    if (
      events.some((e) => e.type === "choir") ||
      game.projectiles.some((p) => p.kind === "pear" && p.fuse <= CHOIR_TICKS)
    )
      return;
    if (events.some((e) => e.type === "blast" && e.weapon === "pear"))
      this.tooSoon = now + 350;
    if (now < this.tooSoon && event?.type !== "result") return;
    const warning = event ? undefined : this.alarm(game, now);
    let key: string;
    if (event) key = chatterKey(event);
    else if (warning) key = warning.type;
    else if (
      game.mode !== "practice" &&
      game.phase === "aim" &&
      game.turnTicks <= 6 * 60 &&
      game.turnTicks > 4 * 60 &&
      this.hurryTurn !== game.turn
    ) {
      this.hurryTurn = game.turn;
      key = "hurry";
    } else return;
    if (key === "jump") {
      if (this.jumpTurn === game.turn || now - this.lastJump < 12000) return;
      this.jumpTurn = game.turn;
    }
    // Let a joke finish. Little movement noises don't drown out a real event.
    const spacing =
      key === "win"
        ? 0
        : key === "panic"
          ? 1250
          : key === "hurt"
            ? 1070
            : key === "turn"
              ? 8000
              : key === "jump" || key === "hurry"
                ? 4500
                : 2400;
    if (now - this.last < spacing) return;
    let worm =
      game.worms.find((w) => w.id === (warning?.actor ?? event?.actor)) ??
      game.active;
    if (key === "win") {
      const winner = game.worms.find((w) => w.team === game.winner && w.hp > 0);
      if (!winner) return;
      worm = winner;
    } else if (key === "splash" || key === "miss") {
      // The onlooker gets the punchline, never the worm that's underwater.
      const rivals = game.worms.filter((w) => w.team !== worm.team && w.hp > 0);
      const observer = rivals.find((w) => w.id === game.activeId) ?? rivals[0];
      if (!observer) return;
      worm = observer;
    }
    if (!worm.hp) return;
    this.last = now;
    if (key === "jump") this.lastJump = now;
    const index =
      this.counts[key] ?? (key === "miss" ? 0 : game.seed % BANTER[key].length);
    this.counts[key] = index + 1;
    return voiceLine(key, index, worm.id);
  }
}
