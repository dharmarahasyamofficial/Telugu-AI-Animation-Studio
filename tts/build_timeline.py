import argparse
import json
import os
import sys

import numpy as np
import soundfile as sf

SILENT_SCENE = 4.0
SUB_HOLD = 0.25


def srt_time(t):
    ms = int(round(max(0.0, t) * 1000))
    h, ms = divmod(ms, 3600000)
    m, ms = divmod(ms, 60000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    ap.add_argument("--voice-dir", default="out_voice")
    ap.add_argument("--out", default=None)
    args = ap.parse_args()
    out = args.out or os.path.join(args.voice_dir, "render_in")
    os.makedirs(out, exist_ok=True)

    with open(args.project, encoding="utf-8") as f:
        project = json.load(f)
    with open(os.path.join(args.voice_dir, "voice_manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    sr = int(manifest["sample_rate"])
    mix, file_sr = sf.read(os.path.join(args.voice_dir, "dialogue_mix.wav"), dtype="float32")
    if int(file_sr) != sr:
        sys.exit(f"Sample rate mismatch: manifest {sr}, file {file_sr}")
    if mix.ndim > 1:
        mix = mix.mean(axis=1)
    available = len(mix) / sr

    by_scene = {}
    for ln in manifest["lines"]:
        by_scene.setdefault(int(ln["scene"]), []).append(ln)
    for k in by_scene:
        by_scene[k].sort(key=lambda x: x["start"])

    voiced = [s["number"] for s in project["scenes"] if by_scene.get(s["number"])]
    windows, prev_we = {}, 0.0
    for i, num in enumerate(voiced):
        ls = by_scene[num]
        if i + 1 < len(voiced):
            we = (ls[-1]["end"] + by_scene[voiced[i + 1]][0]["start"]) / 2
        else:
            we = min(float(manifest["total_duration"]), available)
        windows[num] = (prev_we, we)
        prev_we = we

    chunks, scenes_out, cursor = [], [], 0
    for s in project["scenes"]:
        num = s["number"]
        t_out = cursor / sr
        if num in windows:
            ws, we = windows[num]
            a = mix[int(round(ws * sr)): int(round(we * sr))]
            lines = [dict(speaker=l["speaker"], type=l["type"], text=l["text"],
                          start=round(t_out + l["start"] - ws, 3), end=round(t_out + l["end"] - ws, 3))
                     for l in by_scene[num]]
        else:
            a = np.zeros(int(SILENT_SCENE * sr), dtype=np.float32)
            lines = []
        chunks.append(a)
        cursor += len(a)
        scenes_out.append(dict(number=num, start=round(t_out, 3), end=round(cursor / sr, 3), lines=lines,
                               silent=num not in windows))

    audio = np.concatenate(chunks)
    total = len(audio) / sr
    sf.write(os.path.join(out, "dialogue.wav"), audio, sr)
    with open(os.path.join(out, "timeline.json"), "w", encoding="utf-8") as f:
        json.dump(dict(total=round(total, 3), scenes=scenes_out), f, ensure_ascii=False, indent=2)

    flat = [l for sc in scenes_out for l in sc["lines"]]
    blocks = []
    for i, l in enumerate(flat):
        end = l["end"] + SUB_HOLD
        if i + 1 < len(flat):
            end = min(end, flat[i + 1]["start"] - 0.05)
        end = max(min(end, total), l["end"])
        text = l["text"].replace("\n", " ")
        if l["type"] == "narration":
            text = f"<i>{text}</i>"
        blocks.append(f"{i + 1}\n{srt_time(l['start'])} --> {srt_time(end)}\n{text}\n")
    with open(os.path.join(out, "subs.srt"), "w", encoding="utf-8") as f:
        f.write("\n".join(blocks))

    print(f"Timeline: {len(scenes_out)} scenes, {len(flat)} subtitle lines, total {total:.2f}s")
    for sc in scenes_out:
        print(f"  scene {sc['number']}: {sc['start']:.2f}-{sc['end']:.2f}s {'(silent)' if sc['silent'] else ''}")


main()
