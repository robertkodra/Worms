import { WaterEffects } from "./water";
import {
  Game,
  Weapon,
  GameEvent,
  WALK_CYCLE_RATE,
  clamp,
  createProjectile,
  advanceProjectile,
} from "../game/simulation";
import {
  WEAPON_IDS,
  WEAPONS,
  BALLISTICS,
  CHOIR_TICKS,
  ProjectileKind,
} from "../game/weapons";
import { WORLD_WIDTH, WORLD_HEIGHT } from "../game/terrain";
import { canvas, wormArt, weaponArt, projectileArt, pearArt } from "./art";
import { Landscape, skyArt, type Theme } from "./landscape";

type Point = { x: number; y: number };
interface Particle extends Point {
  vx: number;
  vy: number;
  color: string;
  life: number;
  max: number;
  size: number;
  gravity: boolean;
}
interface SpeechBubble {
  wormId: number;
  line: string;
  started: number;
  until: number;
}
const TAU = Math.PI * 2;
const ink = "#151634";

export class GameScene {
  private surface = canvas(1, 1);
  private c = this.surface[1];
  private landscape = new Landscape();
  private sky = new Image();
  private theme: Theme = "garden";
  private backdrop = skyArt(this.theme);
  private worms = [
    wormArt(0),
    wormArt(1),
    wormArt(0, true),
    wormArt(1, true),
    wormArt(0, false, true),
    wormArt(1, false, true),
  ];
  private talkingWorms = [
    wormArt(0, false, false, true),
    wormArt(1, false, false, true),
  ];
  private water = new WaterEffects(this.worms);
  private gear = Object.fromEntries(
    WEAPON_IDS.map((k) => [k, weaponArt(k)]),
  ) as Record<Weapon, HTMLCanvasElement>;
  private ammunition = Object.fromEntries(
    Object.keys(BALLISTICS).map((k) => [k, projectileArt(k)]),
  ) as Record<ProjectileKind, HTMLCanvasElement>;
  private soloist = pearArt(true);
  private note = new Path2D("M0 0V-12L8 -10V-6L3 -8V2C3 8 -8 8 -6 3Q-5 0 0 0Z");
  readonly icons = Object.fromEntries(
    WEAPON_IDS.map((k) => [k, this.gear[k].toDataURL()]),
  ) as Record<Weapon, string>;
  private labels: HTMLDivElement[] = [];
  private fuses: HTMLDivElement[] = [];
  private particles: Particle[] = [];
  private floats: (Point & { el: HTMLDivElement; life: number })[] = [];
  private flashes: (Point & {
    radius: number;
    life: number;
    choir?: boolean;
  })[] = [];
  private tracers: { event: GameEvent; life: number }[] = [];
  private landing = new Map<number, number>();
  private lastTrailTick = -1;
  private shake = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private zoom = 1;
  private overview = false;
  private center = { x: 800, y: 450 };
  private manualUntil = 0;
  private lastTime = 0;
  private animation = 0;
  private breeze = 0;
  private speech: SpeechBubble | null = null;
  mouthOpen = false;
  needsCaption = false;
  private resizeObserver: ResizeObserver;
  reducedMotion = false;
  get waterSequenceActive(): boolean {
    return this.water.sinking;
  }
  constructor(
    readonly container: HTMLElement,
    readonly labelLayer: HTMLElement,
  ) {
    this.sky.src = "./art/lagoon.webp";
    const view = this.surface[0];
    view.setAttribute("aria-label", "Side-on destructible battlefield");
    container.prepend(view);
    for (let i = 0; i < 8; i++) {
      const label = document.createElement("div");
      label.className = "worm-label";
      label.hidden = true;
      label.append(document.createTextNode(""), document.createElement("span"));
      labelLayer.append(label);
      this.labels.push(label);
    }
    for (let i = 0; i < 12; i++) {
      const fuse = document.createElement("div");
      fuse.className = "fuse-label";
      fuse.hidden = true;
      this.fuses.push(fuse);
      labelLayer.append(fuse);
    }
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }
  setTheme(theme: Theme) {
    if (theme !== this.theme) {
      this.theme = theme;
      this.sky.src = `./art/${theme === "garden" ? "lagoon" : theme}.webp`;
      this.backdrop = skyArt(theme);
    }
  }
  private resize() {
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    const el = this.surface[0];
    el.width = Math.round(this.width * this.dpr);
    el.height = Math.round(this.height * this.dpr);
    el.style.width = "100%";
    el.style.height = "100%";
  }

  // All conversions use CSS pixels. Apply the backing-store ratio only once,
  // in render(), so pointer targets and HTML labels agree even when zoomed.
  private get scale() {
    const fit = Math.min(this.width / WORLD_WIDTH, this.height / 784);
    if (this.overview) return fit;
    if (this.width / this.height > 1.17) return fit * this.zoom;
    const compact = Math.min(
      this.height / WORLD_HEIGHT,
      0.82,
      this.width / 520,
    );
    return Math.max(fit, compact) * this.zoom;
  }
  private get baseY() {
    return clamp(802 - (this.height * 0.34) / this.scale, 400, 546);
  }
  screenToWorld(clientX: number, clientY: number) {
    const bounds = this.container.getBoundingClientRect();
    return {
      x: (clientX - bounds.left - this.width / 2) / this.scale + this.center.x,
      y: (clientY - bounds.top - this.height / 2) / this.scale + this.center.y,
    };
  }
  worldToScreen(x: number, y: number) {
    return {
      x: this.width / 2 + (x - this.center.x) * this.scale,
      y: this.height / 2 + (y - this.center.y) * this.scale,
    };
  }
  private limit() {
    const half = Math.min(this.width / (this.scale * 2), 800);
    this.center.x = clamp(this.center.x, half, 1600 - half);
    this.center.y = clamp(
      this.center.y,
      160,
      Math.max(560, 900 - this.height / (this.scale * 2)),
    );
  }
  zoomBy(delta: number, around: Point) {
    const old = this.scale;
    if (delta > 0 && this.zoom === 1) this.overview = true;
    else if (delta <= 0 && this.overview) this.overview = false;
    else this.zoom = clamp(this.zoom * (delta > 0 ? 0.89 : 1.13), 1, 2.5);
    this.center.x = around.x - ((around.x - this.center.x) * old) / this.scale;
    this.center.y =
      this.zoom === 1
        ? this.baseY
        : around.y - ((around.y - this.center.y) * old) / this.scale;
    this.limit();
    this.manualUntil = performance.now() + 5000;
  }
  pan(dx: number, dy: number) {
    this.center.x -= dx / this.scale;
    this.center.y -= dy / this.scale;
    this.limit();
    this.manualUntil = performance.now() + 8000;
  }
  recenter(game: Game, overview = false) {
    this.overview = overview;
    this.zoom = overview ? 1 : 1.35;
    this.center = {
      x: overview ? 800 : game.active.x,
      y: overview ? this.baseY : game.active.y - 70,
    };
    this.limit();
    this.manualUntil = 0;
  }
  reset() {
    this.water.reset();
    this.landing.clear();
    this.lastTrailTick = -1;
    this.lastTime = 0;
    this.shake = 0;
    this.overview = false;
    this.zoom = 1;
    this.center = { x: 800, y: this.baseY };
    this.manualUntil = 0;
    this.particles = [];
    this.flashes = [];
    this.tracers = [];
    this.stopSpeaking();
    for (const f of this.floats) f.el.remove();
    this.floats = [];
    for (const f of [...this.fuses, ...this.labels]) f.hidden = true;
  }
  /** Show a short, in-world reaction above a worm for the duration of a quip. */
  speak(wormId: number, line: string): void {
    const text = line.trim().replace(/\s+/g, " ");
    if (!text) return;
    const now = performance.now();
    this.speech = {
      wormId,
      line: text,
      started: now,
      until: now + Math.min(3500, 1850 + text.length * 38),
    };
  }
  stopSpeaking(): void {
    this.speech = null;
    this.needsCaption = false;
  }
  event(event: GameEvent) {
    this.water.event(event, this.reducedMotion);
    const { type, x, y } = event;
    if (type === "blast") {
      const radius = event.value ?? 60;
      this.shake = this.reducedMotion
        ? 0
        : event.medium === "water"
          ? 2
          : 6 + radius * 0.07;
      if (event.weapon === "pear") {
        this.burst(x, y, 35, radius * 0.8, [
          "#fffbea",
          "#ffdf42",
          "#69e4ff",
          "#ff92ba",
        ]);
        this.flashes.push({ x, y, radius, life: 0.6, choir: true });
        return;
      }
      if (event.medium === "water") return;
      this.burst(x, y, 24, radius * 0.7, [
        "#51252b",
        "#ff982a",
        "#ffcd38",
        "#a04c23",
        "#fff0bf",
      ]);
      this.flashes.push({ x, y, radius, life: 0.42 });
    }
    if (type === "land") {
      const force = clamp((event.value ?? 100) / 300, 0, 1);
      if (event.actor !== undefined)
        this.landing.set(event.actor, 0.18 * force);
      this.burst(x, y, 4 + Math.floor(force * 5), 8 + force * 6, [
        "#ffc674",
        "#d3a055",
      ]);
    }
    if (type === "jump" || type === "bounce")
      this.burst(x, y, 4, 5, ["#ffdd9b", "#eeeace"]);
    if (type === "shove") this.burst(x, y, 15, 32, ["#ffcd29", "#ffead0"]);
    if (type === "bridge") this.burst(x, y, 12, 16, ["#adf156"]);
    if (type === "death" && event.medium !== "water")
      this.burst(x, y, 18, 24, ["#fff3da", "#ea647e"]);
    if (type === "teleport")
      this.burst(x, y, 32, 35, ["#e8ffff", "#21efee", "#9f46ec"]);
    if (type === "heal") this.burst(x, y, 18, 23, ["#b6f347", "#fbffd5"]);
    if (type === "tracer") this.tracers.push({ event, life: 0.24 });
    if (type === "damage" || type === "heal") {
      const el = document.createElement("div");
      el.className = "damage-float";
      el.textContent = (type === "heal" ? "+" : "−") + event.value;
      if (type === "heal") el.style.color = "#c2fb4f";
      this.labelLayer.append(el);
      this.floats.push({ el, x, y: y - 18, life: 1.7 });
    }
  }
  private burst(
    x: number,
    y: number,
    count: number,
    size: number,
    colors: string[],
  ) {
    const reduced = this.reducedMotion;
    if (reduced) count = Math.min(5, Math.ceil(count * 0.25));
    for (let i = 0; i < count && this.particles.length < 220; i++) {
      const a = Math.random() * TAU,
        speed = (30 + Math.random() * size * 5) * (reduced ? 0.2 : 1);
      const max = 0.42 + Math.random() * 0.55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 34,
        life: max,
        max,
        size: 3 + Math.random() * size * 0.19,
        color: colors[i % colors.length],
        gravity: i % 3 !== 0,
      });
    }
  }

  private drawNote(x: number, y: number, angle: number, color: string) {
    const c = this.c;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.lineJoin = "round";
    c.lineWidth = 3.8;
    c.strokeStyle = ink;
    c.stroke(this.note);
    c.fillStyle = color;
    c.fill(this.note);
    c.restore();
  }

  private drawEffects(dt: number) {
    const c = this.c;
    c.save();
    this.flashes = this.flashes.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) return false;
      const t = 1 - f.life / (f.choir ? 0.6 : 0.42);
      const radius =
        f.radius * (this.reducedMotion ? 0.7 : Math.min(0.4 + t * 2, 1.3));
      c.globalAlpha = clamp(1.25 - t * 1.25, 0, 1);
      c.strokeStyle = "#fff6ae";
      c.lineWidth = 5 * (1 - t);
      c.beginPath();
      c.arc(f.x, f.y, radius, 0, TAU);
      c.stroke();
      for (const [color, factor] of [
        [f.choir ? "#ffac0c" : "#ff5213", 1],
        [f.choir ? "#ffe950" : "#ffb50c", 0.78],
        [f.choir ? "#fffef3" : "#fff7b9", 0.56],
      ] as const) {
        c.beginPath();
        for (let i = 0; i < 26; i++) {
          const a = (TAU * i) / 26 + t * 0.16;
          const d =
            radius *
            factor *
            (i % 2 === 0 ? 0.97 + 0.19 * Math.sin(i * 37) : 0.5) *
            (1 - t * 0.37);
          c.lineTo(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d);
        }
        c.closePath();
        c.fillStyle = color;
        c.fill();
        if (factor === 1) {
          c.strokeStyle = f.choir ? ink : "#8e281c";
          c.lineWidth = 2;
          c.stroke();
        }
      }
      if (f.choir && !this.reducedMotion) {
        for (let i = 0; i < 10; i++) {
          const a = (i * TAU) / 10 + t * 0.24;
          const d = radius * (0.82 + 0.52 * t + (i % 2) * 0.16);
          this.drawNote(
            f.x + Math.cos(a) * d,
            f.y + Math.sin(a) * d,
            Math.sin(a) * 0.5,
            i % 2 ? "#9dfbff" : "#fff783",
          );
        }
      }
      return true;
    });
    this.tracers = this.tracers.filter((t) => {
      t.life -= dt;
      if (t.life <= 0) return false;
      const e = t.event;
      c.globalAlpha = t.life / 0.24;
      c.beginPath();
      c.moveTo(e.x, e.y);
      c.lineTo(e.endX!, e.endY!);
      c.strokeStyle = e.weapon === "sniper" ? "#20bdf8" : "#ff8b27";
      c.lineWidth = 5;
      c.stroke();
      c.strokeStyle = "#fff9cd";
      c.lineWidth = 2;
      c.stroke();
      return true;
    });
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity) p.vy += 335 * dt;
      c.globalAlpha = Math.min(1, (1.5 * p.life) / p.max);
      const radius = p.size * (p.gravity ? 0.75 : 1.6 - p.life / p.max);
      c.fillStyle = p.color;
      c.beginPath();
      c.ellipse(
        p.x,
        p.y,
        radius,
        radius * (p.gravity ? 0.55 : 0.92),
        p.life * 10,
        0,
        TAU,
      );
      c.fill();
      if (p.gravity) {
        c.strokeStyle = "#42213888";
        c.lineWidth = 1.2;
        c.stroke();
      }
      return true;
    });
    c.restore();
    this.floats = this.floats.filter((f) => {
      f.life -= dt;
      if (f.life <= 0) {
        f.el.remove();
        return false;
      }
      f.y -= 35 * dt;
      const p = this.worldToScreen(f.x, f.y);
      f.el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;
      f.el.style.opacity = String(Math.min(1, f.life * 2));
      return true;
    });
  }

  private drawCrew(
    game: Game,
    dt: number,
    playing: boolean,
    angle: number,
    weapon: Weapon,
  ) {
    const c = this.c;
    const occupied: { x: number; y: number; width: number; height: number }[] =
      [];
    const visible = game.worms
      .filter((w) => w.hp > 0)
      .sort((a, b) => a.x - b.x);
    for (const [id, label] of this.labels.entries()) {
      label.hidden = !game.worms[id]?.hp;
      if (label.hidden) continue;
      const w = game.worms[id];
      label.classList.toggle("active", playing && id === game.activeId);
      label.classList.toggle(
        "speaking",
        this.speech?.wormId === id && !this.needsCaption,
      );
      label.classList.toggle("team-0", w.team === 0);
      label.classList.toggle("team-1", w.team === 1);
      const name = this.scale < 0.4 ? "" : w.name;
      if (label.firstChild!.textContent !== name)
        label.firstChild!.textContent = name;
      if (label.lastChild!.textContent !== String(w.hp))
        label.lastChild!.textContent = String(w.hp);
    }
    for (const w of visible) {
      const label = this.labels[w.id],
        active = playing && w.id === game.activeId;
      const size = (active ? 52 : 47) * clamp(0.78 / this.scale, 1, 1.42);
      const landing = Math.max(0, (this.landing.get(w.id) ?? 0) - dt);
      this.landing.set(w.id, landing);
      const moving = w.grounded && Math.abs(w.vx) > 3;
      const pulse = this.reducedMotion
        ? 0
        : landing +
          (moving
            ? Math.sin(w.walk * WALK_CYCLE_RATE) * 0.09
            : Math.sin(this.animation * 3 + w.id * 2.7) * 0.024);
      const facing =
        active &&
        game.phase === "aim" &&
        !moving &&
        ["direct", "melee", "lob"].includes(WEAPONS[weapon].mode)
          ? Math.cos(angle) < 0
            ? -1
            : 1
          : w.facing;
      c.save();
      c.translate(w.x, w.y);
      if (w.grounded) {
        c.beginPath();
        c.ellipse(0, 0, size * 0.38, size * 0.075, 0, 0, TAU);
        c.fillStyle = "#1d123669";
        c.fill();
        if (active) {
          c.lineWidth = 2;
          c.strokeStyle = "#fff048";
          c.stroke();
        }
      }
      if (!w.grounded && !this.reducedMotion)
        c.rotate(clamp(w.vx * 0.0016, -0.33, 0.33));
      c.scale(facing * (1 + pulse), 1 - pulse);
      const blink =
        !this.reducedMotion && (this.animation + 1.3 + 2 * w.id) % 4.8 < 0.105;
      const talking =
        this.speech?.wormId === w.id &&
        !this.reducedMotion &&
        this.mouthOpen &&
        !w.hurt &&
        !blink;
      const sprite = talking
        ? this.talkingWorms[w.team]
        : this.worms[w.team + (w.hurt ? 2 : blink ? 4 : 0)];
      c.drawImage(sprite, -size / 2, (-size * 101) / 112, size, size);
      c.restore();

      const p = this.worldToScreen(w.x, w.y - size * 0.92);
      if (p.x < 0 || p.x > this.width) {
        label.style.visibility = "hidden";
        continue;
      }
      label.style.visibility = "";
      const width = label.offsetWidth + 6,
        height = label.offsetHeight + 4;
      p.x = clamp(p.x, width / 2, this.width - width / 2);
      let y = p.y - (active ? 13 : 3);
      for (let lane = 0; lane < 8; lane++) {
        if (
          !occupied.some(
            (o) =>
              Math.abs(o.x - p.x) < (o.width + width) / 2 &&
              Math.abs(o.y - y) < Math.max(height, o.height),
          )
        )
          break;
        y -= height;
      }
      occupied.push({ x: p.x, y, width, height });
      label.style.transform = `translate(${Math.round(p.x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
    }
  }

  private drawSpeech(game: Game, time: number) {
    const speech = this.speech;
    if (!speech) return;
    if (time >= speech.until) {
      this.stopSpeaking();
      return;
    }
    const worm = game.worms.find((candidate) => candidate.id === speech.wormId);
    this.needsCaption = true;
    if (!worm || worm.hp <= 0) return;
    const size =
      (worm.id === game.activeId ? 52 : 47) * clamp(0.78 / this.scale, 1, 1.42);
    const anchor = this.worldToScreen(worm.x, worm.y - size * 0.92);
    anchor.y -=
      this.labels[worm.id].offsetHeight + (worm.id === game.activeId ? 20 : 10);
    // Let the camera follow an off-screen worm before showing a bubble at the
    // edge. This keeps a reaction from appearing detached from its speaker.
    if (
      anchor.x < 0 ||
      anchor.x > this.width ||
      anchor.y < 0 ||
      anchor.y > this.height
    )
      return;

    const c = this.c;
    const fontSize = clamp(Math.round(this.width / 34), 12, 19);
    const maxWidth = clamp(this.width * 0.42, 154, 280);
    const padding = 12;
    const contentWidth = maxWidth - padding * 2;
    c.save();
    c.font = `700 ${fontSize}px "Lilita One", Impact, sans-serif`;
    const words = speech.line.split(" ");
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || c.measureText(candidate).width <= contentWidth)
        current = candidate;
      else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    if (lines.length > 3) {
      lines.splice(2);
      let shortened = `${lines[1]} …`;
      while (
        c.measureText(shortened).width > contentWidth &&
        lines[1].length > 2
      ) {
        lines[1] = lines[1].slice(0, -1);
        shortened = `${lines[1]} …`;
      }
      lines[1] = shortened;
    }
    for (let i = 0; i < lines.length; i++) {
      while (
        c.measureText(lines[i]).width > contentWidth &&
        lines[i].length > 2
      )
        lines[i] = `${lines[i].slice(0, -2)}…`;
    }
    const name = worm.name || "Worm";
    c.font = `700 ${Math.max(9, fontSize * 0.72)}px "Lilita One", Impact, sans-serif`;
    const nameWidth = c.measureText(name).width + 18;
    c.font = `700 ${fontSize}px "Lilita One", Impact, sans-serif`;
    const longest = Math.max(...lines.map((line) => c.measureText(line).width));
    const bubbleWidth = clamp(
      Math.max(148, longest + padding * 2, nameWidth + 18),
      148,
      maxWidth,
    );
    const lineHeight = fontSize * 1.12;
    const badgeHeight = Math.max(17, fontSize * 0.95);
    const bubbleHeight = 12 + badgeHeight + 5 + lines.length * lineHeight + 11;
    const margin = Math.max(12, Math.min(24, this.width * 0.05));
    const side = worm.facing < 0 ? 1 : -1;
    let left = anchor.x + side * 40 - bubbleWidth / 2;
    left = clamp(left, margin, this.width - margin - bubbleWidth);
    const elapsed = Math.max(0, (time - speech.started) / 1000);
    const fade = Math.min(1, (time - speech.started) / 110);
    const finish = Math.min(1, (speech.until - time) / 260);
    const bob = this.reducedMotion ? 0 : Math.sin(elapsed * 6.5) * 1.8;
    const top = anchor.y - bubbleHeight - 18 + bob;
    if (
      top < Math.min(132, this.height * 0.19) ||
      top + bubbleHeight > this.height - margin
    ) {
      c.restore();
      return;
    }
    this.needsCaption = false;
    const tailX = clamp(anchor.x, left + 22, left + bubbleWidth - 22);
    const tailY = top + bubbleHeight;
    const tailTipY = anchor.y + 2;
    c.globalAlpha = clamp(fade * finish, 0, 1);
    c.lineJoin = "round";
    c.lineCap = "round";
    c.fillStyle = "#fff8dc";
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(tailX - 12, tailY - 1);
    c.lineTo(anchor.x, tailTipY);
    c.lineTo(tailX + 12, tailY - 1);
    c.closePath();
    c.fill();
    c.stroke();
    c.beginPath();
    c.roundRect(left, top, bubbleWidth, bubbleHeight, 12);
    c.fill();
    c.stroke();
    const teamColor = worm.team === 0 ? "#f43835" : "#166bdc";
    const badgeW = Math.min(bubbleWidth - 18, Math.max(42, nameWidth));
    c.fillStyle = teamColor;
    c.beginPath();
    c.roundRect(left + 9, top + 7, badgeW, badgeHeight, badgeHeight / 2);
    c.fill();
    c.font = `700 ${Math.max(9, fontSize * 0.72)}px "Lilita One", Impact, sans-serif`;
    c.fillStyle = "#fffef1";
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillText(name, left + 18, top + 7 + badgeHeight / 2, badgeW - 16);
    c.font = `700 ${fontSize}px "Lilita One", Impact, sans-serif`;
    c.fillStyle = ink;
    c.textBaseline = "top";
    const textTop = top + 12 + badgeHeight + 5;
    lines.forEach((line, index) =>
      c.fillText(line, left + padding, textTop + index * lineHeight),
    );
    c.restore();
  }

  private drawOffscreen(game: Game) {
    if (this.width / this.scale >= WORLD_WIDTH) return;
    const c = this.c;
    for (const dir of [-1, 1]) {
      const edgeX = dir === 1 ? this.width : 0;
      const outside = game.worms.filter(
        (w) => w.hp > 0 && (this.worldToScreen(w.x, w.y).x - edgeX) * dir > 18,
      );
      if (!outside.length) continue;
      const w = outside.sort((a, b) => dir * (a.x - b.x))[0];
      const y = clamp(
        this.worldToScreen(w.x, w.y - 20).y,
        this.height * 0.23,
        this.height * 0.72,
      );
      c.save();
      c.translate(edgeX - dir * 25, y);
      c.scale(dir, 1);
      c.fillStyle = w.team === 0 ? "#f43835" : "#166bdc";
      c.strokeStyle = ink;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, 0, 14, 0.55, TAU - 0.55);
      c.lineTo(22, 0);
      c.closePath();
      c.fill();
      c.stroke();
      c.drawImage(this.worms[w.team], -11, -11, 22, 22);
      c.restore();
    }
  }

  private drawAim(
    game: Game,
    angle: number,
    weapon: Weapon,
    target: Point,
    power: number,
  ) {
    const c = this.c,
      w = game.active;
    if (!w.hp || game.phase !== "aim") return;
    const mode = WEAPONS[weapon].mode;
    if (mode === "place") {
      const valid = game.canPlace(weapon, target.x, target.y).valid;
      const landing =
        weapon === "teleport" ? game.teleportLanding(target.x, target.y) : null;
      const width = weapon === "bridge" ? 86 : weapon === "teleport" ? 26 : 185;
      const height = weapon === "bridge" ? 7 : weapon === "teleport" ? 35 : 6;
      c.save();
      c.translate(
        target.x,
        (landing?.y ?? target.y) + (weapon === "teleport" ? -height : 0),
      );
      c.fillStyle = valid ? "#a5ff34cc" : "#ff313399";
      c.strokeStyle = valid ? "#183e2a" : "#60212d";
      c.lineWidth = 2;
      c.beginPath();
      c.roundRect(-width / 2, 0, width, height, 4);
      c.fill();
      c.stroke();
      if (weapon === "airstrike") {
        c.setLineDash([6, 8]);
        c.beginPath();
        for (let i = -2; i <= 2; i++) {
          c.moveTo(i * 43, 0);
          c.lineTo(i * 43, -target.y);
        }
        c.stroke();
      }
      c.restore();
      return;
    }
    if (mode === "self") return;
    const ux = Math.cos(angle),
      uy = Math.sin(angle),
      x = w.x,
      y = w.y - 18;
    c.save();
    // Keep the held item below the eyes, even when aiming nearly vertically.
    const facing = ux < 0 ? -1 : 1;
    const offset = clamp(0.78 / this.scale, 1, 1.42);
    c.translate(
      x + ux * 17 + facing * (15 + 7 * Math.pow(Math.max(0, -uy), 4)) * offset,
      y + uy * 17 + 2,
    );
    if (weapon === "pear") {
      c.scale(facing, 1);
      c.drawImage(this.ammunition.pear, -14, -17, 28, 28);
    } else {
      c.rotate(angle);
      c.scale(1, ux < 0 ? -1 : 1);
      c.drawImage(this.gear[weapon], -23, -9, 46, 20);
    }
    c.beginPath();
    c.ellipse(-11, 6, 5.5, 4.7, 0, 0, TAU);
    c.fillStyle = "#fff8eb";
    c.strokeStyle = ink;
    c.lineWidth = 1.8;
    c.fill();
    c.stroke();
    c.restore();
    const direct = mode !== "lob";
    const range = mode === "melee" ? 72 : weapon === "shotgun" ? 310 : 395;
    const preview = direct
      ? null
      : createProjectile(w, weapon as ProjectileKind, angle, power);
    let dotDistance = 55,
      travel = 0,
      px = x,
      py = y;
    for (let i = 0; i < 52; i++) {
      // Use the simulation's actual trajectory, including gusts and bounces,
      // but stop short of revealing the full landing point on long shots.
      const previousX = px,
        previousY = py;
      if (preview) {
        const hit = advanceProjectile(
          preview,
          game.terrain,
          game.worms,
          game.wind,
          game.water,
        );
        if (hit || preview.submergedTicks || preview.resting) break;
        px = preview.x;
        py = preview.y;
      } else {
        px += ux * 8;
        py += uy * 8;
        if (game.terrain.solid(px, py)) break;
      }
      const step = Math.hypot(px - previousX, py - previousY);
      travel += step;
      if (travel > range) break;
      if (travel < dotDistance || step === 0) continue;
      const fraction = (travel - dotDistance) / step;
      const dotX = px - (px - previousX) * fraction;
      const dotY = py - (py - previousY) * fraction;
      dotDistance += 16;
      c.fillStyle = "#ffffec";
      c.strokeStyle = "#101333c4";
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(dotX, dotY, clamp(4.5 - travel / 115, 1.7, 4.5), 0, TAU);
      c.stroke();
      c.fill();
    }
    // Give the reticle enough clearance to pass above the active nameplate.
    const distance = mode === "melee" ? 62 : clamp(99 / this.scale, 85, 154);
    c.save();
    c.translate(x + ux * distance, y + uy * distance);
    const targetScale = clamp(0.85 / this.scale, 0.85, 1.9);
    c.scale(targetScale, targetScale);
    c.lineCap = "round";
    c.beginPath();
    c.arc(0, 0, 10, 0, TAU);
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.moveTo(6, 0);
      c.lineTo(15, 0);
    }
    c.strokeStyle = ink;
    c.lineWidth = 5;
    c.stroke();
    c.strokeStyle = "#fff9da";
    c.lineWidth = 2.5;
    c.stroke();
    c.restore();
  }

  private drawPear(fuse: number, age: number) {
    const c = this.c;
    const singing = fuse <= CHOIR_TICKS;
    const t = this.reducedMotion ? 0.5 : 1 - fuse / CHOIR_TICKS;
    const pulse = this.reducedMotion ? 0 : Math.sin(t * TAU * 4);
    if (singing) {
      const radius = 48 + 32 * t + 6 * pulse;
      const glow = c.createRadialGradient(0, 0, 5, 0, 0, radius);
      glow.addColorStop(0, "#fffdeb");
      glow.addColorStop(0.42, "#ffeb67b0");
      glow.addColorStop(1, "#ffbf1900");
      c.fillStyle = glow;
      c.fillRect(-radius, -radius, 2 * radius, 2 * radius);
      c.save();
      c.rotate(t * 0.95);
      c.fillStyle = "#ffffcb69";
      for (let i = 0; i < 12; i++) {
        c.rotate(TAU / 12);
        c.beginPath();
        c.moveTo(-2, 0);
        c.lineTo(0, radius * (i % 2 ? 0.73 : 1.05));
        c.lineTo(9, 0);
        c.fill();
      }
      c.restore();
      for (let i = 0; i < 4; i++) {
        const k = (t + i * 0.25) % 1;
        const side = i % 2 ? 1 : -1;
        c.save();
        c.globalAlpha *= Math.sin(Math.PI * k);
        this.drawNote(
          side * (24 + 24 * k),
          15 - k * 65,
          side * k * 0.5,
          i % 2 ? "#ff9ecd" : "#a6f9ff",
        );
        c.restore();
      }
    }
    const size = singing ? 42 + 7 * t + 2 * pulse : 28;
    if (!this.reducedMotion)
      c.rotate(singing ? 0.08 * pulse : Math.sin(age * 0.16) * 0.31);
    c.drawImage(
      singing ? this.soloist : this.ammunition.pear,
      -size / 2,
      -size * 0.66,
      size,
      size,
    );
  }

  private drawProjectiles(game: Game, playing: boolean) {
    const c = this.c,
      emit =
        playing && !this.reducedMotion && game.ticks - this.lastTrailTick >= 3;
    if (emit) this.lastTrailTick = game.ticks;
    for (const [i, fuse] of this.fuses.entries()) {
      const p = game.projectiles[i];
      fuse.hidden = !p || p.fuse <= 0 || p.kind === "fragment";
      if (!p) continue;
      if (!fuse.hidden) {
        const singing = p.kind === "pear" && p.fuse <= CHOIR_TICKS;
        const pos = this.worldToScreen(p.x, p.y - (singing ? 70 : 22)),
          side = pos.x > this.width - 60 ? -30 : 30;
        fuse.textContent = `${singing ? "♪ " : ""}${(p.fuse / 60).toFixed(1)}s${p.submergedTicks ? " · underwater" : ""}`;
        const margin = fuse.offsetWidth / 2 + 8;
        fuse.style.transform = `translate(${clamp(pos.x + side, margin, this.width - margin)}px,${pos.y + 8}px) translate(-50%,-100%)`;
        fuse.classList.toggle("submerged", p.submergedTicks > 0);
        fuse.classList.toggle("urgent", p.fuse <= 60);
      }
      if (emit && !p.resting) {
        if (p.submergedTicks) this.water.bubble(p.x, p.y, this.reducedMotion);
        else this.burst(p.x, p.y, 1, 4, ["#fffbe6"]);
      }
      c.save();
      c.translate(p.x, p.y);
      if (p.kind === "pear") {
        this.drawPear(p.fuse, p.age);
        c.restore();
        continue;
      }
      c.rotate(Math.atan2(p.vy, p.vx));
      const size = p.kind === "fragment" ? 22 : p.kind === "rocket" ? 38 : 34;
      c.globalAlpha = p.submergedTicks ? 0.79 : 1;
      c.drawImage(
        this.ammunition[p.kind],
        -size / 2,
        -size / 4,
        size,
        size * 0.5,
      );
      c.restore();
    }
  }

  private drawBreeze(game: Game, dt: number) {
    if (this.reducedMotion) return;
    const c = this.c;
    this.breeze += dt * game.wind;
    const snow = this.theme === "frost";
    const count = Math.floor(this.width / (snow ? 16 : 65));
    c.save();
    c.fillStyle = snow ? "#ffffff" : "#fff7c0";
    // Tiny flecks of pollen, dust or snow drift in the direction of the
    // wind. This never advances the simulation's seeded random generator.
    for (let i = 0; i < count; i++) {
      const drift = this.breeze * (1 + (i % 3) * 0.45);
      const x = (((i * 1931 + drift) % this.width) + this.width) % this.width;
      const t = this.animation * (0.6 + (i % 4) * 0.16) + i * 23;
      const y =
        ((i * 751 + this.animation * (snow ? 32 : 8)) % (this.height * 0.84)) +
        Math.sin(t) * 9;
      c.globalAlpha = (snow ? 0.33 : 0.19) * (1 + Math.sin(t * 0.7));
      c.beginPath();
      c.ellipse(x, y, 1 + (i % 3) * 0.8, snow ? 1.4 : 0.9, t, 0, TAU);
      c.fill();
    }
    c.restore();
  }

  render(
    game: Game,
    angle: number,
    weapon: Weapon,
    target: Point,
    time: number,
    playing: boolean,
    power = 0.7,
  ) {
    const first = this.lastTime === 0;
    const dt = playing
      ? first
        ? 1 / 60
        : clamp((time - this.lastTime) / 1000, 0, 0.05)
      : 0;
    this.lastTime = time;
    if (first) this.resize();
    if (!this.reducedMotion) this.animation += dt;
    const scale = this.scale;
    if (time >= this.manualUntil) {
      const focus = game.projectile ?? game.active;
      const tracking = scale > this.width / 1600 || this.zoom > 1;
      const targetX = tracking ? focus.x : 800;
      const targetY = this.zoom === 1 ? this.baseY : focus.y - 70;
      const ease = first ? 1 : Math.min(1, dt * (game.projectile ? 7 : 4));
      this.center.x += (targetX - this.center.x) * ease;
      this.center.y += (targetY - this.center.y) * ease;
      this.limit();
    }
    const c = this.c;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const bg =
      this.sky.complete && this.sky.naturalWidth ? this.sky : this.backdrop;
    // Keep the horizon steady, and let tall displays see a natural crop
    // of the backdrop instead of squeezing the clouds to fit the phone.
    const bgWidth = Math.max(this.width, this.height * 1.48);
    const bgHeight = Math.max(this.height, this.width / 2.1);
    const parallax = 0.5 + (0.46 * (this.center.x - 800)) / 800;
    c.drawImage(
      bg,
      (this.width - bgWidth) * parallax,
      (this.height - bgHeight) * 0.75,
      bgWidth,
      bgHeight,
    );
    this.drawBreeze(game, dt);
    c.save();
    if (this.reducedMotion) this.shake = 0;
    if (this.shake > 0.1 && dt > 0) {
      c.translate(
        (Math.random() - 0.5) * this.shake,
        (Math.random() - 0.5) * this.shake,
      );
      this.shake *= Math.exp(-10 * dt);
    }
    const left = this.center.x - this.width / (2 * scale),
      right = this.center.x + this.width / (2 * scale);
    const bottom = this.center.y + this.height / (2 * scale);
    c.translate(this.width / 2, this.height / 2);
    c.scale(scale, scale);
    c.translate(-this.center.x, -this.center.y);
    c.drawImage(this.landscape.draw(game.terrain, this.theme), 0, 0);
    this.drawCrew(game, dt, playing, angle, weapon);
    if (playing) this.drawAim(game, angle, weapon, target, power);
    this.water.update(c, game, dt, this.reducedMotion, left, right, bottom);
    this.drawProjectiles(game, playing);
    this.drawEffects(dt);
    c.restore();
    if (playing) this.drawOffscreen(game);
    this.drawSpeech(game, time);
    this.container.style.setProperty(
      "--water-space",
      `${clamp(this.height - this.worldToScreen(800, game.water).y - 10, 0, 100)}px`,
    );
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.reset();
    for (const label of [...this.labels, ...this.fuses]) label.remove();
    this.surface[0].remove();
  }
}
