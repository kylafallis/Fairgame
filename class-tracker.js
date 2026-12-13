/* ================================================================
   FairGame - class-tracker.js

   Class Progress, in the teacher portal. One grid for the whole class:
   each student down the side, each checkpoint across the top, with a
   due date worked back from the fair date. A tap on a square cycles
   it from blank to Done to Needs help. Squares that are blank after
   their due date read as Late.

   Around the grid: what is due next and how many have it done, a list
   of students to nudge (with what each is missing), a list of students
   who asked for help, a copy button for those names and a printed
   class chart.

   Students come from the teacher's student list, plus any names typed
   here. Saved on this device only, in localStorage fg_class_<uid>.

   API: FGClass.mount({ user, section, students, fairDate }),
        FGClass.refresh(), FGClass.stats()
   ================================================================ */
(function () {
  'use strict';

  // Weeks before the fair for each default checkpoint.
  const DEFAULTS = [
    ['Topic chosen', 12], ['Forms signed', 10], ['Experiment started', 8],
    ['Data collected', 5], ['Report drafted', 3], ['Board finished', 1],
  ];
  const DAY = 86400000;
  let o = {}, uid = 'demo', listed = [], st = { cps: null, extra: [], marks: {}, fair: '', edit: false };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = () => Math.random().toString(36).slice(2, 8);
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_class_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_class_' + uid, JSON.stringify(st)); } catch (e) {} }, 250); };

  // Dates are kept as "YYYY-MM-DD" and read as local dates.
  const parse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const short = s => { const d = parse(s); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''; };
  const daysTo = s => { const d = parse(s); return d ? Math.round((d - today()) / DAY) : null; };

  function fairDate() { const f = (o.fairDate && o.fairDate()) || ''; return parse(f) ? f : (parse(st.fair) ? st.fair : ''); }
  function defaults(fair) {
    const F = parse(fair);
    return DEFAULTS.map(([name, w]) => ({ id: id(), name, w, due: F ? iso(new Date(F - w * 7 * DAY)) : '' }));
  }
  // Checkpoints that still follow the fair date move when it changes.
  function syncDates() {
    const F = parse(fairDate());
    if (!st.cps) st.cps = defaults(fairDate());
    if (F) st.cps.forEach(c => { if (c.w != null) c.due = iso(new Date(F - c.w * 7 * DAY)); });
  }

  function students() {
    const a = listed.map(s => ({ id: 'l_' + (s.id ?? s.full_name), name: s.full_name || 'Student', grade: s.grade_level || '', title: s.project_title || '', listed: true }));
    return a.concat(st.extra.map(s => ({ id: s.id, name: s.name, grade: '', title: '', listed: false })))
      .sort((x, y) => x.name.localeCompare(y.name));
  }
  const mark = (s, c) => st.marks[s.id + ':' + c.id] || '';
  const late = (s, c) => !mark(s, c) || mark(s, c) === 'help' ? (daysTo(c.due) != null && daysTo(c.due) < 0) : false;

  function stats() {
    const S = students(), C = st.cps || [];
    let done = 0, help = 0, lateN = 0;
    S.forEach(s => C.forEach(c => { const m = mark(s, c); if (m === 'done') done++; if (m === 'help') help++; if (late(s, c)) lateN++; }));
    return { students: S.length, checkpoints: C.length, done, help, late: lateN, flagged: help > 0 };
  }

  /* ── Drawing ── */
  function cell(s, c) {
    const m = mark(s, c), l = late(s, c);
    const word = m === 'done' ? 'Done' : m === 'help' ? 'Help' : l ? 'Late' : '';
    const cls = m === 'done' ? 'is-done' : m === 'help' ? 'is-help' : l ? 'is-late' : '';
    const say = s.name + ', ' + c.name + ': ' + (m === 'done' ? 'done' : m === 'help' ? 'needs help' : l ? 'late, not done' : 'not done') + '. Tap to change.';
    return `<td class="ct-c"><button type="button" class="ct-sq ${cls}" data-s="${esc(s.id)}" data-c="${esc(c.id)}" aria-label="${esc(say)}">${word}</button></td>`;
  }

  function nextDue() {
    const C = (st.cps || []).filter(c => daysTo(c.due) != null && daysTo(c.due) >= 0).sort((a, b) => a.due.localeCompare(b.due));
    return C[0] || null;
  }

  function render() {
    const sec = o.section; if (!sec) return;
    syncDates();
    const S = students(), C = st.cps, F = fairDate(), nx = nextDue();
    const doneOf = c => S.filter(s => mark(s, c) === 'done').length;

    // Who to nudge: missing a checkpoint that is past due, most behind first.
    const behind = S.map(s => ({ s, miss: C.filter(c => late(s, c)) })).filter(x => x.miss.length).sort((a, b) => b.miss.length - a.miss.length || a.s.name.localeCompare(b.s.name));
    const helpers = S.map(s => ({ s, on: C.filter(c => mark(s, c) === 'help') })).filter(x => x.on.length);

    const lead = !S.length ? 'Add your students to start tracking.'
      : nx ? `${esc(nx.name)} is due ${daysTo(nx.due) === 0 ? 'today' : daysTo(nx.due) === 1 ? 'tomorrow' : 'in ' + daysTo(nx.due) + ' days'}, and ${doneOf(nx)} of ${S.length} ${S.length === 1 ? 'student has' : 'students have'} it done.`
      : F ? 'Every checkpoint date has passed. The grid shows who finished what.'
      : 'Set your fair date and each checkpoint gets a due date.';

    sec.innerHTML = `
      <div class="section-heading flex justify-between items-center" style="flex-wrap:wrap;gap:12px;">
        <div><h2>Class Progress</h2><p>Where every project stands, one checkpoint at a time</p></div>
        <div class="ct-act">
          <button type="button" class="btn-outline" data-a="edit">${st.edit ? 'Done changing' : 'Change checkpoints'}</button>
          <button type="button" class="btn-primary" data-a="print"${S.length ? '' : ' disabled'}>Print class chart</button>
        </div>
      </div>

      <div class="ct-lead card"><div class="ct-lead-in">
        <p class="ct-lead-p">${lead}</p>
        <div class="ct-kpis">
          <div><span class="ct-k">${S.length}</span><span class="ct-kl">Students</span></div>
          <div><span class="ct-k">${behind.length}</span><span class="ct-kl">Behind</span></div>
          <div><span class="ct-k">${helpers.length}</span><span class="ct-kl">Asked for help</span></div>
        </div>
      </div></div>

      ${st.edit ? editor(F) : ''}

      <div class="ct-grid">
        <div class="card ct-main">
          <div class="card-header"><h3>Class grid</h3><span class="ct-hint">Tap a square to mark it Done. Tap again for Needs help.</span></div>
          ${S.length ? `<div class="ct-scroll"><table class="ct-table">
            <thead><tr><th class="ct-name">Student</th>${C.map(c => `<th class="ct-h${nx && nx.id === c.id ? ' is-next' : ''}"><span class="ct-hn">${esc(c.name)}</span><span class="ct-hd">${c.due ? 'Due ' + short(c.due) : 'No date'}</span><span class="ct-hc">${doneOf(c)} of ${S.length}</span></th>`).join('')}<th class="ct-h ct-pr"><span class="ct-hn">Done</span></th></tr></thead>
            <tbody>${S.map(s => {
              const d = C.filter(c => mark(s, c) === 'done').length, pct = C.length ? Math.round(d / C.length * 100) : 0;
              return `<tr><th class="ct-name" scope="row"><span class="ct-sn">${esc(s.name)}</span>${s.title ? `<span class="ct-st">${esc(s.title)}</span>` : ''}${s.listed || !st.edit ? '' : `<button type="button" class="ct-x" data-rm="${esc(s.id)}" aria-label="Remove ${esc(s.name)}">Remove</button>`}</th>
                ${C.map(c => cell(s, c)).join('')}
                <td class="ct-pr"><span class="ct-n">${d}/${C.length}</span><span class="ct-bar"><i style="width:${pct}%"></i></span></td></tr>`;
            }).join('')}</tbody></table></div>` : `<div class="ct-empty"><p>No students yet. Add names below, or add them to your Students list and they show up here.</p></div>`}
          <form class="ct-add" data-a="add"><label for="ctNew">Add a student here</label><input id="ctNew" maxlength="60" placeholder="Student name" autocomplete="off"><button class="btn-outline btn-xs" type="submit">Add</button></form>
        </div>

        <div class="ct-side">
          <div class="card">
            <div class="card-header"><h3>Who to nudge</h3>${behind.length ? `<button type="button" class="btn-xs" data-a="copy">Copy names</button>` : ''}</div>
            <div class="ct-pad">${behind.length ? `<ul class="ct-list">${behind.map(x => `<li><span class="ct-ln">${esc(x.s.name)}</span><span class="ct-lm">Missing ${x.miss.map(c => esc(c.name.toLowerCase())).join(', ')}</span></li>`).join('')}</ul>`
              : `<p class="ct-muted">${S.length ? 'Nobody has missed a due date.' : 'Students who miss a due date show up here.'}</p>`}
              <p class="ct-copied" role="status" aria-live="polite"></p></div>
          </div>
          <div class="card">
            <div class="card-header"><h3>Asked for help</h3></div>
            <div class="ct-pad">${helpers.length ? `<ul class="ct-list">${helpers.map(x => `<li><span class="ct-ln">${esc(x.s.name)}</span><span class="ct-lm">With ${x.on.map(c => esc(c.name.toLowerCase())).join(', ')}</span></li>`).join('')}</ul>
              <p class="ct-muted ct-tip">A student who is stuck for more than a week may do well with a mentor. They can ask for one at <a href="mentor-request">the mentor request page</a>.</p>`
              : `<p class="ct-muted">Mark a square Needs help and the student shows up here.</p>`}</div>
          </div>
        </div>
      </div>
`;
  }

  function editor(F) {
    return `<div class="card ct-edit"><div class="card-header"><h3>Checkpoints</h3></div><div class="ct-pad">
      ${o.fairDate && o.fairDate() ? `<p class="ct-muted">Dates count back from your fair on ${esc(short(F))}. Change one and it stays put.</p>`
        : `<div class="ct-fair"><label class="ct-fl" for="ctFair">Fair date</label><input type="date" id="ctFair" value="${esc(st.fair)}"><span class="ct-muted">Or set it in My Fair, and the dates follow it.</span></div>`}
      <div class="ct-rows">${st.cps.map((c, i) => `<div class="ct-row" data-i="${i}">
        <span class="ct-rn">${i + 1}</span>
        <input class="ct-in" data-f="name" value="${esc(c.name)}" maxlength="40" aria-label="Checkpoint ${i + 1} name">
        <input class="ct-in" type="date" data-f="due" value="${esc(c.due)}" aria-label="Checkpoint ${i + 1} due date">
        <span class="ct-muted ct-w">${c.w != null ? c.w + (c.w === 1 ? ' week' : ' weeks') + ' before' : 'Set by you'}</span>
        <button type="button" class="ct-x" data-rmc="${i}" aria-label="Remove ${esc(c.name)}">Remove</button></div>`).join('')}</div>
      <div class="ct-edit-act"><button type="button" class="btn-outline btn-xs" data-a="addcp">Add a checkpoint</button><button type="button" class="btn-xs" data-a="reset">Go back to the six standard ones</button></div>
    </div></div>`;
  }

  /* ── Printing ── */
  function print() {
    const S = students(), C = st.cps;
    let box = document.getElementById('ctPrintBox');
    if (!box) { box = document.createElement('div'); box.id = 'ctPrintBox'; box.setAttribute('aria-hidden', 'true'); document.body.appendChild(box); }
    const sym = (s, c) => { const m = mark(s, c); return m === 'done' ? 'Done' : m === 'help' ? 'Help' : late(s, c) ? 'Late' : ''; };
    box.innerHTML = `<h1>Class progress</h1><p>${esc((o.school && o.school()) || '')}${fairDate() ? ' · Fair on ' + esc(short(fairDate())) : ''} · Printed ${esc(today().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}</p>
      <table><thead><tr><th>Student</th>${C.map(c => `<th>${esc(c.name)}<br><small>${c.due ? 'Due ' + esc(short(c.due)) : ''}</small></th>`).join('')}</tr></thead>
      <tbody>${S.map(s => `<tr><td>${esc(s.name)}</td>${C.map(c => `<td class="p-${sym(s, c).toLowerCase() || 'none'}">${sym(s, c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    document.body.classList.add('ct-printing');
    const off = () => { document.body.classList.remove('ct-printing'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
  }

  /* ── Events ── */
  function wire() {
    const sec = o.section;
    sec.addEventListener('click', e => {
      const sq = e.target.closest('.ct-sq');
      if (sq) {
        const k = sq.dataset.s + ':' + sq.dataset.c, m = st.marks[k] || '';
        const nxt = m === '' ? 'done' : m === 'done' ? 'help' : '';
        if (nxt) st.marks[k] = nxt; else delete st.marks[k];
        save(); keepFocus(sq.dataset.s, sq.dataset.c); return;
      }
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        if (!rm.classList.contains('is-sure')) { rm.classList.add('is-sure'); rm.textContent = 'Remove?'; return; }
        st.extra = st.extra.filter(s => s.id !== rm.dataset.rm);
        Object.keys(st.marks).forEach(k => { if (k.startsWith(rm.dataset.rm + ':')) delete st.marks[k]; });
        save(); render(); return;
      }
      const rc = e.target.closest('[data-rmc]');
      if (rc) {
        if (!rc.classList.contains('is-sure')) { rc.classList.add('is-sure'); rc.textContent = 'Remove?'; return; }
        st.cps.splice(+rc.dataset.rmc, 1); save(); render(); return;
      }
      const a = e.target.closest('button[data-a]')?.dataset.a;
      if (a === 'edit') { st.edit = !st.edit; save(); render(); }
      else if (a === 'print') print();
      else if (a === 'addcp') { st.cps.push({ id: id(), name: 'New checkpoint', w: null, due: '' }); save(); render(); sec.querySelector('.ct-row:last-child .ct-in')?.select(); }
      else if (a === 'reset') { st.cps = defaults(fairDate()); save(); render(); }
      else if (a === 'copy') copy();
    });
    sec.addEventListener('submit', e => {
      if (!e.target.matches('form[data-a=add]')) return;
      e.preventDefault();
      const inp = e.target.querySelector('input'), name = inp.value.trim().replace(/\s+/g, ' ');
      if (!name) return;
      st.extra.push({ id: 'x_' + id(), name }); save(); render();
      sec.querySelector('#ctNew')?.focus();
    });
    sec.addEventListener('change', e => {
      if (e.target.id === 'ctFair') { st.fair = e.target.value; save(); render(); return; }
      const row = e.target.closest('.ct-row'); if (!row) return;
      const c = st.cps[+row.dataset.i], f = e.target.dataset.f;
      if (f === 'name') c.name = e.target.value.trim() || c.name;
      if (f === 'due') { c.due = e.target.value; c.w = null; }
      save(); render();
    });
  }

  function keepFocus(s, c) {
    render();
    const b = [...o.section.querySelectorAll('.ct-sq')].find(x => x.dataset.s === s && x.dataset.c === c);
    if (b) b.focus();
  }

  function copy() {
    const S = students(), C = st.cps;
    const lines = S.map(s => ({ s, miss: C.filter(c => late(s, c)) })).filter(x => x.miss.length)
      .map(x => x.s.name + ': ' + x.miss.map(c => c.name.toLowerCase()).join(', '));
    const txt = lines.join('\n'), msg = o.section.querySelector('.ct-copied');
    const ok = () => { if (msg) msg.textContent = 'Copied ' + lines.length + (lines.length === 1 ? ' name.' : ' names.'); };
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(ok, () => { if (msg) msg.textContent = 'Copy did not work here. Select the names and copy them.'; });
  }

  async function refresh() {
    try { listed = (o.students ? await o.students() : []) || []; } catch (e) { listed = []; }
    render();
  }

  function mount(opts) {
    o = opts || {}; uid = (o.user && o.user.id) || 'demo';
    load(); if (!o.section) return;
    wire(); refresh();
  }

  window.FGClass = { mount, refresh, stats: () => { syncDates(); return stats(); } };
})();
