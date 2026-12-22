# GRE timed practice

A static web app for timed GRE practice in the shorter GRE format (two Verbal and two Quant sections).

Live site: https://shahriarcodes.github.io/GRE-resources/

## What it does

- 37 full mock tests (33 Verbal + Quant, 4 Quant only) and 240 timed drill sets
- 3,722 questions from the KMF (Kaomanfen) question sets, rendered as text with KaTeX math, with the original page image one click away
- Section timer, mark and review screen, on-screen calculator, results with answer keys and explanations
- **Check questions** tab: original page on the left, converted question on the right, with an editor for text, answer keys, explanations and figures
- Raw scores only. There is no adaptivity and no scaled score.

Progress is saved in the browser (localStorage). Use **Export progress** and **Import progress** on the home page to move it between devices.

## Correcting questions

Open **Check questions**, or use **Flag a mistake** during a test and **Fix this question** on the results page. Corrections are patches in `corrections.json` on the `corrections` branch, layered over `bank.json` when the app loads. Rebuilding `bank.json` does not wipe them, and saving one does not redeploy the site.

Until GitHub is connected, saves stay in the browser. Connecting needs a fine-grained token limited to this repo with Contents: Read and write. It is kept in the browser and must never be committed. To save somewhere else, replace the `store` object in `app.js` (`ready`, `load`, `commit`, plus `connect` and `setToken` for the dialog).

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `app.js` | The app |
| `bank.json` | Question bank, tests and drills |
| `figs/` | Cropped quant figures as data URLs |
| `img/` | Original page images, 10 questions per sprite |
| `vendor/` | KaTeX, served from this repo so no third-party script can read the saved token |
| `data/` | KMF materials digitized to JSON |
| `tools/` | Build scripts and transcriptions used to make `bank.json`. Run `fix_bank.py` after `merge.py` |

## Run locally

Any static server works, for example `python3 -m http.server` in this folder, then open http://localhost:8000.

The ETS Official Guide transcriptions are left out of this repo on purpose, since they are copyrighted books.
