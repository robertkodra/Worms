// Short, spatial effects share an audio clock. Sources remain cancellable even
// when scheduled slightly ahead, so a pause can't leak cues into the next turn.
export interface Fx {
  tone(
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
    type?: OscillatorType,
    delay?: number,
    attack?: number,
  ): void;
  noise(
    duration: number,
    cutoff: number,
    volume: number,
    delay?: number,
    type?: BiquadFilterType,
    attack?: number,
  ): void;
  pick(min: number, max: number): number;
}

export class SoundKit implements Fx {
  private voices = new Set<AudioScheduledSourceNode>();
  private hiss?: AudioBuffer;
  private pan = 0;
  private level = 1;
  constructor(
    private ctx: AudioContext,
    private output: AudioNode,
  ) {}

  stop() {
    for (const v of this.voices) {
      v.stop();
      v.disconnect();
    }
    this.voices.clear();
  }

  at(pan = 0, level = 1) {
    this.pan = Math.max(-0.8, Math.min(0.8, pan));
    this.level = level;
    return this;
  }

  pick(min: number, max: number) {
    return min + Math.random() * (max - min);
  }

  private run(
    node: AudioScheduledSourceNode,
    duration: number,
    gain: number,
    delay: number,
    attack: number,
    filter?: AudioNode,
  ) {
    const c = this.ctx,
      at = c.currentTime + delay,
      envelope = c.createGain();
    const peak = Math.max(0.0001, gain * this.level);
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(peak, at + attack);
    envelope.gain.exponentialRampToValueAtTime(peak * 0.003, at + duration);
    envelope.gain.setValueAtTime(0, at + duration + 0.001);
    if (filter) {
      node.connect(filter);
      filter.connect(envelope);
    } else node.connect(envelope);
    const pan =
      this.pan && c.createStereoPanner ? c.createStereoPanner() : undefined;
    if (pan) {
      pan.pan.value = this.pan;
      envelope.connect(pan);
      pan.connect(this.output);
    } else envelope.connect(this.output);
    this.voices.add(node);
    node.onended = () => {
      this.voices.delete(node);
      node.disconnect();
      filter?.disconnect();
      envelope.disconnect();
      pan?.disconnect();
    };
    node.start(at);
    node.stop(at + duration + 0.002);
  }

  tone(
    startHz: number,
    endHz: number,
    duration: number,
    volume: number,
    type: OscillatorType = "sine",
    delay = 0,
    attack = 0.006,
  ) {
    const o = this.ctx.createOscillator(),
      at = this.ctx.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(startHz, at);
    o.frequency.exponentialRampToValueAtTime(endHz, at + duration);
    this.run(o, duration, volume, delay, attack);
  }
  noise(
    duration: number,
    cutoff: number,
    volume: number,
    delay = 0,
    type: BiquadFilterType = "lowpass",
    attack = 0.006,
  ) {
    const c = this.ctx,
      s = c.createBufferSource(),
      f = c.createBiquadFilter();
    if (!this.hiss) {
      this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const samples = this.hiss.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = this.pick(-1, 1);
    }
    s.buffer = this.hiss;
    s.loop = true;
    s.playbackRate.value = this.pick(0.88, 1.14);
    f.type = type;
    f.frequency.value = cutoff;
    this.run(s, duration, volume, delay, attack, f);
  }

  // A soft pad lands, a rubbery chirp bends up, the tail peels off. The two
  // halves of the wriggle have opposite pitch shapes, with tiny variations.
  squeak(actor: number, reverse: boolean, delay = 0) {
    const c = this.ctx,
      duration = this.pick(0.114, 0.147),
      n = Math.round(c.sampleRate * duration);
    const b = c.createBuffer(1, n, c.sampleRate),
      data = b.getChannelData(0);
    const base =
      ([890, 1005, 814, 957, 919, 859][actor % 6] ?? 900) *
      this.pick(0.92, 1.055);
    let angle = 0,
      rasp = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const bend = reverse
        ? 1.49 - 0.8 * u + 0.17 * Math.sin(u * 7.1)
        : 0.7 + 0.49 * u + 0.49 * Math.sin(u * 3.93);
      rasp = rasp * 0.82 + this.pick(-0.09, 0.09);
      angle +=
        (2 *
          Math.PI *
          base *
          bend *
          (1 + 0.019 * Math.sin(u * 31) + 0.063 * rasp)) /
        c.sampleRate;
      const shape = Math.pow(Math.sin(Math.PI * u), 1.2);
      data[i] =
        shape *
        ((0.75 + rasp) * Math.sin(angle) +
          0.25 * Math.sin(2 * angle + 0.3) +
          0.09 * Math.sin(3 * angle));
    }
    const s = c.createBufferSource();
    s.buffer = b;
    this.run(
      s,
      duration,
      reverse ? 0.37 : 0.42,
      delay + 0.014,
      duration * 0.38,
    );
    this.tone(reverse ? 300 : 230, 108, 0.102, 0.25, "sine", delay, 0.007);
    this.noise(0.083, 1300, 0.24, delay, "bandpass", 0.012);
    this.tone(545, 930, 0.049, 0.1, "sine", delay + 0.091, 0.006);
  }
}
