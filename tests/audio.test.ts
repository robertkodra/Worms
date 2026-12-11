import { Game } from "../src/game/simulation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { AudioBus } from "../src/audio";
import { BANTER, CAST } from "../src/banter";

class FakeGain {
  gain = { value: 0, setTargetAtTime: vi.fn() };
  connect = vi.fn();
  disconnect = vi.fn();
}
class FakeSource {
  buffer: unknown;
  playbackRate = { value: 1 };
  connect = vi.fn();
  disconnect = vi.fn();
  onended: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn(() => this.onended?.());
}
class FakeContext {
  state = "running";
  currentTime = 0;
  destination = {};
  sources: FakeSource[] = [];
  resume = vi.fn(async () => {
    this.state = "running";
  });
  suspend = vi.fn(async () => {
    this.state = "suspended";
  });
  createGain = () => new FakeGain();
  createBufferSource = () => {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  };
  decodeAudioData = vi.fn(async () => ({ duration: 2 }));
}
let context: FakeContext;
async function flush(): Promise<void> {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}
beforeEach(() => {
  context = new FakeContext();
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        return context;
      }
    },
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(16),
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("bundled spoken reactions", () => {
  it("ships one metadata-free PCM clip for every original line", () => {
    const manifest = JSON.parse(
      readFileSync(
        new URL("../public/audio/voices/manifest.json", import.meta.url),
        "utf8",
      ),
    );
    expect(manifest.clips).toHaveLength(
      CAST.length * Object.values(BANTER).flat().length,
    );
    for (const role of CAST)
      for (const [category, lines] of Object.entries(BANTER))
        lines.forEach((line, index) => {
          const name = `${role}/${category}-${index}.wav`;
          expect(
            manifest.clips.find((clip: { file: string }) => clip.file === name)
              .text,
          ).toBe(line);
          const data = readFileSync(
            new URL(`../public/audio/voices/${name}`, import.meta.url),
          );
          expect(createHash("sha256").update(data).digest("hex")).toBe(
            manifest.clips.find((clip: { file: string }) => clip.file === name)
              .sha256,
          );
          expect(data.toString("ascii", 0, 4)).toBe("RIFF");
          expect(data.toString("ascii", 8, 12)).toBe("WAVE");
          expect(data.toString("ascii", 36, 40)).toBe("data");
          expect(data.readUInt32LE(40)).toBe(data.length - 44);
          expect(data.readUInt16LE(22)).toBe(1);
          expect(data.readUInt16LE(34)).toBe(16);
          let peak = 0;
          for (let i = 44; i < data.length; i += 2)
            peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
          expect(peak).toBeGreaterThan(1000);
          expect(peak).toBeLessThanOrEqual(27001);
        });
  });
  it("plays from a local buffer and reuses decoded clips", async () => {
    const bus = new AudioBus();
    bus.unlock();
    bus.speak("Test", 0, "/audio/voices/scout/miss-3.wav");
    await flush();
    expect(bus.clipsPlayed).toBe(1);
    expect(context.sources[0].start).toHaveBeenCalledOnce();
    bus.speak("Test", 1, "/audio/voices/scout/miss-3.wav");
    await flush();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(context.sources[0].stop).toHaveBeenCalledOnce();
    expect(bus.clipsPlayed).toBe(2);
  });
  it("mute and pause stop voice playback immediately", async () => {
    const bus = new AudioBus();
    bus.unlock();
    bus.speak("Test", 0, "/audio/voices/scout/miss-3.wav");
    await flush();
    bus.setMuted(true);
    expect(context.sources[0].stop).toHaveBeenCalledOnce();
    expect(bus.voiceState).toBe("idle");
    bus.setMuted(false);
    bus.speak("Test", 0, "/audio/voices/scout/miss-3.wav");
    await flush();
    bus.suspend();
    expect(context.sources[1].stop).toHaveBeenCalledOnce();
    expect(context.state).toBe("suspended");
  });
  it("does not play a late-loading clip after pause or disabled voices", async () => {
    let resolve!: (value: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((r) => {
            resolve = r;
          }),
      ),
    );
    const bus = new AudioBus();
    bus.unlock();
    bus.speak("Test", 0, "/audio/voices/scout/miss-3.wav");
    bus.setVoices(false);
    resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) });
    await flush();
    expect(context.sources).toHaveLength(0);
    expect(bus.clipsPlayed).toBe(0);
  });
});

describe("timed effects", () => {
  function singingGame() {
    const game = new Game(41823);
    game.attack("pear", -1, 0.6);
    game.projectiles[0].fuse = 90;
    game.projectiles[0].age = 144;
    return game;
  }
  it("plays the choir once, seeks into the song after a pause and stops at the burst", async () => {
    const game = singingGame(),
      bus = new AudioBus();
    bus.unlock();
    bus.update(game, "garden");
    bus.update(game, "garden");
    await flush();
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0].start).toHaveBeenCalledWith(0, 0);
    bus.suspend();
    expect(context.sources[0].stop).toHaveBeenCalledOnce();
    bus.unlock();
    game.projectiles[0].fuse = 42;
    bus.update(game, "garden");
    await flush();
    expect(context.sources[1].start).toHaveBeenCalledWith(0, 0.8);
    expect(fetch).toHaveBeenCalledTimes(1);
    game.projectiles = [];
    bus.update(game, "garden");
    expect(context.sources[1].stop).toHaveBeenCalledOnce();
    expect(bus.choirPlays).toBe(2);
  });
  it.each(["mute", "pause", "new game"])(
    "drops a pending chorus on %s",
    async (action) => {
      let resolve!: (value: unknown) => void;
      vi.stubGlobal("fetch", () => new Promise((r) => (resolve = r)));
      const bus = new AudioBus();
      bus.unlock();
      bus.update(singingGame(), "garden");
      if (action === "mute") bus.setMuted(true);
      else if (action === "pause") bus.suspend();
      else bus.stopScene();
      resolve({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) });
      await flush();
      expect(context.sources).toHaveLength(0);
    },
  );
  it("resumes cached lines on the first tap, with the selected pitch", async () => {
    const bus = new AudioBus();
    bus.unlock();
    bus.speak("My go!", 0, "a.wav");
    await flush();
    bus.suspend();
    let release!: () => void;
    context.resume.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          release = () => {
            context.state = "running";
            r();
          };
        }),
    );
    bus.setVoicePitch(1.15);
    bus.speak("My go!", 0, "a.wav");
    await flush();
    expect(bus.clipsPlayed).toBe(1);
    release();
    await flush();
    expect(context.sources[1].playbackRate.value).toBe(1.15);
    expect(context.sources[1].start).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("keeps all four mix settings bounded when recovering preferences", () => {
    const bus = new AudioBus();
    bus.setVoicePitch(NaN);
    bus.setVoiceVolume(-1);
    bus.setEffectsVolume(2);
    bus.setMusicVolume(Infinity);
    expect([
      bus.voicePitch,
      bus.voiceVolume,
      bus.effectsVolume,
      bus.musicVolume,
    ]).toEqual([1, 0, 1, 0.54]);
  });
});
