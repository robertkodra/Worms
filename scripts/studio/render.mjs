// Optional local authoring tool. The web build only uses its rendered output.
// npm install --prefix scripts/studio && node --import tsx scripts/studio/render.mjs
import { KokoroTTS } from "kokoro-js";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { BANTER, CAST } from "../../src/banter.ts";

const output = new URL("../../public/audio/voices/", import.meta.url);
const model = "onnx-community/Kokoro-82M-v1.0-ONNX";
const tts = await KokoroTTS.from_pretrained(model, {
  dtype: "q8",
  device: "cpu",
});
const profiles = {
  scout: { voice: "af_bella", pitch: 1.32, speed: 0.94 },
  pip: { voice: "am_puck", pitch: 1.58, speed: 0.82 },
  prof: { voice: "bm_george", pitch: 1.71, speed: 0.81 },
};

// Trim pauses, animate the pitch contour, tame loud peaks. No audio tags.
function performance(samples, rate, pitch, key, index) {
  const start = Math.max(
    0,
    samples.findIndex((x) => Math.abs(x) > 0.012) - 0.035 * rate,
  );
  const end = Math.min(
    samples.length,
    samples.findLastIndex((x) => Math.abs(x) > 0.012) + 0.07 * rate,
  );
  const out = [];
  let peak = 0;
  let pos = Math.floor(start);
  const lift = ["miss", "hurt", "jump", "hurry"].includes(key);
  while (pos < end - 1) {
    const t = (pos - start) / (end - start);
    const i = Math.floor(pos);
    const y = samples[i] + (pos - i) * (samples[i + 1] - samples[i]);
    const env = Math.min(1, (pos - start) / 96, (end - pos) / 180);
    const v = Math.tanh(y * 2.15) * env;
    peak = Math.max(peak, Math.abs(v));
    out.push(v);
    // Slight bounce as the voice changes register, with a lift on questions.
    const curve =
      1 +
      0.055 * Math.sin(t * Math.PI * (index + 2)) +
      (lift ? 0.14 : -0.055) * t ** 3;
    pos += pitch * curve;
  }
  if (peak < 0.02 || out.length < 0.18 * rate)
    throw new Error("Unusable voice take");
  const wav = Buffer.alloc(44 + out.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  out.forEach((v, i) =>
    wav.writeInt16LE(Math.round((v * 27000) / peak), 44 + i * 2),
  );
  return wav;
}

const clips = [];
for (const role of CAST) {
  const { voice, pitch, speed } = profiles[role];
  mkdirSync(new URL(role + "/", output), { recursive: true });
  for (const [key, lines] of Object.entries(BANTER)) {
    for (const [index, text] of lines.entries()) {
      const file = role + "/" + key + "-" + index + ".wav";
      const lively = ["miss", "jump", "hurry", "turn", "win"].includes(key);
      const r = await tts.generate(text, {
        voice,
        speed: speed * (lively ? 0.92 : 1),
      });
      const wav = performance(r.audio, r.sampling_rate, pitch, key, index);
      writeFileSync(new URL(file, output), wav);
      const seconds = +((wav.length - 44) / 2 / r.sampling_rate).toFixed(3);
      clips.push({
        file,
        text,
        seconds,
        sha256: createHash("sha256").update(wav).digest("hex"),
      });
    }
    console.log("Generated", role, key);
  }
}
writeFileSync(
  new URL("manifest.json", output),
  JSON.stringify({ model, profiles, clips }, null, 2) + "\n",
);
