import json, re, os, sys, collections
BASE = '/mnt/project-files/gre-json/02_KMF_Exclusive_Files_by_Gremlin_s_GRE/'
FILES = {
 'QB': ('Quant_Base_and_Hard_74_Sections', 'KMF Quant Base and Hard (74 sections)', 'Q'),
 'QC': ('Quantitative_Comparison', 'KMF Quantitative Comparison', 'Q'),
 'CH': ('Quant_Chart_Questions', 'KMF Quant Chart Questions', 'Q'),
 'TS': ('TC_and_SE_840', 'KMF TC and SE 840', 'V'),
 'SE': ('SE_480', 'KMF SE 480', 'V'),
 'T1': ('TC_Single_Blank_240', 'KMF TC Single Blank 240', 'V'),
 'T2': ('TC_Double_Blank_240', 'KMF TC Double Blank 240', 'V'),
 'T3': ('TC_Triple_Blank_180', 'KMF TC Triple Blank 180', 'V'),
 'RS': ('RC_Two_Questions_Short_135', 'KMF RC Short Passages (135)', 'V'),
 'RL': ('RC_Three_Questions_Long_62', 'KMF RC Long Passages (62)', 'V'),
}
NUM = re.compile(r'^-?\d+(\.\d+)?(/\d+(\.\d+)?)?$')
def letters(a):
    m = re.match(r'^\s*([A-I](?:\s*,\s*[A-I])*)\b', a or '')
    return re.sub(r'[^A-I]', '', m.group(1)) if m else None

sources, Q, groups = {}, {}, collections.defaultdict(list)
issues = collections.Counter()
for key, (fn, title, measure) in FILES.items():
    d = json.load(open(BASE + fn + '.json'))
    sources[key] = {'title': title, 'url': d['source_pdf_url'], 'm': measure}
    for gi, g in enumerate(d['groups']):
        for q in g['questions']:
            if not q.get('page'): issues['nopage'] += 1; continue
            t0, a0 = q['type'], (q.get('answer') or '').strip()
            instr = (q.get('instruction') or '') + ' ' + (q.get('stem') or '')[:120] + ' ' + (q.get('raw_text') or '')[:300]
            rec = {'s': key, 'g': g.get('group'), 'gd': g.get('difficulty'), 'n': q.get('number'), 'p': q['page']}
            L = letters(a0); kind = None; k = None; ans = None
            if t0 == 'quantitative_comparison':
                kind, k, ans = 'qc', 4, (L if L and len(L) == 1 and L <= 'D' else None)
            elif t0 == 'numeric_entry' or (t0 == 'multiple_choice' and NUM.match(a0.replace(',', ''))):
                v = a0.replace(',', '').strip()
                if NUM.match(v): kind, ans = 'ne', v
                elif L and len(L) == 1: kind, k, ans = 'sc', 5, L
                else: kind = 'ne'
            elif t0 in ('multiple_choice', 'multiple_select'):
                nch = len(q.get('choices') or [])
                if t0 == 'multiple_select' or (L and len(L) > 1):
                    kind = 'mc'; k = nch if 3 <= nch <= 9 else 6
                    if L: k = max(k, ord(max(L)) - 64)
                    ans = L
                else:
                    kind, k, ans = 'sc', 5, L
            elif t0 == 'sentence_equivalence':
                kind, k = 'se', 6; ans = L if L and len(L) == 2 else None
            elif t0 == 'text_completion':
                bc = q.get('blank_count') or 1
                if bc == 1: kind, k = 'sc', 5; ans = L if L and len(L) == 1 else None
                else:
                    kind, k = 'tc', bc; ans = L if L and len(L) == bc and max(L) <= 'C' else None
            elif t0 == 'reading_comprehension':
                ms = re.match(r'^(\d+)(st|nd|rd|th)\s+Sentence', a0)
                if ms: kind, ans = 'sent', ms.group(1)
                elif re.search(r'consider each of the choices|select all that apply', instr, re.I) or (L and len(L) > 1):
                    kind, k, ans = 'mc', 3, L
                else:
                    nch = len(q.get('choices') or [])
                    kind, k, ans = 'sc', (nch if 3 <= nch <= 5 else 5), (L if L and len(L) == 1 else None)
                    if ans: k = max(k, ord(ans) - 64)
            if kind is None: issues['unknown_' + t0] += 1; continue
            rec['t'] = kind
            if k: rec['k'] = k
            rec['a'] = ans
            if ans is None: issues['noanswer'] += 1
            if q.get('explanation'): rec['x'] = q['explanation']
            qid = f"{key}-{gi}-{q.get('number')}-{q['page']}"
            if qid in Q: issues['dup'] += 1; continue
            Q[qid] = rec
            groups[(key, gi)].append(qid)

# drop KMF promo pages (no answer, page text is an ad)
print('questions', len(Q), dict(issues))
json.dump({'sources': sources, 'Q': Q, 'groups': {f'{k}|{gi}': v for (k, gi), v in groups.items()}},
          open('/tmp/build/stage1.json', 'w'))
