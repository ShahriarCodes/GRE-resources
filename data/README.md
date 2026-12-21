# GRE materials, digitized to JSON

Source: the shared Drive folder "GRE Materials (Gremlin's GRE)". Every file mirrors the Drive folder it came from. Start with `index.json`, which lists every file with question counts and a link to the source PDF.

Not included: "01. 60 Questions (Very Familiar Pattern)" (sold as screenshots of live GRE tests, and using leaked live content risks ETS score cancellation) and "PP1 and PP2" (empty).

## Layout

```
index.json
02_KMF_Exclusive_Files_by_Gremlin_s_GRE/
  TC_Single_Blank_240.json, TC_Double_Blank_240.json, TC_Triple_Blank_180.json,
  SE_480.json, TC_and_SE_840.json, RC_Two_Questions_Short_135.json, RC_Three_Questions_Long_62.json,
  Quant_Base_and_Hard_74_Sections.json, Quantitative_Comparison.json, Quant_Chart_Questions.json
  KMF_Quant_Category_PDFs_GREmlin_s_GRE/01_Number_Properties.json ... 10_Algebra_Fundamentals.json
03_ETS_Official_Guides/
  Official_Guide_4th_Edition.json, Official_Guide_3rd_Edition.json,
  Verbal_Reasoning_Practice_Questions.json, Quantitative_Reasoning_Practice_Questions.json, Math_Review.json
```

## KMF files (`type: kmf_question_bank`)

file → `groups[]` (a Section or a Passage, with `difficulty`; reading passages sit once on the group as `passage`) → `questions[]`

Each question has `number`, `page` (page in the source PDF), `type`, `instruction`, `stem` (blanks shown as `_____`, numbered `(i) _____` for multi-blank), and then:
- `choices[]` for single-blank TC, SE, RC, and quant multiple choice
- `blanks[[...],[...]]` for double and triple blank TC, one list per blank
- `quantity_a` and `quantity_b` for quantitative comparison
- `answer` taken from the PDF's own answer key (letters, for example `B,B,A` = blank i B, ii B, iii A)
- `explanation` where the PDF gives one (Quant Base and the 10 category files)
- `topics[]` on Quant Base questions that also appear in a category PDF
- `raw_text`, the full OCR text of the page, kept as a fallback
- `ocr_header`, the section and question number as read off the screenshot before it was matched to the answer key

Category files also carry `formulas_and_techniques`, the formula sheet at the start of each PDF. Their questions are a re-sort of Quant Base questions (the `group` is the original Base section).

## ETS books (`type: ets_book`)

file → `chapters[]` → `children[]` (sections, sets, practice test sections), following the book's own table of contents. Each node has `pages` (PDF page range). Teaching sections have `text`. Question sets have `questions[]` with `number`, `page`, `directions`, `passage`, `text` (question plus lettered choices), `choices[]` when the letters could be separated, `answer` (from the answer key, for example `Choice B: unguided`), `percent_correct` on practice tests, and `explanation`.

## Known limits (read before building anything on this)

- KMF PDFs are screenshots with an OCR text layer. Verbal text is mostly clean but has some OCR typos. Quant text is often garbled: fractions, exponents, symbols and figures do not survive. The answers and explanations are reliable, and `page` points you to the real question.
- ETS books are typeset, so text is clean, but math printed as images (some fractions and figures) is missing.
- In the ETS Verbal and Quant practice books the answer choices are unlettered bullets, so choices stay inside `text`.
- A small share of questions lack an answer or explanation where the source layout broke the match. Counts are in `index.json`.
