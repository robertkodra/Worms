import { describe, expect, it } from "vitest";
import { WEAPON_IDS, type GameEvent } from "../src/game/simulation";
import { itemSound, actionSound } from "../src/item-sounds";
import type { Fx } from "../src/sound-kit";

function record(play: (fx: Fx) => void) {
  const layers: unknown[][] = [];
  play({
    tone(...parameters) {
      layers.push(["tone", ...parameters]);
    },
    noise(...parameters) {
      layers.push(["noise", ...parameters]);
    },
    pick: (min, max) => (min + max) / 2,
  });
  return layers;
}

function cue(type: GameEvent["type"], options: Partial<GameEvent> = {}) {
  return record((fx) => actionSound(fx, { type, x: 0, y: 0, ...options }));
}

describe("item sounds", () => {
  it("gives every pickup and every launch its own audible pattern", () => {
    const pickups = WEAPON_IDS.map((kind) =>
      record((fx) => itemSound(fx, kind)),
    );
    const launches = WEAPON_IDS.filter(
      (kind) => !["shove", "bridge", "teleport", "medkit"].includes(kind),
    ).map((weapon) => cue("fire", { weapon }));
    for (const sounds of [pickups, launches]) {
      expect(sounds.every((layers) => layers.length >= 2)).toBe(true);
      expect(new Set(sounds.map((layers) => JSON.stringify(layers))).size).toBe(
        sounds.length,
      );
    }
  });

  it("distinguishes pear sparkles, submerged bursts, and a draw", () => {
    const normal = cue("blast", { value: 105 });
    const pear = cue("blast", { weapon: "pear", value: 105 });
    const wet = cue("blast", { weapon: "pear", value: 105, medium: "water" });
    expect(pear.length).toBeGreaterThan(normal.length);
    expect(wet).not.toEqual(pear);
    expect(cue("result", { value: -1 })).not.toEqual(
      cue("result", { value: 0 }),
    );
  });

  it("leaves solo, movement and dialogue cues to their own players", () => {
    for (const type of ["choir", "step", "land", "jump", "outcome"] as const)
      expect(cue(type)).toEqual([]);
  });
});
