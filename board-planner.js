/* ================================================================
   FairGame - board-planner.js

   Board Planner, in the student portal. The student writes each part
   of their display board and sees it laid out on a trifold as they
   type: question, background and hypothesis on the left, title and
   results in the middle, method, conclusion and next steps on the
   right. Each part has a word limit, so the board stays readable from
   a step away.

   "Print the parts" prints each part in large type, one to a page,
   ready to trim and glue. "Print the layout" prints the whole board
   on one page to plan with.

   Saved on this device only, in localStorage fg_board_<uid>.

   API: FGBoard.mount({ user, section, title }), FGBoard.stats()
   ================================================================ */
(function () {
  'use strict';

  // panel: l, c, r. max: words that still read from a step away.
  const PARTS = [
    { k: 'title', panel: 'c', label: 'Title', max: 10, rows: 1, hint: 'Short and specific. A question works well as a title.' },
    { k: 'question', panel: 'l', label: 'Question', max: 25, rows: 2, hint: 'The one question your project answers.' },
    { k: 'why', panel: 'l', label: 'Why it matters', max: 50, rows: 3, hint: 'Who would care about the answer, and why.' },
    { k: 'hyp', panel: 'l', label: 'Hypothesis', max: 30, rows: 2, hint: 'What you expected, and why. "If ..., then ..., because ..." works.' },
    { k: 'result', panel: 'c', label: 'What I found', max: 30, rows: 2, hint: 'Your main result in one sentence, with a number.' },
    { k: 'method', panel: 'r', label: 'What I did', max: 80, rows: 4, hint: 'What you changed, what you measured, what stayed the same, and how many trials.' },
    { k: 'concl', panel: 'r', label: 'What it means', max: 50, rows: 3, hint: 'Whether the result supported your hypothesis, and what it suggests.' },
    { k: 'next', panel: 'r', label: 'Next steps', max: 35, rows: 2, hint: 'One thing you would improve and one thing you would test next.' },
  ];
  const TEXT = PARTS.map(p => p.k);

  let o = {}, uid = 'demo', st = { v: {}, graphs: 2 };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_board_' + uid) || '{}')); } catch (e) {} };
  let saveT;
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem('fg_board_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 400); };

  function stats() {
    const filled = TEXT.filter(k => words(st.v[k]) > 0).length;
    const over = PARTS.filter(p => words(st.v[p.k]) > p.max).length;
    const total = TEXT.reduce((a, k) => a + words(st.v[k]), 0);
    return { filled, of: TEXT.length, over, total, graphs: st.graphs };
  }

  function counter(p) {
    const n = words(st.v[p.k]);
    return `<span class="bp-count${n > p.max ? ' is-over' : ''}" id="bpc-${p.k}">${n} / ${p.max} words</span>`;
  }

  function block(p, compact) {
    const v = st.v[p.k] || '', n = words(v);
    if (p.k === 'title') return `<div class="bp-b bp-title${n > p.max ? ' is-over' : ''}${!n ? ' is-empty' : ''}">${n ? esc(v) : 'Your title'}</div>`;
    return `<div class="bp-b${n > p.max ? ' is-over' : ''}${!n ? ' is-empty' : ''}"><b>${esc(p.label)}</b><p>${n ? esc(v) : esc(p.hint)}</p></div>`;
  }

  function graphs() {
    return `<div class="bp-graphs bp-g${st.graphs}">${Array.from({ length: st.graphs }, (_, i) => `<div class="bp-graph"><span>${i === 0 ? 'Main graph' : i === 1 ? 'Photo of the setup' : i === 2 ? 'Second graph' : 'Photo'}</span></div>`).join('')}</div>`;
  }

  function board() {
    const col = c => PARTS.filter(p => p.panel === c);
    return `<div class="bp-board" aria-label="Board layout">
      <div class="bp-panel">${col('l').map(p => block(p)).join('')}</div>
      <div class="bp-panel bp-mid">${block(PARTS[0])}${graphs()}${block(PARTS.find(p => p.k === 'result'))}</div>
      <div class="bp-panel">${col('r').map(p => block(p)).join('')}</div>
    </div>`;
  }

  function checks() {
    const s = stats(), out = [];
    out.push([s.filled === s.of, s.filled === s.of ? 'Every part has words' : `${s.of - s.filled} part${s.of - s.filled > 1 ? 's are' : ' is'} still empty`]);
    out.push([!s.over, !s.over ? 'Every part is short enough to read from a step away' : `${s.over} part${s.over > 1 ? 's are' : ' is'} over the word limit`]);
    const r = st.v.result || '';
    out.push([/\d/.test(r), /\d/.test(r) ? 'Your main result has a number in it' : 'Put a number in your main result, like "38% more"']);
    out.push([st.graphs >= 1, 'At least one graph in the middle, where judges look first']);
    return `<ul class="bp-checks">${out.map(([ok, t]) => `<li class="${ok ? 'ok' : ''}"><i aria-hidden="true"></i>${esc(t)}</li>`).join('')}</ul>`;
  }

  function render() {
    const el = o.section; if (!el) return;
    if (!st.v.title && o.title) st.v.title = o.title;
    const groups = [['l', 'Left panel'], ['c', 'Middle panel'], ['r', 'Right panel']];
    el.innerHTML = `
      <div class="section-heading"><h2>Board Planner</h2><p>Write each part of your board and see it laid out as you type</p></div>
      <div class="bp-grid">
        <div class="card bp-edit">
          ${groups.map(([g, name]) => `<fieldset class="bp-group"><legend>${name}</legend>
            ${PARTS.filter(p => p.panel === g).map(p => `<div class="bp-field">
              <div class="bp-lab"><label for="bp-${p.k}">${esc(p.label)}</label>${counter(p)}</div>
              ${p.rows === 1 ? `<input id="bp-${p.k}" data-k="${p.k}" type="text" value="${esc(st.v[p.k] || '')}" placeholder="${esc(p.hint)}">`
                : `<textarea id="bp-${p.k}" data-k="${p.k}" rows="${p.rows}" placeholder="${esc(p.hint)}">${esc(st.v[p.k] || '')}</textarea>`}
            </div>`).join('')}
            ${g === 'c' ? `<div class="bp-field"><div class="bp-lab"><span>Graphs and photos</span></div><div class="bp-seg" role="radiogroup" aria-label="Graphs and photos">${[1, 2, 3, 4].map(n => `<button role="radio" aria-checked="${n === st.graphs}" data-g="${n}">${n}</button>`).join('')}</div></div>` : ''}
          </fieldset>`).join('')}
        </div>
        <div class="bp-side">
          <div class="card bp-view">
            <div class="card-header"><h3>Your board</h3><span class="bp-total" id="bpTotal"></span></div>
            <div class="bp-stage" id="bpBoard">${board()}</div>
            <div id="bpChecks">${checks()}</div>
            <div class="bp-actions">
              <button class="btn-primary" id="bpPrintParts">Print the parts</button>
              <button class="btn-outline" id="bpPrintLayout">Print the layout</button>
            </div>
            <p class="bp-small">Print the parts gives each part its own page in large type, ready to trim and glue. Check your fair’s rules on names and photos of people before you print.</p>
          </div>
        </div>
      </div>`;

    const refresh = () => {
      el.querySelector('#bpBoard').innerHTML = board();
      el.querySelector('#bpChecks').innerHTML = checks();
      const s = stats();
      el.querySelector('#bpTotal').textContent = `${s.total} words`;
    };
    refresh();
    el.querySelectorAll('[data-k]').forEach(f => f.addEventListener('input', () => {
      st.v[f.dataset.k] = f.value;
      const p = PARTS.find(x => x.k === f.dataset.k);
      el.querySelector('#bpc-' + p.k).outerHTML = counter(p);
      refresh(); save();
    }));
    el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
      st.graphs = +b.dataset.g;
      el.querySelectorAll('[data-g]').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      refresh(); save();
    });
    el.querySelector('#bpPrintParts').onclick = () => print('parts');
    el.querySelector('#bpPrintLayout').onclick = () => print('layout');
  }

  function print(kind) {
    let box = document.getElementById('bpPrint');
    if (!box) { box = document.createElement('div'); box.id = 'bpPrint'; document.body.appendChild(box); }
    if (kind === 'layout') {
      box.innerHTML = `<div class="bp-pp-layout"><h1>Board layout</h1>${board()}<p>Planned in the FairGame Board Planner</p></div>`;
    } else {
      const order = ['title', 'question', 'why', 'hyp', 'result', 'method', 'concl', 'next'];
      box.innerHTML = order.map(k => PARTS.find(p => p.k === k)).filter(p => words(st.v[p.k])).map(p =>
        p.k === 'title' ? `<section class="bp-pp bp-pp-title"><h1>${esc(st.v.title)}</h1></section>`
          : `<section class="bp-pp"><h2>${esc(p.label)}</h2><p>${esc(st.v[p.k])}</p></section>`).join('')
        || '<section class="bp-pp"><p>Write at least one part first.</p></section>';
    }
    document.body.classList.add('bp-printing');
    const done = () => { document.body.classList.remove('bp-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  window.FGBoard = {
    parts: PARTS, stats,
    // Used by the Data Log to put its result sentence on the board.
    setPart(k, text) { if (!TEXT.includes(k)) return; st.v[k] = String(text || ''); save(); if (o.section) render(); },
    mount(opts) { o = opts || {}; uid = (o.user && o.user.id) || 'demo'; load(); render(); },
  };
})();
