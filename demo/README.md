# Sample (demo) content

Everything in this folder is **sample content**, labelled as such wherever it appears, and is meant to be replaced by Lochana’s own lessons.

| What | Source | Licence |
|---|---|---|
| Lesson scripts, vocabulary, quizzes, dictation text (`content.json`) | Written for this project | Project’s own |
| Slides in each video | Rendered by `scripts/media/make_demo_media.py` with Pillow, using the site fonts (Fraunces, Inter: SIL OFL 1.1) | Project’s own |
| French voice | Synthesised with **espeak-ng** (GPL-3.0 program; its output audio is not covered by the GPL) using **MBROLA** voices `fr1` (male) and `fr4` (female). | See note |
| Captions (`captions.fr.vtt`) | Timed automatically from the generated audio | Project’s own |
| Worksheet PDF | Rendered by `scripts/media/make_worksheet.mjs` | Project’s own |

No third-party video, music or images are used.

Note on the voice: the MBROLA `fr1`/`fr4` licence ([Debian copyright file](https://tracker.debian.org/media/packages/m/mbrola-fr1/copyright-2.050repack2-4)) lets the voice database be copied and distributed freely, but says it “may not be sold or incorporated into any product which is sold without prior permission”. It does not address the audio it produces. Because the academy charges for classes, treat these clips as **placeholder demo media only** and replace them with Lochana’s own recordings before launch (the teacher dashboard’s “Replace video” does this).

## Files

```
demo/content.json                       scripts and quiz data for every track
demo/media/<lesson key>/lesson.mp4      960×540 H.264 + AAC, faststart (~20–30 s, 220–430 KB)
demo/media/<lesson key>/captions.fr.vtt French captions
demo/media/<lesson key>/poster.jpg      first slide
demo/media/a1-introductions/dictation.mp3
demo/media/a1-introductions/worksheet.pdf
```

The public course pages fall back to these files when no backend is configured, so the free preview always plays.

## Rebuilding

```bash
sudo apt-get install ffmpeg espeak-ng mbrola mbrola-fr1 mbrola-fr4
python3 scripts/media/make_demo_media.py           # all clips (≈15 s)
node scripts/media/make_worksheet.mjs              # worksheet PDF (needs Chrome)
```
