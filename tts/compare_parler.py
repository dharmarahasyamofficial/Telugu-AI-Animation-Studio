import os
import time
import subprocess

import torch
import soundfile as sf
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer

MODEL = "ai4bharat/indic-parler-tts"
HF_TOKEN = os.environ.get("HF_TOKEN") or None
BOT_TOKEN = os.environ.get("BOT_TOKEN")
CHAT_ID = os.environ.get("CHAT_ID")
MODE = os.environ.get("MODE", "quick")
OUT = "out_tts"
os.makedirs(OUT, exist_ok=True)

Q = "The recording is of very high quality, very clear audio with no background noise, and the voice sounds close up."

SAMPLES = [
    dict(id="01_narrator_prakash_narration", speaker="Prakash", emotion="Narration",
         text="ఒక రోజు అడవిలో ఒక కాకి ఉంది.",
         desc="Prakash narrates a story in a calm, warm, storytelling tone at a slow to moderate pace with balanced pitch and gentle expressiveness. " + Q),
    dict(id="02_crow_lalitha_happy", speaker="Lalitha", emotion="Happy",
         text="నేను ఇక్కడ కూర్చున్నాను.",
         desc="Lalitha speaks in a happy, cheerful tone with a slightly high pitch and a fast pace. Her voice is very expressive and animated, full of energy. " + Q),
    dict(id="03_fox_prakash_conversation", speaker="Prakash", emotion="Conversation",
         text="నువ్వు చాలా అందంగా ఉన్నావు.",
         desc="Prakash speaks in a natural, friendly conversational tone at a moderate pace with balanced pitch and slight expressiveness. " + Q),
    dict(id="04_prakash_sad", speaker="Prakash", emotion="Sad",
         text="నాకు చాలా దాహంగా ఉంది.",
         desc="Prakash speaks in a sad, tired tone, slowly and with a low pitch. His voice is expressive, soft and heavy with sorrow. " + Q),
    dict(id="05_prakash_angry", speaker="Prakash", emotion="Anger",
         text="ఇక్కడి నుంచి వెళ్ళిపో!",
         desc="Prakash speaks in an angry, forceful tone, fast and with a low to moderate pitch. His voice is very expressive and sharp. " + Q),
    dict(id="06_lalitha_scared", speaker="Lalitha", emotion="Fear",
         text="అయ్యో, నాకు చాలా భయంగా ఉంది!",
         desc="Lalitha speaks in a scared, trembling tone at a fast pace with a high pitch. Her voice is very expressive and anxious. " + Q),
    dict(id="07_lalitha_excited", speaker="Lalitha", emotion="Excited",
         text="చూడు, నీళ్ళు దొరికాయి!",
         desc="Lalitha speaks in an excited, joyful tone, fast and with a high pitch. Her voice is very expressive and animated. " + Q),
    dict(id="08_lalitha_surprised", speaker="Lalitha", emotion="Surprise",
         text="అరే, ఇది నిజమా?",
         desc="Lalitha speaks in a surprised, astonished tone with a rising high pitch at a moderate pace. Her voice is very expressive. " + Q),
]
if MODE != "all":
    SAMPLES = SAMPLES[:3]


def send_text(text):
    if not BOT_TOKEN or not CHAT_ID:
        return
    subprocess.run(["curl", "-s", f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage",
                    "--form-string", f"chat_id={CHAT_ID}", "--form-string", f"text={text[:3500]}"],
                   stdout=subprocess.DEVNULL)


def send_audio(path, title, caption):
    if not BOT_TOKEN or not CHAT_ID:
        return
    subprocess.run(["curl", "-s", f"https://api.telegram.org/bot{BOT_TOKEN}/sendAudio",
                    "--form-string", f"chat_id={CHAT_ID}", "--form-string", f"title={title}",
                    "--form-string", f"caption={caption[:900]}", "-F", f"audio=@{path}"],
                   stdout=subprocess.DEVNULL)


print("torch", torch.__version__, "| threads", torch.get_num_threads())
t0 = time.time()
device = "cpu"
model = ParlerTTSForConditionalGeneration.from_pretrained(MODEL, token=HF_TOKEN).to(device)
tok = AutoTokenizer.from_pretrained(MODEL, token=HF_TOKEN)
dtok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
print(f"Model loaded in {time.time() - t0:.0f}s")
send_text(f"TTS test started: Indic Parler-TTS, {len(SAMPLES)} samples. Model loaded in {time.time() - t0:.0f}s. Samples arrive one by one.")

rows = []
for s in SAMPLES:
    try:
        torch.manual_seed(42)
        start = time.time()
        d = dtok(s["desc"], return_tensors="pt").to(device)
        p = tok(s["text"], return_tensors="pt").to(device)
        with torch.inference_mode():
            gen = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask,
                                 prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
        audio = gen.cpu().numpy().squeeze()
        sr = model.config.sampling_rate
        wav = f"{OUT}/{s['id']}.wav"
        mp3 = f"{OUT}/{s['id']}.mp3"
        sf.write(wav, audio, sr)
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", wav, "-b:a", "160k", mp3], check=True)
        took = time.time() - start
        dur = len(audio) / sr
        line = f"{s['id']}: {s['speaker']} / {s['emotion']} | audio {dur:.1f}s | took {took:.0f}s"
        print(line)
        rows.append(line)
        send_audio(mp3, f"{s['speaker']} - {s['emotion']}",
                   f"{s['speaker']} / {s['emotion']}\n{s['text']}\naudio {dur:.1f}s, generated in {took:.0f}s")
    except Exception as e:
        msg = f"{s['id']} FAILED: {str(e)[:200]}"
        print(msg)
        rows.append(msg)
        send_text(msg)

send_text("Summary:\n" + "\n".join(rows))
