{
// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = 'grePrep.v1';
const LET = 'ABCDEFGHI';
const ROMAN = ['(i)', '(ii)', '(iii)'];
const QC_TXT = ['Quantity A is greater', 'Quantity B is greater', 'The two quantities are equal', 'The relationship cannot be determined'];
const fmt = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return m + ':' + String(r).padStart(2, '0'); };
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

let B = null;            // bank
let S = loadStore();     // persisted store
let run = null;          // live test state
let timerId = null;

function loadStore() {
  try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.v === 1) return s; } catch (e) {}
  return { v: 1, exam: '', examAt: 0, att: {}, cur: null };
}
function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }

// ---------- question helpers ----------
function testById(id) { return B.mocks.find(m => m.id === id) || B.drills.find(d => d.id === id); }
function isMock(id) { return id.startsWith('M'); }
function num(s) {
  s = String(s ?? '').replace(/,/g, '').trim(); if (!s) return NaN;
  if (s.includes('/')) { const [a, b] = s.split('/').map(Number); return b ? a / b : NaN; }
  return Number(s);
}
function grade(q, v) {
  if (q.a == null) return null;
  if (v == null || v === '' ) return false;
  switch (q.t) {
    case 'sc': case 'qc': return v === q.a;
    case 'mc': case 'se': return v === [...q.a].sort().join('');
    case 'tc': return Array.isArray(v) && v.join('') === q.a;
    case 'ne': { const x = num(v), y = num(q.a); return isFinite(x) && Math.abs(x - y) < 1e-6 * Math.max(1, Math.abs(y)); }
    case 'sent': return String(parseInt(v)) === String(q.a);
  }
  return false;
}
function showAns(q, v) {
  if (v == null || v === '') return '–';
  if (q.t === 'tc') return Array.isArray(v) ? v.map(x => x || '?').join(', ') : '–';
  if (q.t === 'mc' || q.t === 'se') return v.split('').join(', ');
  if (q.t === 'sent') return 'sentence ' + v;
  return v;
}
function keyAns(q) {
  if (q.a == null) return 'no key';
  if (q.t === 'tc') return q.a.split('').join(', ');
  if (q.t === 'mc' || q.t === 'se') return [...q.a].sort().join(', ');
  if (q.t === 'sent') return 'sentence ' + q.a;
  return q.a;
}
const TYPE = { sc: 'Single choice', qc: 'Quant comparison', mc: 'Select all', se: 'Sentence equiv.', tc: 'Text completion', ne: 'Numeric entry', sent: 'Select sentence' };
function typeName(q) { if (q.t === 'sc' && B.sources[q.s].m === 'V') return q.s.startsWith('R') ? 'Reading' : 'Text completion'; return TYPE[q.t]; }
function refText(q, full) {
  const src = B.sources[q.s];
  const grp = q.s.startsWith('R') ? 'Passage ' + q.g : 'Section ' + q.g;
  return `${src.title} · ${grp}${full && q.gd ? ' (' + q.gd + ')' : ''} · Q${q.n} · PDF page ${q.p}`;
}
function refHtml(q, full) { return `${esc(refText(q, full))} · <a href="${esc(B.sources[q.s].url)}" target="_blank" rel="noopener">open PDF</a>`; }
function imgStyle(q) {
  const [si, y, ar] = q.i;
  return `background-image:url('img/${B.sprites[si]}');background-position:0 ${y}%;aspect-ratio:1/${ar}`;
}

// ---------- boot ----------
async function boot() {
  try {
    const r = await fetch('bank.json');
    const reader = r.body.getReader(); const parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; $('pace').textContent = `Loading the question bank… ${(got / 1e6).toFixed(1)} MB`; }
    const blob = new Blob(parts); B = JSON.parse(await blob.text());
  } catch (e) { $('pace').textContent = 'Could not load the question bank. Reload the page.'; return; }
  for (const [id, q] of Object.entries(B.Q)) q.id = id;
  $('examDate').value = S.exam || '';
  $('examDate').addEventListener('change', e => { S.exam = e.target.value; S.examAt = Date.now(); save(); renderHome(); pushSettings(); });
  for (const [b, p] of [['tabMocks', 'pMocks'], ['tabDrills', 'pDrills'], ['tabStats', 'pStats']])
    $(b).addEventListener('click', () => { for (const x of ['tabMocks', 'tabDrills', 'tabStats']) $(x).setAttribute('aria-selected', x === b); for (const x of ['pMocks', 'pDrills', 'pStats']) $(x).classList.toggle('hide', x !== p); });
  renderHome();
  initSync();
}

// ---------- home ----------
function attScore(a) {
  const out = {};
  for (const s of a.sections) {
    const k = s.m; out[k] = out[k] || { c: 0, n: 0 };
    for (const id of s.q) { const g = grade(B.Q[id], s.ans[id]); if (g !== null) { out[k].n++; if (g) out[k].c++; } }
  }
  return out;
}
function scoreLine(a) { const s = attScore(a); return ['V', 'Q'].filter(k => s[k]).map(k => `${k === 'V' ? 'Verbal' : 'Quant'} ${s[k].c}/${s[k].n}`).join(' · '); }
function renderHome() {
  const done = id => S.att[id]?.finished;
  const mDone = B.mocks.filter(m => done(m.id)).length, dDone = B.drills.filter(d => done(d.id)).length;
  $('kMocks').textContent = `${mDone}/${B.mocks.length}`; $('kDrills').textContent = `${dDone}/${B.drills.length}`;
  let days = null;
  if (S.exam) { days = Math.round((parseDate(S.exam) - today()) / 864e5); $('kDays').textContent = days; } else $('kDays').textContent = '–';
  const left = B.mocks.length - mDone;
  if (days == null) $('pace').innerHTML = 'Set your exam date to see the pace you need.';
  else if (days <= 0) $('pace').innerHTML = 'Exam day has passed or is today.';
  else {
    const buffer = Math.max(1, days - 3); // last 3 days: rest, no new mocks
    const perWeek = left / (buffer / 7);
    $('pace').innerHTML = `${left} practice tests left in ${days} days. Finishing them all by 3 days before the exam means <b>${perWeek.toFixed(1)} tests a week</b> (about ${(perWeek * 2.6).toFixed(0)} hours of testing plus the same again for review).`;
  }
  // resume
  if (S.cur && S.att[S.cur] && !S.att[S.cur].finished) {
    const t = testById(S.cur);
    $('resume').innerHTML = `<div class="note"><b>${esc(t.title)}</b> is still open. <button class="pri" id="btnResume">Resume</button> <button class="ghost" id="btnAbandon">Discard it</button></div>`;
    $('btnResume').onclick = () => startRun(S.cur, true);
    $('btnAbandon').onclick = () => confirmBox('Discard this attempt?', 'Your answers in it will be lost.', 'Discard', () => { delete S.att[S.cur]; S.cur = null; save(); renderHome(); });
  } else $('resume').innerHTML = '';
  // mocks
  $('pMocks').innerHTML = `<div class="note">Each test is two Verbal and two Quant sections with official timing and no breaks. Quant comes from KMF Base/Hard sections (second section is always the Hard one), Verbal from KMF TC/SE and RC sets. Treat raw scores as practice signals, not as predicted GRE scores. Save the free official ETS POWERPREP tests for your final two weeks.</div>
   <div class="grid">${B.mocks.map(m => tile(m, true)).join('')}</div>`;
  // drills
  const bySrc = {};
  for (const d of B.drills) (bySrc[d.src] = bySrc[d.src] || []).push(d);
  $('pDrills').innerHTML = `<div class="note">Timed sets at test pace (90 s per Verbal question, 105 s per Quant question). The TC/SE 840 book overlaps heavily with the SE 480 and TC books, so you will meet repeats.</div>` +
    Object.entries(bySrc).map(([src, list]) => `<details class="src"><summary>${esc(B.sources[src].title)} <small>${list.filter(d => done(d.id)).length}/${list.length} done</small></summary><div class="grid">${list.map(d => tile(d, false)).join('')}</div></details>`).join('');
  for (const b of document.querySelectorAll('[data-start]')) b.onclick = () => preStart(b.dataset.start);
  for (const b of document.querySelectorAll('[data-res]')) b.onclick = () => showResults(b.dataset.res);
  renderStats();
}
function tile(t, mock) {
  const a = S.att[t.id];
  const nq = t.sections ? t.sections.reduce((x, s) => x + s.q.length, 0) : t.q.length;
  const mins = Math.round((t.sections ? t.sections.reduce((x, s) => x + s.sec, 0) : t.sec) / 60);
  let st = `${nq} questions · ${mins} min`, sc = '', btns = `<button class="pri" data-start="${t.id}">Start</button>`;
  if (a?.finished) { sc = `<div class="sc">${esc(scoreLine(a))}</div>`; st = 'Done ' + new Date(a.finished).toLocaleDateString(); btns = `<button data-res="${t.id}">Review</button><button class="ghost" data-start="${t.id}">Retake</button>`; }
  else if (a) { st = 'In progress'; btns = `<button class="pri" data-start="${t.id}">Resume</button>`; }
  return `<div class="tile ${a?.finished ? 'done' : ''}"><h3>${esc(t.title)}</h3><div class="st">${esc(st)}</div>${sc}<div class="row">${btns}</div></div>`;
}
function renderStats() {
  const fin = Object.values(S.att).filter(a => a.finished);
  if (!fin.length) { $('pStats').innerHTML = '<p class="mute">Finish a test or drill to see your accuracy by question type here.</p>'; return; }
  const by = {};
  for (const a of fin) for (const s of a.sections) for (const id of s.q) {
    const q = B.Q[id]; const g = grade(q, s.ans[id]); if (g === null) continue;
    const k = (B.sources[q.s].m === 'V' ? 'Verbal · ' : 'Quant · ') + typeName(q);
    by[k] = by[k] || { c: 0, n: 0, t: 0 }; by[k].n++; if (g) by[k].c++; by[k].t += s.time[id] || 0;
  }
  const rows = Object.entries(by).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n);
  const mocks = fin.filter(a => isMock(a.id)).sort((a, b) => a.finished - b.finished);
  $('pStats').innerHTML = `<h2 style="font-size:26px">Weakest question types first</h2>
   <div class="bars">${rows.map(([k, v]) => `<div><span>${esc(k)}</span><span class="tr"><i style="width:${(100 * v.c / v.n).toFixed(0)}%"></i></span><span>${(100 * v.c / v.n).toFixed(0)}%</span></div>`).join('')}</div>
   <div class="scroll"><table class="stack"><thead><tr><th>Type</th><th>Right</th><th>Avg time</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.c}/${v.n}</td><td>${fmt(v.t / v.n)}</td></tr>`).join('')}</tbody></table></div>
   ${mocks.length ? `<h2 style="font-size:26px;margin-top:20px">Practice test history</h2><div class="scroll"><table class="stack"><thead><tr><th>Test</th><th>Date</th><th>Verbal</th><th>Quant</th></tr></thead><tbody>${mocks.map(a => { const s = attScore(a); return `<tr><td>${esc(testById(a.id).title)}</td><td>${new Date(a.finished).toLocaleDateString()}</td><td>${s.V ? s.V.c + '/' + s.V.n : '–'}</td><td>${s.Q ? s.Q.c + '/' + s.Q.n : '–'}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
   <div class="row" style="margin-top:16px"><button id="btnCopyAll">Copy every missed question as an error log</button> <span id="copyMsg" class="mute"></span></div>`;
  $('btnCopyAll').onclick = () => copyMissed(fin);
}
function copyMissed(atts) {
  const lines = ['Test\tType\tYour answer\tKey\tSource'];
  for (const a of atts) for (const s of a.sections) for (const id of s.q) {
    const q = B.Q[id]; if (grade(q, s.ans[id]) === false) lines.push([testById(a.id).title, typeName(q), showAns(q, s.ans[id]), keyAns(q), refText(q, true)].join('\t'));
  }
  navigator.clipboard.writeText(lines.join('\n')).then(() => { const m = $('copyMsg'); if (m) m.textContent = `Copied ${lines.length - 1} rows. Paste into a spreadsheet.`; }, () => { const m = $('copyMsg'); if (m) m.textContent = 'Copy was blocked by the browser.'; });
}

// ---------- dialogs ----------
function confirmBox(title, body, ok, fn, cancel = 'Cancel') {
  $('ovl').innerHTML = `<div class="ov"><div class="dlg" role="dialog" aria-modal="true"><h2>${esc(title)}</h2><p>${body}</p><div class="row"><button id="dNo">${esc(cancel)}</button><button class="pri" id="dYes">${esc(ok)}</button></div></div></div>`;
  $('dNo').onclick = () => { $('ovl').innerHTML = ''; };
  $('dYes').onclick = () => { $('ovl').innerHTML = ''; fn(); };
  $('dYes').focus();
}
function preStart(id) {
  const t = testById(id); const a = S.att[id];
  if (a && !a.finished) return startRun(id, true);
  if (S.cur && S.cur !== id && S.att[S.cur] && !S.att[S.cur].finished) return confirmBox('Another test is open', 'Starting this one discards the open attempt.', 'Discard and start', () => { delete S.att[S.cur]; S.cur = null; preStart(id); });
  const mock = isMock(id);
  const secs = mock ? t.sections : [{ m: t.m, q: t.q, sec: t.sec }];
  const list = secs.map((s, i) => `<li>Section ${i + 1}: ${s.m === 'V' ? 'Verbal' : 'Quant'}, ${s.q.length} questions, ${fmt(s.sec)} min</li>`).join('');
  $('ovl').innerHTML = `<div class="ov"><div class="dlg" role="dialog" aria-modal="true"><h2>${esc(t.title)}</h2>
   <ul>${list}</ul>
   ${mock ? `<label style="display:flex;gap:8px;align-items:center;min-height:44px"><input type="checkbox" id="optAwa"> Start with the 30 minute Issue essay (paste a prompt from the <a href="https://www.ets.org/gre/test-takers/general-test/prepare/content/analytical-writing/issue-pool.html" target="_blank" rel="noopener">official Issue pool</a>)</label>` : ''}
   <p class="mute" style="font-size:14px">Use scratch paper. The timer keeps running if you leave the page.</p>
   ${a?.finished ? '<p><b>Retaking replaces your stored answers for this test.</b> Your old score stays in the history line.</p>' : ''}
   <div class="row"><button id="dNo">Cancel</button><button class="pri" id="dYes">Begin</button></div></div></div>`;
  $('dNo').onclick = () => { $('ovl').innerHTML = ''; };
  $('dYes').onclick = () => {
    const awa = $('optAwa')?.checked;
    $('ovl').innerHTML = '';
    const prev = a?.finished ? [...(a.prev || []), { at: a.finished, s: scoreLine(a) }] : undefined;
    const sections = secs.map(s => ({ m: s.m, q: [...s.q], limit: s.sec, used: 0, ans: {}, mark: {}, time: {} }));
    if (awa) sections.unshift({ m: 'W', q: [], limit: 1800, used: 0, ans: {}, mark: {}, time: {}, text: '', prompt: '' });
    S.att[id] = { id, started: Date.now(), finished: 0, sections, si: 0, qi: 0, pauses: 0, prev };
    S.cur = id; save();
    startRun(id, false);
  };
}

// ---------- test engine ----------
function startRun(id, resumed) {
  const a = S.att[id]; S.cur = id; save();
  run = { a, t: testById(id), last: Date.now(), paused: resumed, zoom: false };
  $('home').classList.add('hide'); $('hero').classList.add('hide'); $('test').classList.remove('hide');
  renderQ();
  clearInterval(timerId); timerId = setInterval(tick, 500);
  if (resumed) pauseDlg(true);
}
function sec() { return run.a.sections[run.a.si]; }
function tick() {
  if (!run) return;
  const now = Date.now(), dt = (now - run.last) / 1000; run.last = now;
  if (run.paused) return;
  const s = sec(); s.used += dt;
  if (s.m !== 'W') { const id = s.q[run.a.qi]; s.time[id] = (s.time[id] || 0) + dt; }
  const left = s.limit - s.used;
  const el = $('timer'); if (el) { el.textContent = run.hideT ? '' : fmt(left); el.classList.toggle('low', left < 300); }
  if (Math.floor(now / 5000) !== run.saved) { run.saved = Math.floor(now / 5000); save(); }
  if (left <= 0) { save(); endSection(true); }
}
function renderQ() {
  const a = run.a, s = sec(), total = a.sections.length;
  const head = `<div class="tbar"><span class="ttl">${esc(run.t.title)} · Section ${a.si + 1} of ${total}</span>
    ${s.m === 'Q' ? '<button id="bCalc" class="' + ($('calc').classList.contains('hide') ? '' : 'on') + '">Calculator</button>' : ''}
    ${s.m !== 'W' ? `<button id="bMark" class="${s.mark[s.q[a.qi]] ? 'on' : ''}">Mark</button><button id="bReview">Review</button>` : ''}
    <button id="bPause">Pause</button>
    ${s.m !== 'W' ? `<button id="bBack" ${a.qi === 0 ? 'disabled' : ''}>Back</button>` : ''}
    <button id="bNext" class="on">${s.m === 'W' || a.qi === s.q.length - 1 ? 'End section' : 'Next'}</button></div>
    <div class="sub"><span>${s.m === 'W' ? 'Analytical Writing: Issue task' : `${s.m === 'V' ? 'Verbal' : 'Quant'} · Question ${a.qi + 1} of ${s.q.length}`}</span>
    <span><button class="ghost" id="bHideT" style="min-height:32px;padding:2px 8px;font-size:13px">${run.hideT ? 'Show time' : 'Hide time'}</button> <span id="timer">${run.hideT ? '' : fmt(s.limit - s.used)}</span></span></div>`;
  let body;
  if (s.m === 'W') {
    body = `<div class="tbody"><div style="max-width:900px;margin:0 auto"><label for="awaP"><b>Prompt</b> (paste one from the official pool)</label>
     <textarea id="awaP" style="min-height:4em">${esc(s.prompt)}</textarea>
     <label for="awaT"><b>Your response</b> <span class="mute" id="wc"></span></label><textarea id="awaT">${esc(s.text)}</textarea></div></div>`;
  } else {
    const q = B.Q[s.q[a.qi]];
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
  const keep = $('pass')?.scrollTop;
  $('test').innerHTML = head + body;
  typeset($('test')); loadFigs($('test'));
  if (keep && $('pass')) $('pass').scrollTop = keep;
  bindTest();
  prefetch();
}
// ---------- text rendering ----------
function dollars(x) {
  // escape outside math only: a literal \$ outside $...$ becomes a span the math renderer skips
  let out = '', inM = false;
  for (let i = 0; i < x.length; i++) {
    const ch = x[i];
    if (ch === '\\' && x[i + 1] === '$') { out += inM ? '\\$' : '\u0001'; i++; continue; }
    if (ch === '\\') { out += ch + (x[i + 1] ?? ''); i++; continue; }
    if (ch === '$') inM = !inM;
    out += ch;
  }
  return out;
}
function md(t, hl) {
  t = String(t ?? '');
  const out = []; let tbl = [], para = [];
  const inline = x => esc(dollars(x)).replace(/\u0001/g, '<span class="nomath">$</span>').replace(/&lt;(\/?)(u|sup|sub|i|em|b)&gt;/g, '<$1$2>').replace(/\*\*(.+?)\*\*/g, hl ? '<mark>$1</mark>' : '<b>$1</b>');
  const flush = () => {
    if (!tbl.length) return;
    const rows = tbl.filter(r => !/^\s*\|?\s*:?-{2,}/.test(r)).map(r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    out.push(`<div class="scroll"><table class="dt"><thead><tr>${rows[0].map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    tbl = [];
  };
  const endPara = () => { if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; };
  for (const l of t.split('\n')) {
    if (/^\s*\|/.test(l)) { endPara(); tbl.push(l); continue; }
    flush();
    if (!l.trim()) endPara(); else para.push(l);
  }
  flush(); endPara();
  return out.join('');
}
const mdInline = t => md(t).replace(/^<p>|<\/p>$/g, '');
function typeset(el) {
  if (!el || !window.renderMathInElement) return;
  try { for (const c of el.querySelectorAll('.ct')) window.renderMathInElement(c, { delimiters: [{ left: '$', right: '$', display: false }], ignoredClasses: ['nomath'], macros: { '\\frac': '\\dfrac' }, throwOnError: false }); } catch (e) {}
  try { window.renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], ignoredClasses: ['nomath'], throwOnError: false }); } catch (e) {}
}
const FIGS = {};
function figHtml(q) {
  if (!q.c.fig) return '';
  return `<div class="figs">${q.c.fig.map(([f, k, ar, w]) => `<img class="fig" data-fig="${f}|${esc(k)}" alt="Figure for this question" style="aspect-ratio:1/${ar};width:${w ? Math.round(w * 1.15) + 'px' : '100%'}">`).join('')}</div>`;
}
async function loadFigs(root) {
  for (const im of root.querySelectorAll('img[data-fig]')) {
    const [f, k] = im.dataset.fig.split('|');
    try { FIGS[f] = FIGS[f] || fetch('figs/f' + f + '.json').then(r => r.json()); const d = await FIGS[f]; if (d[k]) im.src = d[k]; } catch (e) {}
  }
}
function choiceRows(list, sel, multi) {
  return `<div class="ch ${multi ? 'multi' : ''}">${list.map((t, i) => `<button class="opt ${sel(LET[i]) ? 'sel' : ''}" data-v="${LET[i]}"><span class="mk"></span><span class="ct">${mdInline(t)}</span></button>`).join('')}</div>`;
}
function textQ(q, v, live) {
  const c = q.c;
  const hint = t => `<div class="qhint">${t}</div>`;
  if (c.passage != null) {
    const P = B.passages[c.passage]; let left;
    if (q.t === 'sent' && c.sents) {
      let n = 0;
      left = c.sents.map(p => `<p>${p.map(sn => { n++; return `<span class="sn ${String(v) === String(n) ? 'sel' : ''}" data-sent="${n}" ${live ? 'tabindex="0" role="button"' : ''}>${esc(sn.replace(/\*\*/g, ''))}</span>`; }).join(' ')}</p>`).join('');
    } else left = P.map(p => md(p, true)).join('');
    let right = `${c.instr ? `<div class="instr">${md(c.instr)}</div>` : ''}<div class="prompt">${md(c.prompt)}</div>`;
    if (q.t === 'sent') right += c.sents ? hint('Click the sentence in the passage.') : `${hint('Type the number of the sentence, counting from the start of the passage.')}<input type="text" inputmode="numeric" id="neIn" value="${esc(v || '')}" autocomplete="off" aria-label="Sentence number">`;
    else right += choiceRows(c.choices, x => q.t === 'sc' ? v === x : (v || '').includes(x), q.t === 'mc') + (q.t === 'mc' ? hint('Select all that apply.') : '');
    return `<div class="rc"><div class="pass" id="pass">${left}</div><div class="qside">${right}</div></div>`;
  }
  let h = '';
  const fp = c.figpos || 'above';
  const stem = `${c.stem ? `<div class="stem">${md(c.stem)}</div>` : ''}${c.table ? md(c.table) : ''}`;
  if (fp === 'left' && c.fig) h += `<div class="split"><div>${figHtml(q)}</div><div>${stem}`;
  else h += (fp === 'above' ? figHtml(q) : '') + stem + (fp === 'below' ? figHtml(q) : '');
  if (q.t === 'qc') {
    h += `<div class="qcg"><div><h5>Quantity A</h5>${md(c.qa)}</div><div><h5>Quantity B</h5>${md(c.qb)}</div></div>` + choiceRows(QC_TXT.map(x => x + '.'), x => v === x, false);
  } else if (q.t === 'tc') {
    const arr = v || [];
    h += `<div class="blanks">${c.blanks.map((col, b) => `<div class="bcol"><h5>Blank ${ROMAN[b]}</h5>${col.map((t, i) => `<button class="bopt ${arr[b] === LET[i] ? 'sel' : ''}" data-b="${b}" data-v="${LET[i]}">${esc(t)}</button>`).join('')}</div>`).join('')}</div>`;
  } else if (q.t === 'ne') {
    const ne = c.ne || {};
    const bf = ne.before ? `<span>${mdInline(ne.before)}</span>` : '', af = ne.after ? `<span>${mdInline(ne.after)}</span>` : '';
    if (ne.kind === 'fraction') { const [n, d] = String(v || '/').split('/'); h += `<div class="nebox">${bf}<span class="frac"><input type="text" inputmode="decimal" id="fracA" value="${esc(n || '')}" aria-label="Numerator"><span class="bar"></span><input type="text" inputmode="decimal" id="fracB" value="${esc(d || '')}" aria-label="Denominator"></span>${af}</div>`; }
    else h += `<div class="nebox">${bf}<input type="text" inputmode="decimal" id="neIn" value="${esc(v || '')}" autocomplete="off" aria-label="Your answer">${af}</div>${hint('Enter a number. Do not round unless the question says to.')}`;
  } else if (c.choices) {
    const multi = q.t === 'mc' || q.t === 'se';
    h += choiceRows(c.choices, x => multi ? (v || '').includes(x) : v === x, multi);
    if (q.t === 'se') h += hint('Select exactly two.'); else if (q.t === 'mc') h += hint('Select all that apply.');
  }
  if (fp === 'left' && c.fig) h += '</div></div>';
  return `<div class="tq">${h}</div>`;
}
function markSel(q, v) {
  for (const b of document.querySelectorAll('#test [data-v]')) {
    const x = b.dataset.v; let on;
    if (q.t === 'tc') on = (v || [])[+b.dataset.b] === x; else if (q.t === 'mc' || q.t === 'se') on = (v || '').includes(x); else on = v === x;
    b.classList.toggle('sel', !!on);
  }
  for (const sp of document.querySelectorAll('#test [data-sent]')) sp.classList.toggle('sel', sp.dataset.sent === v);
}
function answerPanel(q, v) {
  let h = '', hint = '';
  if (q.t === 'qc') { h = `<div class="opts qc">${QC_TXT.map((t, i) => `<button data-v="${LET[i]}" class="${v === LET[i] ? 'sel' : ''}">${LET[i]}. ${t}</button>`).join('')}</div>`; hint = 'Pick one.'; }
  else if (q.t === 'sc') { h = opts(q.k, x => v === x); hint = 'Pick one. A is the first choice on the page.'; }
  else if (q.t === 'mc' || q.t === 'se') { const sel = v || ''; h = opts(q.k, x => sel.includes(x)); hint = q.t === 'se' ? 'Pick exactly two.' : 'Pick every choice that applies.'; }
  else if (q.t === 'tc') { const arr = v || []; h = Array.from({ length: q.k }, (_, b) => `<div class="blank"><b>Blank ${ROMAN[b]}</b>${['A', 'B', 'C'].map(x => `<button data-b="${b}" data-v="${x}" class="${arr[b] === x ? 'sel' : ''}" style="min-width:52px;font-weight:600">${x}</button>`).join('')}</div>`).join(''); hint = 'One entry per blank. In each column the top entry is A.'; }
  else if (q.t === 'ne') { h = `<input type="text" inputmode="decimal" id="neIn" value="${esc(v || '')}" autocomplete="off" aria-label="Your answer">`; hint = 'Type a number. Fractions as 3/4. Do not round unless the question says so.'; }
  else if (q.t === 'sent') { h = `<input type="text" inputmode="numeric" id="neIn" value="${esc(v || '')}" autocomplete="off" aria-label="Sentence number">`; hint = 'Count sentences from the start of the passage and type the number of the one you select.'; }
  return `<div class="ans"><h4>Your answer</h4><div class="hint">${hint}</div>${h}</div>`;
}
function opts(k, on) { return `<div class="opts">${Array.from({ length: k }, (_, i) => `<button data-v="${LET[i]}" class="${on(LET[i]) ? 'sel' : ''}">${LET[i]}</button>`).join('')}</div>`; }
function setAns(v) { const s = sec(); const id = s.q[run.a.qi]; if (v === '' || v == null || (Array.isArray(v) && !v.some(Boolean))) delete s.ans[id]; else s.ans[id] = v; save(); }
function bindTest() {
  const s = sec(), a = run.a;
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('bNext', () => { if (s.m === 'W' || a.qi === s.q.length - 1) confirmEnd(); else { a.qi++; save(); renderQ(); } });
  on('bBack', () => { if (a.qi > 0) { a.qi--; save(); renderQ(); } });
  on('bMark', () => { const id = s.q[a.qi]; s.mark[id] = !s.mark[id]; save(); renderQ(); });
  on('bReview', reviewDlg);
  on('bPause', () => pauseDlg(false));
  on('bCalc', () => { $('calc').classList.toggle('hide'); renderCalc(); renderQ(); });
  on('bHideT', () => { run.hideT = !run.hideT; renderQ(); });
  on('bZoom', () => { run.zoom = !run.zoom; renderQ(); });
  on('bOrig', () => { run.orig = !run.orig; renderQ(); });
  if (s.m === 'W') {
    const t = $('awaT'), p = $('awaP');
    const wc = () => { $('wc').textContent = `${(t.value.trim().match(/\S+/g) || []).length} words`; };
    t.addEventListener('input', () => { s.text = t.value; wc(); save(); }); p.addEventListener('input', () => { s.prompt = p.value; save(); }); wc();
    return;
  }
  const q = B.Q[s.q[a.qi]];
  for (const b of document.querySelectorAll('#test [data-v]')) b.onclick = () => {
    const x = b.dataset.v; let v = s.ans[q.id];
    if (q.t === 'sc' || q.t === 'qc') v = v === x ? '' : x;
    else if (q.t === 'mc' || q.t === 'se') { const set = new Set((v || '').split('').filter(Boolean)); set.has(x) ? set.delete(x) : set.add(x); v = [...set].sort().join(''); }
    else if (q.t === 'tc') { v = [...(v || Array(q.k).fill(null))]; const bi = +b.dataset.b; v[bi] = v[bi] === x ? null : x; }
    setAns(v); markSel(q, s.ans[q.id]);
  };
  for (const sp of document.querySelectorAll('#test [data-sent]')) { const pick = () => { const v = s.ans[q.id] === sp.dataset.sent ? '' : sp.dataset.sent; setAns(v); markSel(q, s.ans[q.id]); }; sp.onclick = pick; sp.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }; }
  const fa = $('fracA'), fb = $('fracB');
  if (fa) { const up = () => setAns(fa.value.trim() || fb.value.trim() ? fa.value.trim() + '/' + fb.value.trim() : ''); fa.addEventListener('input', up); fb.addEventListener('input', up); }
  const ne = $('neIn'); if (ne) ne.addEventListener('input', () => setAns(ne.value.trim()));
}
function statusOf(s, id) { return s.ans[id] != null ? 'Answered' : 'Not answered'; }
function reviewDlg() {
  const s = sec();
  $('ovl').innerHTML = `<div class="ov"><div class="dlg" role="dialog" aria-modal="true"><h2>Review</h2><p class="mute">Pick a question to go to it.</p>
   <div class="scroll"><table><thead><tr><th>Question</th><th>Status</th><th>Marked</th></tr></thead><tbody>
   ${s.q.map((id, i) => `<tr class="go" data-i="${i}" tabindex="0"><td>${i + 1}${i === run.a.qi ? ' (current)' : ''}</td><td class="${s.ans[id] == null ? 'bad' : ''}">${statusOf(s, id)}</td><td>${s.mark[id] ? 'Marked' : ''}</td></tr>`).join('')}
   </tbody></table></div><div class="row"><button class="pri" id="dNo">Return</button></div></div></div>`;
  $('dNo').onclick = () => { $('ovl').innerHTML = ''; };
  for (const r of document.querySelectorAll('tr.go')) { const go = () => { run.a.qi = +r.dataset.i; save(); $('ovl').innerHTML = ''; renderQ(); }; r.onclick = go; r.onkeydown = e => { if (e.key === 'Enter') go(); }; }
}
function pauseDlg(resumed) {
  run.paused = true; if (!resumed) run.a.pauses++; save(); renderQ();
  $('ovl').innerHTML = `<div class="ov"><div class="dlg" role="dialog" aria-modal="true"><h2>${resumed ? 'Resume test' : 'Paused'}</h2>
   <p>The timer is stopped. The real exam has no pause, so the results page records how many times you paused (${run.a.pauses} so far).</p>
   <div class="row"><button id="dQuit">Save and go home</button><button class="pri" id="dGo">Continue</button></div></div></div>`;
  $('dGo').onclick = () => { $('ovl').innerHTML = ''; run.paused = false; run.last = Date.now(); renderQ(); };
  $('dGo').focus();
  $('dQuit').onclick = () => { $('ovl').innerHTML = ''; save(); exitTest(); };
}
function confirmEnd() {
  const s = sec(); const un = s.q.filter(id => s.ans[id] == null).length;
  confirmBox('End this section?', `${un ? `<b>${un} question${un > 1 ? 's' : ''} unanswered.</b> There is no penalty for guessing. ` : ''}You cannot come back to this section.`, 'End section', () => endSection(false), 'Return');
}
function endSection(timeUp) {
  const a = run.a;
  if (a.si < a.sections.length - 1) {
    a.si++; a.qi = 0; save();
    run.paused = true; renderQ();
    $('ovl').innerHTML = `<div class="ov"><div class="dlg" role="dialog" aria-modal="true"><h2>${timeUp ? 'Time is up for that section' : 'Section ended'}</h2><p>Next: section ${a.si + 1} of ${a.sections.length}, ${sec().m === 'V' ? 'Verbal' : 'Quant'}, ${sec().q.length} questions, ${fmt(sec().limit)} min. The timer starts when you continue.</p><div class="row"><button class="pri" id="dGo">Start section ${a.si + 1}</button></div></div></div>`;
    $('dGo').onclick = () => { $('ovl').innerHTML = ''; run.paused = false; run.last = Date.now(); renderQ(); };
    $('dGo').focus();
  } else {
    a.finished = Date.now(); S.cur = null; save(); pushAttempt(a);
    const id = a.id; exitTest(); showResults(id);
  }
}
function exitTest() {
  clearInterval(timerId); run = null;
  $('test').classList.add('hide'); $('calc').classList.add('hide'); $('test').innerHTML = '';
  $('home').classList.remove('hide'); $('hero').classList.remove('hide'); renderHome();
}
function prefetch() {
  const s = sec(); if (!s.q.length) return;
  for (const id of s.q.slice(run.a.qi, run.a.qi + 3)) { const si = B.Q[id].i[0]; if (!run.pf) run.pf = new Set(); if (!run.pf.has(si)) { run.pf.add(si); const im = new Image(); im.src = 'img/' + B.sprites[si]; } }
}

// ---------- results ----------
function showResults(id) {
  const a = S.att[id], t = testById(id); if (!a) return;
  const sc = attScore(a);
  const secRows = a.sections.filter(s => s.m !== 'W');
  let html = `<div class="ov" style="align-items:flex-start"><div class="dlg res" style="max-width:1100px" role="dialog" aria-modal="true">
   <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center"><h2>${esc(t.title)}: results</h2><button class="pri" id="dClose">Close</button></div>
   <div class="sum">${['V', 'Q'].filter(k => sc[k]).map(k => `<div>${k === 'V' ? 'Verbal' : 'Quant'}<b>${sc[k].c}/${sc[k].n}</b>${(100 * sc[k].c / sc[k].n).toFixed(0)}% right</div>`).join('')}
   <div>Time used<b>${fmt(secRows.reduce((x, s) => x + s.used, 0))}</b>of ${fmt(secRows.reduce((x, s) => x + s.limit, 0))}</div>
   <div>Pauses<b>${a.pauses}</b>${a.pauses ? 'the real test has none' : 'clean run'}</div></div>
   ${a.prev?.length ? `<p class="mute">Earlier attempts: ${a.prev.map(p => esc(new Date(p.at).toLocaleDateString() + ' ' + p.s)).join('; ')}</p>` : ''}
   <p class="mute" style="font-size:14px">These are raw counts on third-party questions. They do not convert to a 130 to 170 score. Spend at least as long reviewing misses as you spent on the test.</p>
   <div class="row" style="justify-content:flex-start"><button id="bCopy">Copy missed questions</button><span id="copyMsg" class="mute"></span></div>`;
  a.sections.forEach((s, si) => {
    if (s.m === 'W') { html += `<h3 style="margin-top:18px">Section ${si + 1}: Issue essay</h3><p class="mute">${(s.text.trim().match(/\S+/g) || []).length} words. Self-score it against the official scoring guide.</p><details><summary>Show essay</summary><div class="xp" style="white-space:pre-wrap">${esc(s.prompt)}\n\n${esc(s.text)}</div></details>`; return; }
    html += `<h3 style="margin-top:18px">Section ${si + 1}: ${s.m === 'V' ? 'Verbal' : 'Quant'} · ${fmt(s.used)} used of ${fmt(s.limit)}</h3>
     <div class="scroll"><table class="stack"><thead><tr><th>#</th><th>Result</th><th>Type</th><th>You</th><th>Key</th><th>Time</th><th>Question</th></tr></thead><tbody>`;
    s.q.forEach((qid, i) => {
      const q = B.Q[qid], g = grade(q, s.ans[qid]);
      html += `<tr><td>${i + 1}${s.mark[qid] ? ' ⚑' : ''}</td><td class="${g ? 'ok' : g === false ? 'bad' : ''}">${g ? 'Right' : g === false ? (s.ans[qid] == null ? 'Blank' : 'Wrong') : 'No key'}</td><td>${esc(typeName(q))}</td><td>${esc(showAns(q, s.ans[qid]))}</td><td>${esc(keyAns(q))}</td><td>${fmt(s.time[qid] || 0)}</td>
       <td><details data-q="${qid}"><summary>View</summary><div class="xp">${refHtml(q, true)}</div>${q.x ? `<div class="xp"><b>Explanation:</b> ${esc(q.x)}</div>` : ''}${q.c ? `<div class="rv">${textQ(q, s.ans[qid], false)}</div><details><summary>Original page</summary><div class="qimg" style="${imgStyle(q)};margin-top:6px"></div></details>` : `<div class="qimg" style="${imgStyle(q)};margin-top:6px"></div>`}</details></td></tr>`;
    });
    html += `</tbody></table></div>`;
  });
  html += `</div></div>`;
  $('ovl').innerHTML = html;
  $('dClose').onclick = () => { $('ovl').innerHTML = ''; };
  $('bCopy').onclick = () => copyMissed([a]);
  for (const d of document.querySelectorAll('details[data-q]')) d.addEventListener('toggle', () => { if (d.open && !d.dataset.done) { d.dataset.done = 1; typeset(d); loadFigs(d); } });
}

// ---------- calculator ----------
const C = { d: '0', mem: 0, expr: [], fresh: true };
function renderCalc() {
  const keys = ['MR', 'MC', 'M+', '(', ')', '7', '8', '9', '÷', 'C', '4', '5', '6', '×', 'CE', '1', '2', '3', '−', '√', '0', '.', '±', '+', '='];
  $('calc').innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b>Calculator</b><button class="ghost" id="cX" style="min-height:32px;padding:2px 10px">Close</button></div>
   <div class="mem">${C.mem ? 'M' : ''} ${esc(C.expr.join(' '))}</div><div class="disp" id="cD">${esc(C.d)}</div>
   <div class="keys">${keys.map(k => `<button data-k="${k}">${k}</button>`).join('')}</div>
   <button id="cT" style="width:100%;margin-top:6px;min-height:38px">Transfer display</button>`;
  $('cX').onclick = () => { $('calc').classList.add('hide'); if (run) renderQ(); };
  $('cT').onclick = () => { const ne = $('neIn'); if (ne) { ne.value = C.d; setAns(C.d); } };
  for (const b of $('calc').querySelectorAll('[data-k]')) b.onclick = () => { calcKey(b.dataset.k); renderCalc(); };
}
function calcEval(tokens) {
  const prec = { '+': 1, '−': 1, '×': 2, '÷': 2 }, out = [], ops = [];
  for (const t of tokens) {
    if (typeof t === 'number') out.push(t);
    else if (t === '(') ops.push(t);
    else if (t === ')') { while (ops.length && ops.at(-1) !== '(') out.push(ops.pop()); ops.pop(); }
    else { while (ops.length && ops.at(-1) !== '(' && prec[ops.at(-1)] >= prec[t]) out.push(ops.pop()); ops.push(t); }
  }
  while (ops.length) { const o = ops.pop(); if (o !== '(') out.push(o); }
  const st = [];
  for (const t of out) { if (typeof t === 'number') st.push(t); else { const b = st.pop(), a = st.pop(); st.push(t === '+' ? a + b : t === '−' ? a - b : t === '×' ? a * b : a / b); } }
  return st[0];
}
function show(n) { if (!isFinite(n)) return 'Error'; const s = String(+n.toPrecision(10)); return s.length > 12 ? n.toExponential(6) : s; }
function calcKey(k) {
  const num = () => { if (!C.after) C.expr.push(Number(C.d)); C.after = false; };
  if (/^[0-9]$/.test(k)) { C.d = C.fresh || C.d === '0' ? k : C.d + k; C.fresh = false; C.after = false; }
  else if (k === '.') { if (C.fresh) { C.d = '0.'; C.fresh = false; } else if (!C.d.includes('.')) C.d += '.'; C.after = false; }
  else if (k === '±') C.d = show(-Number(C.d));
  else if (k === '√') { C.d = show(Math.sqrt(Number(C.d))); C.fresh = true; }
  else if (k === 'C') { C.d = '0'; C.expr = []; C.fresh = true; C.after = false; }
  else if (k === 'CE') { C.d = '0'; C.fresh = true; C.after = false; }
  else if (k === 'MR') { C.d = show(C.mem); C.fresh = true; C.after = false; }
  else if (k === 'MC') C.mem = 0;
  else if (k === 'M+') { C.mem += Number(C.d); C.fresh = true; }
  else if (k === '(') { C.expr.push('('); C.fresh = true; }
  else if (k === ')') { num(); C.expr.push(')'); C.after = true; C.fresh = true; }
  else if ('+−×÷'.includes(k)) { num(); C.expr.push(k); C.fresh = true; }
  else if (k === '=') { num(); try { C.d = show(calcEval(C.expr)); } catch (e) { C.d = 'Error'; } C.expr = []; C.fresh = true; C.after = false; }
}

// ---------- cross-device sync (optional) ----------
let DB = null, COL = null;
async function initSync() {
  try {
    if (!window.claude?.use) { $('syncNote').textContent = 'Progress is saved in this browser only. Use Export and Import to move it between devices.'; return; }
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    if (!db || !user) { $('syncNote').textContent = 'Progress is saved in this browser only. Use Export and Import to move it between devices.'; return; }
    const uid = await user.id(); if (!uid) return;
    DB = db; COL = 'data/users/' + uid;
    const snap = await db.collection(COL).get();
    let changed = false;
    for (const d of snap.docs) {
      const v = d.data(); if (!v) continue;
      if (d.id === 'settings') { if (v.examAt > (S.examAt || 0)) { S.exam = v.exam; S.examAt = v.examAt; $('examDate').value = S.exam; changed = true; } continue; }
      if (!v.id || !v.finished) continue;
      const mine = S.att[v.id];
      if (!mine || (mine.finished && mine.finished < v.finished) || (!mine.finished && mine.started < v.finished)) { S.att[v.id] = JSON.parse(JSON.stringify(v)); changed = true; }
    }
    const remote = new Map(snap.docs.map(d => [d.id, d.data()?.finished || 0]));
    for (const a of Object.values(S.att)) if (a.finished && (remote.get('a_' + a.id) || 0) < a.finished) await pushAttempt(a);
    if ((S.examAt || 0) && !remote.has('settings')) await pushSettings();
    if (changed) { save(); if (!run) renderHome(); }
    $('syncNote').textContent = 'Finished tests sync to your Claude account, so phone and laptop show the same progress.';
  } catch (e) { $('syncNote').textContent = 'Progress is saved in this browser only (sync unavailable).'; }
}
async function pushAttempt(a) { if (!DB) return; try { await DB.doc(COL + '/a_' + a.id).set(JSON.parse(JSON.stringify(a))); } catch (e) {} }
async function pushSettings() { if (!DB) return; try { await DB.doc(COL + '/settings').set({ exam: S.exam, examAt: S.examAt }); } catch (e) {} }

// ---------- progress backup (for browsers without Claude sync) ----------
function initBackup() {
  const exp = $('expBtn'), imp = $('impBtn'), f = $('impFile'); if (!exp) return;
  exp.onclick = () => {
    const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'gre-progress-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  imp.onclick = () => f.click();
  f.onchange = async () => {
    const file = f.files[0]; f.value = ''; if (!file) return;
    try {
      const v = JSON.parse(await file.text()); if (!v || v.v !== 1 || !v.att) throw 0;
      for (const [id, a] of Object.entries(v.att)) { const m = S.att[id]; if (!m || (a.finished || a.started || 0) > (m.finished || m.started || 0)) S.att[id] = a; }
      if ((v.examAt || 0) > (S.examAt || 0)) { S.exam = v.exam; S.examAt = v.examAt; $('examDate').value = S.exam || ''; }
      save(); if (!run) renderHome(); $('syncNote').textContent = 'Progress imported.';
    } catch (e) { $('syncNote').textContent = 'That file is not a progress export from this app.'; }
  };
}
initBackup();
boot();
}
