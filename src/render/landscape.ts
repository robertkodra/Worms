import {
  seededRandom,
  Terrain,
  WORLD_WIDTH,
  WORLD_HEIGHT,
} from "../game/terrain";
import { canvas } from "./art";

export type Theme = "garden" | "canyon" | "frost";
type Brush = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const W = WORLD_WIDTH,
  H = WORLD_HEIGHT;

function shape(c: Brush, fill: string, ...points: number[]) {
  c.fillStyle = fill;
  c.beginPath();
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fill();
}

/** Paint the palette immediately, even while the illustrated sky decodes. */
export function skyArt(theme: Theme): HTMLCanvasElement {
  const [el, c] = canvas(2, H);
  const colors = {
    frost: ["#3c4d9d", "#7cacea", "#eaffff", "#6eabe8", "#345eab"],
    canyon: ["#9d6899", "#ff9773", "#ffefac", "#ef9677", "#a3455c"],
    garden: ["#068bd8", "#4fcbfb", "#eeffff", "#4ccbdb", "#0690c5"],
  };
  const sky = c.createLinearGradient(0, 0, 0, H);
  [0, 0.38, 0.69, 0.74, 1].forEach((stop, i) =>
    sky.addColorStop(stop, colors[theme][i]),
  );
  c.fillStyle = sky;
  c.fillRect(0, 0, 2, H);
  return el;
}

// One continuous inked layer across the island. Craters reveal a cross section
// of the very same stones instead of causing the texture to reshuffle.
function earth(theme: Theme) {
  const [el, c] = canvas(W, H);
  const r = seededRandom(74389);
  const colors =
    theme === "frost"
      ? ["#455677", "#554768", "#bcb9d0", "#342b4c"]
      : theme === "canyon"
        ? ["#b94c33", "#782e39", "#ffb456", "#52203a"]
        : ["#92442d", "#642739", "#eda061", "#421d2c"];
  const soil = c.createLinearGradient(0, 335, 0, 850);
  soil.addColorStop(0, colors[0]);
  soil.addColorStop(1, colors[1]);
  c.fillStyle = soil;
  c.fillRect(0, 0, W, H);
  c.lineJoin = "round";
  for (let i = 0; i < 16; i++) {
    const y = 243 + i * 45;
    c.beginPath();
    for (let x = 0; x <= W; x += 55)
      c.lineTo(x, y + 20 * Math.sin(i + x * 0.01) + r() * 23);
    c.strokeStyle = i % 2 ? "#f9974410" : "#3f102519";
    c.lineWidth = 7 + r() * 25;
    c.stroke();
  }
  for (let i = 0; i < 3650; i++) {
    const x = r() * W,
      y = 246 + r() * (H - 246),
      s = 1 + Math.pow(r(), 3) * 5;
    c.fillStyle = i % 3 === 0 ? colors[2] + "55" : colors[3] + "75";
    c.beginPath();
    c.ellipse(x, y, s * 1.43, s, r() - 0.5, 0, TAU);
    c.fill();
  }
  for (let i = 0; i < 480; i++) {
    const x = r() * W,
      y = 235 + r() * 650,
      s = 3 + Math.pow(r(), 2.4) * 20;
    c.save();
    c.translate(x, y);
    c.rotate((r() - 0.5) * 1.1);
    c.scale(s, s * (0.38 + r() * 0.61));
    const a = 0.1 + r() * 0.32,
      b = 0.3 + r() * 0.4;
    shape(
      c,
      colors[3] + "b8",
      -1,
      0.23,
      -0.76,
      -0.55,
      -a,
      -1,
      b,
      -0.87,
      1,
      -0.17,
      0.77,
      0.68,
      a,
      1,
      -0.54,
      0.9,
    );
    c.strokeStyle = colors[3] + "a4";
    c.lineWidth = 0.14;
    c.stroke();
    shape(
      c,
      i % 3 === 0 ? colors[0] : colors[0] + "9d",
      -0.92,
      0.25,
      -0.68,
      -0.53,
      -a,
      -0.9,
      b,
      -0.81,
      0.9,
      -0.15,
      0.62,
      0.4,
      -0.17,
      0.56,
    );
    shape(
      c,
      colors[2] + "5e",
      -0.9,
      0.24,
      -0.68,
      -0.53,
      -a,
      -0.9,
      b,
      -0.81,
      0.76,
      -0.4,
      -a,
      -0.55,
    );
    shape(
      c,
      colors[3] + "4a",
      -0.17,
      0.56,
      0.05,
      -0.38,
      b,
      -0.81,
      0.9,
      -0.15,
      0.62,
      0.4,
    );
    c.restore();
  }
  return new Uint32Array(c.getImageData(0, 0, W, H).data.buffer);
}

function sod(c: Brush, theme: Theme, x: number, y: number, r: () => number) {
  const flower = r() < 0.071;
  const tall = flower || r() < 0.145;
  const h = tall ? 12 + r() * 10 : 4 + r() * 6;
  c.save();
  c.translate(x, y + 2);
  c.scale(r() > 0.5 ? 1 : -1, 1);
  const dark = theme === "canyon" ? "#a64419" : "#23552b";
  const light = theme === "canyon" ? "#ffcd15" : "#a8f122";
  const middle = theme === "canyon" ? "#ee8921" : "#56ab0e";
  if (theme === "frost") {
    if (tall) {
      shape(
        c,
        "#416995",
        -7,
        0,
        -12,
        -h * 0.5,
        -4,
        -h * 0.3,
        0,
        -h,
        5,
        -h * 0.15,
        11,
        -h * 0.59,
        8,
        2,
      );
      shape(
        c,
        "#dcffff",
        -6,
        0,
        -10,
        -h * 0.43,
        -3,
        -h * 0.17,
        0,
        -h * 0.79,
        1,
        -h * 0.2,
        9,
        -h * 0.46,
        6,
        0,
      );
    }
    c.restore();
    return;
  }
  for (let i = -1; i <= 1; i++) {
    const dx = h * (i * 0.7 + 0.4 * r() - 0.15),
      dy = -h * (i === 0 ? 1 : 0.4 + r() * 0.5),
      base = i * h * 0.15;
    c.beginPath();
    c.moveTo(base - h * 0.12, 1);
    c.quadraticCurveTo(base - h * 0.2, dy * 0.74, dx, dy);
    c.quadraticCurveTo(dx * 0.52 + h * 0.12, dy * 0.52, base + h * 0.15, 1);
    c.fillStyle = i === 0 ? light : middle;
    c.fill();
    c.strokeStyle = dark;
    c.lineWidth = tall ? 1.8 : 1.05;
    c.stroke();
    c.fillStyle = light;
    c.fill();
    if (tall) shape(c, middle, base, 1, dx, dy, base + h * 0.12, 1);
  }
  if (flower) {
    c.strokeStyle = dark;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(3, -h);
    c.stroke();
    c.translate(3, -h);
    c.fillStyle = r() < 0.5 ? "#fff8df" : "#ff8b38";
    for (let i = 0; i < 5; i++) {
      c.rotate(TAU / 5);
      c.beginPath();
      c.ellipse(0, 4, 2.7, 3.8, 0, 0, TAU);
      c.fill();
    }
    c.fillStyle = "#ffbf13";
    c.beginPath();
    c.arc(0, 0, 3.2, 0, TAU);
    c.fill();
  }
  c.restore();
}

// Vertical coastlines have chipped facets with a few pixels of overhang,
// like the blades of grass above the sod.
function cliff(
  c: Brush,
  x: number,
  top: number,
  bottom: number,
  side: number,
  theme: Theme,
) {
  const r = seededRandom(5160 + x + top * 3);
  const frost = theme === "frost";
  c.save();
  c.translate(x, top);
  c.scale(side, 1);
  c.lineJoin = "round";
  let y = 14;
  while (y < bottom - top - 15) {
    const height = Math.min(20 + r() * 48, bottom - top - y - 4);
    const depth = 10 + r() * 20;
    const seam = height * (0.45 + r() * 0.3);
    const tip = 2 + r() * 4;
    shape(
      c,
      frost ? "#322a50" : "#351728",
      0,
      y,
      depth * 0.7,
      y - 7,
      depth,
      y + seam,
      depth * 0.38,
      y + height,
      2,
      y + height + 6,
      -tip,
      y + seam,
    );
    shape(
      c,
      frost ? "#61618c" : "#773628",
      1,
      y + 1,
      depth * 0.7,
      y - 5,
      depth - 2,
      y + seam,
      depth * 0.35,
      y + height - 2,
      3,
      y + height + 2,
      2 - tip,
      y + seam,
    );
    shape(
      c,
      frost ? "#8b95be" : "#b96131",
      1,
      y + 1,
      depth * 0.7,
      y - 5,
      depth * 0.4,
      y + height * 0.26,
      2 - tip,
      y + seam,
    );
    shape(
      c,
      frost ? "#6f7a9a" : "#9d4b28",
      2 - tip,
      y + seam,
      depth * 0.4,
      y + height * 0.26,
      depth * 0.19,
      y + height * 0.82,
      3,
      y + height,
    );
    shape(
      c,
      frost ? "#a8b8cd" : "#ee9d4b",
      1,
      y + 1,
      depth * 0.7,
      y - 5,
      depth * 0.32,
      y + 2,
      0,
      y + height * 0.18,
    );
    y += height;
  }
  c.restore();
}

function coast(c: Brush, t: Terrain, theme: Theme) {
  c.save();
  for (let x = 1; x < W - 1; x++) {
    for (let side of [-1, 1]) {
      const test = (y: number) => {
        const i = y * W + x;
        return (
          t.cells[i] === 1 && !t.cells[i - side] && t.cells[i + side * 14] === 1
        );
      };
      for (let y = 255; y < 855; y += 10) {
        if (!test(y)) continue;
        let start = y;
        while (start > 0 && test(start - 1)) start--;
        while (y < H && test(y)) y++;
        if (y - start >= 50) cliff(c, x, start, y - 1, side, theme);
      }
    }
  }
  c.restore();
}

/** Packed RGBA as stored in an ImageData pixel on little-endian browsers. */
function rgb(hex: string) {
  const value = Number.parseInt(hex, 16);
  return (
    (0xff000000 | ((value & 255) << 16) | (value & 0xff00) | (value >>> 16)) >>>
    0
  );
}
const edges = {
  garden: [
    "242222",
    "e2ff4d",
    "a1e520",
    "66b900",
    "368606",
    "2d530d",
    "412025",
    "c2632d",
    "723821",
  ],
  canyon: [
    "361626",
    "fff39b",
    "ffc62c",
    "ec7c17",
    "c45413",
    "862e19",
    "57252e",
    "ff9d59",
    "b65d36",
  ],
  frost: [
    "202445",
    "ffffff",
    "e3fcff",
    "a4e7f7",
    "6aa0e9",
    "375290",
    "2b213e",
    "908ab4",
    "5c5574",
  ],
};

export class Landscape {
  private soil?: Uint32Array;
  private source?: Terrain;
  private revision = -1;
  private theme?: Theme;
  private image?: HTMLCanvasElement;

  draw(terrain: Terrain, theme: Theme): HTMLCanvasElement {
    if (
      this.image &&
      this.source === terrain &&
      this.theme === theme &&
      this.revision === terrain.revision
    )
      return this.image;
    if (!this.soil || theme !== this.theme) this.soil = earth(theme);
    this.theme = theme;
    this.source = terrain;
    this.revision = terrain.revision;
    const [el, c] = canvas(W, H);
    this.image = el;
    const pixels = c.createImageData(W, H),
      buffer = new Uint32Array(pixels.data.buffer);
    const [
      outline,
      highlight,
      top,
      middle,
      lower,
      greenShadow,
      shadow,
      ledge,
      edge,
    ] = edges[theme].map(rgb);
    const { cells } = terrain;
    const bridge = [
      outline,
      rgb("fffa93"),
      rgb("bae100"),
      rgb("7dc700"),
      rgb("609600"),
      rgb("2e732c"),
      outline,
    ];
    const tops = new Int32Array(W).fill(H);
    // Walk vertical runs of solid pixels. Caves, built bridges and the upper
    // grass surface get different rims, all on the same collision mask.
    for (let x = 0; x < W; x++) {
      const leaf =
        4 * Math.sin(0.091 * x) +
        2.5 * Math.sin(0.69 * x) +
        3 * Math.cos(0.039 * x);
      const depth = Math.floor(21 + leaf);
      let rise = 0;
      for (let y = 0; y < H; y++) {
        const i = y * W + x,
          kind = cells[i];
        if (!kind) continue;
        if (cells[i - W] !== kind) rise = y;
        const d = y - rise;
        if (kind === 2) {
          buffer[i] = bridge[Math.min(d, 6)];
          continue;
        }
        if (y < tops[x]) tops[x] = y;
        const side = !cells[i - 2] || !cells[i + 2];
        if (side || !cells[i + 2 * W] || d < 2) buffer[i] = outline;
        else if (rise === tops[x] && d <= depth + 8) {
          buffer[i] =
            d < 5
              ? highlight
              : d < 9 + 0.21 * leaf
                ? top
                : d < depth * 0.65
                  ? middle
                  : d < depth - 4
                    ? lower
                    : d < depth - 1
                      ? greenShadow
                      : d < depth + 3
                        ? shadow
                        : edge;
        } else if (d < 6) buffer[i] = ledge;
        else if (d < 12) buffer[i] = edge;
        else if (!cells[i - 7] || !cells[i + 7] || !cells[i + 6 * W])
          buffer[i] = shadow;
        else if (!cells[i - 13] || !cells[i + 15] || !cells[i + 14 * W])
          buffer[i] = edge;
        else buffer[i] = this.soil[i];
      }
    }
    c.putImageData(pixels, 0, 0);
    coast(c, terrain, theme);
    c.lineJoin = "round";
    c.lineCap = "round";
    for (let x = 3; x < W - 3; x++) {
      if (tops[x] > 795 || Math.abs(tops[x + 2] - tops[x - 2]) > 6) continue;
      const r = seededRandom(x * 931);
      if (r() < 0.15) sod(c, theme, x, tops[x], r);
      if (r() < 0.4) {
        c.fillStyle = r() < 0.5 ? "#ffffadab" : "#362e1c4d";
        c.beginPath();
        c.ellipse(x, tops[x] + 5 + r() * 6, 1 + r() * 1.7, 0.85, -0.65, 0, TAU);
        c.fill();
      }
    }
    return el;
  }
}
