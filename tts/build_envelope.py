"""Mouth-opening envelope from the real dialogue audio (loudness based, not phoneme exact)."""
import argparse
import json
import os
import sys

import numpy as np
import soundfile as sf

HZ = 50                  # envelope samples per second
WIN = 0.040              # RMS window, seconds
GATE = 0.12              # below this fraction of the line's loud level the mouth stays closed
ATTACK, RELEASE = 0.70, 0.35   # smoothing per 20 ms step (higher = faster)
PAD = 0.06               # include a little room before/after each line


def envelope(audio, sr, lines, total):
    n = int(np.ceil(total * HZ)) + 1
    hop = sr / HZ
    win = max(8, int(WIN * sr))
    rms = np.zeros(n, dtype=np.float64)
    for i in range(n):
        c = int(i * hop)
        seg = audio[max(0, c - win // 2): c + win // 2]
        if len(seg):
            rms[i] = float(np.sqrt(np.mean(seg * seg)))
    out = np.zeros(n, dtype=np.float64)
    stats = []
    for ln in lines:
        a = max(0, int((ln["start"] - PAD) * HZ))
        b = min(n, int(np.ceil((ln["end"] + PAD) * HZ)) + 1)
        if b - a < 3:
            continue
        seg = rms[a:b]
        ref = float(np.percentile(seg, 90))
        if ref < 1e-5:
            stats.append(dict(ln, mean_open=0.0, open_fraction=0.0, note="line is silent"))
            continue
        v = np.clip(seg / ref, 0, 1)
        v[v < GATE] = 0
        v = v ** 0.8
        sm = np.zeros_like(v)
        prev = 0.0
        for k, x in enumerate(v):
            prev += (ATTACK if x > prev else RELEASE) * (x - prev)
            sm[k] = prev
        sm[sm < 0.05] = 0
        out[a:b] = np.maximum(out[a:b], sm)
        inside = sm[int(PAD * HZ): max(int(PAD * HZ) + 1, len(sm) - int(PAD * HZ))]
        stats.append(dict(speaker=ln.get("speaker", ""), type=ln.get("type", ""), start=ln["start"], end=ln["end"],
                          mean_open=round(float(inside.mean()), 3), open_fraction=round(float((inside > 0.1).mean()), 3)))
    return np.round(out * 100).astype(int).tolist(), stats


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    args = ap.parse_args()
    tl = json.load(open(os.path.join(args.dir, "timeline.json"), encoding="utf-8"))
    audio, sr = sf.read(os.path.join(args.dir, "dialogue.wav"), dtype="float32")
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    lines = [l for sc in tl["scenes"] for l in sc["lines"]]
    values, stats = envelope(audio, sr, lines, float(tl["total"]))
    with open(os.path.join(args.dir, "envelope.json"), "w", encoding="utf-8") as f:
        json.dump(dict(hz=HZ, values=values, lines=stats), f, ensure_ascii=False)
    print(f"Envelope: {len(values)} samples at {HZ} Hz for {tl['total']:.1f}s of audio")
    for s in stats:
        print(f"  {s.get('speaker', '?')} [{s.get('type', '')}] {s['start']:.1f}-{s['end']:.1f}s: mouth open on average {s['mean_open']:.2f}, moving {s['open_fraction'] * 100:.0f}% of the time")
    bad = [s for s in stats if s.get("type") != "narration" and s["open_fraction"] < 0.15]
    if bad:
        print("WARNING: these spoken lines produced almost no mouth movement:", [(b.get("speaker"), b["start"]) for b in bad])


if __name__ == "__main__":
    main()
