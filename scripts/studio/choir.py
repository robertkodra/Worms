"""Sing the pear's four-note sting with a small, slightly out-of-tune choir."""
from pathlib import Path
import numpy as np
from scipy import signal
from scipy.io import wavfile
from master import pm, call, CACHE, ROOT, RATE as R

# Syllable boundaries in the dry studio performances, and seconds on the score.
TAKES = {
    "bm_daniel": [.206,.421,.677,1.043,1.447],
    "bm_george": [.144,.390,.677,1.037,1.418],
    "bf_lily": [.238,.458,.764,1.128,1.529],
    "bf_emma": [.215,.4,.641,.887,1.279],
}
BEATS = [0,.205,.415,.812,1.353]
PARTS = [
    ("bm_george", [45,42,43,38],.86),
    ("bm_daniel", [52,49,50,45],1),
    ("bm_george", [57,57,55,54],.68),
    ("bf_lily", [61,61,62,62],.86),
    ("bf_emma", [64,66,67,69],.61),
    ("bf_lily", [69,69,71,74],.42),
]
rng = np.random.default_rng(2831)
U = rng.uniform

def singer(voice,notes):
    x = np.fromfile(CACHE/("halle-"+voice+".f32"),np.float32).astype(float)
    start = np.flatnonzero(abs(x)>.012)[0]-450
    marks = np.array(TAKES[voice])
    x = x[max(0,start)+int(R*marks[0]):max(0,start)+int(R*marks[-1])]
    marks -= marks[0]
    # Even out changes in vowel energy before adding harmonies.
    env = np.sqrt(np.maximum(0,signal.fftconvolve(x*x,np.ones(1400)/1400,'same')))
    x /= .045+env
    m = call(pm.Sound(x,R),'To Manipulation',.005,65 if voice.startswith('bm') else 110,430)
    pitch = call(m,'Extract pitch tier')
    call(pitch,'Remove points between',0,2)
    drift = U(-.094,.094)
    vib = U(4.6,6.1)*np.pi*2
    phase = U(0,np.pi*2)
    for t in np.arange(.001,marks[-1],.004):
        note = np.interp(t,[v+d for v in marks[1:-1] for d in (-.019,.023)],
                          [notes[i+k] for i in range(3) for k in (0,1)])
        note += drift+.142*np.sin(t*vib+phase)-.64*np.exp(-t*29)
        call(pitch,'Add point',t,440*2**((note-69)/12))
    call([pitch,m],'Replace pitch tier')
    lengths = call(m, 'Extract duration tier')
    for i,rate in enumerate(np.diff(BEATS)/np.diff(marks)):
        for t in (marks[i]+.012,marks[i+1]-.012):
            call(lengths,'Add point',t,rate*U(.984,1.018))
    call([lengths,m],'Replace duration tier')
    y = call(m,'Get resynthesis (overlap-add)').values[0]
    y *= np.interp(np.arange(len(y))/R,[0,.06,.192,.245,.4,.5,.75,.81,.94,1.20,1.32,1.35],[0,.84,.69,.8,.58,.98,.92,.62,1.13,1.16,.22,0])
    y[-420:] *= np.linspace(1,0,420)
    return y/np.std(y)

def main():
    t = np.arange(round(R*1.49))/R
    out = np.zeros(len(t))
    for voice,notes,volume in PARTS:
        for i in range(5):
            y = singer(voice,notes)
            offset = int(U(.005,.042)*R)
            out[offset:offset+len(y)] += y*volume
    out = signal.sosfilt(signal.butter(2,[97,8100],fs=R,btype='bandpass',output='sos'),out)
    out /= np.std(out)
    # Distant chapel reflections and high, delicate glass notes on the lift.
    ir = rng.normal(size=len(t))*np.exp(-7*t)*(1-np.exp(-65*t))
    ir = signal.sosfilt(signal.butter(2,4500,fs=R,output='sos'),ir)
    ir /= np.linalg.norm(ir)
    out += .45*signal.fftconvolve(out,ir)[:len(t)]
    for onset,f in ((.02,880),(.228,1108.73),(.43,1567.98),(.82,1760),(.87,2349.32)):
        d = np.maximum(0,t-onset)
        out += .20*(np.sin(2*np.pi*f*d)+.38*np.sin(2*np.pi*2.7*f*d))*np.exp(-7*d)
    out = np.tanh(.39*out)*np.interp(t,[0,.025,1.29,1.40,1.465],[0,1,1,.43,0])
    wavfile.write(ROOT/"public/audio/choir.wav", R, np.int16(26500*out/np.max(abs(out))))

if __name__ == "__main__":
    main()
