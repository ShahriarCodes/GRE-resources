import re, html
def load(fn):
    s = open(f'/tmp/bbox/{fn}.html').read()
    parts = s.split('<page ')[1:]
    pages = []
    for p in parts:
        m = re.match(r'width="([\d.]+)" height="([\d.]+)"', p)
        W, H = float(m.group(1)), float(m.group(2))
        lines = []
        for lm in re.finditer(r'<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</line>', p, re.S):
            words = [(float(a), float(b), float(c), float(d), html.unescape(w)) for a, b, c, d, w in
                     re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', lm.group(5))]
            if words: lines.append({'x0': float(lm.group(1)), 'y0': float(lm.group(2)), 'x1': float(lm.group(3)), 'y1': float(lm.group(4)), 'w': words, 't': ' '.join(w[4] for w in words)})
        pages.append({'W': W, 'H': H, 'lines': lines})
    return pages
