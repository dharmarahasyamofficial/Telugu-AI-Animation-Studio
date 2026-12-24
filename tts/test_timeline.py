import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf

sr = 44100
d = tempfile.mkdtemp()
project = {"scenes": [{"number": 1}, {"number": 2}, {"number": 3}]}


def ln(scene, i, start, end, typ="dialogue"):
    return dict(scene=scene, index=i, speaker="A", type=typ, emotion="Conversation", text=f"line {scene}-{i}", start=start, end=end)


manifest = dict(sample_rate=sr, total_duration=8.75, lines=[
    ln(1, 1, 0.4, 2.4, "narration"), ln(1, 2, 2.95, 4.95), ln(3, 1, 6.15, 8.15)])
json.dump(manifest, open(os.path.join(d, "voice_manifest.json"), "w"))
sf.write(os.path.join(d, "dialogue_mix.wav"), np.zeros(int(8.75 * sr), dtype=np.float32), sr)
pj = os.path.join(d, "project.json")
json.dump(project, open(pj, "w"))

subprocess.run([sys.executable, "tts/build_timeline.py", "--project", pj, "--voice-dir", d], check=True)
tl = json.load(open(os.path.join(d, "render_in", "timeline.json")))
s1, s2, s3 = tl["scenes"]


def close(a, b):
    return abs(a - b) < 0.02


assert close(s1["start"], 0) and close(s1["end"], 5.55), s1
assert s2["silent"] and close(s2["start"], 5.55) and close(s2["end"], 9.55), s2
assert close(s3["start"], 9.55) and close(s3["end"], 12.75), s3
assert close(s3["lines"][0]["start"], 10.15) and close(s3["lines"][0]["end"], 12.15), s3["lines"]
assert close(tl["total"], 12.75), tl["total"]
assert close(sf.info(os.path.join(d, "render_in", "dialogue.wav")).duration, 12.75)
srt = open(os.path.join(d, "render_in", "subs.srt"), encoding="utf-8").read()
assert srt.count("-->") == 3 and "<i>line 1-1</i>" in srt, srt
print("TIMELINE TEST PASSED")
