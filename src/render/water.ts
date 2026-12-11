import { Game, GameEvent, clamp } from "../game/simulation";
import { SEABED_Y } from "../game/terrain";
import { advanceSinkingBody, sinkingBody, SinkingBody } from "./sinking";

interface SurfaceEffect {
  x: number;
  y: number;
  life: number;
}

interface WaterParticle extends SurfaceEffect {
  vx: number;
  vy: number;
  max: number;
  size: number;
  bubble: boolean;
}

interface WaterRing extends SurfaceEffect {
  max: number;
  radius: number;
  surface: boolean;
}

const circle = Math.PI * 2;

/** Two offset, independently rolling layers. The collision line stays at y = 0. */
function sea(
  c: CanvasRenderingContext2D,
  time: number,
  left: number,
  right: number,
  depth: number,
  bed: number,
): void {
  if (depth < -10) return;
  const start = Math.floor(left / 6) * 6 - 12;
  const end = right + 12;
  const wash = c.createLinearGradient(0, 0, 0, 100);
  wash.addColorStop(0, "#19eadeda");
  wash.addColorStop(0.25, "#02bdeccc");
  wash.addColorStop(0.6, "#1076d4");
  wash.addColorStop(1, "#113f91f5");
  c.lineJoin = "round";
  for (let layer = 0; layer < 2; layer++) {
    c.beginPath();
    c.moveTo(start, depth + 10);
    for (let x = start; x < end; x += 6) {
      const y = layer
        ? 9 +
          Math.sin(x * 0.045 + 2.4 * time) * 3 +
          Math.sin(x * 0.11 - time) * 1.6
        : Math.sin(x * 0.055 - 2 * time) * 2.8 +
          Math.sin(x * 0.137 + time) * 1.4;
      c.lineTo(x, y);
    }
    c.lineTo(end, depth + 10);
    c.fillStyle = layer ? "#075ddb31" : wash;
    c.fill();
    c.strokeStyle = layer ? "#5dfff6" : "#0882b1";
    c.lineWidth = layer ? 2 : 6;
    c.stroke();
    if (!layer) {
      c.strokeStyle = "#ecfff9";
      c.lineWidth = 3.5;
      c.stroke();
    }
  }

  // Stick to world-space sample positions, including when panning or zooming.
  for (let i = Math.floor(left / 35) - 1; i < right / 35 + 1; i++) {
    const seed = Math.imul(i, 0x9e3779b1);
    const scatter = seed ^ (seed >>> 12);
    const x = i * 35 + (scatter & 15) + 8 * Math.sin(i + time * 0.7);
    const y = 18 + ((scatter >>> 8) & 31) + 2 * Math.sin(i + time * 2);
    const gleam = (1 + Math.cos(i * 83 + time * 2.4)) / 2;
    c.fillStyle = "#bcfff9";
    c.globalAlpha = 0.18 + 0.52 * gleam;
    c.beginPath();
    c.ellipse(x, y, 4 + 12 * gleam, 1.2, 0, 0, circle);
    c.ellipse(x + 10, y + 4, 3, 0.8, 0, 0, circle);
    c.fill();
    if (scatter & 3 || gleam < 0.6) continue;
    const r = (gleam - 0.6) * 17;
    c.fillStyle = "#fff";
    c.globalAlpha = gleam;
    c.beginPath();
    c.moveTo(x, y - r * 1.5);
    c.quadraticCurveTo(x + 0.5, y - 0.5, x + r, y);
    c.quadraticCurveTo(x + 0.5, y + 0.5, x, y + r * 1.5);
    c.quadraticCurveTo(x - 0.5, y + 0.5, x - r, y);
    c.quadraticCurveTo(x - 0.5, y - 0.5, x, y - r * 1.5);
    c.fill();
  }
  c.globalAlpha = 1;
  if (bed >= depth + 3) return;
  const sand = c.createLinearGradient(0, bed, 0, bed + 40);
  sand.addColorStop(0, "#095790a0");
  sand.addColorStop(1, "#0b316d");
  c.fillStyle = sand;
  c.fillRect(start, bed, end - start, depth + 10 - bed);
  c.fillStyle = "#83ecff30";
  for (let i = Math.floor(left / 22); i < right / 22; i++) {
    c.beginPath();
    c.ellipse(i * 22, bed + 4 + ((i * 5) & 15), 2 + (i & 3), 1.4, 0, 0, circle);
    c.fill();
  }
}

/** Cosmetic and pausable. Nothing in this layer influences the simulation. */
export class WaterEffects {
  private particles: WaterParticle[] = [];
  private rings: WaterRing[] = [];
  private corpses = new Map<number, SinkingBody>();
  private arrivals = new Set<number>();
  private flashes: (SurfaceEffect & { radius: number })[] = [];
  private time = 0;

  get sinking(): boolean {
    return [...this.corpses.values()].some(
      (body) => !body.settled && body.age < 3,
    );
  }

  constructor(private worms: HTMLCanvasElement[]) {}

  event(e: GameEvent, reduced: boolean): void {
    if (e.type === "death" && e.medium === "water" && e.actor !== undefined)
      this.arrivals.add(e.actor);
    if (e.type === "splash")
      this.splash(e.x, e.y, clamp((e.value ?? 120) / 300, 0.3, 1), reduced);
    if (e.type === "blast" && e.medium === "water") {
      const radius = e.value ?? 60,
        water = e.waterLevel ?? e.y;
      if (this.flashes.length < 12)
        this.flashes.push({ x: e.x, y: e.y, life: 0.45, radius });
      this.ring(e.x, e.y, radius * 1.2, false);
      this.ring(e.x, e.y, radius * 0.7, false);
      const count = reduced ? 6 : 28;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * circle;
        this.particle(
          e.x + Math.cos(a) * 8,
          e.y + Math.sin(a) * 8,
          Math.cos(a) * (reduced ? 10 : 75),
          -28 + Math.sin(a) * (reduced ? 10 : 65),
          5 + Math.random() * 11,
          true,
          2.6 + Math.random() * 1.2,
        );
      }
      const strength = clamp(1 - (e.y - water) / (radius * 2.5), 0, 1);
      if (strength > 0.08) this.splash(e.x, water, strength, reduced, true);
    }
  }

  private ring(x: number, y: number, radius: number, surface: boolean): void {
    if (this.rings.length >= 32) return;
    const life = surface ? 1.15 : 0.65;
    this.rings.push({ x, y, life, max: life, radius, surface });
  }

  private splash(
    x: number,
    water: number,
    strength: number,
    reduced: boolean,
    plume = false,
  ): void {
    this.ring(x, water, 18 + strength * 42, true);
    const count = reduced ? 3 : plume ? 20 : 12;
    for (let i = 0; i < count; i++) {
      this.particle(
        x + (Math.random() - 0.5) * 10,
        water - 1,
        (Math.random() - 0.5) * (plume ? 105 : 145) * strength,
        -(35 + Math.random() * (plume ? 175 : 105)) *
          (reduced ? 0.25 : 1) *
          strength,
        3 + Math.random() * (plume ? 6 : 3),
        false,
        1.8,
      );
    }
  }

  bubble(x: number, y: number, reduced: boolean): void {
    if (!reduced)
      this.particle(
        x,
        y,
        (Math.random() - 0.5) * 12,
        -26 - Math.random() * 16,
        3 + Math.random() * 4,
        true,
        3.5,
      );
  }

  private particle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    bubble: boolean,
    life: number,
  ): void {
    if (this.particles.length >= 140) return;
    this.particles.push({ x, y, vx, vy, life, max: life, size, bubble });
  }

  private drawSinking(
    c: CanvasRenderingContext2D,
    game: Game,
    dt: number,
    reduced: boolean,
  ): void {
    for (const id of this.corpses.keys()) {
      if (!game.worms[id]?.drowned || game.worms[id].hp > 0)
        this.corpses.delete(id);
    }
    for (const w of game.worms) {
      if (!w.drowned || w.hp > 0 || this.corpses.has(w.id)) continue;
      const body = sinkingBody(w);
      // A continued match restores resting remains without replaying a death.
      if (!this.arrivals.has(w.id)) {
        for (let i = 0; i < 2400 && !body.settled; i++)
          advanceSinkingBody(body, game.terrain, 1 / 60);
        body.angle = (-body.facing * Math.PI) / 2;
      }
      this.corpses.set(w.id, body);
    }
    this.arrivals.clear();
    for (const [id, body] of this.corpses) {
      const wasSettled = body.settled;
      const previousBubble = Math.floor(body.age * 5);
      advanceSinkingBody(body, game.terrain, dt);
      if (
        !body.settled &&
        body.y > game.water &&
        Math.floor(body.age * 5) !== previousBubble
      )
        this.bubble(body.x, body.y - 5, reduced);
      if (!wasSettled && body.settled && !reduced)
        for (let i = 0; i < 3; i++)
          this.bubble(body.x + (i - 1) * 6, body.y, false);
      c.save();
      c.translate(body.x, body.y);
      c.rotate(reduced ? (body.facing * Math.PI) / 2 : -body.angle);
      c.scale(body.facing, 1);
      c.globalAlpha = clamp(0.85 - (body.y - game.water) / 550, 0.35, 0.85);
      c.drawImage(this.worms[game.worms[id].team + 2], -22, -22, 44, 44);
      c.restore();
    }
  }

  update(
    c: CanvasRenderingContext2D,
    game: Game,
    dt: number,
    reduced: boolean,
    left: number,
    right: number,
    bottom: number,
  ): void {
    c.save();
    if (!reduced) this.time += dt;
    c.save();
    c.translate(0, game.water);
    sea(c, this.time, left, right, bottom - game.water, SEABED_Y - game.water);
    c.restore();
    this.drawSinking(c, game, dt, reduced);

    c.save();
    c.beginPath();
    c.rect(left, game.water, right - left, SEABED_Y - game.water);
    c.clip();
    this.flashes = this.flashes.filter((flash) => {
      flash.life -= dt;
      if (flash.life <= 0) return false;
      const fade = flash.life / 0.45;
      const { x, y } = flash;
      const r = flash.radius * (reduced ? 1 : 1 + (1 - fade) * 0.7);
      const glow = c.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, "#edfff8");
      glow.addColorStop(0.2, "#b1fff0cc");
      glow.addColorStop(1, "#4cbcd900");
      c.fillStyle = glow;
      c.globalAlpha = fade * fade * (reduced ? 0.25 : 0.8);
      c.fillRect(x - r, y - r, r * 2, r * 2);
      return true;
    });
    c.restore();

    this.rings = this.rings.filter((r) => {
      r.life -= dt;
      if (r.life <= 0) return false;
      const progress = 1 - r.life / r.max;
      const size = r.radius * (reduced ? 0.8 : 0.2 + progress * 0.8);
      c.save();
      if (!r.surface) {
        c.beginPath();
        c.rect(left, game.water, right - left, SEABED_Y - game.water);
        c.clip();
      }
      c.globalAlpha = (1 - progress) * 0.85;
      c.lineWidth = r.surface ? 2 : 3;
      c.strokeStyle = r.surface ? "#ecffff" : "#9cfff5";
      c.beginPath();
      c.ellipse(
        r.x,
        r.surface ? game.water : r.y,
        size,
        size * (r.surface ? 0.16 : 0.8),
        0,
        0,
        circle,
      );
      c.stroke();
      c.restore();
      return true;
    });

    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.bubble) {
        p.vx *= Math.exp(-1.3 * dt);
        p.vy += (-36 - p.vy) * (1 - Math.exp(-2 * dt));
      } else p.vy += 260 * dt;
      const surface = p.bubble
        ? p.y <= game.water
        : p.y >= game.water && p.vy > 0;
      if (
        p.life <= 0 ||
        surface ||
        (p.bubble && game.terrain.solid(p.x, p.y))
      ) {
        if (surface && !reduced && p.size > 5)
          this.ring(p.x, game.water, 8 + p.size, true);
        return false;
      }
      c.globalAlpha = Math.min(0.95, p.life / 0.4);
      const radius =
        (p.size * (p.bubble ? 1 + (1 - p.life / p.max) * 0.5 : 1)) / 2;
      c.fillStyle = p.bubble ? "#95ffff44" : "#80eefa";
      c.strokeStyle = "#dafffa";
      c.lineWidth = 1.25;
      c.beginPath();
      c.ellipse(p.x, p.y, radius, radius * (p.bubble ? 1 : 1.6), 0, 0, circle);
      c.fill();
      c.stroke();
      if (p.bubble) {
        c.beginPath();
        c.arc(p.x, p.y, radius * 0.64, 3.4, 4.65);
        c.stroke();
      }
      return true;
    });
    c.restore();
  }

  reset(): void {
    this.particles = [];
    this.rings = [];
    this.flashes = [];
    this.corpses.clear();
    this.arrivals.clear();
    this.time = 0;
  }

  dispose(): void {
    this.reset();
  }
}
