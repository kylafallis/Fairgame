/* ================================================================
   FairGame - outreach.js

   Outreach, in the student ambassador portal. An ambassador logs each
   thing they do to bring students in (a class visit, an email, a
   poster, bring-a-friend and so on), how many students it reached and
   how many joined. The page counts toward the club's goal and shows
   which kinds of outreach actually bring students in, so the next
   effort goes where it works.

   The goal comes from My Plan ("How many students do you hope to bring
   in?"), and can be changed here. Saved on this device only, in
   localStorage fg_outreach_<uid>.

   API: FGOutreach.mount({ user, section, plan }), FGOutreach.stats()
   ================================================================ */
(function () {
  'use strict';

  const KINDS = [
    ['class', 'Class visit'], ['email', 'Email or message'], ['friend', 'Bring a friend'], ['announce', 'Announcement'],
    ['poster', 'Poster'], ['table', 'Info table'], ['teacher', 'Teacher referral'],
  ];
  const IDEAS = {
    class: 'Ask a science teacher for five minutes at the start of class and show the pitch deck.',
    email: 'Send the student-to-student email from the resources to a club or grade list your sponsor approves.',
    friend: 'Ask each member to bring one friend to the next meeting.',
    announce: 'Ask the office to read a one-line announcement with the meeting day and room.',
    poster: 'Put a poster by the science rooms with the meeting day and a question that makes people curious.',
    table: 'Set up a table at lunch with a finished board from last year and a sign-up sheet.',
    teacher: 'Ask teachers to name two students who ask good questions in class, then invite them by name.',
  };
  const label = k => (KINDS.find(x => x[0] === k) || KINDS[0])[1];

  let o = {}, uid = 'demo', st = { goal: null, list: [] }, form = null, sure = '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = () => Math.random().toString(36).slice(2, 8);
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_outreach_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_outreach_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 250); };
  const int = v => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : null; };
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nice = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || ''); return m ? MON[+m[2] - 1] + ' ' + +m[3] : ''; };

  function goal() {
    if (int(st.goal)) return int(st.goal);
    const p = (o.plan && o.plan()) || {};
    return int(p.goalStudents) || 10;
  }

  function byKind() {
    const m = {};
    (st.list || []).forEach(e => {
      const k = m[e.kind] || (m[e.kind] = { kind: e.kind, n: 0, joined: 0, reached: 0, reachedJoined: 0 });
      k.n++; k.joined += int(e.joined) || 0;
      if (int(e.reached)) { k.reached += int(e.reached); k.reachedJoined += int(e.joined) || 0; }
    });
    return Object.values(m).sort((a, b) => b.joined - a.joined || a.n - b.n);
  }

  function stats() {
    const L = st.list || [];
    return { n: L.length, joined: L.reduce((a, e) => a + (int(e.joined) || 0), 0), goal: goal(),
      classes: L.filter(e => e.kind === 'class').length, emails: L.filter(e => e.kind === 'email').length, friends: L.filter(e => e.kind === 'friend').length };
  }

  /* ── Drawing ── */
  function render() {
    const sec = o.section; if (!sec) return;
    const S = stats(), K = byKind(), left = Math.max(0, S.goal - S.joined), top = K[0];
    const lead = !S.n ? `Your goal is ${S.goal} students. Log each thing you do to bring people in, and this page shows what works.`
      : left ? `${S.joined} ${S.joined === 1 ? 'student has' : 'students have'} joined from ${S.n} ${S.n === 1 ? 'effort' : 'efforts'}. ${left} more to reach your goal of ${S.goal}.`
      : `${S.joined} students have joined. You reached your goal of ${S.goal}.`;
    const tried = new Set(K.map(k => k.kind));
    const next = top && top.joined ? { t: `${label(top.kind)} brought the most students. Plan another one.`, d: IDEAS[top.kind] }
      : { t: 'Try a class visit first.', d: IDEAS.class };
    const fresh = KINDS.map(k => k[0]).filter(k => !tried.has(k) && (!top || k !== top.kind)).slice(0, 2);
    const max = Math.max(1, ...K.map(k => k.joined));
    // The kind that turns the most of the people it reaches into members, when it is not already the top one.
    const rated = K.filter(k => k.reached >= 5).map(k => Object.assign({ rate: k.reachedJoined / k.reached }, k)).sort((a, b) => b.rate - a.rate)[0];
    const rate = rated && top && rated.kind !== top.kind && rated.rate >= 0.2 ? `${label(rated.kind)} reaches fewer people, but ${Math.round(rated.rate * 100)}% of them joined. It is worth doing again too.` : '';

    sec.innerHTML = `
      <div class="section-heading flex justify-between items-center" style="flex-wrap:wrap;gap:12px;">
        <div><h2>Outreach</h2><p>How you bring students in, and what works best</p></div>
        ${form ? '' : `<button type="button" class="btn-primary" data-a="new">Log outreach</button>`}
      </div>
      <div class="card or-lead"><div class="or-lead-in">
        <p class="or-lead-p">${esc(lead)}</p>
        <div class="or-meter" role="img" aria-label="${S.joined} of ${S.goal} students">
          <div class="or-meter-bar"><i style="width:${Math.min(100, S.joined / S.goal * 100)}%"></i></div>
          <div class="or-meter-l"><b>${S.joined}</b> of <label>${'goal '}<input type="number" min="1" max="500" inputmode="numeric" data-a="goal" value="${S.goal}" aria-label="Goal number of students"></label></div>
        </div>
      </div></div>
      ${form ? editor() : ''}
      <div class="or-grid">
        <div class="or-col">
          <div class="card or-next">
            <div class="or-next-in"><span class="or-k">Next step</span><p class="or-next-t">${esc(next.t)}</p><p class="or-next-d">${esc(next.d)}</p>
            ${rate ? `<p class="or-rate">${esc(rate)}</p>` : ''}
            ${fresh.length ? `<p class="or-fresh">Not tried yet: ${fresh.map(k => esc(label(k).toLowerCase())).join(' and ')}.</p>` : ''}</div>
          </div>
          <div class="card or-works">
            <div class="card-header"><h3>What brings students in</h3></div>
            ${K.length ? `<ul class="or-bars">${K.map(k => `<li>
              <span class="or-bar-l">${esc(label(k.kind))}<small>${k.n} ${k.n === 1 ? 'time' : 'times'}${k.reached ? ` · ${Math.round(k.reachedJoined / k.reached * 100)}% of those reached joined` : ''}</small></span>
              <span class="or-bar"><i style="width:${k.joined / max * 100}%"></i></span><b class="or-bar-n">${k.joined}</b></li>`).join('')}</ul>`
              : `<p class="or-empty">Once you log some outreach, this shows which kinds bring the most students.</p>`}
          </div>
        </div>
        <div class="card or-log">
          <div class="card-header"><h3>Log</h3><span class="or-count">${S.n}</span></div>
          ${S.n ? `<ol class="or-rows">${(st.list || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(row).join('')}</ol>`
            : `<p class="or-empty">Nothing logged yet.</p>`}
        </div>
      </div>`;
  }

  function row(e) {
    const r = int(e.reached), j = int(e.joined) || 0;
    return `<li class="or-row">
      <div class="or-date">${esc(nice(e.date))}</div>
      <div class="or-row-t"><b>${esc(label(e.kind))}</b>${e.where ? `<span>${esc(e.where)}</span>` : ''}${e.note ? `<em>${esc(e.note)}</em>` : ''}</div>
      <div class="or-row-n"><b>${j}</b> joined${r ? `<small>of ${r} reached</small>` : ''}</div>
      <div class="or-row-act"><button type="button" class="btn-xs" data-edit="${esc(e.id)}">Edit</button></div>
    </li>`;
  }

  function editor() {
    const e = form;
    return `<div class="card or-form"><div class="card-header"><h3>${e.id ? 'Edit outreach' : 'Log outreach'}</h3></div><form class="or-pad" data-a="save" novalidate>
      <div class="or-seg" role="radiogroup" aria-label="Kind of outreach">${KINDS.map(([k, l]) => `<button type="button" role="radio" aria-checked="${e.kind === k}" data-kind="${k}">${l}</button>`).join('')}</div>
      <div class="or-fields">
        <label class="or-f"><span>Date</span><input type="date" data-k="date" value="${esc(e.date || '')}"></label>
        <label class="or-f or-where"><span>Where or who</span><input data-k="where" maxlength="100" value="${esc(e.where || '')}" placeholder="${e.kind === 'class' ? 'Ms. Ruiz’s 3rd period biology' : e.kind === 'friend' ? 'Members who brought someone' : 'For example: the 9th grade list'}"></label>
        <label class="or-f or-num"><span>Students reached</span><input type="number" min="0" max="2000" inputmode="numeric" data-k="reached" value="${esc(e.reached ?? '')}" placeholder="About"></label>
        <label class="or-f or-num"><span>Joined so far</span><input type="number" min="0" max="500" inputmode="numeric" data-k="joined" value="${esc(e.joined ?? '')}" placeholder="0"></label>
      </div>
      <label class="or-f or-wide"><span>Note for next time</span><input data-k="note" maxlength="160" value="${esc(e.note || '')}" placeholder="What worked, or what to change"></label>
      <p class="or-hint">You can come back and change how many joined as students sign up.</p>
      <div class="or-form-act"><button class="btn-primary" type="submit">${e.id ? 'Save changes' : 'Save'}</button><button type="button" class="btn-outline" data-a="cancel">Cancel</button>
        ${e.id ? `<button type="button" class="or-x${sure === e.id ? ' is-sure' : ''}" data-a="rm">${sure === e.id ? 'Remove?' : 'Remove'}</button>` : ''}<span class="or-err" role="alert"></span></div>
    </form></div>`;
  }

  /* ── Events ── */
  function wire() {
    const sec = o.section;
    sec.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.kind && form) { form.kind = b.dataset.kind; render(); sec.querySelector(`[data-kind="${b.dataset.kind}"]`)?.focus(); return; }
      if (b.dataset.edit) { const e = st.list.find(x => x.id === b.dataset.edit); if (e) { form = Object.assign({}, e); sure = ''; render(); sec.querySelector('.or-form')?.scrollIntoView({ block: 'start' }); } return; }
      const a = b.dataset.a;
      if (a === 'new') { form = { kind: 'class', date: today(), where: '', reached: '', joined: '', note: '' }; sure = ''; render(); sec.querySelector('.or-form [data-k="where"]')?.focus(); return; }
      if (a === 'cancel') { form = null; sure = ''; render(); sec.querySelector('[data-a="new"]')?.focus(); return; }
      if (a === 'rm') {
        if (sure !== form.id) { sure = form.id; render(); sec.querySelector('[data-a="rm"]')?.focus(); return; }
        st.list = st.list.filter(x => x.id !== form.id); form = null; sure = ''; save(); render(); return;
      }
    });
    sec.addEventListener('input', ev => {
      const k = ev.target.dataset.k;
      if (k && form) { form[k] = ev.target.value; return; }
      if (ev.target.dataset.a === 'goal') { const n = int(ev.target.value); if (n && n <= 500) { st.goal = n; save(); } }
    });
    sec.addEventListener('change', ev => { if (ev.target.dataset.a === 'goal') { render(); const g = sec.querySelector('[data-a="goal"]'); g?.focus(); } });
    sec.addEventListener('submit', ev => {
      ev.preventDefault(); if (!form) return;
      const err = sec.querySelector('.or-err'), r = form.reached === '' ? null : int(form.reached), j = form.joined === '' ? 0 : int(form.joined);
      if (form.reached !== '' && r == null) { err.textContent = 'Students reached should be a number.'; return; }
      if (j == null) { err.textContent = 'Joined should be a number.'; return; }
      if (r != null && j > r) { err.textContent = 'More joined than were reached. Check the two numbers.'; return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date || '')) { err.textContent = 'Add the date.'; return; }
      const e = { id: form.id || id(), kind: form.kind, date: form.date, where: String(form.where || '').trim(), reached: r, joined: j, note: String(form.note || '').trim() };
      const i = st.list.findIndex(x => x.id === e.id); if (i >= 0) st.list[i] = e; else st.list.push(e);
      form = null; save(); render(); sec.querySelector('[data-a="new"]')?.focus();
    });
  }

  function mount(opts) {
    o = opts || {}; uid = (o.user && o.user.id) || 'demo';
    load(); st.list = Array.isArray(st.list) ? st.list : [];
    if (!o.section) return;
    wire(); render();
  }

  window.FGOutreach = { mount, stats, refresh: () => o.section && render() };
})();
