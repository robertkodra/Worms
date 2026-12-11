import type { Game, GameEvent } from "./game/simulation";

// Short enough to land between turns. Each line is performed by every voice.
export const BANTER: Record<string, string[]> = {
  turn: [
    "Tiny legs. Big plans!",
    "Right! Where's the silly button?",
    "Ooh, pick me! Oh, it's me.",
    "Stand back! I'm a professional.",
  ],
  hit: [
    "Oh! I meant to do that.",
    "Special delivery!",
    "Ha! Who needs thumbs?",
    "Did you see that?!",
  ],
  miss: [
    "What was that?",
    "Did you just miss the island?",
    "Yoo-hoo! I'm over here!",
    "Ooh, you got the sky!",
  ],
  friendly: [
    "Oops. Same team.",
    "I'll get you a new hat!",
    "Sorry! Wrong worm!",
    "Can we pretend that didn't happen?",
  ],
  skip: [
    "I'm on my lunch break.",
    "Just checking the soil.",
    "After you. No, really!",
    "Quiet! I'm a potato.",
  ],
  utility: [
    "Ta-da!",
    "Try reaching me now!",
    "Mind the gap!",
    "Bet you can't do that!",
  ],
  heal: [
    "Oh, that's better!",
    "Medic! Oh wait, that's me.",
    "All patched up!",
    "It's a strawberry one!",
  ],
  hurt: [
    "Oi! My good side!",
    "Ow! I was using that!",
    "Hey! Watch the hair!",
    "Excuse me?!",
  ],
  splash: [
    "Ten out of ten!",
    "Ooh, belly flop!",
    "Somebody get a towel!",
    "Was that the deep end?",
  ],
  jump: ["Woo-hoo!", "Look! No feet!", "Up we go!", "To the moon!"],
  hurry: [
    "Tick tock, tiny clock!",
    "Quick! Think of something!",
    "Is it ticking faster?",
    "I'm thinking! I'm thinking!",
  ],
  win: [
    "We won?! We won!",
    "Right. Who brought snacks?",
    "Tiny victory dance!",
    "Best. Day. Ever!",
  ],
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
    url: `./audio/voices/${role}/${key}-${number}.wav`,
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

  react(game: Game, events: GameEvent[], now: number): VoiceLine | undefined {
    const event = chatterEvent(events);
    let key: string;
    if (event) key = chatterKey(event);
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
        : key === "turn"
          ? 8000
          : key === "jump" || key === "hurry"
            ? 4500
            : 2400;
    if (now - this.last < spacing) return;
    let worm = game.worms.find((w) => w.id === event?.actor) ?? game.active;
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
