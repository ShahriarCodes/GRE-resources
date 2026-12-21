# Transcribe GRE quant question screenshots

You get a list file. Each line is: `<id> TAB <type> TAB <choice count>`.
For each id, open the image `/home/user/qpages/<id>.png` with the Read tool, look at it carefully, and transcribe the question exactly as shown. Do not solve it. Do not add or fix anything.

Types: `qc` quantitative comparison, `sc` single answer multiple choice, `mc` select one or more, `ne` numeric entry.

Write one JSON object per line (JSON Lines) to the output file you were given, appending as you go (write after every 10 questions or so, so nothing is lost). Fields:

- `id`: the id.
- `stem`: everything above the answer area, as Markdown text. Math in LaTeX between `$...$` (inline) or `$$...$$` (display). Fractions `\frac{a}{b}`, roots `\sqrt{x}`, exponents `x^{2}`, `\le`, `\ge`, `\neq`, `\pi`, `\angle`, `\triangle`, degrees `^{\circ}`. Keep line breaks between separate statements with a blank line. For a quantitative comparison, the stem is only the centered information ABOVE the Quantity A / Quantity B headings (empty string if none).
- `qa`, `qb`: for `qc` only, the Quantity A and Quantity B text (LaTeX for math).
- `choices`: list of answer choice texts top to bottom (LaTeX for math), WITHOUT the radio/checkbox marker and without letters. Omit for `qc` (the four QC choices are standard) and for `ne`.
- `ne`: for `ne` only: `{"kind": "single"}` for one box, `{"kind": "fraction"}` for a numerator/denominator pair of boxes, plus `"before"` / `"after"` strings for any label next to the box (like `$` or `%` or `cm`).
- `marker`: `"radio"` if the choices have round/oval markers (pick one), `"checkbox"` if square markers (pick one or more). Omit for `qc` and `ne`. Trust the page, not the type in the list.
- `table`: if the question contains a plain data table (rows and columns of text/numbers only), give it as a Markdown table here and do not also give it as a figure. Leave out otherwise.
- `figure`: if the question has a diagram, graph, chart, number line, or any drawing that cannot be written as text or a simple table, give its bounding box as fractions of the image width and height: `[x0, y0, x1, y1]` (0 to 1, origin top-left). Be generous: include all labels, axis titles, legends and the chart title, plus a small margin. If there are two separate figures, give a list of boxes. Leave out if none.
- `figpos`: `"above"` if the figure sits above the stem text, `"below"` if below, `"left"` if it is in a left panel beside the question (chart pages often have the chart on the left and the question on the right).
- `flag`: short note ONLY if something is unreadable, cut off, or you are unsure of a symbol. Leave out otherwise.
- If the page is not a question at all (an ad or feature page), write `{"id": ..., "skip": true}`.

Ignore: any verbal-style instruction box ("Select the two answer choices...") that obviously belongs to a different question type, the "Compiled by Gremlin's GRE" text, the Gremlin's GRE watermark logo, "Check Answer" buttons, "Select one answer choice" style footers, headers like "Section 3 Medium | Question 2 of 12" and Chinese header text.

Example lines:
{"id":"QB-0-2-7","stem":"ABDE is a rectangle.","qa":"The sum of the areas of triangular regions $ABC$ and $CDE$","qb":"The area of triangular region $ACE$","figure":[0.40,0.05,0.60,0.25],"figpos":"above"}
{"id":"QB-3-4-60","stem":"If $\\frac{x}{3} + 2 = 5$, what is the value of $x$?","choices":["$3$","$6$","$9$","$12$","$15$"]}

Remember JSON escaping: every backslash in LaTeX must be written as `\\` inside the JSON string. Validate each line is valid JSON before moving on (you can run `python3 -c "import json,sys;[json.loads(l) for l in open(sys.argv[1])]" <file>`).

When done, reply with only: the number of lines written and the ids you flagged.
