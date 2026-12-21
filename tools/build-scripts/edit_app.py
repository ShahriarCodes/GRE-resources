p = '/home/user/gresite/app.js'
s = open(p).read()
i = s.index("    const q = B.Q[s.q[a.qi]];\n    body = `<div class=\"tbody ${run.paused")
j = s.index("  $('test').innerHTML = head + body;")
new = '''    const q = B.Q[s.q[a.qi]];
    if (q.c && !run.orig) {
      body = `<div class="tbody ${run.paused ? 'paused' : ''}" id="tbody">${textQ(q, s.ans[q.id], true)}
       <div class="ref tref">Source: ${refHtml(q, false)} · <button class="ghost lnk" id="bOrig">View original page</button></div></div>`;
    } else {
      body = `<div class="tbody ${run.paused ? 'paused' : ''}"><div class="qa"><div><div class="qwrap"><div class="qimg ${run.zoom ? 'zoom' : ''}" id="qimg" role="img" aria-label="Question ${a.qi + 1}" style="${imgStyle(q)}"></div></div>
       <div style="margin:6px 0 0;text-align:right"><span class="mute rot" style="font-size:13px">Turn your phone sideways for bigger text. </span>${q.c ? '<button class="ghost" id="bOrig" style="min-height:36px;padding:4px 10px;font-size:14px">Back to text view</button> ' : ''}<button class="ghost" id="bZoom" style="min-height:36px;padding:4px 10px;font-size:14px">${run.zoom ? 'Fit to width' : 'Enlarge'}</button></div></div>
       <div class="side">${answerPanel(q, s.ans[q.id])}
       <div class="ref">Source: ${refHtml(q, false)}</div></div></div></div>`;
    }
  }
'''
s = s[:i] + new + s[j:]
a = "  $('test').innerHTML = head + body;\n  bindTest();\n  prefetch();"
assert a in s
s = s.replace(a, "  const keep = $('pass')?.scrollTop;\n  $('test').innerHTML = head + body;\n  typeset($('test')); loadFigs($('test'));\n  if (keep && $('pass')) $('pass').scrollTop = keep;\n  bindTest();\n  prefetch();")
a = "  on('bZoom', () => { run.zoom = !run.zoom; renderQ(); });"
assert a in s
s = s.replace(a, a + "\n  on('bOrig', () => { run.orig = !run.orig; renderQ(); });")
i = s.index("  for (const b of document.querySelectorAll('.opts button, .blank button')) b.onclick = () => {")
j = s.index("  const ne = $('neIn');")
s = s[:i] + '''  for (const b of document.querySelectorAll('#test [data-v]')) b.onclick = () => {
    const x = b.dataset.v; let v = s.ans[q.id];
    if (q.t === 'sc' || q.t === 'qc') v = v === x ? '' : x;
    else if (q.t === 'mc' || q.t === 'se') { const set = new Set((v || '').split('').filter(Boolean)); set.has(x) ? set.delete(x) : set.add(x); v = [...set].sort().join(''); }
    else if (q.t === 'tc') { v = [...(v || Array(q.k).fill(null))]; const bi = +b.dataset.b; v[bi] = v[bi] === x ? null : x; }
    setAns(v); markSel(q, s.ans[q.id]);
  };
  for (const sp of document.querySelectorAll('#test [data-sent]')) { const pick = () => { const v = s.ans[q.id] === sp.dataset.sent ? '' : sp.dataset.sent; setAns(v); markSel(q, s.ans[q.id]); }; sp.onclick = pick; sp.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }; }
  const fa = $('fracA'), fb = $('fracB');
  if (fa) { const up = () => setAns(fa.value.trim() || fb.value.trim() ? fa.value.trim() + '/' + fb.value.trim() : ''); fa.addEventListener('input', up); fb.addEventListener('input', up); }
''' + s[j:]
helpers = open('/home/user/helpers.js').read()
s = s.replace("function answerPanel(q, v) {", helpers + "function answerPanel(q, v) {", 1)
a = '''<td><details data-q="${qid}"><summary>View</summary><div class="xp">${refHtml(q, true)}</div>${q.x ? `<div class="xp"><b>Explanation:</b> ${esc(q.x)}</div>` : ''}<div class="qimg" style="${imgStyle(q)};margin-top:6px"></div></details></td></tr>`;'''
assert a in s
s = s.replace(a, '''<td><details data-q="${qid}"><summary>View</summary><div class="xp">${refHtml(q, true)}</div>${q.x ? `<div class="xp"><b>Explanation:</b> ${esc(q.x)}</div>` : ''}${q.c ? `<div class="rv">${textQ(q, s.ans[qid], false)}</div><details><summary>Original page</summary><div class="qimg" style="${imgStyle(q)};margin-top:6px"></div></details>` : `<div class="qimg" style="${imgStyle(q)};margin-top:6px"></div>`}</details></td></tr>`;''')
a = "  $('bCopy').onclick = () => copyMissed([a]);"
assert a in s
s = s.replace(a, a + "\n  for (const d of document.querySelectorAll('details[data-q]')) d.addEventListener('toggle', () => { if (d.open && !d.dataset.done) { d.dataset.done = 1; typeset(d); loadFigs(d); } });")
open(p, 'w').write(s)
print('ok')
