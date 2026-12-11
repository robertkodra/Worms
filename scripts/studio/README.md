# Local voice studio

The web build uses the finished WAV files. Run this optional studio only to author new dialogue. It uses Node 22, a Python 3.9–3.12 environment and the game dependencies from the repository root. These commands start from that root.

```sh
npm install --prefix scripts/studio
python3 -m venv .cache/studio-env
.cache/studio-env/bin/python -m pip install -r scripts/studio/requirements.txt
PYTHON=.cache/studio-env/bin/python node --import tsx scripts/studio/render.mjs
npm run check
```

The first run downloads Kokoro-82M v1.0 from the ONNX Community on Hugging Face. Generation runs on the CPU. The model, the time-aligned working copy, and the raw takes stay outside the web build. The studio overwrites the finished clips, choir and voice manifest. Review the diff and listen to your lines before publishing.

Edit the captions in `src/banter.ts` and the matching phonetic score in `render.mjs` together. The studio surrounds each short line with guide syllables, reads the model's cumulative token durations, and cuts out only the intended speech. The phoneme boundaries keep clipped breaths and extra sounds out of the mix. `master.py` shapes the melody, timing, formant shift and gain. `choir.py` combines 30 takes in six parts, including independently timed vibrato, a four-chord progression, glass accents and synthetic room reflections.

Every exported file is 24 kHz mono PCM. The game uses a small playback-rate offset per worm. No microphone, external playback service or original game recordings are involved.
