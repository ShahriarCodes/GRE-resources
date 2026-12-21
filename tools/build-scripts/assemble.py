import json, collections
d = json.load(open('/tmp/build/stage1.json')); Q = d['Q']; G = d['groups']
def gk(prefix): return [k for k in G if k.startswith(prefix + '|')]
def diff(k): return Q[G[k][0]]['gd']
used = set()
# quant pairs
qb = gk('QB'); pairs = [(qb[i], qb[i+1]) for i in range(0, len(qb), 2)]
# verbal pools
ts = [k for k in gk('TS') if len(G[k]) >= 6]
tsMed = [k for k in ts if diff(k) == 'Medium']; tsHard = [k for k in ts if diff(k) == 'Hard']
L = [k for k in gk('RL') if len(G[k]) == 3]; S = [k for k in gk('RS') if len(G[k]) == 2]
order = {'Easy': 0, 'Medium': 1, 'Hard': 2, None: 1}
Lh = [k for k in L if diff(k) == 'Hard'] + [k for k in L if diff(k) == 'Medium']   # for S2, take from front
Le = [k for k in L if diff(k) == 'Easy'] + [k for k in L if diff(k) == 'Medium'][::-1]  # for S1, from front
Sh = sorted(S, key=lambda k: -order[diff(k)]); Se = sorted(S, key=lambda k: order[diff(k)])
NV = 33; LLS = set(round(i * NV / 13) for i in range(13))
def take(pool):
    while pool:
        k = pool.pop(0)
        if k not in used: used.add(k); return k
    raise SystemExit('pool empty')
def qs(keys): return [q for k in keys for q in G[k]]
def secs(measure, n, which):
    base = {('V', 1): (18, 12), ('V', 2): (23, 15), ('Q', 1): (21, 12), ('Q', 2): (26, 15)}[(measure, which)]
    return round(base[0] * 60 * n / base[1])
mocks = []
for i, (q1, q2) in enumerate(pairs):
    used.update([q1, q2])
    Q1 = {'m': 'Q', 'n': 1, 'q': qs([q1])}; Q2 = {'m': 'Q', 'n': 2, 'q': qs([q2])}
    secl = []
    if i < NV:
        v1 = [take(tsMed), take(Le), take(Se)]
        v2 = [take(tsHard)] + ([take(Lh), take(Lh), take(Sh)] if i in LLS else [take(Sh) for _ in range(4)])
        V1 = {'m': 'V', 'n': 1, 'q': qs(v1)}; V2 = {'m': 'V', 'n': 2, 'q': qs(v2)}
        secl = [V1, Q1, V2, Q2] if i % 2 == 0 else [Q1, V1, Q2, V2]
    else:
        secl = [Q1, Q2]
    for s in secl: s['sec'] = secs(s['m'], len(s['q']), s['n'])
    mocks.append({'id': f'M{i+1:02d}', 'title': f'Practice test {i+1}' + ('' if i < NV else ' (Quant only)'), 'sections': secl})
# drills
drills = []
def add(src, label, keys, measure):
    q = qs(keys); per = 90 if measure == 'V' else 105
    drills.append({'id': 'D-' + keys[0].replace('|', '-'), 'src': src, 'title': label, 'm': measure, 'q': q, 'sec': per * len(q)})
for src, lab in [('SE', 'SE set'), ('T1', 'TC single set'), ('T2', 'TC double set'), ('T3', 'TC triple set'), ('QC', 'QC set'), ('CH', 'Chart set')]:
    for j, k in enumerate(gk(src)): add(src, f'{lab} {j+1}', [k], d['sources'][src]['m'])
rest = [k for k in ts if k not in used]
for j, k in enumerate(rest): add('TS', f'TC/SE {diff(k)} set {G[k] and k.split("|")[1]}', [k], 'V')
for src in ('RS', 'RL'):
    left = [k for k in gk(src) if k not in used]
    step = 5 if src == 'RS' else 3
    for j in range(0, len(left), step):
        add(src, f'RC {"short" if src=="RS" else "long"} leftovers {j//step+1}', left[j:j+step], 'V')
print('mocks', len(mocks), 'drills', len(drills), collections.Counter(x['src'] for x in drills))
print('mock sizes', collections.Counter(tuple((s['m'], len(s['q'])) for s in m['sections']) for m in mocks))
json.dump({'mocks': mocks, 'drills': drills}, open('/tmp/build/stage2.json', 'w'))
