import argparse
import glob
import json
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont, features

HOLD = 0.25


def find_font():
    try:
        p = subprocess.run(["fc-match", "-f", "%{file}", "Noto Sans Telugu"], capture_output=True, text=True).stdout.strip()
        if p and "elugu" in p:
            return p
    except Exception:
        pass
    for pat in ("/usr/share/fonts/**/NotoSansTelugu*.ttf", "/usr/share/fonts/**/*Telugu*.ttf"):
        hits = sorted(glob.glob(pat, recursive=True))
        if hits:
            return hits[0]
    sys.exit("No Telugu font found")


def wrap(draw, text, font, max_w):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if cur and draw.textlength(trial, font=font, features=None) > max_w:
            lines.append(cur)
            cur = w
        else:
            cur = trial
    if cur:
        lines.append(cur)
    return lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", required=True)
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--height", type=int, default=720)
    args = ap.parse_args()

    if not features.check("raqm"):
        sys.exit("Pillow was built without raqm: Telugu shaping would be wrong. Install libraqm0 and libfribidi0.")

    tl = json.load(open(os.path.join(args.dir, "timeline.json"), encoding="utf-8"))
    total = float(tl["total"])
    cues = sorted((l for sc in tl["scenes"] for l in sc["lines"]), key=lambda l: l["start"])
    W, H = args.width, args.height
    out = os.path.join(args.dir, "subs")
    os.makedirs(out, exist_ok=True)

    vertical = H > W
    size = max(28, round(W * 0.062 if vertical else H * 0.054))
    font = ImageFont.truetype(find_font(), size, layout_engine=ImageFont.Layout.RAQM)
    scratch = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    max_w = int(W * (0.78 if vertical else 0.86))
    bottom_frac = 0.20 if vertical else 0.06   # vertical: keep clear of social-media buttons and caption area
    line_h = int(size * 1.55)
    stroke = max(2, size // 12)

    Image.new("RGBA", (W, H), (0, 0, 0, 0)).save(os.path.join(out, "blank.png"))
    entries, t = [], 0.0
    for i, c in enumerate(cues):
        start = max(float(c["start"]), t)
        end = float(c["end"]) + HOLD
        if i + 1 < len(cues):
            end = min(end, float(cues[i + 1]["start"]) - 0.05)
        end = max(min(end, total), float(c["end"]) if float(c["end"]) > start else start + 0.2)
        end = min(end, total)
        if end <= start:
            continue
        lines = wrap(scratch, str(c["text"]).replace("\n", " "), font, max_w)
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        block_h = line_h * len(lines)
        y = H - int(H * bottom_frac) - block_h
        for ln in lines:
            w = d.textlength(ln, font=font)
            d.text(((W - w) / 2, y), ln, font=font, fill=(255, 255, 255, 255),
                   stroke_width=stroke, stroke_fill=(0, 0, 0, 255))
            y += line_h
        name = f"cue_{i + 1:03d}.png"
        img.save(os.path.join(out, name))
        if start > t + 1e-3:
            entries.append(("blank.png", start - t))
        entries.append((name, end - start))
        t = end
    if total > t + 1e-3:
        entries.append(("blank.png", total - t))
    if not entries:
        entries.append(("blank.png", total))

    with open(os.path.join(out, "list.txt"), "w") as f:
        for name, dur in entries:
            f.write(f"file '{name}'\nduration {dur:.3f}\n")
        f.write(f"file '{entries[-1][0]}'\n")
    print(f"Subtitle images ({W}x{H}{' vertical' if vertical else ''}): {len(cues)} cues, font {os.path.basename(find_font())}, size {size}px, list {len(entries)} entries")


main()
