/* ================================================================
   FairGame - approvals.js

   Approvals, in the student portal. A student answers a few yes or no
   questions about the project and gets the list of papers that need
   signing, who signs each one, and which must be signed before any
   work starts. Each paper can be marked To do, Asked or Signed, and
   the list prints as one page to hand to a teacher.

   Form numbers follow the Regeneron ISEF International Rules and only
   show when the student says their fair follows them. Rules change each
   year, so the page always points back to the teacher and the current
   forms.

   Answers start from the student's plan (fg_plan_student_<uid>).
   Saved on this device only, in localStorage fg_approvals_<uid>.

   API: FGApprovals.mount({ user, section, plan }), FGApprovals.stats()
   ================================================================ */
(function () {
  'use strict';

  const QS = [
    ['humans', 'People', 'Surveys, taste tests, interviews, measuring anyone, or an app that collects data from users'],
    ['animals', 'Vertebrate animals', 'Including pets and fish, even if you only watch them'],
    ['microbes', 'Microbes', 'Growing bacteria, mold or yeast, or swabbing surfaces or people'],
    ['tissue', 'Tissue or body fluids', 'Human or animal tissue, blood, saliva or other body fluids'],
    ['chemicals', 'Hazards', 'Strong acids or bases, open flame, lasers, drones, high voltage or power tools'],
    ['lab', 'A research lab', 'Some of the work happens at a university, hospital or company lab'],
    ['continuing', 'Last year’s project', 'This project continues one you entered before'],
  ];
  const STATES = [['todo', 'To do'], ['asked', 'Asked'], ['signed', 'Signed']];

  let o = {}, uid = 'demo', st = { a: null, isef: '', s: {}, started: false };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_approvals_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_approvals_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 200); };

  /* Answers start from the plan until the student changes one here. */
  function answers() {
    if (st.a) return st.a;
    const p = (o.plan && o.plan()) || {}, sp = Array.isArray(p.special) ? p.special : [];
    return Object.fromEntries(QS.map(([k]) => [k, sp.includes(k)]));
  }
  function isef() {
    if (st.isef) return st.isef;
    const p = (o.plan && o.plan()) || {};
    return p.goal === 'isef' ? 'yes' : 'unsure';
  }

  /* ── The list of papers ──
     before: must be signed before any work starts. */
  function papers() {
    const a = answers(), I = isef() !== 'no', review = a.humans || a.animals || a.microbes || a.tissue;
    const L = [
      { k: 'plan', t: 'Research plan', who: 'You write it. Your teacher reads it before you start.', form: I ? 'Research plan' : '', before: true },
    ];
    if (I) {
      L.push(
        { k: 'sponsor', t: 'Adult sponsor checklist', who: 'Your teacher or adult sponsor', form: 'Form 1', before: true },
        { k: 'student', t: 'Student checklist', who: 'You, checked by your adult sponsor', form: 'Form 1A', before: true },
        { k: 'approval', t: 'Approval form', who: review ? 'You, a parent or guardian, and the review committee' : 'You and a parent or guardian', form: 'Form 1B', before: true },
      );
    } else {
      L.push(
        { k: 'sponsor', t: 'Teacher approval of your plan', who: 'Your teacher', form: '', before: true },
        { k: 'approval', t: 'Parent or guardian permission', who: 'A parent or guardian', form: '', before: true },
      );
    }
    if (a.humans) L.push(
      { k: 'irb', t: 'Human participants review', who: 'Your school’s review committee approves it', form: I ? 'Form 4' : '', before: true },
      { k: 'consent', t: 'Consent from each person', who: 'Each person in your study, and a parent for anyone under 18', form: I ? 'Consent form' : '', before: true });
    if (a.animals) L.push(
      { k: 'animal', t: 'Animal review', who: 'A review committee, and the adult who will supervise the animal care', form: I ? (a.lab ? 'Form 5B' : 'Form 5A') : '', before: true });
    if (a.microbes || a.tissue) L.push(
      { k: 'phba', t: 'Microbe and biology risk review', who: 'A review committee and a qualified scientist', form: I ? 'Form 6A' : '', before: true });
    if (a.tissue) L.push(
      { k: 'tissue', t: 'Tissue and body fluid form', who: 'The scientist or lab that provides the tissue', form: I ? 'Form 6B' : '', before: true });
    if (a.microbes || a.tissue) L.push(
      { k: 'qs', t: 'Qualified scientist form', who: 'A scientist with a degree in the subject who agrees to supervise', form: I ? 'Form 2' : '', before: true });
    if (a.chemicals) L.push(
      { k: 'risk', t: 'Risk assessment', who: 'The adult who will be there when you do the risky part', form: I ? 'Form 3' : '', before: true });
    if (a.lab) L.push(
      { k: 'inst', t: 'Research lab form', who: 'The scientist who supervised you there, once the work is done', form: I ? 'Form 1C' : '', before: false });
    if (a.continuing) L.push(
      { k: 'cont', t: 'Continuation form', who: 'You and your adult sponsor, saying what is new this year', form: I ? 'Form 7' : '', before: false });
    if (I) L.push(
      { k: 'abstract', t: 'Abstract', who: 'You write it once the research is done', form: 'Abstract', before: false, write: true });
    return L;
  }
  const state = k => (st.s && st.s[k]) || 'todo';

  function stats() {
    const P = papers(), B = P.filter(p => p.before);
    const signed = P.filter(p => state(p.k) === 'signed').length, signedBefore = B.filter(p => state(p.k) === 'signed').length;
    return { n: P.length, before: B.length, signed, signedBefore, ready: signedBefore === B.length, all: signed === P.length,
      special: QS.slice(0, 5).filter(([k]) => answers()[k]).length };
  }

  /* ── Drawing ── */
  function render() {
    const sec = o.section; if (!sec) return;
    const a = answers(), I = isef(), P = papers(), S = stats();
    const left = S.before - S.signedBefore;
    const lead = S.ready
      ? (S.all ? 'Every paper on your list is signed. Keep copies with your notebook for the fair.' : 'Everything you need before you start is signed. You can begin the work.')
      : `You need ${S.n} papers. ${S.before} must be signed before you start, and ${left === S.before ? 'none of those are signed yet' : left + (left === 1 ? ' is' : ' are') + ' still waiting'}.`;

    sec.innerHTML = `
      <div class="section-heading flex justify-between items-center" style="flex-wrap:wrap;gap:12px;">
        <div><h2>Approvals</h2><p>What needs signing, who signs it, and what has to come first</p></div>
        <button type="button" class="btn-outline" data-a="print">Print for my teacher</button>
      </div>
      <div class="card ap-lead${S.ready ? ' is-ready' : ''}"><div class="ap-lead-in">
        <p class="ap-lead-p">${esc(lead)}</p>
        <div class="ap-bar" role="img" aria-label="${S.signed} of ${S.n} signed">${P.map(p => `<i class="is-${state(p.k)}${p.before ? '' : ' is-later'}"></i>`).join('')}</div>
      </div></div>
      ${st.started && !S.ready ? `<div class="ap-stop" role="note"><strong>You already started.</strong> Stop and tell your teacher. Together you can work out what needs approval now and whether any data has to be collected again. Work done before approval may not be allowed at the fair.</div>` : ''}
      <div class="ap-grid">
        <div class="card ap-qs">
          <div class="card-header"><h3>Does your project use</h3></div>
          <div class="ap-pad">
            <ul class="ap-q">${QS.map(([k, l, d]) => `<li><label><input type="checkbox" data-q="${k}"${a[k] ? ' checked' : ''}><span><b>${esc(l)}</b><small>${esc(d)}</small></span></label></li>`).join('')}</ul>
            <div class="ap-isef"><span id="apIsefL">Does your fair follow the ISEF rules?</span>
              <div class="ap-seg" role="radiogroup" aria-labelledby="apIsefL">${[['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${I === k}" data-isef="${k}">${l}</button>`).join('')}</div>
              <small>Fairs that send students on to Regeneron ISEF use its forms. ${I === 'unsure' ? 'Your teacher will know. Until then the list shows the ISEF forms, the safer guess.' : ''}</small></div>
            <label class="ap-started"><input type="checkbox" data-a="started"${st.started ? ' checked' : ''}> I already started collecting data</label>
          </div>
        </div>
        <div class="card ap-list">
          <div class="card-header"><h3>Your papers</h3><span class="ap-count">${S.signed} of ${S.n} signed</span></div>
          <ol class="ap-items">${P.map(item).join('')}</ol>
          <div class="ap-pad ap-foot">
            <p>Rules change each year, so ask your teacher for this year’s forms${I !== 'no' ? ' from the Society for Science' : ''} before anyone signs. Keep a copy of every signed paper with your lab notebook. Judges and fair staff may ask to see them.</p>
            <p class="ap-links"><a href="/files/students/fairgame-approvals-and-forms-checklist.pdf" target="_blank" rel="noopener">Approvals and Forms Checklist</a><a href="/files/students/fairgame-safety-check-and-risk-assessment.pdf" target="_blank" rel="noopener">Safety Check and Risk Assessment</a></p>
          </div>
        </div>
      </div>`;
  }

  function item(p) {
    const s = state(p.k);
    return `<li class="ap-item is-${s}">
      <div class="ap-item-t">
        <div class="ap-name">${esc(p.t)}${p.form && p.form !== p.t ? ` <span class="ap-form">${esc(p.form)}</span>` : ''}</div>
        <div class="ap-who">${esc(p.who)}</div>
        <div class="ap-when ${p.before ? 'is-first' : ''}">${p.before ? 'Before you start' : p.write ? 'Near the end' : 'Later, at sign-up for the fair'}</div>
      </div>
      <div class="ap-seg ap-st" role="radiogroup" aria-label="${esc(p.t)}">${STATES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${s === k}" data-p="${p.k}" data-s="${k}">${p.write && k === 'signed' ? 'Done' : p.write && k === 'asked' ? 'Drafted' : l}</button>`).join('')}</div>
    </li>`;
  }

  /* ── Printing ── */
  function print() {
    const P = papers(), a = answers(), uses = QS.filter(([k]) => a[k]).map(([, l]) => l.toLowerCase());
    let box = document.getElementById('apPrintBox');
    if (!box) { box = document.createElement('div'); box.id = 'apPrintBox'; box.setAttribute('aria-hidden', 'true'); document.body.appendChild(box); }
    const name = (o.name && o.name()) || '';
    box.innerHTML = `<h1>Approvals for my project</h1>
      <p>${name ? esc(name) + ' · ' : ''}${uses.length ? 'Uses ' + esc(uses.join(', ')) : 'No people, animals, microbes, tissue or hazards'} · ${isef() === 'no' ? 'Fair does not follow ISEF rules' : 'ISEF forms'} · Printed ${esc(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))}</p>
      <table><thead><tr><th>Paper</th><th>Who signs</th><th>When</th><th>Status</th><th>Teacher’s initials</th></tr></thead><tbody>
      ${P.map(p => `<tr><td><b>${esc(p.t)}</b>${p.form && p.form !== p.t ? '<br>' + esc(p.form) : ''}</td><td>${esc(p.who)}</td><td>${p.before ? 'Before I start' : p.write ? 'Near the end' : 'At fair sign-up'}</td><td>${esc((STATES.find(x => x[0] === state(p.k)) || STATES[0])[1])}</td><td></td></tr>`).join('')}
      </tbody></table>
      <p class="ap-pnote">Rules change each year. Please check this list against the forms our fair uses this year.</p>`;
    document.body.classList.add('ap-printing');
    const off = () => { document.body.classList.remove('ap-printing'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
  }

  /* ── Events ── */
  function wire() {
    const sec = o.section;
    sec.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.isef) { st.isef = b.dataset.isef; save(); render(); sec.querySelector(`[data-isef="${b.dataset.isef}"]`)?.focus(); return; }
      if (b.dataset.p) { st.s = st.s || {}; st.s[b.dataset.p] = b.dataset.s; save(); render(); sec.querySelector(`[data-p="${b.dataset.p}"][data-s="${b.dataset.s}"]`)?.focus(); return; }
      if (b.dataset.a === 'print') print();
    });
    sec.addEventListener('change', e => {
      const q = e.target.closest('[data-q]');
      if (q) { st.a = Object.assign({}, answers(), { [q.dataset.q]: q.checked }); save(); render(); sec.querySelector(`[data-q="${q.dataset.q}"]`)?.focus(); return; }
      if (e.target.dataset.a === 'started') { st.started = e.target.checked; save(); render(); sec.querySelector('[data-a="started"]')?.focus(); }
    });
    sec.addEventListener('keydown', e => {
      const b = e.target.closest('.ap-seg [role="radio"]'); if (!b || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const sib = [...b.parentNode.children], i = sib.indexOf(b), n = sib[(i + (e.key === 'ArrowRight' ? 1 : sib.length - 1)) % sib.length];
      e.preventDefault(); n.click();
    });
  }

  function mount(opts) {
    o = opts || {}; uid = (o.user && o.user.id) || 'demo';
    load(); if (!o.section) return;
    wire(); render();
  }

  window.FGApprovals = { mount, stats, refresh: () => o.section && render() };
})();
