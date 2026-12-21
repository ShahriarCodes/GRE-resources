"""Extract verbal questions (TC, SE, RC) as structured text from the PDF text layer.
Input: /tmp/bbox/<File>.html (pdftotext -bbox-layout), /tmp/site/bank.json
Output: /home/user/vtx/verbal.json  {qid: record}; records failing validation are {"fallback": true, "why": ...}
"""
import json, re, sys, statistics, collections
sys.path.insert(0, '/home/user/vtx')
import bb

FILES = {'TS': 'TC_and_SE_840', 'SE': 'SE_480', 'T1': 'TC_Single_Blank_240', 'T2': 'TC_Double_Blank_240',
         'T3': 'TC_Triple_Blank_180', 'RS': 'RC_Two_Questions_Short_135', 'RL': 'RC_Three_Questions_Long_62'}
MARKERS = set('DO0o©®□❑Qe@Ocq') | {'0', 'O', '()', '[]', 'D', '□', '❑', '○', '◯', '©', '®', 'Q', '@', 'o', '0)', 'O)'}
FOOT = re.compile(r'^(Check (Answer|Pairing)|Select (one|two|a|one or more|the) .*(choice|choices|column|passage)\.?|Select one entry from each column\.?|Compiled by.*|Show Time)$', re.I)
JUNK = {"GRE", "REmlin's", "REmlin", "Gremlin's", "REmlins", "RE", "lin's", "Emlin's"}
INSTR_TC = re.compile(r"^(Select the two answer choices|and produce completed|Select one entry for the blank|For each blank select|completes the text|of choices\. Fill|best completes|the text\.|whole and produce|sentence as a whole)", re.I)


def fixocr(t):
    t = re.sub(r'(?<=[a-z])1(?=[a-z])', 'i', t)
    t = re.sub(r'(?<=[a-z])0(?=[a-z])', 'o', t)
    t = t.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
    t = re.sub(r'\s+', ' ', t).strip()
    return t


def clean_words(ws):
    """drop watermark junk, merge split fragments"""
    out = []
    for w in sorted(ws, key=lambda w: w[0]):
        t = w[4]
        if t in JUNK: continue
        if out and len(t) <= 2 and t.isalpha() and t.islower() and 0 <= w[0] - out[-1][2] < 4 and out[-1][4][-1:].isalpha():
            p = out[-1]; out[-1] = (p[0], p[1], w[2], p[3], p[4] + t); continue
        out.append(w)
    return out


def rows_of(words, tol=10):
    words = sorted(words, key=lambda w: (w[1], w[0]))
    rows = []
    for w in words:
        if rows and abs(w[1] - rows[-1]['y']) < tol:
            rows[-1]['w'].append(w)
        else:
            rows.append({'y': w[1], 'w': [w]})
    for r in rows:
        r['w'] = clean_words(r['w'])
        r['x0'] = min(w[0] for w in r['w']) if r['w'] else 0
        r['x1'] = max(w[2] for w in r['w']) if r['w'] else 0
        r['t'] = ' '.join(w[4] for w in r['w'])
    return [r for r in rows if r['w']]


def noise(w, others):
    """isolated 1-2 char non-word token (watermark fragments)"""
    t = w[4]
    if len(t) > 2 or t.lower() in ('a', 'i', 'an', 'as', 'at', 'be', 'by', 'do', 'go', 'he', 'if', 'in', 'is', 'it', 'me', 'my', 'no', 'of', 'on', 'or', 'so', 'to', 'up', 'us', 'we'):
        return False
    for o in others:
        if o is w: continue
        if abs(o[1] - w[1]) < 12 and (0 <= w[0] - o[2] < 25 or 0 <= o[0] - w[2] < 25): return False
    return True


def page_words(pg, x0=0, x1=1e9):
    H = pg['H']
    ws = [w for l in pg['lines'] for w in l['w']
          if w[1] > 0.12 * H and w[1] < 0.93 * H and w[0] >= x0 and w[2] <= x1]
    # drop footer lines
    footer_y = set()
    for l in pg['lines']:
        if FOOT.match(l['t'].strip()): footer_y.add(round(l['y0']))
    ws = [w for w in ws if round(w[1]) not in footer_y]
    ws = [w for w in ws if not noise(w, ws)]
    return ws


# ---------------- TC / SE ----------------
ROMAN_RE = re.compile(r'\(\s*(i{1,3}|1{1,3}|l{1,3}|ii1|i1|1i|il|li|iil|lii|ll|Ill|III|II|I)\s*\)\s*(_[_\s]*)?')


def stem_with_blanks(rows, nblank, left):
    """rows: stem rows; returns stem text with blanks"""
    if nblank > 1:
        txt = fixocr(' '.join(r['t'] for r in rows))
        txt = re.sub(r'_[_\s]*', ' ', txt)
        k = [0]
        def rep(m):
            k[0] += 1
            return f"({['i', 'ii', 'iii'][k[0] - 1] if k[0] <= 3 else '?'}) _____ "
        txt = ROMAN_RE.sub(rep, txt)
        txt = re.sub(r'\s+([,.;:!?])', r'\1', re.sub(r'\s+', ' ', txt)).strip()
        return txt, k[0]
    # single blank
    toks = []  # list of strings, with '_____' inserted
    cands = []
    right = max(r['x1'] for r in rows)
    for ri, r in enumerate(rows):
        ws = r['w']
        if ri > 0 and ws[0][0] - left > 45:
            cands.append((ws[0][0] - left, len(toks)))
        for i, w in enumerate(ws):
            if re.fullmatch(r'_+', w[4]):
                cands.append((1e6, len(toks))); continue
            if i > 0:
                g = w[0] - ws[i - 1][2]
                if g > 30: cands.append((g, len(toks)))
            toks.append(w[4])
        if ri < len(rows) - 1:
            nxt = rows[ri + 1]['w'][0]
            room = right - r['x1']
            if room > 70 + (nxt[2] - nxt[0]):
                cands.append((room - (nxt[2] - nxt[0]), len(toks)))
    if cands:
        pos = max(cands)[1]
    else:
        pos = len(toks)
        if toks and toks[-1].endswith('.'):
            toks[-1] = toks[-1][:-1]; toks.append('.')  # blank before final period handled below
            pos = len(toks) - 1
    toks.insert(pos, '_____')
    txt = fixocr(' '.join(toks))
    txt = re.sub(r'\s+([,.;:!?])', r'\1', txt)
    return txt, 1


def strip_marker(ws):
    while ws and (ws[0][4] in MARKERS or re.fullmatch(r'[^\w"\'(]{1,2}', ws[0][4])):
        ws = ws[1:]
    return ws


def extract_tc_se(pg, q):
    H, W = pg['H'], pg['W']
    rows = rows_of(page_words(pg))
    # instruction rows: indented ~120 at the top, matching instruction text
    i = 0
    while i < len(rows) and (INSTR_TC.match(rows[i]['t']) or (rows[i]['x0'] > 100 and rows[i]['y'] < 0.22 * H)):
        i += 1
    rows = rows[i:]
    if not rows: return None, 'no rows'
    left = rows[0]['x0']
    stem = [rows[0]]
    for r in rows[1:]:
        if r['y'] - stem[-1]['y'] < 60 and r['x0'] < left + 400 and not r['t'].startswith('Blank'):
            stem.append(r)
        else:
            break
    rest = [r for r in rows[len(stem):]]
    t = q['t']
    nb = q['k'] if t == 'tc' else 1
    stxt, found = stem_with_blanks(stem, nb, left)
    if found != nb: return None, f'blank count {found} != {nb}'
    rec = {'stem': stxt}
    if t == 'tc':
        hdr = next((r for r in rest if 'Blank' in r['t'].replace(' ', '')), None)
        if not hdr: return None, 'no Blank header'
        cols = []
        for w in hdr['w']:
            if w[4].startswith('Blank') or w[4].startswith('BIank'):
                cols.append([w[0], w[2]])
            elif cols:
                cols[-1][1] = max(cols[-1][1], w[2])
        if len(cols) != nb: return None, f'{len(cols)} header columns'
        centers = [(a + b) / 2 for a, b in cols]
        body = [r for r in rest if r['y'] > hdr['y'] + 10]
        grid = []
        for r in body:
            cells = [[] for _ in cols]
            for w in r['w']:
                if re.fullmatch(r'[^\w]{1,2}', w[4]): continue
                c = min(range(len(cols)), key=lambda j: abs((w[0] + w[2]) / 2 - centers[j]))
                cells[c].append(w[4])
            if any(cells): grid.append([fixocr(' '.join(c)) for c in cells])
        # merge rows where some cells empty into previous (wrapped entries)
        merged = []
        for g in grid:
            if merged and sum(1 for c in g if c) < nb and len(merged) >= 1 and not all(merged[-1]) is False:
                if sum(1 for c in g if c) <= nb - 1 and len(merged) == 3:
                    merged[-1] = [(a + ' ' + b).strip() for a, b in zip(merged[-1], g)]; continue
            merged.append(g)
        if len(merged) != 3 or not all(all(c for c in g) for g in merged):
            return None, f'grid {len(merged)} rows'
        rec['blanks'] = [[merged[r][c] for r in range(3)] for c in range(nb)]
    else:
        n = 6 if t == 'se' else 5
        ch = []
        for r in rest:
            ws = strip_marker(r['w'])
            tx = fixocr(' '.join(w[4] for w in ws))
            if not tx or re.fullmatch(r'[\W_]+', tx): continue
            ch.append(tx)
        if len(ch) != n: return None, f'{len(ch)} choices'
        rec['choices'] = ch
    return rec, None


# ---------------- RC ----------------
INSTR_RC = re.compile(r'^Consider each of the', re.I)


def para_join(lines):
    out = ''
    for l in lines:
        if out.endswith('-') and not out.endswith(' -') and l[:1].islower():
            out = out[:-1] + l if not re.search(r'[a-z]-$', out[-3:]) or True else out + l
            # keep compound hyphen when the next part is a word that usually stays hyphenated: we cannot know; keep hyphen for safety
        else:
            out = (out + ' ' + l).strip()
    return out


def join_lines(lines):
    out = ''
    for l in lines:
        if out.endswith('-'):
            out = out + l  # keep hyphen: compound words like nineteenth-century are common in passages
        else:
            out = (out + ' ' + l).strip()
    return fixocr(out)


def extract_passage(pg):
    W = pg['W']
    mid = W * 0.5
    ws = [w for w in page_words(pg) if w[2] < mid + 10]
    rows = rows_of(ws)
    rows = [r for r in rows if not re.fullmatch(r'[\W_]{1,3}', r['t'])]
    if not rows: return None
    left = statistics.median(r['x0'] for r in rows)
    sp = [b['y'] - a['y'] for a, b in zip(rows, rows[1:])]
    med = statistics.median(sp) if sp else 30
    paras, cur = [], []
    for i, r in enumerate(rows):
        if cur and (r['y'] - rows[i - 1]['y'] > 1.5 * med or r['x0'] - left > 18):
            paras.append(cur); cur = []
        cur.append(r['t'])
    if cur: paras.append(cur)
    return [join_lines(p) for p in paras]


def extract_rc(pg, q):
    W = pg['W']
    mid = W * 0.5
    ws = [w for w in page_words(pg) if w[0] > mid - 10]
    rows = rows_of(ws, tol=12)
    rows = [r for r in rows if r['t'].strip()]
    if not rows: return None, 'no right panel'
    # marker detection: row whose first word is a marker or tiny glyph and text indented
    text_x = []
    for r in rows:
        w0 = r['w'][0]
        r['marker'] = w0[4] in MARKERS or bool(re.fullmatch(r'[^\w\s]{1,2}', w0[4])) or (len(w0[4]) == 1 and w0[2] - w0[0] < 18)
        r['w2'] = strip_marker(r['w']) if r['marker'] else r['w']
        if not r['w2']: r['tx0'] = None
        else: r['tx0'] = r['w2'][0][0]
    rows = [r for r in rows if r['w2'] or r['marker']]
    # merge marker-only rows into the next text row (marker sits slightly above or below)
    starts = set()
    clean = []
    for i, r in enumerate(rows):
        if not r['w2']:
            # find nearest text row within 25pt
            best = min((j for j in range(len(rows)) if rows[j]['w2']), key=lambda j: abs(rows[j]['y'] - r['y']), default=None)
            if best is not None and abs(rows[best]['y'] - r['y']) < 30: starts.add(id(rows[best]))
            continue
        if r['marker']: starts.add(id(r))
        clean.append(r)
    rows = clean
    if not rows: return None, 'empty'
    px = min(r['tx0'] for r in rows)
    instr, prompt, choices = [], [], []
    i = 0
    if INSTR_RC.match(rows[0]['t']):
        while i < len(rows):
            instr.append(' '.join(w[4] for w in rows[i]['w2'])); i += 1
            if instr[-1].rstrip().endswith('apply.'): break
    deep = px + 30
    ch_rows = []
    while i < len(rows):
        r = rows[i]
        if id(r) in starts or r['tx0'] > deep:
            break
        prompt.append(' '.join(w[4] for w in r['w2'])); i += 1
    ch_rows = rows[i:]
    sp = [b['y'] - a['y'] for a, b in zip(ch_rows, ch_rows[1:])]
    med = min(sp) if sp else 35
    for j, r in enumerate(ch_rows):
        t = ' '.join(w[4] for w in r['w2'])
        new = (id(r) in starts) or not choices or (r['y'] - ch_rows[j - 1]['y'] > 1.55 * max(med, 30))
        if new: choices.append([t])
        else: choices[-1].append(t)
    rec = {'prompt': join_lines(prompt)}
    if instr: rec['instr'] = fixocr(' '.join(instr))
    if q['t'] != 'sent':
        rec['choices'] = [join_lines(c) for c in choices]
        n = len(rec['choices'])
        if q['t'] == 'mc' and n != 3: return None, f'mc {n} choices'
        if q['t'] == 'sc' and not (3 <= n <= 5): return None, f'sc {n} choices'
        if q['t'] == 'sc' and q.get('k') and n != q['k'] and q['k'] != 5: return None, f'sc {n} vs k {q["k"]}'
    if not rec['prompt'] and not rec.get('instr'): return None, 'no prompt'
    return rec, None


def main():
    bank = json.load(open('/tmp/site/bank.json'))
    out, stats, why = {}, collections.defaultdict(collections.Counter), collections.Counter()
    for src, fn in FILES.items():
        P = bb.load(fn)
        passages = {}
        for qid, q in bank['Q'].items():
            if q['s'] != src: continue
            pg = P[q['p'] - 1]
            try:
                if src in ('RS', 'RL'):
                    rec, err = extract_rc(pg, q)
                    if rec is not None:
                        key = (q['g'],)
                        ps = extract_passage(pg)
                        if not ps or sum(len(p) for p in ps) < 200:
                            rec, err = None, 'short passage'
                        else:
                            rec['passage'] = ps
                else:
                    rec, err = extract_tc_se(pg, q)
            except Exception as e:
                rec, err = None, 'error ' + repr(e)[:80]
            if rec is None:
                out[qid] = {'fallback': True, 'why': err}; stats[src]['fail'] += 1; why[(src, re.sub(r'\d+', 'N', err))] += 1
            else:
                out[qid] = rec; stats[src]['ok'] += 1
    json.dump(out, open('/home/user/vtx/verbal.json', 'w'), ensure_ascii=False)
    for s, c in stats.items():
        print(s, dict(c), f"{100 * c['ok'] / (c['ok'] + c['fail']):.1f}%")
    for k, v in why.most_common(25): print(v, k)


if __name__ == '__main__':
    main()
