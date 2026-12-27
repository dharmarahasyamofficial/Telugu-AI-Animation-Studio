import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

sr = 44100
d = tempfile.mkdtemp()
t = np.arange(int(8 * sr)) / sr


def speech(t0, t1, amp):
    """Speech-like burst: voiced tone with 4 Hz syllable modulation."""
    m = (t >= t0) & (t < t1)
    syll = 0.5 + 0.5 * np.sin(2 * np.pi * 4 * (t - t0) - np.pi / 2)
    tone = np.sin(2 * np.pi * 140 * t) + 0.5 * np.sin(2 * np.pi * 280 * t) + 0.3 * np.sin(2 * np.pi * 560 * t)
    return np.where(m, amp * syll ** 1.5 * tone, 0)


audio = (speech(0.5, 2.5, 0.40) + speech(4.0, 6.0, 0.03)).astype(np.float32)
sf.write(os.path.join(d, "dialogue.wav"), audio, sr)
tl = dict(total=8.0, scenes=[dict(number=1, lines=[
    dict(speaker="A", type="dialogue", text="x", start=0.5, end=2.5),
    dict(speaker="B", type="dialogue", text="y", start=4.0, end=6.0)])])
json.dump(tl, open(os.path.join(d, "timeline.json"), "w"))
subprocess.run([sys.executable, "tts/build_envelope.py", "--dir", d], check=True)
e = json.load(open(os.path.join(d, "envelope.json")))
v = np.array(e["values"])
assert e["hz"] == 50 and len(v) == 401, len(v)
assert v.min() >= 0 and v.max() <= 100
assert v[int(2.8 * 50): int(3.9 * 50)].max() == 0, "mouth must be closed in the pause between lines"
assert v[:int(0.4 * 50)].max() == 0 and v[int(6.2 * 50):].max() == 0, "mouth must be closed outside lines"
loud, quiet = v[int(0.5 * 50): int(2.5 * 50)], v[int(4.0 * 50): int(6.0 * 50)]
assert loud.mean() > 25 and quiet.mean() > 25, "quiet and loud lines must both move the mouth (per-line normalisation)"
assert abs(np.percentile(loud, 90) - np.percentile(quiet, 90)) < 15, (np.percentile(loud, 90), np.percentile(quiet, 90))
assert loud.min() < 35 and loud.max() > 85, "mouth must close between syllables and open fully on loud parts"
print("ENVELOPE TEST PASSED")
