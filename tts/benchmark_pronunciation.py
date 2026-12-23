import json
import os
import subprocess
import time

import numpy as np
import soundfile as sf
import torch
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer

from telugu_text import prepare, load_lexicon

MODEL = "ai4bharat/indic-parler-tts"
HF_TOKEN = os.environ.get("HF_TOKEN") or None
BOT_TOKEN = os.environ.get("BOT_TOKEN")
CHAT_ID = os.environ.get("CHAT_ID")
MODE = os.environ.get("MODE", "quick")
OUT = "out_bench"
os.makedirs(OUT, exist_ok=True)

Q = "The recording is of very high quality, very clear audio with no background noise, and the voice sounds close up."
DESC = {
    ("Prakash", "Narration"): "Prakash narrates a story in a calm, warm, storytelling tone at a slow to moderate pace with balanced pitch and gentle expressiveness. " + Q,
    ("Lalitha", "Happy"): "Lalitha speaks in a happy, cheerful tone with a slightly high pitch and a fast pace. Her voice is very expressive and animated, full of energy. " + Q,
    ("Prakash", "Conversation"): "Prakash speaks in a natural, friendly conversational tone at a moderate pace with balanced pitch and slight expressiveness. " + Q,
    ("Prakash", "Sad"): "Prakash speaks in a sad, tired tone, slowly and with a low pitch. His voice is expressive, soft and heavy with sorrow. " + Q,
    ("Prakash", "Anger"): "Prakash speaks in an angry, forceful tone, fast and with a low to moderate pitch. His voice is very expressive and sharp. " + Q,
    ("Lalitha", "Excited"): "Lalitha speaks in an excited, joyful tone, fast and with a high pitch. Her voice is very expressive and animated. " + Q,
}
N, H, C, S, A, E = ("Prakash", "Narration"), ("Lalitha", "Happy"), ("Prakash", "Conversation"), ("Prakash", "Sad"), ("Prakash", "Anger"), ("Lalitha", "Excited")

# (id, category, voice, quick-run?, text)
SENTENCES = [
    (1, "conjuncts", N, True, "సత్యమే ధర్మం, ధర్మమే విజయం."),
    (2, "conjuncts", N, False, "ప్రపంచంలోని ప్రతి ప్రాణికి స్వేచ్ఛగా జీవించే హక్కు ఉంది."),
    (3, "conjuncts", N, False, "అతని ధైర్యసాహసాలు అందరినీ ఆశ్చర్యపరిచాయి."),
    (4, "conjuncts", S, True, "స్వాతంత్ర్య సంగ్రామంలో ఎందరో త్యాగాలు చేశారు."),
    (5, "conjuncts", N, False, "అద్భుతమైన దృశ్యాన్ని చూసి అందరూ ఆనందించారు."),
    (6, "conjuncts", N, False, "విద్యార్థులు పరీక్షల కోసం కష్టపడి చదువుతున్నారు."),
    (7, "conjuncts", N, False, "ఆ మహారాజు తన రాజ్యాన్ని న్యాయంగా పరిపాలించాడు."),
    (8, "conjuncts", N, False, "కృష్ణా నది ఒడ్డున ఒక పురాతన దేవాలయం ఉంది."),
    (9, "vowel length", H, True, "అమ్మ ఆవు పాలు తెచ్చింది."),
    (10, "vowel length", H, False, "ఈ ఊరిలో ఒక ఏరు ఉంది."),
    (11, "vowel length", H, False, "నేను చేను దగ్గర చెట్టు కింద కూర్చున్నాను."),
    (12, "vowel length", N, False, "ఐరావతం ఎంతో ఔన్నత్యంతో నిలబడింది."),
    (13, "doubled consonants", N, True, "అక్క చెల్లెలు ఇద్దరూ పొద్దున్నే లేచి పనులు చేసుకున్నారు."),
    (14, "doubled consonants", H, False, "అమ్మమ్మ ఇంట్లో మామిడి పళ్ళు తిన్నాము."),
    (15, "doubled consonants", C, False, "అన్నయ్య ఉత్తరం రాసి పంపాడు."),
    (16, "names", N, True, "రాముడు, సీత, లక్ష్మణుడు అడవికి బయలుదేరారు."),
    (17, "names", N, False, "హనుమంతుడు సముద్రాన్ని దాటి లంకకు చేరుకున్నాడు."),
    (18, "names", N, False, "అర్జునుడు శ్రీకృష్ణుడి మాటలు శ్రద్ధగా విన్నాడు."),
    (19, "names", A, False, "భీముడు, అర్జునుడు, కర్ణుడు కురుక్షేత్రంలో పోరాడారు."),
    (20, "names", N, False, "శివుడు పార్వతితో కలిసి కైలాసంలో ఉన్నాడు."),
    (21, "punctuation", C, True, "అయ్యో! ఏమైంది? ఎందుకు ఏడుస్తున్నావు?"),
    (22, "punctuation", C, False, "నేను వస్తాను, కానీ నువ్వు ముందు భోజనం చెయ్యి."),
    (23, "multi-sentence", N, True, "ఒక రోజు, అడవిలో, ఒక చిన్న కాకి ఉండేది. అది చాలా తెలివైనది. ప్రతిరోజూ ఆహారం కోసం వెతికేది."),
    (24, "long sentence", N, True, "ఒకప్పుడు దట్టమైన అడవిలో ఒక తెలివైన కాకి నివసించేది, అది ప్రతిరోజూ ఉదయాన్నే లేచి ఆహారం కోసం వెతికేది, ఒక రోజు దాహంతో ఉన్న నక్క దానిని చూసి సహాయం కోరింది."),
    (25, "loan words", C, False, "బస్సు స్టేషన్ దగ్గర డాక్టర్ గారిని కలిశాను."),
    (26, "messy input", E, True, "ఏమిటి ?? నిజంగానా...  నమ్మలేకపోతున్నాను !!"),
]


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


def send_pair(p_orig, p_impr, caption):
    if not (BOT_TOKEN and CHAT_ID):
        return
    media = [
        {"type": "audio", "media": "attach://orig", "title": "Original", "performer": "Indic Parler-TTS", "caption": caption[:1000]},
        {"type": "audio", "media": "attach://impr", "title": "Improved", "performer": "Indic Parler-TTS"},
    ]
    r = subprocess.run(["curl", "-s", f"https://api.telegram.org/bot{BOT_TOKEN}/sendMediaGroup",
                        "--form-string", f"chat_id={CHAT_ID}",
                        "--form-string", "media=" + json.dumps(media, ensure_ascii=False),
                        "-F", f"orig=@{p_orig}", "-F", f"impr=@{p_impr}"],
                       capture_output=True, text=True)
    if '"ok":true' not in r.stdout.replace(" ", ""):
        send_audio(p_orig, "Original", caption)
        send_audio(p_impr, "Improved", "")


def trim(a, sr, thr=0.01, keep=0.04):
    idx = np.where(np.abs(a) > thr)[0]
    if len(idx) == 0:
        return a
    return a[max(0, idx[0] - int(keep * sr)): min(len(a), idx[-1] + int(keep * sr))]


torch.set_num_threads(os.cpu_count() or 2)
device = "cpu"
t0 = time.time()
model = ParlerTTSForConditionalGeneration.from_pretrained(MODEL, token=HF_TOKEN).to(device)
tok = AutoTokenizer.from_pretrained(MODEL, token=HF_TOKEN)
dtok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
sr = model.config.sampling_rate
lex = load_lexicon(os.path.join(os.path.dirname(os.path.abspath(__file__)), "names_te.json"))
print(f"Model loaded in {time.time() - t0:.0f}s; name lexicon entries: {len(lex)}")


def synth(text, desc, seed=42):
    torch.manual_seed(seed)
    d = dtok(desc, return_tensors="pt")
    p = tok(text, return_tensors="pt")
    with torch.inference_mode():
        gen = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask,
                             prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
    return gen.cpu().numpy().squeeze().astype(np.float32)


def to_mp3(wav, mp3):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav, "-b:a", "160k", mp3], check=True)


todo = [s for s in SENTENCES if MODE == "all" or s[3]]
send_text(f"Pronunciation benchmark started: {len(todo)} sentences, original vs improved. Each pair arrives as two audio files (first = Original, second = Improved).")

results = []
for sid, cat, voice, _, text in todo:
    try:
        desc = DESC[voice]
        prep = prepare(text, lex)

        t = time.time()
        a_orig = synth(text, desc)
        g_orig = time.time() - t

        t = time.time()
        parts = []
        for i, (seg, pause) in enumerate(prep["segments"]):
            parts.append(trim(synth(seg, desc), sr))
            if i < len(prep["segments"]) - 1:
                parts.append(np.zeros(int(pause * sr), dtype=np.float32))
        a_impr = np.concatenate(parts)
        g_impr = time.time() - t

        base = f"{OUT}/{sid:02d}"
        sf.write(base + "_original.wav", a_orig, sr)
        sf.write(base + "_improved.wav", a_impr, sr)
        to_mp3(base + "_original.wav", base + "_original.mp3")
        to_mp3(base + "_improved.wav", base + "_improved.mp3")

        d_orig, d_impr = len(a_orig) / sr, len(a_impr) / sr
        segs = prep["segments"]
        caption = (f"#{sid} {cat} | {voice[0]} / {voice[1]}\n{text}\n\n"
                   f"Original: audio {d_orig:.1f}s, generated in {g_orig:.0f}s\n"
                   f"Improved: audio {d_impr:.1f}s, generated in {g_impr:.0f}s, {len(segs)} segment(s)\n"
                   f"Text changes: {'; '.join(prep['notes']) or 'none'}")
        if len(segs) > 1:
            caption += "\nSegments: " + " | ".join(s for s, _ in segs)
        send_pair(base + "_original.mp3", base + "_improved.mp3", caption)
        results.append(dict(id=sid, category=cat, voice=voice, text=text, clean=prep["clean"],
                            segments=len(segs), notes=prep["notes"], gen_orig=g_orig, gen_impr=g_impr,
                            dur_orig=d_orig, dur_impr=d_impr))
        print(f"#{sid} done: orig {g_orig:.0f}s/{d_orig:.1f}s, improved {g_impr:.0f}s/{d_impr:.1f}s")
        time.sleep(3)
    except Exception as e:
        msg = f"#{sid} FAILED: {str(e)[:200]}"
        print(msg)
        send_text(msg)

with open(f"{OUT}/results.json", "w", encoding="utf-8") as f:
    json.dump(results, f, ensure_ascii=False, indent=2)

if results:
    n = len(results)
    changed = sum(1 for r in results if r["notes"] or r["segments"] > 1)
    rtf_o = sum(r["gen_orig"] for r in results) / sum(r["dur_orig"] for r in results)
    rtf_i = sum(r["gen_impr"] for r in results) / sum(r["dur_impr"] for r in results)
    send_text(f"Benchmark finished: {n} sentences.\n"
              f"Sentences where the text prep changed something: {changed} of {n}.\n"
              f"Total audio: original {sum(r['dur_orig'] for r in results):.0f}s, improved {sum(r['dur_impr'] for r in results):.0f}s.\n"
              f"Compute per second of audio: original {rtf_o:.1f}s, improved {rtf_i:.1f}s.\n"
              f"Listen to each pair and reply with the sentence numbers where Improved is better, worse, or the same.")
