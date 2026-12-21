// ---------- text rendering ----------
function md(t) {
  t = String(t ?? '');
  const out = []; let tbl = [], para = [];
  const inline = x => esc(x).replace(/\\\$/g, '<span class="nomath">$</span>').replace(/\*\*(.+?)\*\*/g, '<mark>$1</mark>');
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
  try { window.renderMathInElement(el, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], ignoredClasses: ['nomath'], throwOnError: false }); } catch (e) {}
}
const FIGS = {};
function figHtml(q) {
  if (!q.c.fig) return '';
  return `<div class="figs">${q.c.fig.map(([f, k, ar]) => `<img class="fig" data-fig="${f}|${esc(k)}" alt="Figure for this question" style="aspect-ratio:1/${ar}">`).join('')}</div>`;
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
    } else left = P.map(p => md(p)).join('');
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
