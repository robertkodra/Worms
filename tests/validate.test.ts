import { describe, expect, it } from "vitest";
import { Game } from "../src/game/simulation";
import { defaultAim } from "../src/online/protocol";
import { Frames } from "../src/online/frames";
import { isServerMessage } from "../src/online/validate";

describe("peer messages", () => {
  it.each(["cluster", "pear"] as const)(
    "accepts frames through a complete %s turn",
    (kind) => {
      const game = new Game(823),
        frames = new Frames(),
        aim = defaultAim();
      const check = () => {
        const frame = JSON.parse(JSON.stringify(frames.next(game, aim, 1)));
        expect(isServerMessage(frame)).toBe(true);
      };
      check();
      game.attack(kind, -1.3, 0.92);
      for (let i = 0; i < 900 && !game.turn; i++) {
        game.tick();
        if (game.events.length || i % 6 === 0) check();
      }
      check();
      expect(game.turn).toBe(1);
    },
  );
  it("accepts every update through rising water and the result", () => {
    const game = new Game(1);
    const frames = new Frames();
    const check = () => {
      const message = frames.next(game, defaultAim(), 1);
      expect(isServerMessage(JSON.parse(JSON.stringify(message)))).toBe(true);
    };
    check();
    for (let i = 0; i < 10000 && game.winner === null; i++) {
      if (game.phase === "aim") game.endTurn();
      game.tick();
      if (game.ticks % 2 === 0 || game.events.length) check();
    }
    expect(game.turn).toBeGreaterThan(40);
    expect(game.winner).not.toBeNull();
  });
  it("rejects malformed or out-of-bounds state and unknown keys", () => {
    const frame = new Frames().next(new Game(123), defaultAim(), 1);
    for (const state of [
      { move: 1 },
      { activeId: 6 },
      { worms: frame.state.worms!.slice(0, 5) },
      { worms: [...frame.state.worms!].reverse() },
      { phase: "secret" },
      { stats: { damage: 0, craters: 0, shots: Infinity } },
      JSON.parse('{"__proto__":{}}'),
    ])
      expect(isServerMessage({ ...frame, state })).toBe(false);
    expect(
      isServerMessage({ ...frame, terrain: { revision: 1, runs: [5, 3] } }),
    ).toBe(false);
    expect(
      isServerMessage({ ...frame, aim: { ...frame.aim, weapon: "unknown" } }),
    ).toBe(false);
    expect(isServerMessage({ type: "lan", address: "127.0.0.1" })).toBe(false);
    expect(isServerMessage({ type: "status", status: "constructor" })).toBe(
      false,
    );
  });
});
