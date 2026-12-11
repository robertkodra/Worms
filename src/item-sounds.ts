import type { GameEvent, Weapon } from "./game/simulation";
import type { Fx } from "./sound-kit";

// A hollow body, then a short, inharmonic tap on its rim.
function knock(fx: Fx, hz: number, level: number, at = 0) {
  const pitch = hz * fx.pick(0.96, 1.04);
  fx.tone(pitch, pitch * 0.61, 0.14, level, "triangle", at, 0.002);
  fx.tone(pitch * 2.67, pitch * 2.4, 0.052, level * 0.43, "sine", at, 0.001);
}

function bell(fx: Fx, hz: number, level: number, at: number, ring = 0.5) {
  fx.tone(hz, hz * 0.997, ring, level, "sine", at, 0.003);
  fx.tone(hz * 2.71, hz * 2.7, ring * 0.35, level * 0.29, "sine", at, 0.002);
}

// Each pickup introduces a sound that returns when the item is used.
export function itemSound(fx: Fx, kind: Weapon): void {
  switch (kind) {
    case "rocket":
      fx.noise(0.14, 2400, 0.37, 0, "bandpass", 0.023);
      fx.tone(235, 810, 0.23, 0.45, "triangle", 0.018, 0.028);
      knock(fx, 440, 0.39, 0.092);
      break;
    case "grenade":
      knock(fx, 460, 0.45);
      bell(fx, 1319, 0.24, 0.059, 0.29);
      break;
    case "cluster":
      [545, 710, 425].forEach((hz, i) => knock(fx, hz, 0.42, i * 0.041));
      break;
    case "pear":
      bell(fx, 784, 0.35, 0);
      bell(fx, 1175, 0.31, 0.073, 0.71);
      break;
    case "dynamite":
      fx.noise(0.22, 3800, 0.44, 0, "bandpass", 0.045);
      knock(fx, 235, 0.49, 0.068);
      break;
    case "mortar":
      fx.tone(193, 81, 0.28, 0.51, "sine");
      knock(fx, 310, 0.46, 0.091);
      break;
    case "shotgun":
      knock(fx, 325, 0.48);
      fx.noise(0.135, 3600, 0.48, 0.017, "bandpass", 0.026);
      knock(fx, 214, 0.45, 0.094);
      break;
    case "sniper":
      fx.tone(740, 1550, 0.118, 0.19, "triangle");
      bell(fx, 1760, 0.23, 0.055, 0.2);
      knock(fx, 570, 0.35, 0.055);
      break;
    case "airstrike":
      fx.tone(587, 587, 0.13, 0.43, "triangle");
      fx.tone(880, 880, 0.18, 0.4, "triangle", 0.071);
      fx.noise(0.19, 1700, 0.31, 0, "bandpass");
      break;
    case "shove":
      fx.tone(298, 990, 0.177, 0.52, "sine", 0, 0.024);
      fx.tone(580, 151, 0.18, 0.39, "triangle", 0.072);
      break;
    case "bridge":
      fx.noise(0.184, 4900, 0.32, 0, "bandpass", 0.027);
      knock(fx, 654, 0.4, 0.05);
      knock(fx, 866, 0.46, 0.098);
      break;
    case "teleport":
      fx.tone(950, 290, 0.22, 0.47);
      fx.tone(430, 1610, 0.26, 0.46, "sine", 0.068, 0.022);
      break;
    case "medkit":
      bell(fx, 659, 0.43, 0, 0.25);
      bell(fx, 880, 0.4, 0.088, 0.31);
      break;
  }
}

function launch(fx: Fx, weapon?: Weapon) {
  switch (weapon) {
    case "rocket":
      fx.tone(164, 47, 0.31, 0.69, "sine");
      fx.noise(0.34, 840, 0.65);
      fx.noise(0.63, 2410, 0.46, 0.017, "bandpass", 0.06);
      fx.tone(241, 1340, 0.63, 0.26, "triangle", 0.032, 0.091);
      break;
    case "shotgun":
      fx.noise(0.21, 5300, 0.59, 0, "lowpass", 0.001);
      fx.tone(202, 49, 0.36, 0.59, "triangle", 0, 0.004);
      fx.noise(0.44, 960, 0.68, 0.014);
      knock(fx, 336, 0.35, 0.23);
      knock(fx, 190, 0.4, 0.315);
      break;
    case "sniper":
      fx.noise(0.112, 6500, 0.68, 0, "lowpass", 0.001);
      fx.tone(530, 87, 0.19, 0.42, "triangle", 0, 0.002);
      fx.tone(1910, 370, 0.38, 0.22, "sine", 0.038, 0.018);
      fx.noise(0.28, 1800, 0.26, 0.109);
      break;
    case "airstrike":
      // A call on a toy radio, then a whistle crossing overhead.
      fx.noise(0.23, 2850, 0.45, 0, "bandpass");
      fx.tone(880, 880, 0.15, 0.29, "triangle");
      fx.tone(587, 587, 0.19, 0.27, "triangle", 0.08);
      fx.noise(1.05, 770, 0.66, 0.105, "bandpass", 0.26);
      fx.tone(1280, 226, 1.1, 0.24, "sine", 0.14, 0.34);
      break;
    case "dynamite":
      knock(fx, 212, 0.54);
      fx.noise(0.41, 4350, 0.56, 0.05, "bandpass", 0.024);
      fx.tone(175, 72, 0.25, 0.42, "sine", 0.073);
      break;
    case "mortar":
      fx.tone(232, 41, 0.41, 0.63);
      fx.noise(0.36, 1280, 0.58);
      fx.tone(493, 207, 0.61, 0.32, "triangle", 0.013);
      fx.tone(450, 1540, 0.66, 0.2, "sine", 0.049, 0.072);
      break;
    case "pear":
    case "cluster":
    case "grenade":
      fx.noise(0.255, 2350, 0.41, 0, "bandpass", 0.043);
      fx.tone(256, 928, 0.3, 0.42, "sine", 0, 0.04);
      if (weapon === "pear") {
        bell(fx, 1175, 0.27, 0.085);
        bell(fx, 1568, 0.2, 0.147);
      } else if (weapon === "cluster") {
        [466, 570, 703].forEach((hz, i) => knock(fx, hz, 0.3, i * 0.048));
      } else bell(fx, 1319, 0.27, 0.063, 0.275);
      break;
  }
}

function burst(fx: Fx, e: GameEvent) {
  const wet = e.medium === "water";
  const large = e.weapon === "pear";
  // Small, overlapping bursts take less space in the mix.
  const size = Math.max(0.3, Math.min(1, (e.value ?? 62) / 85));
  const pitch = fx.pick(0.94, 1.06) * (wet ? 0.69 : 1);
  const length = 0.31 + size * 0.54;
  fx.tone((208 - size * 98) * pitch, 33, length, size * 0.71, "sine", 0, 0.009);
  fx.noise(length, wet ? 340 : 970, 0.72 * size, 0.004);
  if (wet) {
    fx.tone(334, 57, 0.47, 0.37 * size, "sine", 0.033);
    fx.tone(142, 515, 0.26, 0.28 * size, "sine", 0.176);
  } else {
    fx.noise(0.15, 5400, 0.65 * size, 0, "lowpass", 0.001);
    fx.noise(length, 510, 0.58 * size, 0.065, "bandpass", 0.041);
    fx.tone(159 * pitch, 55, 0.32, 0.36 * size, "triangle", 0.045);
  }
  if (large) {
    fx.noise(0.62, wet ? 470 : 1810, 0.92, 0.026, "lowpass", 0.022);
    fx.tone(173, 41, 0.63, 0.54, "triangle", 0.047, 0.023);
    fx.noise(0.83, wet ? 240 : 740, 0.73, 0.147, "bandpass", 0.049);
    // Chimes cascade out of the flash, with a much darker timbre underwater.
    [1568, 2349, 1976, 3136, 1175].forEach((hz, i) => {
      bell(fx, wet ? hz / 2 : hz, 0.26 - i * 0.022, 0.085 + i * 0.061, 0.8);
    });
  }
}

export function actionSound(fx: Fx, e: GameEvent): void {
  switch (e.type) {
    case "fire":
      launch(fx, e.weapon);
      break;
    case "blast":
      burst(fx, e);
      break;
    case "bounce": {
      const speed = Math.min(1, Math.max(0, (e.value ?? 90) / 280));
      const pitch = fx.pick(355, 397) + speed * 110;
      knock(fx, pitch, 0.19 + speed * 0.31);
      fx.tone(
        pitch * 1.4,
        pitch * 2.2,
        0.155,
        0.07 + speed * 0.11,
        "sine",
        0.019,
      );
      break;
    }
    case "splash": {
      const level = e.actor === undefined ? 0.64 : 1;
      fx.noise(0.47, 1900, 0.63 * level, 0.018, "lowpass", 0.043);
      fx.tone(468, 71, 0.233, 0.55 * level, "sine", 0, 0.015);
      for (let i = 0; i < 4; i++) {
        const hz = fx.pick(338, 619) * (1 + i * 0.25);
        fx.tone(
          hz,
          hz * 2.7,
          0.098,
          0.29 * level,
          "sine",
          0.089 + i * 0.059,
          0.009,
        );
      }
      break;
    }
    case "shove":
      fx.noise(0.18, 1900, 0.55, 0, "bandpass", 0.023);
      fx.tone(389, 84, 0.258, 0.63, "triangle", 0.025);
      fx.tone(220, 1110, 0.39, 0.35, "sine", 0.076, 0.044);
      break;
    case "heal":
      fx.tone(220, 771, 0.25, 0.43, "sine", 0, 0.021);
      [659, 880, 1047, 1319].forEach((hz, i) =>
        bell(fx, hz, 0.31, 0.035 + i * 0.073),
      );
      break;
    case "teleport":
      fx.tone(1250, 123, 0.279, 0.48, "sine", 0, 0.013);
      fx.noise(0.327, 2900, 0.32, 0.024, "bandpass", 0.064);
      fx.tone(305, 1840, 0.333, 0.42, "triangle", 0.116, 0.048);
      bell(fx, 1319, 0.27, 0.243);
      break;
    case "bridge":
      fx.noise(0.45, 4300, 0.33, 0, "bandpass", 0.113);
      [345, 414, 519, 691, 862].forEach((hz, i) =>
        knock(fx, hz, 0.42, i * 0.046),
      );
      break;
    case "damage": {
      const pitch = fx.pick(280, 327) + (e.actor ?? 0) * 23;
      fx.tone(pitch, pitch * 0.41, 0.17, 0.34, "triangle", 0.045);
      fx.tone(pitch * 1.7, pitch * 0.68, 0.106, 0.19, "sine", 0.05);
      break;
    }
    case "death":
      if (e.medium === "water") {
        fx.tone(277, 813, 0.18, 0.27, "sine", 0.33, 0.023);
        fx.tone(190, 490, 0.19, 0.31, "sine", 0.48, 0.018);
      } else {
        fx.tone(674, 114, 0.52, 0.32, "triangle", 0.12, 0.081);
        fx.tone(228, 67, 0.36, 0.43, "sine", 0.356);
      }
      break;
    case "turn":
      knock(fx, 390, 0.42);
      bell(fx, 784, 0.25, 0.061, 0.34);
      break;
    case "result":
      if (e.value === -1) {
        [440, 392, 330, 294].forEach((hz, i) =>
          fx.tone(hz, hz * 0.84, 0.37, 0.39, "triangle", i * 0.134),
        );
      } else {
        [392, 523, 659, 784, 1047].forEach((hz, i) =>
          bell(
            fx,
            hz,
            0.34,
            i * 0.096 + (i === 4 ? 0.085 : 0),
            i === 4 ? 1 : 0.52,
          ),
        );
        fx.tone(262, 261, 0.74, 0.41, "triangle", 0.469);
      }
      break;
  }
}
