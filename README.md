# GRE timed practice

A static web app for timed GRE practice in the shorter GRE format (two Verbal and two Quant sections).

Live site: https://shahriarcodes.github.io/GRE-resources/

## What it does

- 37 full mock tests (33 Verbal + Quant, 4 Quant only) and 240 timed drill sets
- 3,722 questions from the KMF (Kaomanfen) question sets, rendered as text with KaTeX math, with the original page image one click away
- Section timer, mark and review screen, on-screen calculator, results with answer keys and explanations
- Raw scores only. There is no adaptivity and no scaled score.

Progress is saved in the browser (localStorage). Use **Export progress** and **Import progress** on the home page to move it between devices.

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `app.js` | The app |
| `bank.json` | Question bank, tests and drills |
| `figs/` | Cropped quant figures as data URLs |
| `img/` | Original page images, 10 questions per sprite |
| `data/` | KMF materials digitized to JSON |
| `tools/` | Build scripts and transcriptions used to make `bank.json` |

## Run locally

Any static server works, for example `python3 -m http.server` in this folder, then open http://localhost:8000.

The ETS Official Guide transcriptions are left out of this repo on purpose, since they are copyrighted books.
