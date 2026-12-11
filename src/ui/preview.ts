import { Game } from "../game/simulation";
import type { Theme } from "../game/save";
import { Landscape } from "../render/landscape";

let terrainArt: Landscape | undefined;

// Reuse the game's terrain drawing so a seed preview shows the same caves,
// islands and team positions as the three-a-side battle.
export function preview(canvas: HTMLCanvasElement, seed: number, theme: Theme) {
  const { terrain, worms } = new Game(seed);
  const c = canvas.getContext("2d")!;
  const backdrop = theme === "garden" ? "lagoon" : theme;
  canvas.style.backgroundImage = `url(./art/${backdrop}.webp)`;
  c.clearRect(0, 0, canvas.width, canvas.height);
  c.imageSmoothingQuality = "high";
  terrainArt ??= new Landscape();
  c.drawImage(
    terrainArt.draw(terrain, theme),
    0,
    180,
    1600,
    695,
    0,
    0,
    800,
    220,
  );
  const water = c.createLinearGradient(0, 197, 0, 220);
  water.addColorStop(0, "#07eeee");
  water.addColorStop(1, "#1757ac");
  c.fillStyle = water;
  c.fillRect(0, 197, 800, 23);
  c.fillStyle = "#e5ffff";
  c.fillRect(0, 197, 800, 3);
  for (const w of worms) {
    c.fillStyle = w.team ? "#30acff" : "#ff524a";
    c.strokeStyle = "#151633";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(w.x / 2, ((w.y - 180) * 220) / 695 - 10, 9, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  return terrain.layout;
}
