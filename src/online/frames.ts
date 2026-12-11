import type { Game } from "../game/simulation";
import type { Aim, Frame, View } from "./protocol";

// A fresh frame after each connection resets the baseline for both clients.
// The room transport delivers all following changes in order until the next reset.
export class Frames {
  private sent = new Map<string, string>();
  private revision = -1;

  private changed(key: string, value: unknown): boolean {
    const encoded = JSON.stringify(value);
    if (this.sent.get(key) === encoded) return false;
    this.sent.set(key, encoded);
    return true;
  }

  next(game: Game, aim: Aim, match: number): Frame {
    const {
      ticks,
      turnTicks,
      retreatTicks,
      settleTicks,
      phase,
      turn,
      activeId,
      winner,
      wind,
      water,
    } = game;
    const state: Partial<View> = {
      ticks,
      turnTicks,
      retreatTicks,
      settleTicks,
      phase,
      turn,
      activeId,
      winner,
      wind,
      water,
    };
    const frame: Frame = { type: "frame", match, seed: game.seed, state };
    for (const key of ["worms", "projectiles", "inventory", "stats"] as const) {
      if (this.changed(key, game[key]))
        Object.assign(state, { [key]: game[key] });
    }
    if (this.changed("aim", aim)) frame.aim = aim;
    if (game.events.length) frame.events = game.events.splice(0);

    // Pack the 1.44 MB collision map only on actual terrain changes. A full
    // run-length encoded map also recovers any craters missed during reconnect.
    const { revision, cells } = game.terrain;
    if (revision !== this.revision) {
      this.revision = revision;
      const runs: number[] = [];
      for (let i = 0; i < cells.length;) {
        const value = cells[i];
        let end = i + 1;
        while (end < cells.length && cells[end] === value) end++;
        runs.push((end - i) * 4 + value);
        i = end;
      }
      frame.terrain = { revision, runs };
    }
    return frame;
  }
}
