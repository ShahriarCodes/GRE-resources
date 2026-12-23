{
// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS0 = 'grePrep.v1';   // progress from before logins, or with logins off
let LS = LS0;              // with logins on, one key per person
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

function loadStore(key = LS) {
  try { const s = JSON.parse(localStorage.getItem(key)); if (s && s.v === 1) return s; } catch (e) {}
  return { v: 1, exam: '', examAt: 0, att: {}, cur: null };
}
function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }

// ---------- login ----------
// Hiding buttons by role is only for looks. firestore.rules decides who can read or write what.
const CFG = window.FIREBASE_CONFIG || null;
let FB = null;                                  // the functions in vendor/firebase/firebase.js
let ME = CFG ? null : { role: 'admin' };        // { uid, email, role }. With logins off everything is unlocked and stays in this browser
const isAdmin = () => ME?.role === 'admin';
const offline = e => /unavailable|network-request-failed|failed-precondition/.test(e?.code || '') || e instanceof TypeError || !navigator.onLine;
function fbError(e) {
  const c = String(e?.code || '');
  if (offline(e)) return 'Could not reach the database.';
  if (c.includes('permission-denied')) return 'The database refused it. Your access may have changed, so reload the page.';
  if (c.includes('resource-exhausted')) return 'The free daily database limit is used up. It resets at midnight Pacific time.';
  return (e?.message || 'Something went wrong').replace(/\.?$/, '.');
}
const G_LOGO = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.2-4.7 3.2-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>';
function gate(title, body, btns = []) {
  $('gate').classList.remove('hide');
  $('gate').innerHTML = `<div class="gw"><div class="gb"><h1 class="brand">${document.querySelector('#nav .brand svg').outerHTML}GRE practice</h1><p>Full GRE mocks on the real clock.</p>
   <ul><li><b>37 practice tests</b>Verbal and Quant sections with official timing.</li><li><b>240 timed drills</b>Short sets for the question types you miss.</li><li><b>Your own progress</b>Accuracy by question type, on any device you sign in on.</li></ul></div>
   <div class="gc"><h2>${esc(title)}</h2>${body}<p class="bad" id="gErr" role="alert"></p><div class="row">${btns.map(([t, fn], i) => `<button class="${fn === signIn ? 'gG' : i ? '' : 'pri'}" data-g="${i}">${fn === signIn ? G_LOGO : ''}${esc(t)}</button>`).join('')}</div></div></div>`;
  for (const b of $('gate').querySelectorAll('[data-g]')) b.onclick = () => btns[+b.dataset.g][1](b);
}
async function signIn(b) {
  b.disabled = true; $('gErr').textContent = '';
  try { await FB.signIn(); }
  catch (e) {
    const c = e.code || '';
    $('gErr').textContent = /popup-closed|cancelled-popup/.test(c) ? '' : /popup-blocked/.test(c) ? 'Your browser blocked the Google window. Allow popups for this site and try again.'
      : /unauthorized-domain/.test(c) ? `Add ${location.hostname} under Authentication > Settings > Authorized domains in the Firebase console.`
      : /operation-not-allowed|configuration-not-found/.test(c) ? 'Google sign-in is not turned on in the Firebase console yet.' : fbError(e);
  }
  b.disabled = false;
}
// resolves once somebody who is on the list has signed in
function login() {
  gate('Checking your login…', '');
  return new Promise(async done => {
    try { FB = await import('./vendor/firebase/firebase.js'); FB.init(CFG); }
    catch (e) { return gate('Login did not load', '<p>Check your connection and try again.</p>', [['Reload', () => location.reload()]]); }
    const out = ['Use another account', () => FB.signOut()];
    FB.onUser(async u => {
      if (ME) { if (u?.uid !== ME.uid) location.reload(); return; }
      if (!u) return gate('Sign in', '<p>Use the Google account your admin added. Your progress is saved to it.</p><p class="mute">If Google refuses to open inside a chat app, open this page in Chrome or Safari.</p>', [['Sign in with Google', signIn]]);
      const email = (u.email || '').toLowerCase(), key = 'grePrep.role.' + u.uid;
      let role = null;
      gate('Checking your login…', '');
      try { role = (await FB.member(email))?.role || null; try { role ? localStorage.setItem(key, role) : localStorage.removeItem(key); } catch (e) {} }
      catch (e) {
        if (offline(e)) try { role = localStorage.getItem(key); } catch (x) {}
        if (!role) return gate('Could not check your access', `<p>${esc(/permission-denied/.test(e.code || '') ? 'The database refused the check. The access rules may not be published yet.' : /not-found/.test(e.code || '') ? 'The Firestore database has not been created yet.' : fbError(e))}</p>`, [['Try again', () => location.reload()], out]);
      }
      if (FB.current()?.uid !== u.uid) return;
      if (role !== 'admin' && role !== 'student') return gate('You are not on the list yet', `<p>You are signed in as <b>${esc(email)}</b>. Send that exact address to the admin, then try again once they have added it.</p>`, [['Try again', () => location.reload()], out]);
      ME = { uid: u.uid, email, role }; $('gate').classList.add('hide'); $('gate').innerHTML = ''; done();
    });
  });
}
function openAccount() {
  LS = LS0 + '.' + ME.uid; LSP += '.' + ME.uid;
  S = loadStore(); PEND = isAdmin() ? readLS(LSP) : emptyCorr();
  if (isAdmin()) {   // fixes saved here before logins existed
    const old = readLS(LSP0);
    if (Object.keys(old.q).length + Object.keys(old.p).length) { PEND = mergeCorr(old, PEND); if (persistCorr()) localStorage.removeItem(LSP0); }
  }
  $('acct').classList.remove('hide');
  $('acct').innerHTML = `<span>${esc(ME.email)} · ${isAdmin() ? 'Admin' : 'Student'}</span> <button id="bOut">Sign out</button>`;
  $('bOut').onclick = async () => {
    $('bOut').disabled = true; await flush();
    const n = pendCount(), go = () => FB.signOut();
    if (n) { $('bOut').disabled = false; confirmBox('Sign out with unsaved fixes?', `${n} ${n > 1 ? 'fixes have' : 'fix has'} not reached the database. They stay in this browser and are sent the next time you sign in here.`, 'Sign out', go); } else go();
  };
}
// progress made in this browser before logins existed: ask whose it is, once per person
function offerOldProgress() {
  const old = loadStore(LS0), n = Object.values(old.att).filter(a => a.finished).length;
  if (!n && !old.exam || S.askedOld) return;
  const asked = () => { S.askedOld = 1; save(); };
  confirmBox('Is this your progress?', `This browser holds progress from before logins: ${n} finished test${n === 1 ? '' : 's'}${old.exam ? ' and an exam date' : ''}. Add it to ${esc(ME.email)}?`, 'Yes, add it', () => { asked(); mergeProgress(old); localStorage.removeItem(LS0); syncProgress(); }, 'Not mine');
  const no = $('dNo').onclick; $('dNo').onclick = () => { asked(); no(); };
}

// ---------- people (admins only) ----------
let PEOPLE = null;
async function loadPeople() {
  try { PEOPLE = await FB.members(); renderPeople(); } catch (e) { renderPeople(fbError(e), true); }
}
function renderPeople(msg = '', bad) {
  const el = $('pPeople'), link = location.origin + location.pathname, list = Object.entries(PEOPLE || {}).sort((a, b) => a[1].role.localeCompare(b[1].role) || a[0].localeCompare(b[0]));
  el.innerHTML = `<div class="note">Only people on this list can sign in. Students take tests and flag mistakes. Admins can also edit questions and change this list. Nobody else sees a person's scores.</div>
   <form id="pAdd" class="pform"><label>Google account email<input type="email" id="pE" required autocomplete="off"></label><label>Name (optional)<input type="text" id="pN" maxlength="80" autocomplete="off"></label><label>Role<select id="pR"><option value="student">Student</option><option value="admin">Admin</option></select></label><button class="pri">Add</button></form>
   <p id="pMsg" role="status" class="${bad ? 'bad' : ''}">${esc(msg)}</p>
   <p>No email is sent. Give them this link: <a href="${esc(link)}">${esc(link)}</a></p>
   ${PEOPLE ? `<div class="scroll"><table class="stack"><thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Change</th></tr></thead><tbody>${list.map(([e, m], i) => `<tr><td>${esc(e)}</td><td>${esc(m.name || '')}</td><td>${m.role === 'admin' ? 'Admin' : 'Student'}</td><td>${e === ME.email ? 'You' : `<button class="ghost lnk" data-role="${i}">Make ${m.role === 'admin' ? 'student' : 'admin'}</button> <button class="ghost lnk" data-del="${i}">Remove</button>`}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  const act = async (fn, ok) => { for (const b of el.querySelectorAll('button')) b.disabled = true; try { await fn(); PEOPLE = await FB.members(); renderPeople(ok); } catch (e) { renderPeople(fbError(e), true); } };
  $('pAdd').onsubmit = ev => {
    ev.preventDefault();
    const e = $('pE').value.trim().toLowerCase(), role = $('pR').value;
    if (!/^[^@ /]+@[^@ /]+[.][^@ /]+$/.test(e)) { $('pMsg').textContent = 'That is not a full email address.'; $('pMsg').className = 'bad'; return; }
    if (PEOPLE?.[e]) { $('pMsg').textContent = `${e} is already on the list.`; $('pMsg').className = 'bad'; return; }
    const m = { role, name: $('pN').value.trim(), addedAt: Date.now() };
    const go = () => act(() => FB.setMember(e, m), `Added ${e}.`);
    role === 'admin' ? confirmBox('Add another admin?', `${esc(e)} will be able to edit every question and remove anyone else, you included.`, 'Add admin', go) : go();
  };
  for (const b of el.querySelectorAll('[data-role]')) b.onclick = () => {
    const [e, m] = list[+b.dataset.role], role = m.role === 'admin' ? 'student' : 'admin';
    const go = () => act(() => FB.setMember(e, { role, name: m.name || '', addedAt: m.addedAt || Date.now() }), `${e} is now ${role === 'admin' ? 'an admin' : 'a student'}.`);
    role === 'admin' ? confirmBox('Make them an admin?', `${esc(e)} will be able to edit every question and remove anyone else, you included.`, 'Make admin', go) : go();
  };
  for (const b of el.querySelectorAll('[data-del]')) b.onclick = () => { const [e] = list[+b.dataset.del]; confirmBox('Remove this person?', `${esc(e)} loses access straight away. Their saved progress is kept and comes back if you add them again.`, 'Remove', () => act(() => FB.removeMember(e), `Removed ${e}.`)); };
}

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
  if (Array.isArray(v)) return v.filter(Boolean).join(', ');   // answered before the question type was corrected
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
  if (CFG) { await login(); openAccount(); }
  try {
    const r = await fetch('bank.json');
    const reader = r.body.getReader(); const parts = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; $('next').innerHTML = `<h2>Loading the question bank…</h2><p>${(got / 1e6).toFixed(1)} MB</p>`; }
    const blob = new Blob(parts); B = JSON.parse(await blob.text());
  } catch (e) { $('next').innerHTML = '<h2>Could not load the question bank</h2><p>Reload the page.</p>'; return; }
  for (const [id, q] of Object.entries(B.Q)) q.id = id;
  initCorrections();
  $('examDate').value = S.exam || '';
  $('examDate').addEventListener('change', e => { S.exam = e.target.value; S.examAt = Date.now(); save(); renderHome(); pushSettings(); });
  const TABS = [['tabMocks', 'pMocks'], ['tabDrills', 'pDrills'], ['tabStats', 'pStats'], ['tabReview', 'pReview'], ['tabPeople', 'pPeople']];
  $('tabReview').classList.toggle('hide', !isAdmin()); $('tabPeople').classList.toggle('hide', !CFG || !isAdmin());
  for (const [b, p] of TABS) $(b).addEventListener('click', () => { for (const [x, y] of TABS) { $(x).setAttribute('aria-selected', x === b); $(y).classList.toggle('hide', y !== p); } $('pgT').textContent = $(b).getAttribute('aria-label'); scrollTo(0, 0); if (b === 'tabPeople') loadPeople(); });
  renderHome();
  if (CFG) offerOldProgress();
  syncProgress(); syncFlags();
  pullCorrections();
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
  if (S.exam) days = Math.round((parseDate(S.exam) - today()) / 864e5);
  $('kDays').textContent = $('kDays2').textContent = days ?? '–';
  const left = B.mocks.length - mDone;
  if (days == null) $('pace').innerHTML = 'Set your exam date to see the pace you need.';
  else if (days <= 0) $('pace').innerHTML = 'Exam day has passed or is today.';
  else {
    const buffer = Math.max(1, days - 3); // last 3 days: rest, no new mocks
    const perWeek = left / (buffer / 7);
    $('pace').innerHTML = `${left} practice tests left in ${days} days. Finishing them all by 3 days before the exam means <b>${perWeek.toFixed(1)} tests a week</b> (about ${(perWeek * 2.6).toFixed(0)} hours of testing plus the same again for review).`;
  }
  // hero: the open attempt, or the next test to take
  const open = S.cur && S.att[S.cur] && !S.att[S.cur].finished ? testById(S.cur) : null, nxt = open || B.mocks.find(m => !done(m.id));
  $('next').innerHTML = `<span class="tag">${open ? 'Still open' : nxt ? 'Next up' : 'All done'}</span><h2>${nxt ? esc(nxt.title) : 'You finished every practice test'}</h2>
   <p>${nxt ? sizeText(nxt) : 'Retake the ones with the lowest scores.'}</p>
   <div class="hbar"><span><i style="width:${100 * mDone / B.mocks.length}%"></i></span>${mDone} of ${B.mocks.length} tests</div>
   ${nxt ? `<div class="row"><button class="cta" id="btnNext">${open ? 'Resume' : 'Start test'}</button>${open ? '<button class="ghost" id="btnAbandon">Discard it</button>' : ''}</div>` : ''}`;
  if (nxt) $('btnNext').onclick = () => preStart(nxt.id);
  if (open) $('btnAbandon').onclick = () => confirmBox('Discard this attempt?', 'Your answers in it will be lost.', 'Discard', () => { delete S.att[S.cur]; S.cur = null; save(); renderHome(); });
  // mocks
  $('mockList').innerHTML = `<h2 class="sech">All tests</h2><p class="lead">Each test is two Verbal and two Quant sections with official timing and no breaks. Quant comes from KMF Base/Hard sections (second section is always the Hard one), Verbal from KMF TC/SE and RC sets. Treat raw scores as practice signals, not as predicted GRE scores. Save the free official ETS POWERPREP tests for your final two weeks.</p>
   <div class="grid">${B.mocks.map(m => tile(m, nxt)).join('')}</div>`;
  // drills
  const bySrc = {};
  for (const d of B.drills) (bySrc[d.src] = bySrc[d.src] || []).push(d);
  $('pDrills').innerHTML = `<p class="lead">Timed sets at test pace (90 s per Verbal question, 105 s per Quant question). The TC/SE 840 book overlaps heavily with the SE 480 and TC books, so you will meet repeats.</p>` +
    Object.entries(bySrc).map(([src, list]) => `<details class="src"><summary>${esc(B.sources[src].title)} <small>${list.filter(d => done(d.id)).length}/${list.length} done</small></summary><div class="grid">${list.map(d => tile(d, nxt)).join('')}</div></details>`).join('');
  for (const b of document.querySelectorAll('[data-start]')) b.onclick = () => preStart(b.dataset.start);
  for (const b of document.querySelectorAll('[data-res]')) b.onclick = () => showResults(b.dataset.res);
  renderStats();
  renderReviewTab();
}
function sizeText(t) {
  const nq = t.sections ? t.sections.reduce((x, s) => x + s.q.length, 0) : t.q.length;
  const mins = Math.round((t.sections ? t.sections.reduce((x, s) => x + s.sec, 0) : t.sec) / 60);
  return `${nq} questions · ${mins} min`;
}
function tile(t, nxt) {
  const a = S.att[t.id];
  let st = sizeText(t), sc = '', btns = `<button class="pri" data-start="${t.id}">Start</button>`;
  if (a?.finished) { sc = `<div class="sc">${esc(scoreLine(a))}</div>`; st = 'Done ' + new Date(a.finished).toLocaleDateString(); btns = `<button data-res="${t.id}">Review</button><button class="ghost" data-start="${t.id}">Retake</button>`; }
  else if (a) { st = 'In progress'; btns = `<button class="pri" data-start="${t.id}">Resume</button>`; }
  return `<div class="tile ${a?.finished ? 'done' : ''} ${t === nxt ? 'next' : ''}"><h3>${esc(t.title)}</h3><div class="st">${esc(st)}</div>${sc}<div class="row">${btns}</div></div>`;
}
function renderStats() {
  const fin = Object.values(S.att).filter(a => a.finished);
  if (!fin.length) { $('pStats').innerHTML = '<p class="panel">Finish a test or drill to see your accuracy by question type here.</p>'; return; }
  const by = {};
  for (const a of fin) for (const s of a.sections) for (const id of s.q) {
    const q = B.Q[id]; const g = grade(q, s.ans[id]); if (g === null) continue;
    const k = (B.sources[q.s].m === 'V' ? 'Verbal · ' : 'Quant · ') + typeName(q);
    by[k] = by[k] || { c: 0, n: 0, t: 0 }; by[k].n++; if (g) by[k].c++; by[k].t += s.time[id] || 0;
  }
  const rows = Object.entries(by).sort((a, b) => a[1].c / a[1].n - b[1].c / b[1].n);
  const mocks = fin.filter(a => isMock(a.id)).sort((a, b) => a.finished - b.finished);
  $('pStats').innerHTML = `<div class="panel"><h2>Weakest question types first</h2>
   <div class="bars">${rows.map(([k, v]) => `<div><span>${esc(k)}</span><span class="tr"><i style="width:${(100 * v.c / v.n).toFixed(0)}%"></i></span><span>${(100 * v.c / v.n).toFixed(0)}%</span></div>`).join('')}</div>
   <div class="scroll"><table class="stack"><thead><tr><th>Type</th><th>Right</th><th>Avg time</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.c}/${v.n}</td><td>${fmt(v.t / v.n)}</td></tr>`).join('')}</tbody></table></div></div>
   ${mocks.length ? `<div class="panel"><h2>Practice test history</h2><div class="scroll"><table class="stack"><thead><tr><th>Test</th><th>Date</th><th>Verbal</th><th>Quant</th></tr></thead><tbody>${mocks.map(a => { const s = attScore(a); return `<tr><td>${esc(testById(a.id).title)}</td><td>${new Date(a.finished).toLocaleDateString()}</td><td>${s.V ? s.V.c + '/' + s.V.n : '–'}</td><td>${s.Q ? s.Q.c + '/' + s.Q.n : '–'}</td></tr>`; }).join('')}</tbody></table></div></div>` : ''}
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
function confirmBox(title, body, ok, fn, cancel = 'Cancel', host = 'ovl') {
  $(host).innerHTML = `<div class="ov"><div class="dlg" role="dialog" aria-modal="true"><h2>${esc(title)}</h2><p>${body}</p><div class="row"><button id="dNo">${esc(cancel)}</button><button class="pri" id="dYes">${esc(ok)}</button></div></div></div>`;
  $('dNo').onclick = () => { $(host).innerHTML = ''; };
  $('dYes').onclick = () => { $(host).innerHTML = ''; fn(); };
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
   ${mock ? `<label style="display:flex;gap:8px;align-items:center;min-height:44px"><input type="checkbox" id="optAwa"><span>Start with the 30 minute Issue essay (paste a prompt from the <a href="https://www.ets.org/gre/test-takers/general-test/prepare/content/analytical-writing/issue-pool.html" target="_blank" rel="noopener">official Issue pool</a>)</span></label>` : ''}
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
  showFrame(false); $('test').classList.remove('hide');
  renderQ();
  clearInterval(timerId); timerId = setInterval(tick, 500);
  if (resumed) pauseDlg(true);
}
function showFrame(on) { for (const x of ['home', 'top', 'nav']) $(x).classList.toggle('hide', !on); document.body.classList.toggle('testing', !on); if (!on) closeMenu(); }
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
const flagBtn = q => `<button class="ghost lnk" id="bFlag">${flagged(q.id) ? 'Flagged, tap to undo' : 'Flag a mistake'}</button>`;
function renderQ() {
  const a = run.a, s = sec(), total = a.sections.length;
  const head = `<div class="tbar"><span class="ttl">${esc(run.t.title)} · Section ${a.si + 1} of ${total}</span>
    ${s.m === 'Q' ? '<button id="bCalc" class="' + ($('calc').classList.contains('hide') ? '' : 'on') + '">Calculator</button>' : ''}
    ${s.m !== 'W' ? `<button id="bMark" class="${s.mark[s.q[a.qi]] ? 'on' : ''}">Mark</button><button id="bReview">Review</button>` : ''}
    <button id="bPause">Pause</button>
    ${s.m !== 'W' ? `<button id="bBack" ${a.qi === 0 ? 'disabled' : ''}>Back</button>` : ''}
    <button id="bNext" class="go">${s.m === 'W' || a.qi === s.q.length - 1 ? 'End section' : 'Next'}</button></div>
    <div class="sub"><span>${s.m === 'W' ? 'Analytical Writing: Issue task' : `${s.m === 'V' ? 'Verbal' : 'Quant'} · Question ${a.qi + 1} of ${s.q.length}`}</span>
    ${s.m === 'W' ? '' : `<div class="pbar"><i style="width:${100 * (a.qi + 1) / s.q.length}%"></i></div>`}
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
       <div class="ref tref">Source: ${refHtml(q, false)} · <button class="ghost lnk" id="bOrig">View original page</button> ${flagBtn(q)}</div></div>`;
    } else {
      body = `<div class="tbody ${run.paused ? 'paused' : ''}"><div class="qa"><div><div class="qwrap"><div class="qimg ${run.zoom ? 'zoom' : ''}" id="qimg" role="img" aria-label="Question ${a.qi + 1}" style="${imgStyle(q)}"></div></div>
       <div style="margin:6px 0 0;text-align:right"><span class="mute rot" style="font-size:13px">Turn your phone sideways for bigger text. </span>${q.c ? '<button class="ghost" id="bOrig" style="min-height:36px;padding:4px 10px;font-size:14px">Back to text view</button> ' : ''}<button class="ghost" id="bZoom" style="min-height:36px;padding:4px 10px;font-size:14px">${run.zoom ? 'Fit to width' : 'Enlarge'}</button></div></div>
       <div class="side">${answerPanel(q, s.ans[q.id])}
       <div class="ref">Source: ${refHtml(q, false)} ${flagBtn(q)}</div></div></div></div>`;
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
// a figure can also be a box on the original page, as fractions of its width and height
function cropHtml(q, r) {
  const [x0, y0, x1, y1] = r.map(Number);
  return `<img class="fig" data-crop="${q.i[0]}|${q.i[1]}|${q.i[2]}|${[x0, y0, x1, y1].join(',')}" alt="Figure for this question" style="aspect-ratio:${x1 - x0}/${(y1 - y0) * q.i[2]};width:${Math.round((x1 - x0) * 960)}px">`;
}
const SPR = {};
async function drawCrop(im) {
  const [si, y, ar, r] = im.dataset.crop.split('|'), [x0, y0, x1, y1] = r.split(',').map(Number);
  const s = await (SPR[si] ||= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'img/' + B.sprites[si]; }));
  const W = s.naturalWidth, h = ar * W, top = y / 100 * (s.naturalHeight - h), c = document.createElement('canvas');
  c.width = Math.round((x1 - x0) * W); c.height = Math.round((y1 - y0) * h);
  c.getContext('2d').drawImage(s, x0 * W, top + y0 * h, c.width, c.height, 0, 0, c.width, c.height);
  im.src = c.toDataURL('image/png');
}
function figHtml(q) {
  if (!q.c.fig) return '';
  return `<div class="figs">${q.c.fig.map(f => { if (f.crop) return cropHtml(q, f.crop); const [n, k, ar, w] = f; return `<img class="fig" data-fig="${+n}|${esc(k)}" alt="Figure for this question" style="aspect-ratio:1/${+ar};width:${w ? Math.round(w * 1.15) + 'px' : '100%'}">`; }).join('')}</div>`;
}
async function loadFigs(root) {
  for (const im of root.querySelectorAll('img[data-crop]')) drawCrop(im).catch(() => {});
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
  if (c.passage != null || c.passText) {
    const P = c.passText || B.passages[c.passage]; let left;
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
  on('bFlag', () => { const id = s.q[a.qi]; setFlag(id, !flagged(id)); $('bFlag').outerHTML = flagBtn(B.Q[id]); bindTest(); });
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
  showFrame(true); renderHome();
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
       <td><details data-q="${qid}"><summary>View</summary><div class="xp">${refHtml(q, true)} · <button class="ghost lnk" data-fix="${qid}">${isAdmin() ? 'Fix this question' : flagged(qid) ? 'Flagged, tap to undo' : 'Flag a mistake'}</button></div>${q.x ? `<div class="xp"><b>Explanation:</b> ${esc(q.x)}</div>` : ''}${q.c ? `<div class="rv">${textQ(q, s.ans[qid], false)}</div><details><summary>Original page</summary><div class="qimg" style="${imgStyle(q)};margin-top:6px"></div></details>` : `<div class="qimg" style="${imgStyle(q)};margin-top:6px"></div>`}</details></td></tr>`;
    });
    html += `</tbody></table></div>`;
  });
  html += `</div></div>`;
  $('ovl').innerHTML = html;
  $('dClose').onclick = () => { $('ovl').innerHTML = ''; };
  $('bCopy').onclick = () => copyMissed([a]);
  for (const b of document.querySelectorAll('[data-fix]')) b.onclick = () => {
    if (!isAdmin()) { const f = !flagged(b.dataset.fix); setFlag(b.dataset.fix, f); b.textContent = f ? 'Flagged, tap to undo' : 'Flag a mistake'; return; }
    const y = document.querySelector('.res').scrollTop, open = [...document.querySelectorAll('details[data-q][open]')].map(d => d.dataset.q);
    openReview('', b.dataset.fix, () => { showResults(id); for (const d of document.querySelectorAll('details[data-q]')) if (open.includes(d.dataset.q)) d.open = true; document.querySelector('.res').scrollTop = y; });
  };
  for (const d of document.querySelectorAll('details[data-q]')) d.addEventListener('toggle', () => { if (d.open && !d.dataset.done) { d.dataset.done = 1; typeset(d); loadFigs(d); } });
}

// ---------- corrections: small patches layered over bank.json ----------
// Shape: { v: 1, q: { id: { t, k, a, x, c: {field: value | null}, ok, flag } }, p: { anchorId: [paragraphs] } }
// ok = time it was checked, flag = time it was flagged. null removes a field. bank.json itself is never rewritten.
const LSC = 'grePrep.corr.v1', LSP0 = 'grePrep.pend.v1';
let LSP = LSP0;
const emptyCorr = () => ({ v: 1, q: {}, p: {} });
const isCorr = c => c && c.v === 1 && c.q && typeof c.q === 'object' && c.p && typeof c.p === 'object';
function readLS(k) { try { const c = JSON.parse(localStorage.getItem(k)); if (isCorr(c)) return c; } catch (e) {} return emptyCorr(); }
try { for (const x of [localStorage, sessionStorage]) x.removeItem('grePrep.ghToken'); } catch (e) {}   // left by the version that saved to GitHub
let CORR = readLS(LSC);   // last copy seen in the store
let PEND = readLS(LSP);   // saved here, not yet in the store. A null entry means "back to the original"
let ORIGQ = {}, ORIGP = [], ANCHOR = [];
let saveMsg = '', saveBad = false, flushT = null, flushing = false;

function mergeCorr(base, pend) {
  const out = { v: 1, q: { ...base.q }, p: { ...base.p } };
  for (const k of ['q', 'p']) for (const [id, e] of Object.entries(pend[k])) if (e == null) delete out[k][id]; else out[k][id] = e;
  return out;
}
const EFF = () => mergeCorr(CORR, PEND);
let eff = emptyCorr();
const pendCount = () => new Set([...Object.keys(PEND.q), ...Object.keys(PEND.p)]).size;
const splitSents = p => p.replace(/\*\*/g, '').trim().split(/(?:(?<=[.!?])|(?<=[.!?]["”’)]))\s+(?=["“‘(]?[A-Z0-9])/).filter(Boolean);
const hasEdits = e => !!e && ['t', 'k', 'a', 'x', 'c'].some(k => k in e);

function initCorrections() {
  ORIGQ = { ...B.Q }; ORIGP = B.passages.slice();
  for (const id in ORIGQ) { const p = ORIGQ[id].c?.passage; if (p != null && !ANCHOR[p]) ANCHOR[p] = id; }
  applyCorr();
}
function applyCorr() {
  eff = EFF(); B.Q = { ...ORIGQ }; B.passages = ORIGP.slice();
  const touched = new Set();
  for (const [anchor, paras] of Object.entries(eff.p)) { const i = ORIGQ[anchor]?.c?.passage; if (i != null && Array.isArray(paras)) { B.passages[i] = paras; touched.add(i); } }
  for (const [id, e] of Object.entries(eff.q)) if (ORIGQ[id] && hasEdits(e)) B.Q[id] = patched(ORIGQ[id], e);
  for (const [id, q] of Object.entries(B.Q)) if (q.t === 'sent' && q.c?.passage != null && (touched.has(q.c.passage) || !q.c.sents)) B.Q[id] = { ...q, c: { ...q.c, sents: B.passages[q.c.passage].map(splitSents) } };
}
function patched(base, e) {
  const q = structuredClone(base);
  if ('t' in e) q.t = e.t;
  if ('a' in e) q.a = e.a;
  for (const k of ['k', 'x']) if (k in e) { if (e[k] == null) delete q[k]; else q[k] = e[k]; }
  if (e.c) { q.c = q.c || {}; for (const [k, v] of Object.entries(e.c)) if (v == null) delete q.c[k]; else q.c[k] = v; }
  return q;
}
function diffQ(base, n) {
  const e = {}, same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null), c = {};
  for (const k of ['t', 'k', 'a', 'x']) if (!same(base[k], n[k])) e[k] = n[k] ?? null;
  for (const k of new Set([...Object.keys(base.c || {}), ...Object.keys(n.c)])) if (!['passage', 'sents', 'passText'].includes(k) && !same(base.c?.[k], n.c[k])) c[k] = n.c[k] ?? null;
  if (Object.keys(c).length) e.c = c;
  return e;
}
function putPending(kind, id, entry) {
  PEND[kind][id] = entry;
  persistCorr(); applyCorr();
}
function persistCorr() {
  try { localStorage.setItem(LSP, JSON.stringify(PEND)); localStorage.setItem(LSC, JSON.stringify(CORR)); return true; }
  catch (e) { setSave('This browser refused to store the change. Export your corrections now.', true); return false; }
}
// An admin's flag is part of the corrections. A student cannot write those, so theirs go to a list of their own that admins read
let SFLAG = {};   // admins: question id -> [latest time, how many people]
const flagged = id => isAdmin() ? !!eff.q[id]?.flag : !!S.flags?.[id];
const studentFlag = (id, e) => SFLAG[id]?.[0] > (e?.ok || 0) ? SFLAG[id][1] : 0;
function setFlag(id, on) {
  if (!isAdmin()) { S.flags = { ...S.flags }; if (on) S.flags[id] = Date.now(); else delete S.flags[id]; S.flagsNew = 1; save(); clearTimeout(flagT); flagT = setTimeout(syncFlags, 2000); return; }
  const e = { ...(eff.q[id] || {}) }; if (on) e.flag = Date.now(); else delete e.flag;
  putPending('q', id, Object.keys(e).length ? e : null); queueFlush(15000);
}
let flagT = null;
async function syncFlags() {
  if (!CFG) return;
  try {
    if (isAdmin()) {
      SFLAG = {};
      for (const d of Object.values(await FB.allFlags())) for (const [id, t] of Object.entries(d.q || {})) if (ORIGQ[id] && Number.isFinite(t)) SFLAG[id] = [Math.max(t, SFLAG[id]?.[0] || 0), (SFLAG[id]?.[1] || 0) + 1];
      if (!run && !R) renderHome();
    } else if (S.flagsNew) { const sent = JSON.stringify(S.flags); await FB.saveFlags(JSON.parse(sent)); if (JSON.stringify(S.flags) === sent) { S.flagsNew = 0; save(); } }
    else { S.flags = await FB.myFlags(); save(); }
  } catch (e) {}   // kept in this browser and sent on the next load
}

// ---------- corrections store. Swap this object to save somewhere else ----------
const CFILE = 'corrections.json';
const store = {
  ready: () => !!CFG,
  async load() {
    const out = emptyCorr();
    for (const d of Object.values(await FB.corrections())) for (const k of ['q', 'p']) for (const [id, v] of Object.entries(d[k] || {})) if (ORIGQ[id]) try { out[k][id] = JSON.parse(v); } catch (e) {}
    return out;
  },
  async commit(pend) {
    const books = {};
    for (const k of ['q', 'p']) for (const [id, e] of Object.entries(pend[k])) ((books[ORIGQ[id].s] ||= {})[k] ||= {})[id] = e;
    await FB.saveCorrections(books);
    return mergeCorr(CORR, pend);
  }
};
function setSave(m, bad) { saveMsg = m || ''; saveBad = !!bad; for (const el of document.querySelectorAll('.savest')) paintSave(el); }
function paintSave(el) {
  const n = pendCount(); let t = saveMsg;
  if (!t) t = n ? (store.ready() ? `${n} waiting to be saved` : `${n} saved in this browser only`) : store.ready() ? 'All saved' : 'No unsaved corrections';
  el.textContent = t; el.classList.toggle('bad', saveBad);
}
function queueFlush(ms) { setSave(''); if (!store.ready()) return; clearTimeout(flushT); flushT = setTimeout(flush, ms); }
async function flush() {
  clearTimeout(flushT);
  if (flushing || !store.ready() || !pendCount()) return;
  flushing = true; setSave('Saving…');
  const snap = JSON.stringify(PEND), sent = JSON.parse(snap);
  try {
    CORR = await store.commit(sent);
    // keep anything that changed while the save was in flight
    for (const k of ['q', 'p']) for (const id in sent[k]) if (JSON.stringify(PEND[k][id]) === JSON.stringify(sent[k][id])) delete PEND[k][id];
    persistCorr(); applyCorr(); setSave('');
  } catch (e) { setSave(`Not saved to the database yet. ${fbError(e)} Your changes are safe in this browser.`, true); flushT = setTimeout(flush, 60000); }
  flushing = false;
  if (pendCount() && !saveBad) queueFlush(3000);
}
async function pullCorrections() {
  if (!CFG) return;
  try { CORR = await store.load(); persistCorr(); applyCorr(); if (!run && !R) renderHome(); setSave(''); }
  catch (e) { setSave(fbError(e), true); }
  flush();
}
window.addEventListener('online', () => { if (CFG && ME && B) { flush(); syncProgress(); } });

// ---------- review mode ----------
let R = null;   // { list, pos, filter, src, find, draft, dirty, crop, zoom }
const SPLIT = s => s.split('\n').map(x => x.trim()).filter(Boolean);
const isRC = q => q.s === 'RS' || q.s === 'RL';
function problems(q) {
  const c = q.c, out = [], a = q.a, n = c?.choices?.length || 0;
  if (!c) return ['not converted'];
  if (a == null) out.push('no answer key');
  if (['sc', 'mc', 'se'].includes(q.t)) {
    if (n < 2) out.push('needs at least two choices');
    if (a != null && ![...a].every(x => LET.indexOf(x) >= 0 && LET.indexOf(x) < n)) out.push('the answer key does not match the choices');
    else if (a != null && new Set(a).size !== a.length) out.push('the answer key repeats a letter');
    if (a != null && q.t === 'sc' && a.length !== 1) out.push('a single choice question needs exactly one answer letter');
    if (a != null && q.t === 'se' && a.length !== 2) out.push('sentence equivalence needs exactly two answer letters');
  }
  if (q.t === 'qc') { if (a != null && !/^[A-D]$/.test(a)) out.push('the answer must be A, B, C or D'); if (!c.qa || !c.qb) out.push('a quantity is empty'); }
  if (q.t === 'tc') { const bl = c.blanks || []; if (!bl.length || bl.length > 3 || bl.some(b => b.length !== 3)) out.push('each blank needs three entries'); if (a != null && !(a.length === bl.length && /^[ABC]+$/.test(a))) out.push('the answer needs one letter (A to C) per blank'); }
  if (q.t === 'ne' && a != null && !isFinite(num(a))) out.push('the answer must be a number or a fraction like 3/4');
  if (q.t === 'sent') { const k = (c.sents || []).flat().length; if (a != null && !(+a >= 1 && +a <= k && Number.isInteger(+a))) out.push(`the answer must be a sentence number from 1 to ${k}`); }
  for (const s of [c.stem, c.prompt, c.qa, c.qb, c.table, ...(c.choices || [])]) if (s && (s.replace(/\\[\s\S]/g, '').match(/\$/g) || []).length % 2) { out.push('a $ sign is not closed (write \\$ for a dollar amount)'); break; }
  return out;
}
const FILTERS = {
  bad: ['Likely problems', (q, e) => !e?.ok && (q.c?.flag || problems(q).length > 0)],
  flag: ['Flagged', (q, e) => !!e?.flag || studentFlag(q.id, e) > 0],
  wrong: ['You got wrong', (q, e, w) => w.has(q.id) && !e?.ok],
  edit: ['Edited', (q, e) => hasEdits(e) || !!eff.p[ANCHOR[q.c?.passage]]],
  todo: ['Not checked yet', (q, e) => !e?.ok],
  ok: ['Checked', (q, e) => !!e?.ok],
  all: ['All questions', () => true]
};
function wrongIds() { const w = new Set(); for (const a of Object.values(S.att)) if (a.finished) for (const s of a.sections) for (const id of s.q) if (B.Q[id] && s.ans[id] != null && grade(B.Q[id], s.ans[id]) === false) w.add(id); return w; }
function reviewList(filter, src, find) {
  const w = wrongIds(), f = FILTERS[filter][1]; find = (find || '').trim().toLowerCase();
  return Object.values(B.Q).filter(q => (!src || q.s === src) && f(q, eff.q[q.id], w) && (!find || q.id.toLowerCase() === find || (find.length > 2 && JSON.stringify(q.c || '').toLowerCase().includes(find))))
    .map(q => q.id).sort((a, b) => filter === 'ok' ? eff.q[b].ok - eff.q[a].ok : 0);   // latest check first, so a slip is easy to find
}
function renderReviewTab() {
  const el = $('pReview'); if (!el || !isAdmin()) return;
  const all = Object.keys(B.Q).length, ok = Object.values(eff.q).filter(e => e.ok).length;
  const what = { bad: 'Marked doubtful during conversion, missing a key, or a key that does not fit the choices. Start here.', flag: 'Marked with "Flag a mistake" by you or a student.', wrong: 'A bad conversion can look like a wrong answer.', edit: 'Everything you have corrected.', todo: 'Everything nobody has compared with the page.', ok: 'You pressed "Looks right" or saved a fix. Latest first.', all: 'The whole bank, in book order.' };
  el.innerHTML = `<div class="note">Original page on the left, converted question on the right. ${ok.toLocaleString()} of ${all.toLocaleString()} checked. Checking all of them at 30 seconds each takes about ${Math.round((all - ok) / 120)} hours, so clear the likely problems, then fix the rest as you meet them in tests.</div>
   <div class="grid">${Object.entries(FILTERS).map(([k, [name]]) => { const n = reviewList(k).length; return `<div class="tile"><h3>${name}</h3><div class="sc">${n.toLocaleString()}</div><div class="st">${what[k]}</div><div class="row"><button ${k === 'bad' ? 'class="pri"' : ''} data-rev="${k}" ${n ? '' : 'disabled'}>Open</button></div></div>`; }).join('')}</div>
   <h2 style="margin-top:28px">Where corrections are saved</h2>
   <p><b class="savest"></b></p>
   <p class="mute" style="max-width:75ch">${CFG ? 'Saves go to the shared database and everyone gets them when the app reloads. The original conversion is never overwritten, so any question can be put back. There is no automatic backup, so export a copy now and then.' : 'Logins are off, so saves stay in this browser. Clearing browser data would delete them.'}</p>
   <p style="display:flex;gap:8px;flex-wrap:wrap"><button class="ghost" id="cExp">Export corrections</button><button class="ghost" id="cImp">Import corrections</button><input type="file" id="cFile" accept="application/json,.json" class="hide"></p>`;
  for (const b of el.querySelectorAll('[data-rev]')) b.onclick = () => openReview(b.dataset.rev);
  for (const s of el.querySelectorAll('.savest')) paintSave(s);
  $('cExp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(eff, null, 1)], { type: 'application/json' })); a.download = CFILE; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('cImp').onclick = () => $('cFile').click();
  $('cFile').onchange = async () => {
    const f = $('cFile').files[0]; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!isCorr(d)) throw 0; for (const k of ['q', 'p']) for (const id in d[k]) if (!ORIGQ[id]) delete d[k][id]; PEND = { v: 1, q: { ...PEND.q, ...d.q }, p: { ...PEND.p, ...d.p } }; persistCorr(); applyCorr(); renderHome(); queueFlush(500); }
    catch (e) { setSave('That file is not a corrections export from this app.', true); }
  };
}
function openReview(filter, id, back) {
  R = { filter, src: '', find: '', pos: 0, back };
  R.list = id ? [id] : reviewList(filter);
  $('rev').classList.remove('hide'); drawReview();
}
function closeReview() { leaveEdit(() => { const back = R.back; R = null; $('rev').classList.add('hide'); $('rev').innerHTML = ''; renderHome(); back?.(); }); }
function leaveEdit(fn) {
  if (!R?.dirty) { if (R) R.draft = null; return fn(); }
  confirmBox('Discard your edits?', 'This question has changes you have not saved.', 'Discard', () => { R.draft = null; R.dirty = false; fn(); }, 'Keep editing', 'revov');
}
function step(d) { leaveEdit(() => { const n = R.pos + d; if (n >= 0 && n < R.list.length) R.pos = n; drawReview(); }); }
function keyVal(q) { return q.a == null ? null : q.t === 'tc' ? q.a.split('') : ['mc', 'se'].includes(q.t) ? [...q.a].sort().join('') : q.a; }
function drawReview() {
  const id = R.list[R.pos], q = B.Q[id], e = eff.q[id];
  const head = `<div class="tbar"><span class="ttl">Review ${q ? `· ${R.pos + 1} of ${R.list.length.toLocaleString()}` : ''}</span>
    <button id="rPrev" ${R.pos ? '' : 'disabled'}>Back</button><button id="rNext" ${R.pos < R.list.length - 1 ? '' : 'disabled'}>Next</button><button id="rClose">Close</button></div>
   <div class="sub rfil"><select id="rF" aria-label="Which questions">${Object.entries(FILTERS).map(([k, [n]]) => `<option value="${k}" ${k === R.filter ? 'selected' : ''}>${n}</option>`).join('')}${R.filter ? '' : '<option value="" selected>This question</option>'}</select>
    <select id="rS" aria-label="Book"><option value="">Every book</option>${Object.entries(B.sources).map(([k, s]) => `<option value="${k}" ${k === R.src ? 'selected' : ''}>${esc(s.title)}</option>`).join('')}</select>
    <input type="search" id="rQ" placeholder="Search text or id" aria-label="Search text or id" value="${esc(R.find)}"><span class="savest" role="status"></span></div>`;
  if (!q) { $('rev').innerHTML = head + '<div class="tbody"><p class="mute">Nothing matches.</p></div>'; bindReviewHead(); return; }
  const pr = problems(q), notes = [];
  if (pr.length) notes.push('<b>Problem:</b> ' + esc(pr.join('; ')));
  if (q.c?.flag) notes.push('<b>Conversion note:</b> ' + esc(q.c.flag));
  if (e?.flag) notes.push('<b>Flagged by an admin.</b>');
  const sf = studentFlag(id, e); if (sf) notes.push(`<b>Flagged by ${sf} ${sf > 1 ? 'people' : 'person'}.</b> "Looks right" or a saved fix clears it.`);
  const st = e?.ok ? `Checked ${new Date(e.ok).toLocaleDateString()}` : 'Not checked';
  const edited = hasEdits(e) || !!eff.p[ANCHOR[q.c?.passage]];
  $('rev').innerHTML = head + `<div class="tbody rcols"><section class="rleft" aria-label="Original page"><div class="rhead"><h3>Original page</h3><button class="ghost lnk" id="rZoom">${R.zoom ? 'Fit to width' : 'Enlarge'}</button></div>
     <div class="qwrap"><div class="qimg ${R.zoom ? 'zoom' : ''} ${R.crop ? 'crop' : ''}" id="rImg" role="img" aria-label="Original page" style="${imgStyle(q)}"><i id="rBox" class="hide"></i></div></div><div class="ref">${esc(id)} · ${refHtml(q, true)}</div></section>
    <section class="rright" aria-label="Converted question"><div class="rhead"><h3>Converted</h3><span class="mute">${typeName(q)} · ${st}${edited ? ' · edited' : ''}</span></div>
     <div class="ract rtop">${R.draft ? '<button class="pri" id="rSave">Save</button><button id="rCancel">Cancel</button>' : `${e?.ok && !e.flag && !sf ? '' : '<button class="pri" id="rOk">Looks right</button>'}<button id="rEdit">Edit</button>${e?.ok ? '<button class="ghost" id="rUnok">Mark as not checked</button>' : ''}${e?.flag ? '<button class="ghost" id="rUnflag">Remove flag</button>' : ''}${edited ? '<button class="ghost" id="rReset">Undo all edits</button>' : ''}`}<span class="bad" id="rErr" role="alert"></span></div>
     ${notes.length && !R.draft ? `<div class="note" style="margin:0 0 12px">${notes.join('<br>')}</div>` : ''}
     <div class="rv" id="rPrevw"></div><div id="rForm"></div></section></div>`;
  bindReviewHead();
  $('rZoom').onclick = () => { R.zoom = !R.zoom; $('rImg').classList.toggle('zoom', R.zoom); $('rZoom').textContent = R.zoom ? 'Fit to width' : 'Enlarge'; };
  if (R.draft) { drawForm(); $('rSave').onclick = saveDraft; $('rCancel').onclick = () => leaveEdit(drawReview); bindCrop(); }
  else {
    if ($('rOk')) $('rOk').onclick = markOk; $('rEdit').onclick = startEdit;
    if ($('rUnok')) $('rUnok').onclick = () => { const n = { ...e }; delete n.ok; putPending('q', id, Object.keys(n).length ? n : null); queueFlush(1500); drawReview(); };
    if ($('rUnflag')) $('rUnflag').onclick = () => { setFlag(id, false); drawReview(); };
    if ($('rReset')) $('rReset').onclick = () => confirmBox('Go back to the original conversion?', eff.p[ANCHOR[q.c?.passage]] ? 'This also undoes the edits to the passage, which its other questions share.' : 'Every edit to this question is removed.', 'Undo edits', () => {
      if (hasEdits(e)) putPending('q', id, null);
      const an = ANCHOR[q.c?.passage]; if (eff.p[an]) putPending('p', an, null);
      queueFlush(1500); drawReview();
    }, 'Cancel', 'revov');
  }
  drawPreview(q);
}
function drawPreview(q) {
  const el = $('rPrevw');
  el.innerHTML = q.c ? textQ(q, keyVal(q), false) + `<div class="xp"><b>Key:</b> ${esc(keyAns(q))}${q.x ? `<br><b>Explanation:</b> ${esc(q.x)}` : ''}</div>` : '<p class="mute">Not converted. Press Edit to type it in.</p>';
  for (const i of el.querySelectorAll('input')) i.disabled = true;
  typeset(el); loadFigs(el);
}
function bindReviewHead() {
  for (const s of $('rev').querySelectorAll('.savest')) paintSave(s);
  $('rPrev').onclick = () => step(-1); $('rNext').onclick = () => step(1); $('rClose').onclick = closeReview;
  const refilter = () => leaveEdit(() => { R.filter = $('rF').value || 'all'; R.src = $('rS').value; R.find = $('rQ').value; R.list = reviewList(R.filter, R.src, R.find); R.pos = 0; drawReview(); });
  $('rF').onchange = refilter; $('rS').onchange = refilter; $('rQ').onchange = () => { if (!$('rF').value || $('rQ').value.trim()) $('rF').value = 'all'; refilter(); };
}
function markOk() {
  const id = R.list[R.pos], e = { ...(eff.q[id] || {}), ok: Date.now() }; delete e.flag;
  putPending('q', id, e); queueFlush(15000);
  if (R.pos < R.list.length - 1) R.pos++;
  drawReview();
}
function startEdit() {
  const q = structuredClone(B.Q[R.list[R.pos]]); q.c = q.c || {};
  if (q.c.passage != null) q.c.passText = B.passages[q.c.passage];
  R.draft = q; R.dirty = false; R.crop = false; drawReview();
}
function drawForm() {
  const q = R.draft, c = q.c, rc = isRC(q);
  const area = (id, label, v, rows, tip) => `<label for="${id}"><b>${label}</b>${tip ? ` <span class="mute">${tip}</span>` : ''}</label><textarea id="${id}" rows="${rows}">${esc(v)}</textarea>`;
  const line = (id, label, v, tip) => `<label for="${id}"><b>${label}</b>${tip ? ` <span class="mute">${tip}</span>` : ''}</label><input type="text" id="${id}" value="${esc(v)}" autocomplete="off">`;
  const types = rc ? ['sc', 'mc', 'sent'] : ['sc', 'mc', 'se', 'tc', 'qc', 'ne'];
  let h = `<p class="mute">Math goes between dollar signs, like $\\frac{x}{3}$. Write \\$ for a dollar amount, **bold** for bold and a blank line for a new paragraph. The preview above updates as you type.</p>
   <label for="fT"><b>Type</b></label><select id="fT">${types.map(t => `<option value="${t}" ${t === q.t ? 'selected' : ''}>${TYPE[t]}</option>`).join('')}</select>`;
  if (rc) h += area('fPass', 'Passage', (c.passText || []).join('\n\n'), 10, 'shared with the other questions on it. **marks** highlighted words') + area('fInstr', 'Instruction box', c.instr || '', 2) + area('fPrompt', 'Question', c.prompt || '', 3);
  else h += area('fStem', q.t === 'qc' ? 'Text above the quantities' : 'Question', c.stem || '', 5) + (q.t === 'qc' ? area('fQa', 'Quantity A', c.qa || '', 2) + area('fQb', 'Quantity B', c.qb || '', 2) : '');
  if (['sc', 'mc', 'se'].includes(q.t)) h += area('fCh', 'Choices', (c.choices || []).join('\n'), Math.max(4, (c.choices || []).length + 1), 'one per line, no letters');
  if (q.t === 'tc') h += [0, 1, 2].map(b => area('fB' + b, 'Blank ' + ROMAN[b], (c.blanks?.[b] || []).join('\n'), 3, b === 2 ? 'three lines, or empty if there are two blanks' : 'three lines')).join('');
  if (q.t === 'ne') h += `<label for="fNk"><b>Answer box</b></label><select id="fNk"><option value="single">One box</option><option value="fraction" ${c.ne?.kind === 'fraction' ? 'selected' : ''}>Fraction</option></select>` + line('fNb', 'Text before the box', c.ne?.before || '') + line('fNa', 'Text after the box', c.ne?.after || '');
  h += line('fA', 'Answer key', q.a ?? '', { sc: 'one letter, A is the first choice', mc: 'letters, like ACD', se: 'two letters, like BE', tc: 'one letter per blank, like ACB', qc: 'A, B, C or D', ne: 'a number, or a fraction like 3/4', sent: 'sentence number, counted from the start of the passage' }[q.t]);
  h += area('fX', 'Explanation', q.x || '', 3);
  if (!rc) h += area('fTab', 'Table', c.table || '', c.table ? 6 : 2, 'one row per line, like | a | b |, with |---|---| under the header') + `<b>Figures</b><div class="ract">${(c.fig || []).map((f, i) => `<button type="button" data-rmfig="${i}">Remove figure ${i + 1}</button>`).join('')}<button type="button" id="fCrop" class="${R.crop ? 'pri' : ''}">${R.crop ? 'Drag a box on the original page' : 'Crop a figure from the page'}</button></div>
   ${c.fig?.length ? `<label for="fFp"><b>Figure position</b></label><select id="fFp">${['above', 'below', 'left'].map(p => `<option ${p === (c.figpos || 'above') ? 'selected' : ''}>${p}</option>`).join('')}</select>` : ''}`;
  $('rForm').innerHTML = h;
  const changed = () => { readForm(); R.dirty = true; $('rErr').textContent = ''; drawPreview(R.draft); };
  let t = null;
  for (const el of $('rForm').querySelectorAll('input,textarea')) el.addEventListener('input', () => { R.dirty = true; clearTimeout(t); t = setTimeout(() => { if (R?.draft && el.isConnected) changed(); }, 250); });
  for (const el of $('rForm').querySelectorAll('select')) el.onchange = () => { changed(); if (el.id === 'fT') drawForm(); };
  for (const b of $('rForm').querySelectorAll('[data-rmfig]')) b.onclick = () => { readForm(); R.draft.c.fig.splice(+b.dataset.rmfig, 1); if (!R.draft.c.fig.length) { delete R.draft.c.fig; delete R.draft.c.figpos; } R.dirty = true; drawForm(); drawPreview(R.draft); };
  if ($('fCrop')) $('fCrop').onclick = () => { readForm(); R.crop = !R.crop; $('rImg').classList.toggle('crop', R.crop); drawForm(); };
}
function readForm() {
  const q = R.draft, c = q.c, v = id => $(id)?.value.trim();
  const opt = (k, x) => { if (x) c[k] = x; else delete c[k]; };
  // read the fields that are on screen, then drop what the chosen type does not use
  if ($('fPass')) { c.passText = v('fPass').split(/\n\s*\n/).map(p => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean); opt('instr', v('fInstr')); c.prompt = v('fPrompt'); }
  if ($('fStem')) c.stem = v('fStem');
  if ($('fQa')) { c.qa = v('fQa'); c.qb = v('fQb'); }
  if ($('fCh')) c.choices = SPLIT(v('fCh'));
  if ($('fB0')) c.blanks = [0, 1, 2].map(b => SPLIT(v('fB' + b))).filter(b => b.length);
  if ($('fNk')) { c.ne = { kind: $('fNk').value }; if (v('fNb')) c.ne.before = v('fNb'); if (v('fNa')) c.ne.after = v('fNa'); }
  if ($('fTab')) opt('table', v('fTab'));
  if ($('fFp') && ($('fFp').value !== 'above' || c.figpos)) c.figpos = $('fFp').value;
  const t = q.t = $('fT').value, a = v('fA');
  q.a = !a ? null : t === 'ne' ? a : t === 'sent' ? a : a.toUpperCase().replace(/[^A-Z]/g, '') || a;
  if (v('fX')) q.x = v('fX'); else delete q.x;
  if (t !== 'qc') { delete c.qa; delete c.qb; } else { c.qa ??= ''; c.qb ??= ''; }
  if (!['sc', 'mc', 'se'].includes(t)) delete c.choices; else c.choices ??= [];
  if (t !== 'tc') delete c.blanks; else c.blanks ??= [];
  if (t !== 'ne') delete c.ne; else c.ne ??= { kind: 'single' };
  if (t !== 'sent') delete c.sents; else c.sents = (c.passText || []).map(splitSents);
  const k = t === 'qc' ? 4 : t === 'tc' ? c.blanks.length : c.choices?.length;
  if (k == null) delete q.k; else q.k = k;
  if (ORIGQ[q.id].t === t && (t === 'ne' || t === 'sent') && ORIGQ[q.id].k != null) q.k = ORIGQ[q.id].k;
}
function saveDraft() {
  readForm();
  const q = R.draft, id = q.id, pr = problems(q).filter(p => p !== 'no answer key');
  if (isRC(q) && !q.c.passText.length) pr.push('the passage is empty');
  if (pr.length) { $('rErr').textContent = 'Not saved: ' + pr.join('; ') + '.'; return; }
  const an = ANCHOR[q.c.passage];
  if (an && JSON.stringify(q.c.passText) !== JSON.stringify(B.passages[q.c.passage])) putPending('p', an, JSON.stringify(q.c.passText) === JSON.stringify(ORIGP[q.c.passage]) ? null : q.c.passText);
  putPending('q', id, { ...diffQ(ORIGQ[id], q), ok: Date.now() });
  R.draft = null; R.dirty = false; R.crop = false; queueFlush(1500); drawReview();
}
function bindCrop() {
  const im = $('rImg'), box = $('rBox'); let s = null;
  const at = e => { const r = im.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(v => Math.min(1, Math.max(0, v))); };
  const rect = e => { const [x, y] = at(e); return [Math.min(s[0], x), Math.min(s[1], y), Math.max(s[0], x), Math.max(s[1], y)]; };
  im.onpointerdown = e => { if (!R.crop) return; e.preventDefault(); s = at(e); im.setPointerCapture(e.pointerId); };
  im.onpointermove = e => { if (!s) return; const [a, b, c, d] = rect(e); box.classList.remove('hide'); box.style.cssText = `left:${a * 100}%;top:${b * 100}%;width:${(c - a) * 100}%;height:${(d - b) * 100}%`; };
  im.onpointercancel = () => { s = null; box.classList.add('hide'); };
  im.onpointerup = e => {
    if (!s) return; const r = rect(e).map(v => +v.toFixed(4)); s = null; box.classList.add('hide');
    if (r[2] - r[0] < .02 || r[3] - r[1] < .02) return;
    readForm(); const c = R.draft.c; c.fig = [...(c.fig || []), { crop: r }]; c.figpos ??= 'above';
    R.crop = false; R.dirty = true; im.classList.remove('crop'); drawForm(); drawPreview(R.draft);
  };
}
document.addEventListener('keydown', e => {
  if (!R || $('revov').innerHTML || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
  else if (!R.draft && e.key === 'e' && $('rEdit')) { e.preventDefault(); startEdit(); } else if (!R.draft && e.key === 'c' && $('rOk')) markOk();
});
window.addEventListener('beforeunload', e => { if (R?.dirty) e.preventDefault(); });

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

// ---------- progress sync ----------
function mergeProgress(v) {
  let changed = false;
  for (const [id, a] of Object.entries(v.att || {})) { const m = S.att[id]; if (testById(id) && run?.a.id !== id && (!m || (a.finished || a.started || 0) > (m.finished || m.started || 0))) { S.att[id] = a; changed = true; } }
  if ((v.examAt || 0) > (S.examAt || 0) || (v.exam && !S.exam)) { S.exam = v.exam; S.examAt = v.examAt || Date.now(); $('examDate').value = S.exam || ''; changed = true; }
  if (changed) { save(); if (!run) renderHome(); }
}
async function syncProgress() {
  if (!CFG) { $('syncNote').textContent = 'Progress is saved in this browser only. Use Export and Import to move it between devices.'; return; }
  try {
    const [remote, set] = await Promise.all([FB.attempts(), FB.settings()]), att = {};
    for (const [id, d] of Object.entries(remote)) try { att[id] = JSON.parse(d.data); } catch (e) {}
    mergeProgress({ att, exam: set?.exam, examAt: set?.examAt });
    for (const a of Object.values(S.att)) if (a.finished && (remote[a.id]?.finished || 0) < a.finished) await FB.saveAttempt(a);
    if ((S.examAt || 0) > (set?.examAt || 0)) await FB.saveSettings({ exam: S.exam || '', examAt: S.examAt });
    $('syncNote').textContent = 'Finished tests are saved to your account and show on any device you sign in on. A test in progress stays on this device until you finish it.';
  } catch (e) { syncFailed(e); }
}
function syncFailed(e) { $('syncNote').textContent = `Not saved to your account yet. ${fbError(e)} It is safe in this browser and is sent the next time the app loads.`; }
async function pushAttempt(a) { if (!CFG) return; try { await FB.saveAttempt(a); } catch (e) { syncFailed(e); } }
async function pushSettings() { if (!CFG) return; try { await FB.saveSettings({ exam: S.exam, examAt: S.examAt }); } catch (e) { syncFailed(e); } }

// ---------- progress backup ----------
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
      mergeProgress(v); await syncProgress(); $('syncNote').textContent = 'Progress imported.';
    } catch (e) { $('syncNote').textContent = 'That file is not a progress export from this app.'; }
  };
}
// ---------- account menu and colors ----------
const COLORS = { indigo: ['Indigo', '#5b3fd1', '#f1ecfd', '#ffc93c'], ocean: ['Ocean', '#1f6fd1', '#e9f2fc', '#ffd54a'], forest: ['Forest', '#1f8a5b', '#eaf6ef', '#ffcf4a'], sunset: ['Sunset', '#d93d25', '#fdf0eb', '#ffc23d'] };
function closeMenu() { $('pm').classList.add('hide'); $('meB').setAttribute('aria-expanded', 'false'); }
function initMenu() {
  $('uiMode').innerHTML = [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([k, n]) => `<button data-mode="${k}">${n}</button>`).join('');
  $('uiColor').innerHTML = Object.entries(COLORS).map(([k, [n, ...c]]) => `<button data-color="${k}"><i>${c.map(x => `<b style="background:${x}"></b>`).join('')}</i>${n}</button>`).join('');
  const saveUI = () => { try { localStorage.setItem('grePrep.ui', JSON.stringify(UI)); } catch (e) {} };
  // side pane: the hamburger shrinks it to icons, which then need their names as tooltips
  window.markNav = () => {
    const open = document.documentElement.dataset.nav === 'open', b = $('navB');
    b.setAttribute('aria-expanded', open); b.title = open ? 'Collapse menu' : 'Expand menu'; b.setAttribute('aria-label', b.title);
    for (const t of document.querySelectorAll('.tabs button')) t.title = open ? '' : t.getAttribute('aria-label');
  };
  $('navB').onclick = () => { UI.nav = document.documentElement.dataset.nav === 'open' ? 'mini' : 'open'; paintNav(); saveUI(); };
  markNav();
  const mark = () => { for (const b of $('pm').querySelectorAll('[data-mode],[data-color]')) b.setAttribute('aria-pressed', (b.dataset.mode || b.dataset.color) === UI[b.dataset.mode ? 'mode' : 'color']); };
  for (const b of $('pm').querySelectorAll('[data-mode],[data-color]')) b.onclick = () => { if (b.dataset.mode) UI.mode = b.dataset.mode; else UI.color = b.dataset.color; paintUI(); mark(); saveUI(); };
  mark();
  $('meB').onclick = () => $('meB').setAttribute('aria-expanded', !$('pm').classList.toggle('hide'));
  document.addEventListener('click', e => { if (!e.target.closest('#pm,#meB,#ovl')) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('pm').classList.contains('hide')) { closeMenu(); $('meB').focus(); } });
}
initMenu();
initBackup();
boot();
}
