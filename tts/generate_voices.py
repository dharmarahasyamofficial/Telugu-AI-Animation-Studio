import argparse
import hashlib
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voices import plan_voices, build_lines, describe, default_voice
from telugu_text import prepare, load_lexicon

MODEL = "ai4bharat/indic-parler-tts"
HF_TOKEN = os.environ.get("HF_TOKEN") or None
BOT_TOKEN = os.environ.get("BOT_TOKEN")
CHAT_ID = os.environ.get("CHAT_ID")
SEND_LINES = os.environ.get("SEND_LINES", "yes") == "yes"
LEAD, TAIL = 0.40, 0.60
GAP_LINE, GAP_AFTER_NARRATION, GAP_SCENE = 0.55, 0.70, 1.20


def send_text(text):
    if BOT_TOKEN and CHAT_ID:
        subprocess.run(["curl", "-s", f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage",
                        "--form-string", f"chat_id={CHAT_ID}", "--form-string", f"text={text[:3500]}"],
                       stdout=subprocess.DEVNULL)


def send_audio(path, title, caption):
    if BOT_TOKEN and CHAT_ID:
        subprocess.run(["curl", "-s", f"https://api.telegram.org/bot{BOT_TOKEN}/sendAudio",
                        "--form-string", f"chat_id={CHAT_ID}", "--form-string", f"title={title}",
                        "--form-string", f"caption={caption[:1000]}", "-F", f"audio=@{path}"],
                       stdout=subprocess.DEVNULL)


def plan_text(plan, lines):
    counts = {}
    for ln in lines:
        counts[ln["speaker"]] = counts.get(ln["speaker"], 0) + 1
    rows = []
    for name, v in plan.items():
        tag = "standard" if v["modifier_index"] == 0 else "variant " + str(v["modifier_index"])
        role = " [narrator]" if v["narrator"] else ""
        guess = " (gender not given, assumed male)" if v["gender_guessed"] else ""
        rows.append(f"• {name} -> {v['speaker']} ({tag}){role}: {counts.get(name, 0)} line(s){guess}")
    return "\n".join(rows)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    ap.add_argument("--out", default="out_voice")
    ap.add_argument("--plan-only", action="store_true")
    args = ap.parse_args()

    with open(args.project, encoding="utf-8") as f:
        project = json.load(f)
    plan = plan_voices(project)
    lines = build_lines(project)
    if not lines:
        print("No dialogue or narration lines found.")
        sys.exit(1)

    print("VOICE PLAN\n" + plan_text(plan, lines))
    for ln in lines:
        v = plan.get(ln["speaker"]) or default_voice()
        print(f"S{ln['scene']} L{ln['index']} {ln['speaker']} [{ln['emotion']}] ({v['speaker']}) {ln['text'][:60]}")
    if args.plan_only:
        v0 = plan.get(lines[0]["speaker"]) or default_voice()
        print("\nExample description:\n" + describe(v0, lines[0]["emotion"]))
        return

    import numpy as np
    import soundfile as sf
    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer

    os.makedirs(args.out + "/lines", exist_ok=True)
    os.makedirs("voice_cache", exist_ok=True)
    torch.set_num_threads(os.cpu_count() or 2)
    t0 = time.time()
    model = ParlerTTSForConditionalGeneration.from_pretrained(MODEL, token=HF_TOKEN).to("cpu")
    tok = AutoTokenizer.from_pretrained(MODEL, token=HF_TOKEN)
    dtok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    sr = model.config.sampling_rate
    lex = load_lexicon(os.path.join(os.path.dirname(os.path.abspath(__file__)), "names_te.json"))
    print(f"Model loaded in {time.time() - t0:.0f}s, name lexicon entries: {len(lex)}")
    send_text(f"Voice generation started: {len(lines)} lines.\n\n" + plan_text(plan, lines))

    def trim(a, thr=0.01, keep=0.04):
        idx = np.where(np.abs(a) > thr)[0]
        if len(idx) == 0:
            return a
        return a[max(0, idx[0] - int(keep * sr)): min(len(a), idx[-1] + int(keep * sr))]

    def synth_cached(text, desc, seed):
        key = hashlib.sha1(f"{MODEL}|{desc}|{text}|{seed}".encode("utf-8")).hexdigest()
        path = f"voice_cache/{key}.npy"
        if os.path.exists(path):
            return np.load(path), 0.0
        t = time.time()
        torch.manual_seed(seed)
        d = dtok(desc, return_tensors="pt")
        p = tok(text, return_tensors="pt")
        with torch.inference_mode():
            gen = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask,
                                 prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
        a = gen.cpu().numpy().squeeze().astype(np.float32)
        np.save(path, a)
        return a, time.time() - t

    results, failures, compute = [], [], 0.0
    for n, ln in enumerate(lines, 1):
        try:
            v = plan.get(ln["speaker"]) or default_voice()
            desc = describe(v, ln["emotion"])
            prep = prepare(ln["text"], lex)
            parts, seg_info, off, line_compute = [], [], 0, 0.0
            segs = prep["segments"]
            for i, (seg, pause) in enumerate(segs):
                a, took = synth_cached(seg, desc, v["seed"])
                line_compute += took
                a = trim(a)
                pa = 0.0 if i == len(segs) - 1 else pause
                parts.append(a)
                if pa:
                    parts.append(np.zeros(int(pa * sr), dtype=np.float32))
                seg_info.append(dict(text=seg, offset=round(off / sr, 3), duration=round(len(a) / sr, 3), pause_after=pa))
                off += len(a) + int(pa * sr)
            audio = np.concatenate(parts)
            compute += line_compute
            base = f"{args.out}/lines/s{ln['scene']:02d}_l{ln['index']:02d}"
            sf.write(base + ".wav", audio, sr)
            dur = len(audio) / sr
            results.append(dict(ln, voice=v["speaker"], modifier_index=v["modifier_index"], file=base + ".wav",
                                audio=audio, duration=round(dur, 3), segments=seg_info, compute=round(line_compute, 1)))
            print(f"[{n}/{len(lines)}] S{ln['scene']} L{ln['index']} {ln['speaker']} {ln['emotion']}: {dur:.1f}s audio, {line_compute:.0f}s compute")
            if SEND_LINES:
                subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", base + ".wav", "-b:a", "160k", base + ".mp3"], check=True)
                send_audio(base + ".mp3", f"S{ln['scene']} L{ln['index']} {ln['speaker']}",
                           f"Scene {ln['scene']}, line {ln['index']}\n{ln['speaker']} ({v['speaker']}) / {ln['emotion']}\n{ln['text']}\n"
                           f"audio {dur:.1f}s, compute {line_compute:.0f}s, {len(segs)} segment(s)")
                time.sleep(3)
        except Exception as e:
            msg = f"S{ln['scene']} L{ln['index']} FAILED: {str(e)[:200]}"
            print(msg)
            failures.append(msg)
            send_text(msg)

    cursor, timeline = LEAD, []
    for i, r in enumerate(results):
        r["start"] = round(cursor, 3)
        r["end"] = round(cursor + r["duration"], 3)
        timeline.append(r)
        if i + 1 < len(results):
            nxt = results[i + 1]
            gap = GAP_SCENE if nxt["scene"] != r["scene"] else (GAP_AFTER_NARRATION if r["type"] == "narration" else GAP_LINE)
        else:
            gap = 0
        cursor = r["end"] + gap
    total = (timeline[-1]["end"] + TAIL) if timeline else 0
    if timeline:
        mix = np.zeros(int(total * sr) + sr, dtype=np.float32)
        for r in timeline:
            s0 = int(r["start"] * sr)
            mix[s0: s0 + len(r["audio"])] += r["audio"]
        peak = float(np.max(np.abs(mix)))
        if peak > 0.98:
            mix *= 0.98 / peak
        mix = mix[: int(total * sr)]
        sf.write(args.out + "/dialogue_mix.wav", mix, sr)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", args.out + "/dialogue_mix.wav", "-b:a", "160k", args.out + "/dialogue_mix.mp3"], check=True)

    manifest = dict(
        model=MODEL, sample_rate=sr, total_duration=round(total, 3),
        characters=list(plan.values()),
        lines=[{k: v for k, v in r.items() if k != "audio"} for r in timeline],
        failures=failures)
    with open(args.out + "/voice_manifest.json", "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    if timeline:
        send_audio(args.out + "/dialogue_mix.mp3", "Combined dialogue track",
                   f"Combined track: {len(timeline)} lines, {total:.1f}s. Gaps: {GAP_LINE}s between lines, "
                   f"{GAP_AFTER_NARRATION}s after narration, {GAP_SCENE}s between scenes.")
    send_text(f"Voice generation finished.\nLines: {len(timeline)} of {len(lines)}\nTotal audio: {total:.1f}s\n"
              f"Compute: {compute:.0f}s ({compute / max(total, 1):.1f}s per audio second)\nFailures: {len(failures)}\n\n"
              + plan_text(plan, lines))
    if failures:
        sys.exit(1)


main()
