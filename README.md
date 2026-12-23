# GRE timed practice

A static web app for timed GRE practice in the shorter GRE format (two Verbal and two Quant sections).

Live site: https://shahriarcodes.github.io/GRE-resources/

## What it does

- 37 full mock tests (33 Verbal + Quant, 4 Quant only) and 240 timed drill sets
- 3,722 questions from the KMF (Kaomanfen) question sets, rendered as text with KaTeX math, with the original page image one click away
- Section timer, mark and review screen, on-screen calculator, results with answer keys and explanations
- **Check questions** tab: original page on the left, converted question on the right, with an editor for text, answer keys, explanations and figures. Questions marked "Looks right" move to their own **Checked** card
- Four color themes (Indigo, Ocean, Forest, Sunset) in light or dark, under the account button. The look matches [Wordhoard](https://github.com/ShahriarCodes/wordhoard); its colors are the variables at the top of the styles in `index.html`
- Raw scores only. There is no adaptivity and no scaled score.

## Logins

People sign in with Google. Only addresses on the **People** list get in.

- **Students** take tests, flag mistakes and have their finished tests saved to their account.
- **Admins** can also edit questions and manage the People list.
- Nobody, admins included, can read another person's progress.

The questions themselves are not private. `bank.json` is in this public repo and anyone can download it. Logins control who can edit and whose progress is saved.

### Firebase setup

1. In the Firebase console turn on **Authentication > Google** and add `shahriarcodes.github.io` under **Settings > Authorized domains**.
2. Create a **Firestore** database, `(default)`, in production mode.
3. Paste `firestore.rules` into **Firestore > Rules** and publish. Do this again whenever that file changes.
4. In **Firestore > Data** start a collection `members`, with your Google email in lowercase as the document ID and one string field `role` = `admin`. Keep that address out of this repo.
5. `firebase-config.js` holds the project's public web config. Set it to `null` to run without logins, saving in the browser only.

### What is stored

| Document | Contents | Read | Write |
| --- | --- | --- | --- |
| `members/{email}` | role, name | own entry, admins | admins, except their own |
| `corrections/{book}` | question fixes as JSON strings | members | admins |
| `flags/{uid}` | questions a student flagged | owner, admins | owner |
| `users/{uid}`, `users/{uid}/attempts/{test}` | exam date, finished tests | owner | owner |

## Correcting questions

Admins open **Check questions**, or use **Fix this question** on the results page. Corrections are patches layered over `bank.json` when the app loads, so rebuilding `bank.json` does not wipe them. Use **Export corrections** for a backup. To save somewhere else, replace the `store` object in `app.js` (`ready`, `load`, `commit`).

## Layout

| Path | What it is |
| --- | --- |
| `index.html`, `app.js` | The app |
| `bank.json` | Question bank, tests and drills |
| `figs/` | Cropped quant figures as data URLs |
| `img/` | Original page images, 10 questions per sprite |
| `vendor/` | KaTeX and the Firebase bundle |
| `firebase-config.js`, `firestore.rules`, `firebase.json` | Firebase web config, access rules, emulator settings |
| `tools/firebase/` | Source of the Firebase bundle and the rules tests: `npm install`, `npm run build`, `npm test` (needs Java 25) |
| `data/` | KMF materials digitized to JSON |
| `tools/` | Build scripts and transcriptions used to make `bank.json`. Run `fix_bank.py` after `merge.py` |

## Run locally

Any static server works, for example `python3 -m http.server` in this folder, then open http://localhost:8000.

The ETS Official Guide transcriptions are left out of this repo on purpose, since they are copyrighted books.
