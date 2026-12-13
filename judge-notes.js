/* ================================================================
   FairGame - judge-notes.js

   Judging Notes, in the judge portal. On fair day a judge keeps quick
   scores and two comments for each project, with a timer for the
   interview, then copies them onto the official cards. After a few
   projects it gently points out two common pulls from the Scoring
   Fairly guide: bunching every score in the middle, and scoring later
   projects lower when tired.

   Scores use the FairGame rubric: five criteria from 0 to 10, weighted
   30, 30, 15, 15 and 10, for a total out of 100.

   Saved on this device only, in localStorage fg_jnotes_<uid>. The page
   asks for project numbers, not student names.

   API: FGJudgeNotes.mount({ user, section }), FGJudgeNotes.stats()
   ================================================================ */
(function () {
  'use strict';

  const CRIT = [
    { k: 'sci', t: 'Scientific Thought', s: 'ST', w: 3 },
    { k: 'cre', t: 'Creative Ability', s: 'CA', w: 3 },
    { k: 'tho', t: 'Thoroughness', s: 'Th', w: 1.5 },
    { k: 'ski', t: 'Skill', s: 'Sk', w: 1.5 },
    { k: 'cla', t: 'Clarity', s: 'Cl', w: 1 },
  ];
  const MINS = [10, 12, 15];

  let o = {}, uid = 'demo', st = { min: 12, list: [], cur: null, t0: null, acc: 0 }, sure = '', tick = null;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = () => Math.random().toString(36).slice(2, 8);
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_jnotes_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_jnotes_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 250); };
  const trim = s => String(s || '').trim();
  const full = p => CRIT.every(c => Number.isInteger(p.s && p.s[c.k]));
  const total = p => Math.round(CRIT.reduce((a, c) => a + ((p.s && p.s[c.k]) || 0) * c.w, 0));
  const nScored = p => CRIT.filter(c => Number.isInteger(p.s && p.s[c.k])).length;
  const name = p => [trim(p.no), trim(p.title)].filter(Boolean).join(' · ') || 'Project';
  const done = () => (st.list || []).filter(p => p.done);
  const cur = () => (st.list || []).find(p => p.id === st.cur) || null;

  function stats() {
    const D = done();
    return { n: D.length, scored: D.filter(full).length, good: D.length > 0 && D.every(p => trim(p.good)), next: D.length > 0 && D.every(p => trim(p.next)) };
  }

  /* ── Timer ── */
  const elapsed = () => st.acc + (st.t0 ? Date.now() - st.t0 : 0);
  function clock() {
    const left = st.min * 60000 - elapsed(), over = left < 0, a = Math.abs(left);
    const m = Math.floor(a / 60000), s = Math.floor((a % 60000) / 1000);
    return { text: (over ? '+' : '') + m + ':' + String(s).padStart(2, '0'), cls: over ? 'is-over' : left <= 120000 ? 'is-near' : '', note: over ? 'Over time. Thank them and wrap up.' : left <= 120000 ? 'Two minutes left. Time for the last question.' : st.t0 ? 'Running' : elapsed() ? 'Paused' : 'Ready' };
  }
  function paintClock() {
    const sec = o.section; if (!sec) return;
    const c = clock(), el = sec.querySelector('.jn-time'), nt = sec.querySelector('.jn-tnote');
    if (el) { el.textContent = c.text; el.className = 'jn-time ' + c.cls; }
    if (nt) nt.textContent = c.note;
  }
  function run(on) {
    if (on && !st.t0) st.t0 = Date.now();
    if (!on && st.t0) { st.acc += Date.now() - st.t0; st.t0 = null; }
    clearInterval(tick); if (st.t0) tick = setInterval(paintClock, 250);
    save();
  }
  function resetClock() { st.t0 = null; st.acc = 0; clearInterval(tick); save(); }

  /* ── Fairness notes ── */
  function fairness() {
    const T = done().filter(full).map(total);
    if (T.length < 4) return '';
    const hi = Math.max(...T), lo = Math.min(...T), avg = T.reduce((a, b) => a + b, 0) / T.length;
    if (hi - lo < 12) return `Your totals are all between ${lo} and ${hi}. If the projects really differ, use more of the 0 to 10 scale so the strongest ones stand out.`;
    if (T.length >= 6) {
      const last = (T[T.length - 1] + T[T.length - 2]) / 2;
      if (last < avg - 12) return 'Your last two totals are well below your average. That can be the projects, or it can be a long day. If you are tired, take a short break before the next one.';
    }
    return '';
  }

  /* ── Drawing ── */
  function render() {
    const sec = o.section; if (!sec) return;
    const D = done(), F = D.filter(full).map(total), p = cur();
    const lead = !D.length ? 'No projects yet. Start one when the first student is ready.'
      : `${D.length} ${D.length === 1 ? 'project' : 'projects'} judged${F.length ? `. Average ${Math.round(F.reduce((a, b) => a + b, 0) / F.length)}${F.length > 1 ? `, from ${Math.min(...F)} to ${Math.max(...F)}` : ''}` : ''}.`;
    const fair = fairness(), c = clock();

    sec.innerHTML = `
      <div class="section-heading flex justify-between items-center" style="flex-wrap:wrap;gap:12px;">
        <div><h2>Judging Notes</h2><p>Scores and comments as you go, to copy onto the official cards</p></div>
        <div class="jn-head-act">${D.length ? `<button type="button" class="btn-outline" data-a="copy">Copy all notes</button><button type="button" class="jn-x${sure === 'day' ? ' is-sure' : ''}" data-a="clear">${sure === 'day' ? 'Clear every note?' : 'Start a new day'}</button>` : ''}</div>
      </div>
      <div class="card jn-lead"><div class="jn-lead-in">
        <p class="jn-lead-p">${esc(lead)}</p>
        <p class="jn-priv">Saved on this device only. Use project numbers, not student names.</p>
      </div></div>
      ${fair ? `<div class="jn-fair" role="note">${esc(fair)}</div>` : ''}
      <p class="jn-copied" role="status" aria-live="polite"></p>
      <div class="jn-grid">
        <div class="jn-main">${p ? editor(p) : `<div class="card"><div class="jn-start">
          <p>When the next student is ready, start a project. The timer starts with it.</p>
          <button type="button" class="btn-primary" data-a="new">Start a project</button></div></div>`}</div>
        <div class="jn-side">
          <div class="card jn-timer">
            <div class="card-header"><h3>Interview timer</h3>
              <div class="jn-seg" role="radiogroup" aria-label="Minutes per project">${MINS.map(m => `<button type="button" role="radio" aria-checked="${st.min === m}" data-min="${m}">${m} min</button>`).join('')}</div></div>
            <div class="jn-tbody">
              <div class="jn-time ${c.cls}" aria-live="off">${c.text}</div>
              <div class="jn-tnote">${esc(c.note)}</div>
              <div class="jn-tact"><button type="button" class="btn-primary" data-a="${st.t0 ? 'pause' : 'go'}">${st.t0 ? 'Pause' : elapsed() ? 'Resume' : 'Start'}</button><button type="button" class="btn-outline" data-a="reset">Reset</button></div>
            </div>
          </div>
          <div class="card jn-list">
            <div class="card-header"><h3>Judged today</h3><span class="jn-count">${D.length}</span></div>
            ${D.length ? `<ol class="jn-rows">${D.slice().reverse().map(row).join('')}</ol>` : `<p class="jn-empty">Projects you finish show here, newest first.</p>`}
          </div>
        </div>
      </div>`;
  }

  function row(p) {
    const miss = [!full(p) && 'scores', !trim(p.good) && 'a strength', !trim(p.next) && 'a next step'].filter(Boolean);
    return `<li class="jn-row">
      <div class="jn-row-t"><b>${esc(name(p))}</b>
        <span class="jn-row-s">${full(p) ? CRIT.map(c => c.s + ' ' + p.s[c.k]).join(' · ') : nScored(p) + ' of 5 scored'}</span>
        ${miss.length ? `<span class="jn-miss">Still needs ${esc(miss.join(' and '))}</span>` : ''}</div>
      <div class="jn-row-n">${full(p) ? total(p) : '–'}</div>
      <button type="button" class="btn-xs" data-edit="${esc(p.id)}">Edit</button>
    </li>`;
  }

  function editor(p) {
    const ok = full(p);
    return `<div class="card jn-ed"><div class="card-header"><h3>${p.done ? 'Edit project' : 'This project'}</h3><span class="jn-tot${ok ? ' is-full' : ''}">${ok ? `<b>${total(p)}</b> of 100` : nScored(p) + ' of 5 scored'}</span></div>
      <div class="jn-pad">
        <div class="jn-ids">
          <label class="jn-f jn-no"><span>Project number</span><input data-k="no" value="${esc(p.no || '')}" maxlength="12" placeholder="B-14" autocomplete="off"></label>
          <label class="jn-f"><span>Short title</span><input data-k="title" value="${esc(p.title || '')}" maxlength="80" placeholder="Seed growth under colored light" autocomplete="off"></label>
        </div>
        <div class="jn-crit">${CRIT.map(c => `<div class="jn-c">
          <div class="jn-c-t"><b id="jnL-${c.k}">${c.t}</b><span>${c.w * 10}%</span></div>
          <div class="jn-scale" role="radiogroup" aria-labelledby="jnL-${c.k}">${Array.from({ length: 11 }, (_, i) => `<button type="button" role="radio" aria-checked="${p.s && p.s[c.k] === i}" data-c="${c.k}" data-v="${i}">${i}</button>`).join('')}</div>
        </div>`).join('')}</div>
        <label class="jn-f jn-wide"><span>One thing they did well</span><textarea data-k="good" rows="2" maxlength="300" placeholder="Name the exact thing, for example: you ran five trials of every color and kept the lamp the same height.">${esc(p.good || '')}</textarea></label>
        <label class="jn-f jn-wide"><span>One specific next step</span><textarea data-k="next" rows="2" maxlength="300" placeholder="Something they could do next time, for example: measure how bright each filter is, so color is the only thing that changes.">${esc(p.next || '')}</textarea></label>
        <div class="jn-ed-act">
          <button type="button" class="btn-primary" data-a="finish">${p.done ? 'Save changes' : 'Finish project'}</button>
          ${p.done ? `<button type="button" class="btn-outline" data-a="close">Close</button>` : ''}
          <button type="button" class="jn-x${sure === p.id ? ' is-sure' : ''}" data-a="rm">${sure === p.id ? 'Delete this project?' : 'Delete'}</button>
        </div>
      </div></div>`;
  }

  function text() {
    return done().map(p => `${name(p)}: ${full(p) ? total(p) + ' of 100 (' + CRIT.map(c => c.s + ' ' + p.s[c.k]).join(', ') + ')' : nScored(p) + ' of 5 scored'}\n  Did well: ${trim(p.good) || '-'}\n  Next step: ${trim(p.next) || '-'}`).join('\n\n');
  }

  /* ── Events ── */
  function wire() {
    const sec = o.section;
    sec.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.a !== 'clear' && b.dataset.a !== 'rm') sure = '';
      if (b.dataset.min) { st.min = +b.dataset.min; save(); render(); sec.querySelector(`[data-min="${b.dataset.min}"]`)?.focus(); return; }
      if (b.dataset.c) {
        const p = cur(); if (!p) return; p.s = p.s || {}; p.s[b.dataset.c] = +b.dataset.v; save(); render();
        sec.querySelector(`[data-c="${b.dataset.c}"][data-v="${b.dataset.v}"]`)?.focus(); return;
      }
      if (b.dataset.edit) { st.cur = b.dataset.edit; save(); render(); sec.querySelector('.jn-ed')?.scrollIntoView({ block: 'start' }); return; }
      const a = b.dataset.a;
      if (a === 'new') {
        const p = { id: id(), no: '', title: '', s: {}, good: '', next: '', done: false };
        st.list.push(p); st.cur = p.id; resetClock(); run(true); render(); sec.querySelector('[data-k="no"]')?.focus(); return;
      }
      if (a === 'go') { run(true); render(); sec.querySelector('[data-a="pause"]')?.focus(); return; }
      if (a === 'pause') { run(false); render(); sec.querySelector('[data-a="go"]')?.focus(); return; }
      if (a === 'reset') { resetClock(); render(); return; }
      if (a === 'finish') {
        const p = cur(); if (!p) return;
        const was = p.done; p.done = true; st.cur = null; if (!was) { run(false); resetClock(); }
        save(); render(); sec.querySelector('[data-a="new"]')?.focus(); return;
      }
      if (a === 'close') { st.cur = null; save(); render(); return; }
      if (a === 'rm') {
        const p = cur(); if (!p) return;
        if (sure !== p.id) { sure = p.id; render(); sec.querySelector('[data-a="rm"]')?.focus(); return; }
        st.list = st.list.filter(x => x.id !== p.id); st.cur = null; sure = ''; if (!p.done) resetClock(); save(); render(); return;
      }
      if (a === 'clear') {
        if (sure !== 'day') { sure = 'day'; render(); sec.querySelector('[data-a="clear"]')?.focus(); return; }
        st.list = []; st.cur = null; sure = ''; resetClock(); save(); render(); return;
      }
      if (a === 'copy') {
        const msg = sec.querySelector('.jn-copied'), tx = text();
        (navigator.clipboard ? navigator.clipboard.writeText(tx) : Promise.reject()).then(() => { if (msg) msg.textContent = 'Copied your notes for ' + done().length + ' projects.'; })
          .catch(() => { if (msg) msg.textContent = 'Copying did not work in this browser. Select the notes in each project instead.'; });
      }
    });
    sec.addEventListener('input', e => {
      const k = e.target.dataset.k, p = cur(); if (!k || !p) return;
      p[k] = e.target.value; save();
    });
    sec.addEventListener('keydown', e => {
      const b = e.target.closest('[role="radio"]'); if (!b || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const sib = [...b.parentNode.children], i = sib.indexOf(b), n = sib[(i + (e.key === 'ArrowRight' ? 1 : sib.length - 1)) % sib.length];
      e.preventDefault(); n.click();
    });
  }

  function mount(opts) {
    o = opts || {}; uid = (o.user && o.user.id) || 'demo';
    load(); st.list = Array.isArray(st.list) ? st.list : [];
    if (!o.section) return;
    wire(); render(); if (st.t0) tick = setInterval(paintClock, 250);
  }

  window.FGJudgeNotes = { mount, stats };
})();
