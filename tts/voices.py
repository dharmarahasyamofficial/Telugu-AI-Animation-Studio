"""Voice planning for Indic Parler-TTS. Pure Python: no model, no dependencies."""
import re

Q = "The recording is of very high quality, very clear audio with no background noise, and the voice sounds close up."

SPEAKERS = {"male": ("Prakash", "His"), "female": ("Lalitha", "Her")}

PHRASES = {
    "Narration": "narrates a story in a calm, warm, storytelling tone at a slow to moderate pace with balanced pitch and gentle expressiveness.",
    "Conversation": "speaks in a natural, friendly conversational tone at a moderate pace with balanced pitch and slight expressiveness.",
    "Happy": "speaks in a happy, cheerful tone with a slightly high pitch and a fast pace. {P} voice is very expressive and animated, full of energy.",
    "Sad": "speaks in a sad, tired tone, slowly and with a low pitch. {P} voice is expressive, soft and heavy with sorrow.",
    "Anger": "speaks in an angry, forceful tone, fast and with a low to moderate pitch. {P} voice is very expressive and sharp.",
    "Excited": "speaks in an excited, joyful tone, fast and with a high pitch. {P} voice is very expressive and animated.",
    "Fear": "speaks in a scared, trembling tone at a fast pace with a high pitch. {P} voice is very expressive and anxious.",
    "Surprise": "speaks in a surprised, astonished tone with a rising high pitch at a moderate pace. {P} voice is very expressive.",
}

MODIFIERS = [
    "",
    "The voice is slightly deeper and more mature.",
    "The voice is slightly lighter and a little higher in pitch.",
    "The voice sounds older, with a slightly rough texture.",
]

TAGS = {
    "happy": "Happy", "sad": "Sad", "angry": "Anger", "anger": "Anger",
    "excited": "Excited", "fear": "Fear", "scared": "Fear",
    "surprise": "Surprise", "surprised": "Surprise",
    "narration": "Narration", "conversation": "Conversation",
    "normal": None, "neutral": None, "calm": None,
}
TAG_RE = re.compile(r"^\s*[\[\(]\s*([A-Za-z]+)\s*[\]\)]\s*")

MOODS = [
    (re.compile(r"happ|joy|cheer|glad", re.I), "Happy"),
    (re.compile(r"sad|sorrow|grief|gloom", re.I), "Sad"),
    (re.compile(r"angry|anger|rage|furious", re.I), "Anger"),
    (re.compile(r"excit|thrill", re.I), "Excited"),
    (re.compile(r"fear|scar|tense|afraid|terrif", re.I), "Fear"),
    (re.compile(r"surpris|shock|astonish", re.I), "Surprise"),
]


def _keyword_modifier(c):
    t = " ".join([str(c.get("voice", "")), str(c.get("age", ""))]).lower()
    if re.search(r"older|elderly|aged|\bold\b", t):
        return 3
    if re.search(r"mature|deep", t):
        return 1
    if re.search(r"\b(young|child|kid|boy|girl|light)\b", t):
        return 2
    return None


def plan_voices(project):
    chars = project.get("characters", [])
    ordered = [c for c in chars if not c.get("is_narrator")] + [c for c in chars if c.get("is_narrator")]
    used, plan = set(), {}
    for c in ordered:
        g = c.get("gender")
        gender = g if g in SPEAKERS else "male"
        want = _keyword_modifier(c)
        order = ([want] if want is not None else []) + [0, 1, 2, 3]
        idx = next((i for i in order if (gender, i) not in used), None)
        if idx is None:
            idx = len(used) % len(MODIFIERS)
        used.add((gender, idx))
        speaker, pronoun = SPEAKERS[gender]
        plan[c["name"]] = dict(name=c["name"], gender=gender, speaker=speaker, pronoun=pronoun,
                               modifier_index=idx, modifier=MODIFIERS[idx], seed=42,
                               narrator=bool(c.get("is_narrator")), gender_guessed=g not in SPEAKERS)
    return plan


def default_voice():
    speaker, pronoun = SPEAKERS["male"]
    return dict(name="?", gender="male", speaker=speaker, pronoun=pronoun, modifier_index=0,
                modifier="", seed=42, narrator=False, gender_guessed=True)


def describe(v, emotion):
    if emotion not in PHRASES:
        emotion = "Conversation"
    parts = [v["speaker"], PHRASES[emotion].format(P=v["pronoun"])]
    if v["modifier"]:
        parts.append(v["modifier"])
    parts.append(Q)
    return " ".join(parts)


def strip_tag(text):
    m = TAG_RE.match(text)
    if m and m.group(1).lower() in TAGS:
        return True, TAGS[m.group(1).lower()], text[m.end():].strip()
    return False, None, text


def scene_mood(scene):
    notes = scene.get("notes") or {}
    val = notes.get("mood") or notes.get("emotion") or notes.get("expression") or ""
    for rx, emo in MOODS:
        if rx.search(str(val)):
            return emo
    return None


def build_lines(project):
    lines = []
    for s in project.get("scenes", []):
        mood = scene_mood(s)
        for i, d in enumerate(s.get("dialogues", []), 1):
            found, tag_emo, text = strip_tag(str(d.get("text", "")).strip())
            if not text:
                continue
            narration = d.get("type") == "narration"
            if found and tag_emo:
                emotion = tag_emo
            else:
                emotion = "Narration" if narration else (mood or "Conversation")
            lines.append(dict(scene=s.get("number", 0), index=i, speaker=d.get("speaker", ""),
                              type="narration" if narration else "dialogue", emotion=emotion, text=text))
    return lines
