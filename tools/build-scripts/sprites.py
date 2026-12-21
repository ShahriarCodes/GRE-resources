import json, os, glob, sys
from PIL import Image
st1 = json.load(open('/tmp/build/stage1.json')); st2 = json.load(open('/tmp/build/stage2.json'))
Q = st1['Q']; FILES = {'QB':'Quant_Base_and_Hard_74_Sections','QC':'Quantitative_Comparison','CH':'Quant_Chart_Questions','TS':'TC_and_SE_840','SE':'SE_480','T1':'TC_Single_Blank_240','T2':'TC_Double_Blank_240','T3':'TC_Triple_Blank_180','RS':'RC_Two_Questions_Short_135','RL':'RC_Three_Questions_Long_62'}
OUT = '/tmp/site/img'; os.makedirs(OUT, exist_ok=True)
W = 1100; PER = 10
def pagefile(fn, p):
    for c in glob.glob(f'/tmp/render/{fn}/p-*{p}.png'):
        if int(c.split('-')[-1][:-4]) == p: return c
    raise FileNotFoundError(fn, p)
sprites = []; total = 0
for key, fn in FILES.items():
    qids = sorted([k for k, q in Q.items() if q['s'] == key], key=lambda k: Q[k]['p'])
    for i in range(0, len(qids), PER):
        chunk = qids[i:i+PER]; ims = []
        for k in chunk:
            im = Image.open(pagefile(fn, Q[k]['p'])).convert('L')
            w, h = im.size
            top = int(h * (0.041 if key == 'QB' else 0.11))
            im = im.crop((0, top, w, h))
            im = im.resize((W, round(im.height * W / w)), Image.LANCZOS)
            ims.append(im)
        H = sum(i.height for i in ims)
        sheet = Image.new('L', (W, H), 255); y = 0
        name = f'{key}{i//PER:03d}.webp'
        for k, im in zip(chunk, ims):
            sheet.paste(im, (0, y))
            pct = 0 if H == im.height else round(y / (H - im.height) * 100, 4)
            Q[k]['i'] = [len(sprites), pct, round(im.height / W, 4)]
            y += im.height
        sheet.save(f'{OUT}/{name}', quality=45, method=4)
        total += os.path.getsize(f'{OUT}/{name}')
        sprites.append(name)
    print(key, 'done', len(sprites), round(total/1e6, 1), 'MB', flush=True)
bank = {'sources': st1['sources'], 'sprites': sprites, 'Q': Q, 'mocks': st2['mocks'], 'drills': st2['drills']}
json.dump(bank, open('/tmp/site/bank.json', 'w'), separators=(',', ':'))
print('bank', os.path.getsize('/tmp/site/bank.json'))
