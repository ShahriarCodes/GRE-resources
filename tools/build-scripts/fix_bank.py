"""Hand fixes for questions merge.py could not convert or keyed wrongly.
Run after merge.py, from the repo root: python3 tools/build-scripts/fix_bank.py
Safe to run more than once."""
import json, re

bank = json.load(open('bank.json'))
Q, P = bank['Q'], bank['passages']
T = {}
for f in ('quant', 'reading'):
    for line in open(f'tools/transcriptions/{f}.jsonl'):
        d = json.loads(line)
        T.setdefault(d['id'], d)


def split_sents(par):
    return [s for s in re.split(r'(?:(?<=[.!?])|(?<=[.!?]["”’)]))\s+(?=["“‘(]?[A-Z0-9])', par.strip()) if s]


# The key pointed past the last choice. 550 of 1,200 is 46%, so only choice A must be true.
d = T['CH-0-2-8']
Q['CH-0-2-8'].update(t='mc', k=3, a='A', c={k: d[k] for k in ('stem', 'table', 'choices')})

# Select-in-passage question that was typed as multiple choice, plus its sibling.
d1, d2 = T['RS-86-1-182'], T['RS-86-2-183']
if d1['passage'] not in P:
    P.append(d1['passage'])
pi = P.index(d1['passage'])
Q['RS-86-1-182'].pop('k', None)
Q['RS-86-1-182'].update(t='sent', a='4', c={'prompt': d1['prompt'], 'passage': pi, 'sents': [split_sents(p) for p in d1['passage']]})
Q['RS-86-2-183']['c'] = {'prompt': d2['prompt'], 'instr': d2['instr'], 'passage': pi, 'choices': d2['choices']}

# Listed as numeric entry but the page shows choices, so the key was a number and not a letter.
for qid, key in {'QB-49-14-679': 'AFG', 'QB-73-14-1003': 'C', 'QB-73-16-1005': 'ABCEF'}.items():
    Q[qid]['a'] = key
    Q[qid]['c'].pop('ne', None)

# Double blank question stored as single choice with no key, so it had nothing to click.
Q['T2-10-5-61'].update(t='tc', k=2, a='CC')

json.dump(bank, open('bank.json', 'w'), separators=(',', ':'), ensure_ascii=False)
