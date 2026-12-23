"""Telugu text preparation for Indic Parler-TTS. Pure Python, no dependencies."""
import json
import os
import re
import unicodedata

MAX_CHARS = 110
CONJ = ("కానీ", "ఎందుకంటే", "కాబట్టి", "అయితే", "మరియు")
COMMA_BEFORE = ("కానీ", "ఎందుకంటే")
INTERJ = ("అయ్యో", "అరే", "అవును", "కాదు", "సరే", "చూడు", "వినండి", "ఓహో", "ఆహా")
PAUSE = {".": 0.40, "!": 0.45, "?": 0.45, "…": 0.60}
TE = "\u0c00-\u0c7f"
ZERO_WIDTH = dict.fromkeys(map(ord, "\u200b\u200c\u200d\u2060\ufeff"), None)


def load_lexicon(path):
    """Optional name respellings: {"written": "spoken"}. Empty by default."""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return {}


def _merge(pieces, max_chars):
    out, cur = [], ""
    for p in pieces:
        if cur and len(cur) + 1 + len(p) > max_chars:
            out.append(cur)
            cur = p
        else:
            cur = (cur + " " + p).strip()
    if cur:
        out.append(cur)
    return out


def _words_window(piece, max_chars):
    out, cur = [], ""
    for w in piece.split(" "):
        if cur and len(cur) + 1 + len(w) > max_chars:
            out.append(cur)
            cur = w
        else:
            cur = (cur + " " + w).strip()
    if cur:
        out.append(cur)
    return out


def _split_long(sent):
    if len(sent) <= MAX_CHARS:
        return [sent]
    pieces = re.split(r"(?<=,)\s+", sent)
    refined = []
    for p in pieces:
        if len(p) > MAX_CHARS:
            sub = re.split(r"\s+(?=(?:%s)(?:\s|$))" % "|".join(CONJ), p)
            for q in sub:
                refined.extend(_words_window(q, MAX_CHARS) if len(q) > MAX_CHARS else [q])
        else:
            refined.append(p)
    return _merge(refined, MAX_CHARS)


def prepare(text, lexicon=None):
    notes = []

    def sub(pattern, repl, s, note):
        out, n = re.subn(pattern, repl, s)
        if n:
            notes.append(f"{note} x{n}")
        return out

    t = unicodedata.normalize("NFC", text)
    if t != text:
        notes.append("Unicode NFC")
    t2 = t.translate(ZERO_WIDTH).replace("\u00a0", " ")
    if t2 != t:
        notes.append("removed invisible characters")
    t = t2
    t = sub(r"[।॥]", ".", t, "danda to full stop")
    t = sub(r"[\u201c\u201d\u201e\u00ab\u00bb]", '"', t, "quotes normalised")
    t = sub(r"[\u2018\u2019]", "'", t, "apostrophes normalised")
    t = sub(r"\s*[—–]\s*", ", ", t, "dash to comma")
    t = sub(r"\.{2,}|…", "…", t, "ellipsis normalised")
    t = sub(r"([!?])[!?]+", r"\1", t, "repeated !? collapsed")
    t = sub(r",{2,}", ",", t, "repeated commas")
    t = sub(r"\s+([,.!?…;:])", r"\1", t, "space before punctuation removed")
    t = sub(r"([,.!?…;:])(?=[^\s\d,.!?…;:\"')])", r"\1 ", t, "space after punctuation added")
    t = sub(r"\s{2,}", " ", t, "extra spaces collapsed")
    t = t.strip()

    ij = "|".join(INTERJ)
    t = sub(r"(^|(?<=[.!?…] ))(%s)(?= [%s])" % (ij, TE), r"\1\2,", t, "comma after opening interjection")
    cb = "|".join(COMMA_BEFORE)
    t = sub(r"(?<=[%s]) (%s)(?= )" % (TE, cb), r", \1", t, "comma before conjunction")

    if lexicon:
        for name, spoken in lexicon.items():
            t = sub(r"(?<![%s])%s" % (TE, re.escape(name)), lambda m, s=spoken: s, t, f"name respelled: {name}")

    if t and t.rstrip("\"'")[-1:] not in ".!?…,":
        t += "."
        notes.append("final full stop added")

    segs = []
    sentences = [s for s in re.split(r"(?<=[.!?…])\s+", t) if s]
    for sent in sentences:
        pieces = _split_long(sent)
        if len(pieces) > 1:
            notes.append(f"long sentence split into {len(pieces)}")
        for i, p in enumerate(pieces):
            end = p.rstrip("\"'")[-1:]
            if i == len(pieces) - 1:
                pause = PAUSE.get(end, 0.30)
            else:
                pause = 0.18 if end == "," else 0.12
            txt = p
            if end == "…":
                txt = p.rstrip("\"'")[:-1].rstrip() + "."
            segs.append((txt, pause))
    return {"clean": t, "segments": segs, "notes": notes}
