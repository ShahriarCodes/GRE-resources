# Transcribe GRE verbal question screenshots

You get a list file. Each line: `<id> TAB <type> TAB <choice count guess> TAB <group> TAB <first|same>`.
For each id, open `/home/user/vpages/<id>.png` with the Read tool and transcribe exactly what the page shows. Do not answer the question. Do not fix the author's wording; only fix nothing, transcribe faithfully.

`/home/user/vtx/drafts.json` holds an OCR draft for some ids (it may be wrong or missing; the image is the truth). You may use it to save typing, but check every word against the image.

Write one JSON object per line (JSON Lines) to your output file, appending as you go (every ~5 questions). Fields:

Reading comprehension pages (passage in a left panel, question in the right panel):
- `id`
- `passage`: ONLY when the line says `first`: the full passage as a list of paragraph strings, exactly as printed. If a passage word is highlighted or shown in bold, wrap it in `**...**`. When the line says `same`, write `"passage": "same"` (but if the passage on this page is clearly a different passage from the group's first page, transcribe it in full instead).
- `instr`: the instruction box text if any (for example "Consider each of the choices separately and select all that apply.").
- `prompt`: the question text.
- `choices`: the answer choices top to bottom, without markers and letters. Omit when the question asks you to select a sentence in the passage.
- `marker`: `"radio"` (round markers, pick one) or `"checkbox"` (square markers, pick one or more). Omit for select-a-sentence.

Text completion and sentence equivalence pages:
- `id`, `stem` (blanks as `_____`; for multi-blank write `(i) _____`, `(ii) _____`, `(iii) _____`), and either `choices` (single blank or sentence equivalence, top to bottom) or `blanks` (a list of columns, each a list of 3 entries top to bottom).

Optional on any line: `flag`: a short note only if something is unreadable, cut off, or the page is not a question (then also `"skip": true`).

Ignore watermarks (Gremlin's GRE logo), "Check Answer", footers such as "Select one answer choice.", Chinese text and toolbar text.

JSON escaping: escape double quotes inside strings as `\"`. Validate the whole file at the end with:
`python3 -c "import json,sys;[json.loads(l) for l in open(sys.argv[1])]" <file>`

When done, reply with only the number of lines written and any flagged ids.
