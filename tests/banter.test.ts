import { describe, expect, it } from "vitest";
import { BANTER, Banter, chatterEvent, voiceLine } from "../src/banter";
import { Game, type GameEvent } from "../src/game/simulation";

const turn: GameEvent = { type: "turn", actor: 0, x: 0, y: 0 };
const miss: GameEvent = { ...turn, type: "outcome", outcome: "miss" };
const splash: GameEvent = { ...turn, type: "splash" };

describe("character reactions", () => {
  it("lets a living rival tease the first miss and rotates lines independently of physics", () => {
    const game = new Game(2718),
      banter = new Banter();
    game.worms[3].hp = 0;
    const before = game.random.getState();
    const lines = [0, 1, 2, 3, 4].map((i) =>
      banter.react(game, [turn, miss], i * 4000),
    );
    expect(lines[0]).toMatchObject({ line: "What was that?", actor: 4 });
    expect(new Set(lines.map((t) => t?.line)).size).toBe(4);
    expect(lines[0]).toEqual(lines.at(-1));
    expect(game.random.getState()).toEqual(before);
  });
  it("uses a separate take for each role and has 52 lines", () => {
    expect(new Set(Object.values(BANTER).flat()).size).toBe(52);
    const actors = [0, 1, 2].map((n) => voiceLine("turn", 1, n));
    expect(new Set(actors.map((a) => a.url)).size).toBe(3);
    expect(new Set(actors.map((a) => a.line)).size).toBe(1);
  });
  it("gives the punchline to a spectator after a splash and lets a winner speak over it", () => {
    const game = new Game(),
      banter = new Banter();
    game.worms[0].hp = 0;
    const result: GameEvent = { ...turn, type: "result", value: 1 };
    expect(chatterEvent([turn, miss, { ...splash, actor: undefined }])).toBe(
      miss,
    );
    expect(banter.react(game, [turn, miss, splash], 0)).toMatchObject({
      actor: 3,
      url: expect.stringMatching(/splash-/),
    });
    game.winner = 1;
    expect(banter.react(game, [splash, result], 100)).toMatchObject({
      actor: 3,
      url: expect.stringMatching(/win-/),
    });
    game.winner = -1;
    expect(banter.react(game, [result], 500)).toBeUndefined();
  });
  it("drops interruptions, repeated jumps and stale time warnings", () => {
    const game = new Game(),
      banter = new Banter();
    const jump: GameEvent = { ...turn, type: "jump" };
    expect(banter.react(game, [turn], 0)).toBeTruthy();
    expect(banter.react(game, [miss], 250)).toBeUndefined();
    expect(banter.react(game, [jump], 6000)?.url).toContain("jump-");
    expect(banter.react(game, [jump], 22000)).toBeUndefined();
    game.turnTicks = 330;
    expect(banter.react(game, [], 39000)?.url).toContain("hurry-");
    expect(banter.react(game, [], 44000)).toBeUndefined();
    game.turnTicks = 60;
    expect(new Banter().react(game, [], 44000)).toBeUndefined();
    const practice = new Game(1, { mode: "practice" });
    practice.turnTicks = 340;
    expect(new Banter().react(practice, [], 5000)).toBeUndefined();
  });
});

describe("situational dialogue", () => {
  it("lets the closest living worm squeal once, then leaves space for the song and starburst", () => {
    const game = new Game(41823),
      banter = new Banter();
    game.attack("pear", -1, 0.65);
    const p = game.projectiles[0];
    const near = game.worms[3];
    Object.assign(p, { x: near.x, y: near.y - 10, fuse: 155 });
    expect(banter.react(game, [], 1000)).toMatchObject({
      actor: near.id,
      url: expect.stringMatching(/panic-/),
    });
    expect(banter.react(game, [], 3400)).toBeUndefined();
    p.fuse = 60;
    expect(banter.react(game, [miss], 5600)).toBeUndefined();
    game.projectiles = [];
    const burst: GameEvent = { type: "blast", weapon: "pear", x: 0, y: 0 };
    expect(
      banter.react(game, [burst, { ...turn, type: "damage" }], 6600),
    ).toBeUndefined();
    expect(banter.react(game, [miss], 7100)?.line).toBe("What was that?");
  });
});
