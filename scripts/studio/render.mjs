// Optional local voice studio. No model or runtime dependency ships to players.
import { KokoroTTS } from "kokoro-js";
import ort from "onnxruntime-node";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BANTER, CAST } from "../../src/banter.ts";

// Stress, punctuation and vowel lengths are performance directions. These
// short interjections benefit from explicit pronunciations, particularly "Ow".
const score = {
  turn: ["maɪ ɡˈəʊ!", "ɹˈaɪt ðɛn!", "ˈaʊt ðə wˈeɪ!", "hˈuː, mˈiː?!"],
  hit: [
    "nˈeɪld ɪt!",
    "pˈəʊst fə jˈuː!",
    "hˈɑː! nəʊ θˈʌmz!",
    "dɪd juː sˈiː ðˈat?!",
  ],
  miss: ["wˌɒt wɒz ðˈat?!", "mˈɪst ə bˈɪt!", "aɪm ˌəʊvə hˈɪə!", "nˈaɪs skˈaɪ!"],
  friendly: ["sˈeɪm tˈiːm!", "maɪ bˈɛst hˈat!", "ɹˈɒŋ wˈɜːm!", "ˈuːpsi!"],
  skip: [
    "lˈʌntʃ bɹˈeɪk!",
    "dʒʌst ɹˈɛstɪŋ.",
    "jˈuː fˈɜːst!",
    "aɪm ə pətˈeɪtəʊ.",
  ],
  utility: ["tədˈɑː!", "kˈatʃ miː nˈaʊ!", "mˈaɪnd ðə ɡˈap!", "mˈadʒɪk!"],
  heal: ["mˈʌtʃ bˈɛtə!", "ˈɔːl fˈɪkst!", "ɡˈʊd az njˈuː!", "stɹˈɔːbəɹi!"],
  hurt: ["ˈaʊ!", "ˈʊf!", "maɪ ˈɪə!", "ˈɔɪ!"],
  splash: ["tˈɛn aʊt əv tˈɛn!", "bˈɛli flˈɒp!", "tˈaʊəl!", "nˈaɪs dˈaɪv!"],
  jump: ["wˈiː!", "nˈəʊ fˈiːt!", "hˈʌp!", "wˌuː hˈuː!"],
  hurry: ["tˈɪk, tˈɒk!", "kwˈɪk, kwˈɪk!", "ˈɛni dˈeɪ nˈaʊ!", "aɪm θˈɪŋkɪŋ!"],
  panic: ["ˌəʊ kɹˈʌmz!", "ˈiːk!", "nˈɒt hˈɪə!", "ˈʌ ʔˈəʊ!"],
  win: ["wiː wˈʌn?!", "snˈak tˈaɪm!", "vˈɪktəɹi dʒˈɪɡ!", "aɪ dˈɪd ɪt!"],
};
const cache = new URL("../../.cache/voice-studio/", import.meta.url);
mkdirSync(cache, { recursive: true });
const model = "onnx-community/Kokoro-82M-v1.0-ONNX";
const profiles = {
  scout: { voice: "bm_daniel", formant: 2.03, pitch: 423, speed: 0.744 },
  pip: { voice: "bf_lily", formant: 1.74, pitch: 473, speed: 0.81 },
  prof: { voice: "bm_fable", formant: 2.14, pitch: 384, speed: 0.735 },
};
function python(script, ...args) {
  const result = spawnSync(
    process.env.PYTHON || "python3",
    [fileURLToPath(new URL(script, import.meta.url)), ...args],
    { stdio: "inherit" },
  );
  if (result.status !== 0)
    throw result.error || new Error("Voice mastering failed");
}
const tts = await KokoroTTS.from_pretrained(model, {
  dtype: "q8",
  device: "cpu",
});
const onnx = new URL(
  "../.cache/" + model + "/onnx/model_quantized.onnx",
  import.meta.resolve("@huggingface/transformers"),
);
const timed = fileURLToPath(new URL("timed.onnx", cache));
python("timing.py", fileURLToPath(onnx), timed);
const session = await ort.InferenceSession.create(timed, {
  intraOpNumThreads: 4,
});
const tokens = (line) => tts.tokenizer(line).input_ids.data;
// Embed each line in a call and response, then cut on phoneme boundaries.
// This keeps synthetic breaths and trailing syllables out of short exclamations.
const before = "mˈiː!… ",
  after = " … mˈiː.";
async function record(voice, speed, line) {
  const ids = tokens(before + line + after);
  const a = tokens(before).length - 2,
    b = ids.length - tokens(after).length;
  const bank = readFileSync(
    new URL("../voices/" + voice + ".bin", import.meta.resolve("kokoro-js")),
  );
  const style = new Float32Array(
    bank.buffer,
    bank.byteOffset + (ids.length - 2) * 1024,
    256,
  );
  const out = await session.run({
    input_ids: new ort.Tensor("int64", ids, [1, ids.length]),
    style: new ort.Tensor("float32", style, [1, 256]),
    speed: new ort.Tensor("float32", Float32Array.of(speed), [1]),
  });
  const ends = Array.from(out["/encoder/CumSum_output_0"].data, Number);
  const hop = out.waveform.data.length / ends.at(-1);
  if (hop !== 600 || ends.length !== ids.length)
    throw Error("Unexpected model alignment");
  return out.waveform.data.slice(hop * (ends[a] - 1), hop * ends[b]);
}
const takes = [];
for (const role of CAST) {
  const { voice, speed } = profiles[role];
  for (const [key, lines] of Object.entries(BANTER)) {
    for (const [index, text] of lines.entries()) {
      const phrase = score[key][index];
      const rate = speed * (phrase.length < 7 ? 0.9 : 1);
      const raw =
        createHash("sha256")
          .update(JSON.stringify([model, voice, rate, before, phrase, after]))
          .digest("hex") + ".f32";
      const file = new URL(raw, cache);
      if (!existsSync(file))
        writeFileSync(
          file,
          Buffer.from((await record(voice, rate, phrase)).buffer),
        );
      takes.push({ role, key, index, text, raw });
    }
    writeFileSync(
      new URL("takes.json", cache),
      JSON.stringify({ model, profiles, takes }),
    );
    console.log("Performed", role, key);
  }
}
python("master.py");
for (const voice of ["bf_emma", "bf_lily", "bm_daniel", "bm_george"]) {
  const audio = (await tts.generate("Hallelujah!", { voice, speed: 0.69 }))
    .audio;
  writeFileSync(
    new URL("halle-" + voice + ".f32", cache),
    Buffer.from(audio.buffer, audio.byteOffset, audio.byteLength),
  );
}
python("choir.py");
