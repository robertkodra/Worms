import type { Game, GameEvent, Weapon } from "./game/simulation";
import { CHOIR_TICKS } from "./game/weapons";
import { Ambience } from "./ambience";
import { SoundKit } from "./sound-kit";
import { itemSound, actionSound } from "./item-sounds";

const CHOIR_URL = "./audio/choir.wav";
const MASTER = 0.32;
const VOICE_GAIN = 1.78;
const knob = (v: number, fallback: number) =>
  Math.max(0, Math.min(1, Number.isFinite(v) ? v : fallback));

/** Original effects and bundled character voices; no game recordings. */
export class AudioBus {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;
  voicesEnabled = true;
  voiceVolume = 0.7;
  voicePitch = 1;
  voiceState: "idle" | "loading" | "playing" | "fallback" = "idle";
  clipsPlayed = 0;
  private voiceGeneration = 0;
  private clipStart = 0;

  // Sample a short window of the actual recording for the talking pose.
  // This follows the playback clock, including pitch changes and silences.
  get mouthOpen(): boolean {
    const buffer = this.clip?.buffer;
    if (!this.ctx || !buffer || this.voiceState !== "playing") return false;
    const t =
      (this.ctx.currentTime - this.clipStart) * this.clip!.playbackRate.value;
    const samples = buffer.getChannelData(0);
    const start = Math.floor((Math.floor(t * 18) / 18) * buffer.sampleRate);
    const end = Math.min(
      start + Math.floor(buffer.sampleRate / 18),
      samples.length,
    );
    let power = 0;
    for (let i = start; i < end; i += 4) power += samples[i] ** 2;
    return power * 4 > (end - start) * 0.014;
  }

  private clip: AudioBufferSourceNode | null = null;
  private clipGain: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private utterance: SpeechSynthesisUtterance | null = null;
  private kit?: SoundKit;
  private fxGain?: GainNode;
  private musicGain?: GainNode;
  private ambience?: Ambience;
  private steps = new Map<number, boolean>();
  private played = new Map<string, number>();
  private sceneId = 0;
  private choir?: AudioBufferSourceNode;
  private choirTicket = 0;
  private choral = false;
  private lastFuse = "";
  private lastSecond = "";
  private backingLevel = -1;
  effectsVolume = 0.84;
  musicVolume = 0.54;
  choirPlays = 0;
  stepsPlayed = 0;
  private chatterTimers: ReturnType<typeof setTimeout>[] = [];
  private synth =
    typeof window !== "undefined" && "speechSynthesis" in window
      ? window.speechSynthesis
      : null;
  get voiceAvailable(): boolean {
    return !!this.synth
      ?.getVoices()
      .some((v) => v.localService && /^en/i.test(v.lang));
  }
  stopVoices(): void {
    this.voiceGeneration++;
    this.clip?.stop();
    this.clip = null;
    this.clipGain = null;
    this.voiceState = "idle";
    if (this.utterance) this.synth?.cancel();
    this.utterance = null;
    this.chatterTimers.forEach(clearTimeout);
    this.chatterTimers = [];
  }
  setVoices(value: boolean): void {
    this.voicesEnabled = value;
    if (!value) this.stopVoices();
  }
  setVoicePitch(value: number): void {
    this.voicePitch = Number.isFinite(value)
      ? Math.min(1.2, Math.max(0.8, value))
      : 1;
  }
  setVoiceVolume(value: number): void {
    this.voiceVolume = Math.max(
      0,
      Math.min(1, Number.isFinite(value) ? value : 0.7),
    );
    if (!this.voiceVolume) this.stopVoices();
    if (this.clipGain && this.ctx)
      this.clipGain.gain.setTargetAtTime(
        this.voiceVolume * VOICE_GAIN,
        this.ctx.currentTime,
        0.03,
      );
  }
  speak(line: string, actor: number, clipUrl?: string): void {
    if (
      this.muted ||
      !this.voicesEnabled ||
      !this.ctx ||
      this.voiceVolume === 0
    )
      return;
    this.stopVoices();
    if (clipUrl) {
      this.voiceState = "loading";
      const generation = this.voiceGeneration;
      const requested = performance.now();
      const c = this.ctx;
      void Promise.all([
        this.load(clipUrl),
        c.state === "running" ? undefined : c.resume(),
      ])
        .then(([decoded]) => {
          if (
            generation !== this.voiceGeneration ||
            this.muted ||
            !this.voicesEnabled ||
            this.ctx?.state !== "running"
          ) {
            if (generation === this.voiceGeneration) this.voiceState = "idle";
            return;
          }
          if (performance.now() - requested > 2200) {
            this.voiceState = "idle";
            return;
          }
          const source = this.ctx.createBufferSource(),
            gain = this.ctx.createGain();
          source.buffer = decoded;
          source.playbackRate.value =
            this.voicePitch * [1, 0.96, 1.04, 1.095, 1.075, 0.93][actor % 6];
          gain.gain.value = this.voiceVolume * VOICE_GAIN;
          source.connect(gain);
          gain.connect(this.master!);
          this.clip = source;
          this.clipGain = gain;
          this.voiceState = "playing";
          this.clipsPlayed++;
          source.onended = () => {
            source.disconnect();
            gain.disconnect();
            if (this.clip === source) {
              this.clip = null;
              this.clipGain = null;
              this.voiceState = "idle";
            }
          };
          this.clipStart = this.ctx.currentTime;
          source.start();
        })
        .catch(() => {
          if (
            generation === this.voiceGeneration &&
            performance.now() - requested < 2200
          )
            this.speakFallback(line, actor);
          else if (generation === this.voiceGeneration)
            this.voiceState = "idle";
        });
      return;
    }
    this.speakFallback(line, actor);
  }
  private speakFallback(line: string, actor: number): void {
    this.voiceState = "fallback";
    // Use only device-local English voices. No network speech service or recordings.
    const voices =
      this.synth
        ?.getVoices()
        .filter((v) => v.localService && /^en/i.test(v.lang)) ?? [];
    if (voices.length && this.synth) {
      const u = new SpeechSynthesisUtterance(line);
      u.voice =
        voices.find((v) => /Samantha|Daniel|Karen|Moira/i.test(v.name)) ??
        voices[0];
      u.pitch = [1.7, 1.85, 1.45, 1.6][actor % 4];
      u.rate = [1.22, 1.15, 1.1, 1.18][actor % 4];
      u.volume = this.voiceVolume;
      u.onend = () => {
        if (this.utterance === u) {
          this.utterance = null;
          this.voiceState = "idle";
        }
      };
      u.onerror = () => {
        if (this.utterance === u) {
          this.utterance = null;
          this.warble(actor);
        }
      };
      this.utterance = u;
      this.synth.speak(u);
    } else this.warble(actor);
  }
  private warble(actor: number): void {
    // A short original squeaky chatter accompanies captions when speech is unavailable.
    for (let i = 0; i < 7; i++)
      this.chatterTimers.push(
        setTimeout(() => {
          if (!this.muted && this.voicesEnabled)
            this.kit
              ?.at()
              .tone(
                370 + actor * 35 + (i % 3) * 115,
                i % 2 ? 480 : 720,
                0.065,
                0.13 * this.voiceVolume,
                "triangle",
              );
        }, i * 95),
      );
  }
  private load(url: string) {
    const c = this.ctx!;
    let promise = this.buffers.get(url);
    if (!promise) {
      promise = fetch(url)
        .then((response) => {
          if (!response.ok) throw Error("Missing audio");
          return response.arrayBuffer();
        })
        .then((bytes) => c.decodeAudioData(bytes))
        .catch((error) => {
          this.buffers.delete(url);
          throw error;
        });
      this.buffers.set(url, promise);
    }
    return promise;
  }
  unlock(): void {
    if (!this.ctx) {
      if (typeof AudioContext === "undefined") return;
      const c = (this.ctx = new AudioContext());
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : MASTER;
      this.master.connect(c.destination);
      this.fxGain = c.createGain();
      this.fxGain.gain.value = this.effectsVolume;
      this.fxGain.connect(this.master);
      this.musicGain = c.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.musicGain.connect(this.master);
      this.kit = new SoundKit(c, this.fxGain);
      this.ambience = new Ambience(c, this.musicGain);
    }
    this.synth?.getVoices();
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }
  private afterResume(fn: (fx: SoundKit) => void) {
    if (this.muted || !this.effectsVolume) return;
    this.unlock();
    const id = this.sceneId;
    void this.ctx
      ?.resume()
      .then(() => {
        if (
          id === this.sceneId &&
          !this.muted &&
          this.effectsVolume &&
          this.kit
        )
          fn(this.kit.at());
      })
      .catch(() => {});
  }
  setMuted(value: boolean): void {
    this.muted = value;
    if (value) this.stopScene();
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(
        value ? 0 : MASTER,
        this.ctx.currentTime,
        0.015,
      );
  }
  setEffectsVolume(value: number) {
    this.effectsVolume = knob(value, 0.84);
    if (this.ctx)
      this.fxGain?.gain.setTargetAtTime(
        this.effectsVolume,
        this.ctx.currentTime,
        0.015,
      );
    if (!this.effectsVolume) {
      this.kit?.stop();
      this.stopChoir();
    }
  }
  setMusicVolume(value: number) {
    this.musicVolume = knob(value, 0.54);
    if (!this.musicVolume) this.ambience?.stop();
    this.mix();
  }
  private mix() {
    if (!this.ctx || !this.musicGain) return;
    const level =
      this.musicVolume *
      (this.choral ? 0.12 : this.voiceState === "playing" ? 0.45 : 1);
    if (level === this.backingLevel) return;
    this.musicGain.gain.setTargetAtTime(
      level,
      this.ctx.currentTime,
      level < this.backingLevel ? 0.028 : 0.22,
    );
    this.backingLevel = level;
  }
  stopScene(): void {
    this.sceneId++;
    this.stopVoices();
    this.stopChoir();
    this.kit?.stop();
    this.ambience?.stop();
    this.steps.clear();
    this.played.clear();
    this.lastFuse = this.lastSecond = "";
  }
  suspend(): void {
    this.stopScene();
    void this.ctx?.suspend().catch(() => {});
  }
  menuCue(back: boolean): void {
    this.afterResume((fx) => {
      fx.tone(back ? 620 : 416, back ? 279 : 776, 0.102, 0.38);
      fx.tone(
        back ? 340 : 618,
        back ? 178 : 966,
        0.095,
        0.15,
        "triangle",
        0.024,
      );
    });
  }
  itemCue(kind: Weapon): void {
    this.afterResume((fx) => itemSound(fx, kind));
  }
  powerCue(power: number): void {
    if (!this.muted && this.effectsVolume)
      this.kit?.at().tone(280 + 545 * power, 370 + 650 * power, 0.09, 0.135);
  }
  private stopChoir() {
    this.choirTicket++;
    this.choral = false;
    const old = this.choir;
    this.choir = undefined;
    old?.stop();
  }
  private sing(elapsed: number, preview = false) {
    const c = this.ctx!;
    if (this.choral || this.muted || !this.effectsVolume) return;
    this.stopVoices();
    this.choral = true;
    this.mix();
    const ticket = ++this.choirTicket;
    const started = c.currentTime;
    void this.load(CHOIR_URL)
      .then((buffer) => {
        if (this.choirTicket !== ticket) return;
        // Seek into an in-progress solo after a reconnect, network delay or pause.
        const offset = preview ? 0 : elapsed + c.currentTime - started;
        if (offset >= buffer.duration) return;
        const source = (this.choir = c.createBufferSource());
        source.buffer = buffer;
        const gain = c.createGain();
        gain.gain.value = 1.04;
        source.connect(gain);
        gain.connect(this.fxGain!);
        source.onended = () => {
          gain.disconnect();
          source.disconnect();
          if (this.choir !== source || this.choirTicket !== ticket) return;
          this.choir = undefined;
          if (preview) {
            this.choral = false;
            actionSound(this.kit!.at(0, 0.78), {
              type: "blast",
              weapon: "pear",
              x: 0,
              y: 0,
            });
          }
        };
        source.start(0, offset);
        this.choirPlays++;
      })
      .catch(() => {
        if (ticket !== this.choirTicket) return;
        // A tiny three-part chord still marks the cue if the file is offline.
        for (const [i, n] of [440, 554, 659].entries())
          this.kit?.at().tone(n, n, 1.08, 0.22, "sine", i * 0.078, 0.14);
        if (preview) this.choral = false;
      });
  }
  preview(which: "steps" | "pear") {
    this.stopScene();
    this.afterResume((fx) => {
      if (which === "pear") this.sing(0, true);
      else
        for (let i = 0; i < 5; i++)
          fx.at((i - 2) * 0.16).squeak(0, i % 2 === 1, i * 0.258);
    });
  }
  // Inspect the simulation clock, never wall-clock timers. Handles delayed
  // frames, paused play, and a guest who joins an effect partway through.
  update(game: Game, theme: string) {
    const c = this.ctx;
    if (!c || this.muted) return;
    if (this.musicVolume && game.phase !== "over") this.ambience?.play(theme);
    else this.ambience?.stop();
    if (this.effectsVolume) {
      const pear = game.projectiles.find((p) => p.kind === "pear");
      if (pear && pear.fuse <= CHOIR_TICKS)
        this.sing((CHOIR_TICKS - pear.fuse) / 60);
      else if (this.choral) this.stopChoir();
      if (pear && !this.buffers.has(CHOIR_URL) && pear.age < 5)
        void this.load(CHOIR_URL).catch(() => {});
      const obj = game.projectiles.find((p) =>
        ["dynamite", "grenade", "cluster"].includes(p.kind),
      );
      if (obj && obj.fuse > 0 && !obj.submergedTicks) {
        const tick = Math.ceil(obj.fuse / (obj.fuse <= 60 ? 12 : 30));
        const key = game.turn + "/" + (obj.fuse <= 60 ? "fast" : "slow") + tick;
        if (key !== this.lastFuse) {
          const pitch = (tick % 2 ? 880 : 680) * (obj.fuse <= 60 ? 1.4 : 1);
          this.kit?.at().tone(pitch, pitch * 0.68, 0.066, 0.24, "triangle");
          this.kit?.noise(0.04, 3200, 0.2);
          this.lastFuse = key;
        }
      } else this.lastFuse = "";
      if (
        game.mode !== "practice" &&
        game.phase === "aim" &&
        game.turnTicks > 0 &&
        game.turnTicks <= 180
      ) {
        const sec = Math.ceil(game.turnTicks / 60);
        if (this.lastSecond !== game.turn + "/" + sec) {
          this.lastSecond = game.turn + "/" + sec;
          this.kit?.at().tone(sec === 1 ? 950 : 712, 620, 0.132, 0.18);
        }
      }
    }
    this.mix();
  }
  event(e: GameEvent, pan = 0): void {
    if (!this.ctx || this.muted || !this.kit || !this.effectsVolume) return;
    const now = this.ctx.currentTime;
    if (e.type === "choir") return; // handled by update(), including mid-song resumes
    const id = e.actor ?? 0;
    const k = e.type === "step" ? "step" + id : e.type;
    const cooldown =
      e.type === "step"
        ? 0.125
        : e.type === "bounce"
          ? 0.066
          : e.type === "blast"
            ? 0.039
            : 0.055;
    if (now - (this.played.get(k) ?? -Infinity) < cooldown) return;
    this.played.set(k, now);
    const fx = this.kit.at(pan, this.choral && e.type !== "blast" ? 0.2 : 1);
    if (e.type === "step") {
      const reverse = this.steps.get(id) ?? false;
      fx.squeak(id, reverse);
      this.steps.set(id, !reverse);
      this.stepsPlayed++;
    } else if (e.type === "jump") {
      fx.tone(310, 1360, 0.186, 0.33, "sine", 0, 0.055);
      fx.tone(640, 1290, 0.125, 0.17, "triangle", 0.038, 0.047);
      fx.noise(0.128, 2300, 0.17, 0, "bandpass", 0.024);
    } else if (e.type === "land") {
      const scale = Math.min(1, (e.value ?? 100) / 320);
      fx.noise(0.117, 670, 0.28 + 0.36 * scale);
      fx.tone(179, 61, 0.19, 0.28 + 0.24 * scale, "sine");
      fx.tone(590, 319, 0.1, 0.135, "sine", 0.023, 0.022);
    } else actionSound(fx, e);
  }
}
