import json, glob, re, io, base64, collections
from PIL import Image
bank = json.load(open('/mnt/project-files/gre-practice-app/bank_images_only.json')); Q = bank['Q']
QT = {}
for f in glob.glob('/home/user/qtx/out_*.jsonl'):
    if 'pilot' in f: continue
    for l in open(f):
        if l.strip(): d = json.loads(l); QT[d['id']] = d
VT = {}
for f in glob.glob('/home/user/vtx/vout_*.jsonl'):
    for l in open(f):
        if l.strip(): d = json.loads(l); VT[d['id']] = d
VX = json.load(open('/home/user/vtx/verbal.json'))
# raw sentence answers from source
BASE = '/mnt/project-files/gre-json/02_KMF_Exclusive_Files_by_Gremlin_s_GRE/'
raw = {}
for key, fn in [('RS', 'RC_Two_Questions_Short_135'), ('RL', 'RC_Three_Questions_Long_62')]:
    d = json.load(open(BASE + fn + '.json'))
    for gi, g in enumerate(d['groups']):
        for q in g['questions']:
            raw[f"{key}-{gi}-{q.get('number')}-{q['page']}"] = q.get('answer') or ''
stats = collections.Counter()
# figures
FIG = [dict()]; figref = {}
def addfig(qid, boxes):
    im = Image.open(f'/home/user/qpages/{qid}.png').convert('L'); W, H = im.size
    refs = []
    for n, b in enumerate(boxes):
        x0, y0, x1, y1 = [max(0, min(1, v)) for v in b]
        if x1 <= x0 or y1 <= y0: continue
        p = 0.015
        crop = im.crop((int(max(0, x0 - p) * W), int(max(0, y0 - p) * H), int(min(1, x1 + p) * W), int(min(1, y1 + p) * H)))
        buf = io.BytesIO(); crop.save(buf, 'WEBP', quality=60)
        if len(FIG[-1]) >= 60: FIG.append({})
        k = f'{qid}_{n}'; FIG[-1][k] = 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode()
        refs.append([len(FIG) - 1, k, round(crop.height / crop.width, 4), crop.width])
    return refs
def split_sents(par):
    s = re.split(r'(?:(?<=[.!?])|(?<=[.!?]["”’)]))\s+(?=["“‘(]?[A-Z0-9])', par.strip())
    return [x for x in s if x]
drop = set()
for qid, q in Q.items():
    src = q['s']
    if src in ('QB', 'QC', 'CH'):
        d = QT.get(qid)
        if not d: stats['q_missing'] += 1; continue
        if d.get('skip'): drop.add(qid); continue
        c = {'stem': d.get('stem', '')}
        for k in ('qa', 'qb', 'table', 'figpos', 'flag'):
            if d.get(k): c[k] = d[k]
        if d.get('figure'):
            f = d['figure']; boxes = f if isinstance(f[0], list) else [f]
            c['fig'] = addfig(qid, boxes)
        if 'qa' in d:
            if q['t'] != 'qc': stats['to_qc'] += 1
            q['t'] = 'qc'; q['k'] = 4
            if q['a'] and (len(q['a']) != 1 or q['a'] > 'D'): q['a'] = None
        elif d.get('ne') or q['t'] == 'ne':
            if q['t'] != 'ne': stats['ne_mismatch'] += 1
            c['ne'] = d.get('ne') or {'kind': 'single'}
            if q['t'] != 'ne' and q['a'] and not re.match(r'^-?[\d./]+$', q['a']): c.pop('ne'); c['choices'] = d.get('choices') or []
            else: q['t'] = 'ne'
        if d.get('choices') and 'qa' not in d:
            c['choices'] = d['choices']
            n = len(d['choices'])
            multi = d.get('marker') == 'checkbox' or (q['a'] and len(q['a']) > 1)
            q['t'] = 'mc' if multi else 'sc'; q['k'] = n
            if q['a'] and max(q['a']) > 'ABCDEFGHI'[n - 1]: stats['ans_out_of_range'] += 1; c = None
        if c: q['c'] = c; stats['quant_text'] += 1
    else:
        d = VT.get(qid)
        if d and d.get('skip'): drop.add(qid); continue
        if src in ('RS', 'RL'):
            if not d: stats['rc_missing'] += 1; continue
            c = {'prompt': d.get('prompt', '')}
            if d.get('instr'): c['instr'] = d['instr']
            c['passage'] = d.get('passage')
            if d.get('choices'):
                c['choices'] = d['choices']; n = len(d['choices'])
                multi = d.get('marker') == 'checkbox' or (q['a'] and len(q['a']) > 1)
                if q['t'] == 'sent': stats['sent_but_choices'] += 1; continue
                q['t'] = 'mc' if multi else 'sc'; q['k'] = n
                if q['a'] and max(q['a']) > 'ABCDEFGHI'[n - 1]: stats['rc_ans_range'] += 1; continue
            else:
                if q['t'] != 'sent': stats['nochoice_not_sent'] += 1; continue
            q['c'] = c; stats['rc_text'] += 1
        else:
            r = d if d else VX.get(qid)
            if not r or r.get('fallback'): stats['tcse_fallback'] += 1; continue
            c = {'stem': r['stem']}
            if r.get('blanks'): c['blanks'] = r['blanks']
            else: c['choices'] = r['choices']
            if q['t'] == 'tc' and not r.get('blanks'): stats['tc_mismatch'] += 1; continue
            q['c'] = c; stats['tcse_text'] += 1
# resolve "same" passages per group & sentence answers
groups = collections.defaultdict(list)
for qid, q in Q.items():
    if q['s'] in ('RS', 'RL'): groups[(q['s'], qid.split('-')[1])].append(qid)
for g, ids in groups.items():
    ids.sort(key=lambda i: Q[i]['p']); last = None
    for i in ids:
        c = Q[i].get('c')
        if not c: continue
        if c['passage'] == 'same' or not c['passage']:
            if last is None: Q[i].pop('c'); stats['same_without_first'] += 1; continue
            c['passage'] = last
        else: last = c['passage']
        if Q[i]['t'] == 'sent':
            sents = [split_sents(re.sub(r'\*\*', '', p)) for p in c['passage']]
            flat = [s for p in sents for s in p]
            m = re.match(r'^\d+\w*\s+Sentence\s+(.*)', raw.get(i, ''))
            want = re.sub(r'\W', '', (m.group(1) if m else ''))[:30].lower()
            hit = [n for n, s in enumerate(flat) if want and re.sub(r'\W', '', s).lower().startswith(want[:20])]
            if hit:
                c['sents'] = sents; Q[i]['a'] = str(hit[0] + 1); stats['sent_ok'] += 1
            else: stats['sent_numeric'] += 1
# passages: dedupe storage
P = []; pidx = {}
for q in Q.values():
    c = q.get('c')
    if c and isinstance(c.get('passage'), list):
        key = json.dumps(c['passage'])
        if key not in pidx: pidx[key] = len(P); P.append(c['passage'])
        c['passage'] = pidx[key]
bank['passages'] = P
for qid in drop: Q.pop(qid, None)
for m in bank['mocks']:
    for s in m['sections']: s['q'] = [i for i in s['q'] if i in Q]
for d in bank['drills']: d['q'] = [i for i in d['q'] if i in Q]
bank['figfiles'] = len(FIG)
for n, f in enumerate(FIG): json.dump(f, open(f'/home/user/gresite/figs/f{n}.json', 'w'))
json.dump(bank, open('/home/user/gresite/bank.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print(dict(stats), 'dropped', len(drop), 'text', sum(1 for q in Q.values() if q.get('c')), '/', len(Q), 'figfiles', len(FIG))
