/* ================================================================
   FairGame - sources.js

   Sources, in the student portal. A student keeps each source they
   read, with one line on what it found and three quick checks on
   whether it can be trusted. The reference list builds itself from
   the same entries, in a simple version of APA style, ready to copy.

   The goal comes from the student's plan: 3 sources up to grade 6,
   10 for an ISEF-track project, 5 otherwise.

   Saved on this device only, in localStorage fg_sources_<uid>.

   API: FGSources.mount({ user, section, goal }), FGSources.stats()
   ================================================================ */
(function () {
  'use strict';

  const KINDS = [['web', 'Website'], ['article', 'Article'], ['book', 'Book'], ['video', 'Video'], ['interview', 'Interview']];
  const CHECKS = [
    ['who', 'I know who wrote it'],
    ['where', 'It says where its facts come from'],
    ['expert', 'The people behind it study this subject'],
  ];
  let o = {}, uid = 'demo', st = { list: [] }, form = null, sure = '';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = () => Math.random().toString(36).slice(2, 8);
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_sources_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_sources_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 250); };
  const goal = () => { const g = o.goal ? +o.goal() : 5; return g > 0 ? g : 5; };
  const trim = s => String(s || '').trim().replace(/\s+/g, ' ');
  const dot = s => /[.?!]$/.test(s) ? s : s + '.';
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  const sortKey = s => (s.author || s.title || '').replace(/^(the|a|an)\s+/i, '').toLowerCase();

  /* ── Reference list ──
     Returns parts so the same entry can be drawn with italics or copied
     as plain text. */
  function ref(s) {
    const who = trim(s.author), title = trim(s.title), site = trim(s.site), yr = '(' + (trim(s.year) || 'n.d.') + ').', url = trim(s.url);
    if (!who && !title) return [];
    const out = [], add = (t, i) => out.push({ t, i: !!i });
    if (s.kind === 'interview') {
      add(dot(who || 'Interview') + ' ' + yr);
      add(title ? ' Personal interview about ' + dot(title.replace(/^[A-Z](?![A-Z])/, c => c.toLowerCase())) : ' Personal interview.');
      return out;
    }
    const titleItalic = s.kind !== 'article';
    const T = s.kind === 'video' ? [title || 'Untitled', ' [Video].'] : [dot(title || 'Untitled'), ''];
    if (who) { add(dot(who) + ' ' + yr + ' '); add(T[0], titleItalic); if (T[1]) add(T[1]); }
    else { add(T[0], titleItalic); if (T[1]) add(T[1]); add(' ' + yr); }
    if (site) { add(' '); if (s.kind === 'article') { add(site, true); add('.'); } else add(dot(site)); }
    if (url && s.kind !== 'book') add(' ' + url);
    return out;
  }
  const refText = s => ref(s).map(x => x.t).join('').replace(/\s+/g, ' ').trim();
  const refHTML = s => ref(s).map(x => x.i ? '<i>' + esc(x.t) + '</i>' : esc(x.t)).join('');

  function stats() {
    const L = st.list || [];
    return { n: L.length, noted: L.filter(s => trim(s.found)).length, cited: L.filter(s => trim(s.title)).length,
      trusted: L.filter(s => CHECKS.every(([k]) => s.checks && s.checks[k])).length, goal: goal() };
  }

  /* ── Drawing ── */
  function render() {
    const sec = o.section; if (!sec) return;
    const S = stats(), g = S.goal, left = Math.max(0, g - S.noted);
    const lead = !S.n ? `Your plan asks for ${g} sources. Add each one as you read it, with one line on what it found.`
      : left ? `${S.noted} of ${g} sources have a note on what they found. ${left === 1 ? 'One more' : left + ' more'} and the reading step is done.`
      : `You have ${S.noted} sources with notes, enough for your plan. Keep adding any that help.`;
    const L = (st.list || []).slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));

    sec.innerHTML = `
      <div class="section-heading flex justify-between items-center" style="flex-wrap:wrap;gap:12px;">
        <div><h2>Sources</h2><p>What you read, what it found, and your reference list</p></div>
        ${form ? '' : `<button type="button" class="btn-primary" data-a="new">Add a source</button>`}
      </div>
      <div class="card sr-lead"><div class="sr-lead-in">
        <p class="sr-lead-p">${esc(lead)}</p>
        <div class="sr-dots" aria-hidden="true">${Array.from({ length: Math.max(g, S.n) }, (_, i) => `<i class="${i < S.noted ? 'is-on' : i < S.n ? 'is-half' : ''}"></i>`).join('')}</div>
      </div></div>
      ${form ? editor() : ''}
      <div class="sr-grid">
        <div class="sr-col">
          ${L.length ? (st.list || []).slice().reverse().map(card).join('') : `<div class="card"><div class="sr-empty"><p>No sources yet. Good places to start: your school library’s databases, science museum and university pages, and government science agencies.</p></div></div>`}
        </div>
        <div class="card sr-refs">
          <div class="card-header"><h3>Reference list</h3>${L.filter(s => trim(s.title) || trim(s.author)).length ? `<button type="button" class="btn-xs" data-a="copy">Copy list</button>` : ''}</div>
          <div class="sr-pad">${L.length ? `<ol class="sr-reflist">${L.map(s => `<li>${refHTML(s)}</li>`).join('')}</ol>` : `<p class="sr-muted">Your reference list fills in here as you add sources.</p>`}
            <p class="sr-muted sr-style">A simple version of APA style. If your fair asks for another style, your teacher can tell you which.</p>
            <p class="sr-copied" role="status" aria-live="polite"></p></div>
        </div>
      </div>`;
  }

  function card(s) {
    const n = CHECKS.filter(([k]) => s.checks && s.checks[k]).length;
    const kind = (KINDS.find(k => k[0] === s.kind) || KINDS[0])[1];
    const meta = [trim(s.author), trim(s.site) || host(s.url), trim(s.year)].filter(Boolean).join(' · ');
    return `<article class="card sr-card">
      <div class="sr-card-in">
        <div class="sr-top"><span class="sr-kind">${esc(kind)}</span><span class="chip ${n === 3 ? 'chip-ok' : n ? 'chip-wait' : 'chip-off'}">${n} of 3 checks</span></div>
        <h3 class="sr-t">${esc(trim(s.title) || 'Untitled source')}</h3>
        ${meta ? `<p class="sr-meta">${esc(meta)}</p>` : ''}
        ${trim(s.found) ? `<p class="sr-found"><span>What it found</span>${esc(s.found)}</p>` : `<p class="sr-found is-empty">Add one line on what this source found.</p>`}
        ${n < 3 ? `<p class="sr-warn">${n === 0 ? 'Check who wrote this before you rely on it.' : 'Look for a second source that says the same thing.'}</p>` : ''}
        <div class="sr-act"><button type="button" class="btn-xs" data-edit="${esc(s.id)}">Edit</button><button type="button" class="sr-x${sure === s.id ? ' is-sure' : ''}" data-rm="${esc(s.id)}">${sure === s.id ? 'Remove?' : 'Remove'}</button></div>
      </div></article>`;
  }

  function editor() {
    const s = form;
    const f = (k, label, ph, extra = '') => `<label class="sr-f"><span>${label}</span><input data-k="${k}" value="${esc(s[k] || '')}" placeholder="${esc(ph)}" ${extra}></label>`;
    return `<div class="card sr-form"><div class="card-header"><h3>${s.id ? 'Edit source' : 'Add a source'}</h3></div><form class="sr-pad" data-a="save" novalidate>
      <div class="sr-seg" role="radiogroup" aria-label="Kind of source">${KINDS.map(([k, l]) => `<button type="button" role="radio" aria-checked="${s.kind === k}" data-kind="${k}">${l}</button>`).join('')}</div>
      <div class="sr-fields">
        ${f('title', s.kind === 'interview' ? 'What you talked about' : 'Title', s.kind === 'book' ? 'The book’s title' : 'The page or article title', 'maxlength="200"')}
        ${f('author', s.kind === 'interview' ? 'Who you talked to' : 'Author or organization', s.kind === 'interview' ? 'Their name and job' : 'Last name, first initial. Or the group that wrote it', 'maxlength="120"')}
        ${s.kind === 'interview' ? '' : f('site', s.kind === 'book' ? 'Publisher' : 'Website, magazine or journal', s.kind === 'book' ? 'Who published it' : 'Where it was published', 'maxlength="120"')}
        ${f('year', 'Year', 'Leave blank if none', 'maxlength="4" inputmode="numeric" class="sr-yr"')}
        ${s.kind === 'book' || s.kind === 'interview' ? '' : f('url', 'Link', 'https://', 'maxlength="400" inputmode="url"')}
      </div>
      <label class="sr-f sr-wide"><span>What it found</span><textarea data-k="found" rows="2" maxlength="400" placeholder="One line in your own words, for example: Mulch kept soil about 5 °F cooler in summer.">${esc(s.found || '')}</textarea></label>
      <fieldset class="sr-checks"><legend>Can you trust it?</legend>${CHECKS.map(([k, l]) => `<label><input type="checkbox" data-c="${k}"${s.checks && s.checks[k] ? ' checked' : ''}> ${l}</label>`).join('')}</fieldset>
      <p class="sr-preview"><span>In your reference list</span>${refHTML(s) || '<em>Fill in the title and author to see it here.</em>'}</p>
      <div class="sr-form-act"><button class="btn-primary" type="submit">${s.id ? 'Save changes' : 'Save source'}</button><button type="button" class="btn-outline" data-a="cancel">Cancel</button><span class="sr-err" role="alert"></span></div>
    </form></div>`;
  }

  /* ── Events ── */
  function wire() {
    const sec = o.section;
    sec.addEventListener('click', e => {
      const k = e.target.closest('[data-kind]');
      if (k && form) { form.kind = k.dataset.kind; render(); sec.querySelector('.sr-form input')?.focus(); return; }
      const ed = e.target.closest('[data-edit]');
      if (ed) { const s = st.list.find(x => x.id === ed.dataset.edit); if (s) { form = JSON.parse(JSON.stringify(s)); sure = ''; render(); sec.querySelector('.sr-form')?.scrollIntoView({ block: 'start' }); } return; }
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        if (sure !== rm.dataset.rm) { sure = rm.dataset.rm; render(); return; }
        st.list = st.list.filter(s => s.id !== rm.dataset.rm); sure = ''; save(); render(); return;
      }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'new') { form = { kind: 'web', checks: {} }; render(); sec.querySelector('.sr-form input')?.focus(); }
      else if (a === 'cancel') { form = null; render(); }
      else if (a === 'copy') copy();
    });
    sec.addEventListener('input', e => {
      if (!form) return;
      const k = e.target.dataset.k; if (k) form[k] = e.target.value;
      const c = e.target.dataset.c; if (c) { form.checks = form.checks || {}; form.checks[c] = e.target.checked; }
      const pv = sec.querySelector('.sr-preview');
      if (pv) pv.innerHTML = '<span>In your reference list</span>' + (trim(form.title) || trim(form.author) ? refHTML(form) : '<em>Fill in the title and author to see it here.</em>');
    });
    sec.addEventListener('submit', e => {
      if (!e.target.matches('form[data-a=save]')) return;
      e.preventDefault();
      const err = sec.querySelector('.sr-err');
      if (!trim(form.title) && !trim(form.author)) { err.textContent = 'Add at least a title or an author.'; return; }
      if (trim(form.url) && !/^https?:\/\//i.test(trim(form.url))) { err.textContent = 'Links start with https://'; return; }
      if (trim(form.year) && !/^\d{4}$/.test(trim(form.year))) { err.textContent = 'Write the year as four numbers, or leave it blank.'; return; }
      const clean = { id: form.id || id(), kind: form.kind || 'web', checks: form.checks || {} };
      ['title', 'author', 'site', 'year', 'url', 'found'].forEach(k => { clean[k] = trim(form[k]); });
      if (clean.kind === 'book' || clean.kind === 'interview') clean.url = '';
      if (clean.kind === 'interview') clean.site = '';
      const i = st.list.findIndex(s => s.id === clean.id);
      if (i >= 0) st.list[i] = clean; else st.list.push(clean);
      form = null; save(); render();
    });
  }

  function copy() {
    const L = (st.list || []).slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    const txt = L.map(refText).join('\n'), msg = o.section.querySelector('.sr-copied');
    const done = ok => { if (msg) msg.textContent = ok ? 'Copied. Paste it at the end of your report.' : 'Copy did not work here. Select the list and copy it.'; };
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => done(true), () => done(false)); else done(false);
  }

  function mount(opts) {
    o = opts || {}; uid = (o.user && o.user.id) || 'demo';
    load(); if (!Array.isArray(st.list)) st.list = [];
    if (!o.section) return;
    wire(); render();
  }

  window.FGSources = { mount, stats, refText };
})();
