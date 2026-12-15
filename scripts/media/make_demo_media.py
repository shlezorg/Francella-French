#!/usr/bin/env python3
"""Build the SAMPLE demo media from demo/content.json.

Every clip is original: slides are drawn with Pillow using the site fonts, the
French audio is synthesised with espeak-ng + MBROLA voices, and captions are
timed from the generated audio. Output goes to demo/media/<lesson key>/.

Requirements (Ubuntu/Debian): ffmpeg espeak-ng mbrola mbrola-fr1 mbrola-fr4
and Python 3 with Pillow.  Run:  python3 scripts/media/make_demo_media.py
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "demo" / "media"
FONTS = ROOT / "assets" / "fonts"
W, H = 960, 540
INK, IVORY, RED, MUTED, LINE = (21, 35, 63), (251, 247, 239), (180, 35, 58), (74, 86, 112), (228, 218, 198)
PAUSE = 0.8


def font(name, size):
    f = ImageFont.truetype(str(FONTS / name), size)
    # Variable fonts: pin optical size and weight to match the site styles.
    f.set_variation_by_axes([min(size * 1.4, 96), 560] if "fraunces" in name else [420])
    return f


def wrap(draw, text, fnt, width):
    # French typography: keep : ; ! ? attached to the previous word.
    for p in (" :", " ;", " !", " ?"):
        text = text.replace(p, "\u00a0" + p[1])
    words, lines, cur = text.split(" "), [], ""
    for w in words:
        test = f"{cur} {w}".strip()
        if draw.textlength(test, font=fnt) <= width:
            cur = test
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines


def slide(path, title, fr=None, en=None, step=None, total=None, intro=False):
    im = Image.new("RGB", (W, H), IVORY)
    d = ImageDraw.Draw(im)
    for y in range(150, H - 40, 36):  # workbook rules
        d.line([(0, y), (W, y)], fill=(232, 226, 212), width=1)
    d.line([(72, 0), (72, H)], fill=(226, 160, 170), width=2)  # margin rule
    d.rectangle([0, 0, W, 64], fill=INK)
    d.text((96, 20), "Françella", font=font("fraunces-latin.woff2", 26), fill=IVORY)
    badge = "SAMPLE LESSON"
    bf = font("inter-latin.woff2", 15)
    bw = d.textlength(badge, font=bf)
    d.rounded_rectangle([W - bw - 56, 18, W - 24, 46], radius=4, fill=(251, 239, 217))
    d.text((W - bw - 40, 22), badge, font=bf, fill=(138, 83, 0))
    if intro:
        d.text((96, 150), "Leçon", font=font("fraunces-italic-latin.woff2", 34), fill=RED)
        y = 200
        for line in wrap(d, title, font("fraunces-latin.woff2", 54), W - 180):
            d.text((96, y), line, font=font("fraunces-latin.woff2", 54), fill=INK)
            y += 66
        d.text((96, H - 70), "Écoutez et répétez · Listen and repeat", font=font("inter-latin.woff2", 22), fill=MUTED)
    else:
        d.text((96, 92), title, font=font("inter-latin.woff2", 20), fill=MUTED)
        y = 180
        ff = font("fraunces-latin.woff2", 50)
        for line in wrap(d, fr, ff, W - 180):
            d.text((96, y), line, font=ff, fill=INK)
            y += 64
        y += 18
        ef = font("inter-latin.woff2", 26)
        for line in wrap(d, en, ef, W - 180):
            d.text((96, y), line, font=ef, fill=MUTED)
            y += 36
        if step is not None:
            for i in range(total):
                x = 96 + i * 22
                d.ellipse([x, H - 44, x + 10, H - 34], fill=RED if i == step else LINE)
    im.save(path)


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def duration(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         check=True, capture_output=True, text=True).stdout
    return float(out.strip())


def speak(text, voice, path, speed=120):
    run(["espeak-ng", "-v", voice, "-s", str(speed), "-a", "70", "-w", str(path), text])


def vtt_time(t):
    h, rem = divmod(t, 3600)
    m, s = divmod(rem, 60)
    return f"{int(h):02d}:{int(m):02d}:{s:06.3f}"


def build_clip(lesson, dest: Path, tmp: Path):
    voice = lesson.get("voice", "mb-fr4")
    segments = []  # (image, seconds, audio or None, caption)
    intro = tmp / "intro.png"
    slide(intro, lesson["title"], intro=True)
    segments.append((intro, 2.0, None, None))
    for i, line in enumerate(lesson["lines"]):
        img, wav = tmp / f"s{i}.png", tmp / f"s{i}.wav"
        slide(img, lesson["title"], line["fr"], line["en"], i, len(lesson["lines"]))
        speak(line["fr"], voice, wav)
        segments.append((img, duration(wav) + PAUSE, wav, line["fr"]))

    # Audio track: silence for the intro, then each line followed by a pause.
    parts, cues, t = [], [], 0.0
    for idx, (img, secs, wav, cap) in enumerate(segments):
        seg = tmp / f"a{idx}.wav"
        if wav is None:
            run(["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", f"{secs:.3f}", seg])
        else:
            run(["ffmpeg", "-y", "-i", wav, "-af", f"aresample=22050,apad=pad_dur={PAUSE}", "-ac", "1", "-t", f"{secs:.3f}", seg])
            cues.append((t, t + secs - 0.2, cap))
        parts.append(seg)
        t += secs
    listfile = tmp / "audio.txt"
    listfile.write_text("".join(f"file '{p}'\n" for p in parts))
    audio = tmp / "audio.wav"
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", listfile, "-c", "copy", audio])

    vlist = tmp / "video.txt"
    vlist.write_text("".join(f"file '{img}'\nduration {secs:.3f}\n" for img, secs, _, _ in segments)
                     + f"file '{segments[-1][0]}'\n")
    dest.mkdir(parents=True, exist_ok=True)
    mp4 = dest / "lesson.mp4"
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", vlist, "-i", audio,
         "-vf", "fps=12,format=yuv420p", "-c:v", "libx264", "-profile:v", "main", "-level", "3.1",
         "-tune", "stillimage", "-crf", "30", "-c:a", "aac", "-b:a", "64k", "-ac", "1",
         "-shortest", "-movflags", "+faststart", mp4])
    vtt = "WEBVTT\n\n" + "".join(f"{i + 1}\n{vtt_time(a)} --> {vtt_time(b)}\n{c}\n\n" for i, (a, b, c) in enumerate(cues))
    (dest / "captions.fr.vtt").write_text(vtt, encoding="utf-8")
    Image.open(segments[1][0]).convert("RGB").save(dest / "poster.jpg", quality=80)
    (dest / "transcript.txt").write_text("\n".join(l["fr"] for l in lesson["lines"]) + "\n", encoding="utf-8")
    return duration(mp4)


def build_dictation(dictation, dest: Path, tmp: Path):
    voice = dictation.get("voice", "mb-fr1")
    full, slow = tmp / "d_full.wav", tmp / "d_slow.wav"
    speak(dictation["text"], voice, full, speed=115)
    speak(dictation["text"].replace(",", " ,").replace(".", " ."), voice, slow, speed=85)
    gap = tmp / "gap.wav"
    run(["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=22050:cl=mono", "-t", "2.5", gap])
    lst = tmp / "d.txt"
    norm = []
    for i, p in enumerate([full, gap, slow, gap, full]):
        q = tmp / f"dn{i}.wav"
        run(["ffmpeg", "-y", "-i", p, "-ar", "22050", "-ac", "1", q])
        norm.append(q)
    lst.write_text("".join(f"file '{p}'\n" for p in norm))
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c:a", "libmp3lame", "-b:a", "64k", dest / "dictation.mp3"])


def main():
    content = json.loads((ROOT / "demo" / "content.json").read_text(encoding="utf-8"))
    only = set(sys.argv[1:])
    manifest = {}
    for slug, track in content["tracks"].items():
        for lesson in track["lessons"]:
            if only and lesson["key"] not in only:
                continue
            with tempfile.TemporaryDirectory() as td:
                tmp = Path(td)
                dest = OUT / lesson["key"]
                secs = build_clip(lesson, dest, tmp)
                if lesson.get("dictation"):
                    build_dictation(lesson["dictation"], dest, tmp)
                manifest[lesson["key"]] = round(secs)
                print(f"{lesson['key']}: {secs:.1f}s")
    (OUT / "durations.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
