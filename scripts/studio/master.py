"""Pitch-direct short character performances. All times are in seconds."""
import hashlib
import json
from pathlib import Path
import numpy as np
import parselmouth as pm
from parselmouth.praat import call
from scipy import signal
from scipy.io import wavfile
from scipy.interpolate import PchipInterpolator

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".cache/voice-studio"
BANK = ROOT / "public/audio/voices"
RATE = 24000


def render(x, role, profile, key, index, line):
    # Remove dead air before shaping the pitch. Keep the unvoiced consonants.
    edges = np.flatnonzero(abs(x) > .009)
    x = x[max(0, edges[0] - 720):edges[-1] + 1080]
    duration = len(x) / RATE
    snd = pm.Sound(np.pad(x, 600), RATE)
    floor = 105 if role == "pip" else 69
    manipulation = call(snd, "To Manipulation", .005, floor, 475)
    tier = call(manipulation, "Extract pitch tier")
    call(tier, "Remove points between", 0, snd.duration)
    # Retain the actor's stresses and breaths. Change the vocal tract length
    # independently of the melody so the cast still sounds small on lower notes.
    p = snd.to_pitch(.005, floor, 475)
    f = p.selected_array["frequency"]
    voiced = f > floor
    t = np.arange(.001, snd.duration, .004)
    u = np.clip((t - .025) / duration, 0, 1)
    if sum(voiced) > 2:
        original = np.log2(f[voiced] / np.median(f[voiced]))
        accent = np.interp(t, p.xs()[voiced], original.clip(-.46, .5))
    else:
        accent = 0
    shapes = [
        [0, 3, 0, -2, 2, 0, -3],
        [-2, 1, 4, -2, 0, 4, 2],
        [2, 4, 1, -3, 1, -1, -3],
        [-3, 1, -2, -3, 3, 4, 1],
    ]
    curve = shapes[index]
    level = 1.
    duration_scale = 1.
    if key in ("jump", "hurt", "panic"):
        curve = [[-3, 2, 5, 6, 3, 1, -2], [4, 4, 2, 1, -2, -5, -4],
                 [0, 4, 3, -2, 3, 5, 6], [-2, 2, -1, -3, 0, 6, 4]][index]
        level = 1.15
        duration_scale = .91
    elif "?" in line:
        curve = [-3, 3, 0, -4, 3, 5, 1]
    elif key == "skip":
        level = .87
        duration_scale = 1.06
    elif key == "win":
        level = 1.09
    bend = PchipInterpolator(np.linspace(0,1,len(curve)),curve)(u)
    target = profile["pitch"] * level * 2 ** (.52*accent + bend/12)
    formant = profile["formant"]
    if key == "miss" and index == 0:
        duration_scale *= 1.24
        # Accent WHAT, clip 'was' and lean into the last vowel.
        target = PchipInterpolator([0,.09,.16,.29,.43,.5,.61,.67,.77,.94,1],
            [335,445,521,350,278,310,525,573,455,474,380])(u) * profile["pitch"]/416
    for time, hz in zip(t, target):
        call(tier, "Add point", float(time), float(np.clip(hz,224,685)/formant))
    call([tier,manipulation],"Replace pitch tier")
    stretch = call(manipulation, "Extract duration tier")
    duration_scale *= np.clip(formant*1.03/2.0, .90, 1.15)
    for position, factor in [(0,1.02),(.26,1),(.42,.86),(.57,1.03),(.69,1.19),(.84,1.06),(1,.89)]:
        call(stretch, "Add point", .025+position*duration, factor*duration_scale)
    call([stretch, manipulation], "Replace duration tier")
    audio = call(manipulation, "Get resynthesis (overlap-add)").values[0]
    y = signal.resample_poly(audio,100,int(round(formant*100)))
    # Gentle compression, bright midrange and a small speaker roll-off.
    def band(lo,hi):
        return signal.sosfilt(signal.butter(2,[lo,hi],fs=RATE,btype='bandpass',output='sos'),y)
    y = band(205,8340)+.24*band(1020,3120)
    y = np.tanh(.98*y/max(.015,np.percentile(abs(y),99.7)))
    y[:96] *= np.linspace(0,1,96)
    y[-256:] *= np.linspace(1,0,256)
    if not np.all(np.isfinite(y)) or np.max(abs(y)) < .1 or len(y)<.13*RATE:
        raise ValueError(f"Unusable take: {role}/{line}")
    return np.int16(np.round(y*26500/np.max(abs(y))))


def main():
    job = json.loads((CACHE/"takes.json").read_text())
    takes = job.pop("takes")
    clips = []
    for take in takes:
        role, key, i = take["role"], take["key"], take["index"]
        x = np.fromfile(CACHE/take["raw"],np.float32).astype(float)
        samples = render(x,role,job["profiles"][role],key,i,take["text"])
        out = BANK/role/f"{key}-{i}.wav"
        out.parent.mkdir(parents=True,exist_ok=True)
        wavfile.write(out,RATE,samples)
        clips.append(dict(file=str(out.relative_to(BANK)), text=take["text"],
                          seconds=round(len(samples)/RATE,3),
                          sha256=hashlib.sha256(out.read_bytes()).hexdigest()))
    (BANK/"manifest.json").write_text(json.dumps({**job,"clips":clips},indent=2)+"\n")
    print("Mastered",len(clips),"voices")


if __name__ == "__main__":
    main()
