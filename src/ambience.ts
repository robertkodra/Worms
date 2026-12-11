// "Low Tide" – sixteen bars, with space between the calls for the crew.
// Each row holds bass, a three-note pad voicing, and a syncopated reply.
const score = [
  [38, 53, 60, 64, 69, 72, 76],
  [43, 55, 59, 64, 74, 0, 0],
  [36, 55, 60, 62, 0, 67, 69],
  [41, 53, 57, 64, 72, 0, 0],
  [38, 53, 60, 64, 69, 72, 76],
  [43, 55, 59, 64, 79, 74, 0],
  [40, 55, 59, 62, 71, 0, 67],
  [45, 55, 57, 62, 0, 0, 0],
  [38, 53, 60, 64, 0, 76, 77],
  [43, 55, 59, 64, 74, 71, 67],
  [36, 52, 55, 62, 72, 0, 0],
  [41, 53, 57, 64, 0, 67, 69],
  [34, 53, 57, 62, 74, 72, 69],
  [43, 53, 58, 64, 67, 0, 70],
  [45, 52, 55, 60, 69, 0, 64],
  [45, 52, 55, 62, 0, 0, 0],
];

const rate = 24000;
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

// Render once off the game clock. Two bars of warmup carry the previous
// chord and echoes across the loop point, even when the frame rate dips.
async function arrange(theme: string) {
  const ice = theme === "frost",
    rock = theme === "canyon";
  const beat = 60 / (ice ? 80 : rock ? 96 : 90);
  const bar = 4 * beat;
  const c = new OfflineAudioContext(
    2,
    Math.round((score.length + 2) * bar * rate),
    rate,
  );
  const echo = c.createDelay();
  echo.delayTime.value = beat * (rock ? 0.75 : 0.5);
  const echoLevel = c.createGain();
  echoLevel.gain.value = rock ? 0.32 : 0.2;
  echo.connect(echoLevel).connect(c.destination);

  function pan(position: number, repeat = false) {
    const node = c.createStereoPanner();
    node.pan.value = position;
    node.connect(c.destination);
    if (repeat) node.connect(echo);
    return node;
  }
  const centre = pan(0),
    left = pan(-0.45),
    right = pan(0.45);
  const keys = [pan(-0.3, true), pan(0.3, true)];
  const wave = (harmonics: number[]) =>
    c.createPeriodicWave(
      new Float32Array(harmonics.length),
      Float32Array.from(harmonics),
    );
  const bass = wave([0, 1, 0.39, 0.12, 0.07]);
  const tine = wave([0, 1, 0.38, 0.08, ice ? 0.48 : 0.15, 0, 0.08]);

  function note(
    bus: AudioNode,
    at: number,
    frequency: number,
    volume: number,
    attack: number,
    length: number,
    timbre?: PeriodicWave,
    slide?: number,
  ) {
    const voice = c.createOscillator(),
      envelope = c.createGain();
    if (timbre) voice.setPeriodicWave(timbre);
    voice.frequency.value = frequency;
    if (slide) {
      voice.frequency.setValueAtTime(frequency, at);
      voice.frequency.exponentialRampToValueAtTime(slide, at + length);
    }
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(volume, at + attack);
    if (timbre === bass) {
      envelope.gain.exponentialRampToValueAtTime(
        volume * 0.48,
        at + length * 0.41,
      );
    } else if (length === 2 * bar) {
      envelope.gain.exponentialRampToValueAtTime(
        volume * 0.52,
        at + length * 0.48,
      );
    }
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    voice.connect(envelope).connect(bus);
    voice.start(at);
    voice.stop(at + length);
  }

  // The wash and the brushed offbeat share a small, locally seeded noise bed.
  const wind = c.createBuffer(1, bar * rate, rate);
  const samples = wind.getChannelData(0);
  let seed = 41;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed / 2147483648 - 1;
  }
  const air = c.createBufferSource();
  air.buffer = wind;
  air.loop = true;
  air.start();
  function breeze(bus: AudioNode, frequency: number) {
    const band = c.createBiquadFilter(),
      level = c.createGain();
    band.type = "bandpass";
    band.frequency.value = frequency;
    band.Q.value = 0.75;
    level.gain.value = 0;
    air.connect(band).connect(level).connect(bus);
    return level.gain;
  }
  const surf = breeze(left, ice ? 920 : rock ? 360 : 560);
  const rush = breeze(right, rock ? 680 : 1220);
  const brush = breeze(right, 4200);
  for (let i = 0; i < score.length + 2; i++) {
    const n = (i + score.length - 2) % score.length;
    const [root, a, b, d, ...melody] = score[n];
    const t = i * bar;
    surf.linearRampToValueAtTime(n % 2 ? 0.061 : 0.027, t);
    rush.linearRampToValueAtTime(n % 4 === 2 ? 0.031 : 0.009, t);
    [a, b, d].forEach((key, j) => {
      note(
        j === 1 ? left : right,
        t,
        hz(key) * (1 + (j - 1) * 0.0015),
        0.077,
        beat * 1.15,
        2 * bar,
      );
    });

    note(centre, t, hz(root), 0.213, 0.046, 3.8 * beat, bass);
    note(
      centre,
      t + 2.5 * beat,
      hz(n % 2 ? root + 7 : root + 12),
      0.148,
      0.02,
      1.85 * beat,
      bass,
    );
    if (n % 4 === 3)
      note(
        centre,
        t + 3.55 * beat,
        hz(root + 5),
        0.114,
        0.032,
        0.52 * beat,
        bass,
      );
    melody.forEach((key, j) => {
      if (!key) return;
      const offset = (n % 2 ? [0, 1.5, 2.55] : [0.55, 1.25, 2])[j];
      note(
        keys[j % 2],
        t + offset * beat,
        hz(key + (ice ? 12 : 0)),
        ice ? 0.073 : 0.102,
        0.009,
        (ice ? 3.8 : 2.7) * beat,
        tine,
      );
    });

    for (let step = 0; step < 4; step++) {
      const offbeat = t + (step + 0.55) * beat;
      brush.setValueAtTime(0, offbeat);
      brush.linearRampToValueAtTime(step % 2 ? 0.043 : 0.022, offbeat + 0.008);
      brush.exponentialRampToValueAtTime(0.0001, offbeat + 0.13);
      if (step % 2 === 0)
        note(centre, t + step * beat, 116, 0.11, 0.004, 0.29, undefined, 44);
    }

    // Far shore calls alternate sides. In the snow, use a glassy chime.
    if (n === 1 || n === 10) {
      const bus = keys[n % 2];
      if (ice) note(bus, t + beat, hz(86), 0.034, 0.02, bar, tine);
      else {
        const f = rock ? 790 : 1450;
        note(bus, t + beat, f, 0.025, 0.05, 0.22, undefined, f * 1.48);
        note(
          bus,
          t + beat + 0.24,
          f * 1.25,
          0.021,
          0.036,
          0.27,
          undefined,
          f * 0.83,
        );
      }
    }
  }
  surf.linearRampToValueAtTime(0.027, c.length / rate);
  rush.linearRampToValueAtTime(0.009, c.length / rate);
  return { buffer: await c.startRendering(), start: bar * 2 };
}

export class Ambience {
  private theme = "";
  private track?: ReturnType<typeof arrange>;
  private source?: AudioBufferSourceNode;
  private active = false;
  private elapsed = 0;
  private started = 0;
  constructor(
    private ctx: AudioContext,
    private output: AudioNode,
  ) {}

  play(theme: string): void {
    if (typeof OfflineAudioContext === "undefined") return;
    if (this.active && this.theme === theme) return;
    this.stop();
    this.active = true;
    if (!this.track || this.theme !== theme) {
      this.theme = theme;
      this.elapsed = 0;
      this.track = arrange(theme);
    }
    const track = this.track;
    void track
      .then(({ buffer, start }) => {
        if (!this.active || this.track !== track || this.source) return;
        const player = this.ctx.createBufferSource();
        player.buffer = buffer;
        player.loop = true;
        player.loopStart = start;
        const fade = this.ctx.createGain();
        this.started = this.ctx.currentTime;
        fade.gain.setValueAtTime(0, this.started);
        fade.gain.linearRampToValueAtTime(1, this.started + 0.16);
        player.connect(fade).connect(this.output);
        player.onended = () => fade.disconnect();
        player.start(
          this.started,
          start + (this.elapsed % (buffer.duration - start)),
        );
        this.source = player;
      })
      .catch(() => {
        // Unsupported offline rendering must never interrupt the match.
      });
  }

  stop(): void {
    this.active = false;
    if (!this.source) return;
    // Opening the arsenal must not restart the music from its first bar.
    this.elapsed += this.ctx.currentTime - this.started;
    this.source.stop();
    this.source.disconnect();
    this.source = undefined;
  }
}
