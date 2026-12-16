/* ================================================================
   FairGame - plan-view.js
   Draws a personal plan (FG_PLAN.build in onboarding-data.js) as a
   dated timeline with checkboxes and resource links.

   FG_PLAN_VIEW.render(el, plan, progress, onToggle)  - just draw
   FG_PLAN_VIEW.mount({ section, next, role })         - portal tab:
       loads the signed-in person's quiz answers (user_onboarding,
       migration 21), draws the plan into #<section>, the next three
       open steps into #<next>, and saves ticks back.
   FG_PLAN_VIEW.rulesFor(place)                        - grade rules
       (NEOSEF and friends) for { state, county }.

   Works without migration 21 by falling back to this browser's
   storage, so a person never loses their answers to a missing table.
   ================================================================ */

(function () {
'use strict';

const CSS = `
.fgp-head { display:flex; flex-wrap:wrap; gap:10px 18px; align-items:baseline; justify-content:space-between; margin-bottom:14px; }
.fgp-bar { height:8px; background:#e2e6e2; border-radius:4px; overflow:hidden; flex:1 1 200px; max-width:320px; }
.fgp-bar i { display:block; height:100%; background:#357a38; transition:width .3s; }
.fgp-meta { font-size:.82rem; color:#6b756b; }
.fgp-notice { background:#fff8e1; border:1.5px solid #f59e0b; color:#78350f; padding:11px 14px; font-size:.86rem; line-height:1.55; margin:0 0 14px; }
.fgp-notice strong { display:block; margin-bottom:2px; }
.fgp-tight { background:#fef2f2; border:1.5px solid #dc2626; color:#7f1d1d; padding:10px 14px; font-size:.84rem; margin:0 0 14px; }
.fgp-phase { border-left:3px solid #357a38; padding:0 0 4px 16px; margin:0 0 22px; position:relative; }
.fgp-phase::before { content:''; position:absolute; left:-8px; top:3px; width:13px; height:13px; border-radius:50%; background:#fff; border:3px solid #357a38; }
.fgp-phase.done::before { background:#357a38; }
.fgp-phase h4 { font-family:'Playfair Display',Georgia,serif; font-size:1.02rem; color:#1a3a1a; margin:0 0 2px; }
.fgp-when { font-size:.76rem; color:#6b756b; text-transform:uppercase; letter-spacing:.05em; margin-bottom:10px; }
.fgp-step { background:#fff; border:1.5px solid #e2e6e2; padding:12px 14px; margin-bottom:8px; display:flex; gap:12px; align-items:flex-start; }
.fgp-step.done { background:#f7f9f7; }
.fgp-step.done .fgp-title { text-decoration:line-through; color:#6b756b; }
.fgp-step input[type=checkbox] { width:18px; height:18px; margin:2px 0 0; flex-shrink:0; accent-color:#357a38; cursor:pointer; }
.fgp-title { font-weight:600; font-size:.92rem; color:#1a1e1a; line-height:1.4; }
.fgp-due { font-weight:400; font-size:.74rem; color:#6b756b; margin-left:6px; white-space:nowrap; }
.fgp-detail { font-size:.84rem; color:#3d453d; line-height:1.55; margin-top:3px; }
.fgp-why { display:inline-block; font-size:.72rem; background:#eef6ff; color:#1e4a7a; border-radius:10px; padding:2px 9px; margin:6px 6px 0 0; }
.fgp-res { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
.fgp-res a { font-size:.76rem; color:#2d5f2f; background:#f1faf2; border:1px solid #cfe5d1; padding:3px 9px; border-radius:3px; text-decoration:none; }
.fgp-res a:hover { background:#e1f2e3; }
.fgp-ideas { background:#f5f3ff; border-left:3px solid #7c3aed; padding:12px 16px; margin:0 0 18px; font-size:.86rem; }
.fgp-ideas ul { margin:6px 0 0; padding-left:18px; line-height:1.6; }
.fgp-empty { text-align:center; padding:26px 18px; }
.fgp-empty p { color:#6b756b; font-size:.9rem; margin:0 0 14px; }
.fgp-next li { margin-bottom:6px; }
`;
function injectCss() {
  if (document.getElementById('fgp-css')) return;
  const s = document.createElement('style'); s.id = 'fgp-css'; s.textContent = CSS; document.head.appendChild(s);
}
function esc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
const short = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const longD = d => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const key = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\s+(county|parish|borough|census area|city and borough|municipality)\s*$/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
function gradeName(g) {
  const n = Number(g);
  if (n === 0) return 'kindergarten';
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]) + ' grade';
}

function noticeHtml(plan) {
  return (plan.notices || []).map(n => {
    const who = plan.role === 'teacher' ? 'Some of your students are' : 'You are';
    return `<div class="fgp-notice"><strong>${esc(n.short_name)}: ${esc(gradeName(n.grade_min))} and above only</strong>${esc(n.message)}` +
      (n.below ? `<br><strong style="display:inline;">${who} below ${esc(gradeName(n.grade_min))}.</strong> You can still do your school fair; ${plan.role === 'teacher' ? 'those students' : 'you'} just can't advance to ${esc(n.short_name)} this year.` : '') +
      (n.url ? ` <a href="${esc(n.url)}" target="_blank" rel="noopener" style="color:#78350f;">${esc(n.short_name)} website</a>` : '') + '</div>';
  }).join('');
}

function render(el, plan, progress, onToggle) {
  injectCss();
  progress = progress || {};
  const steps = plan.phases.flatMap(p => p.steps);
  const done = steps.filter(s => progress[s.id]).length;
  const pct = steps.length ? Math.round(done / steps.length * 100) : 0;
  const phases = [...plan.phases].sort((a, b) => a.start - b.start);
  el.innerHTML = `
    <div class="fgp-head">
      <div class="fgp-meta">${plan.fairKnown ? `Working back from <strong>${esc(longD(plan.fair))}</strong>${plan.guessedDate ? ' (your best guess)' : ''}.` : `No fair date yet, so this plan assumes about ${Math.round(plan.span / 7)} weeks. Add the date when you know it.`}</div>
      <div style="display:flex;align-items:center;gap:10px;flex:1 1 220px;justify-content:flex-end;"><div class="fgp-bar"><i style="width:${pct}%"></i></div><span class="fgp-meta" id="fgpPct">${done} of ${steps.length} done</span></div>
    </div>
    ${plan.tight ? `<div class="fgp-tight"><strong>Your fair is close.</strong> The plan is squeezed to fit - focus on the steps marked with your answers first.</div>` : ''}
    ${noticeHtml(plan)}
    ${plan.ideas && plan.ideas.length ? `<div class="fgp-ideas"><strong>Project ideas from what you like</strong><ul>${plan.ideas.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : ''}
    ${phases.map(p => {
      const allDone = p.steps.every(s => progress[s.id]);
      return `<div class="fgp-phase${allDone ? ' done' : ''}">
        <h4>${esc(p.label)}</h4>
        <div class="fgp-when">${esc(short(p.start))} – ${esc(short(p.end))}</div>
        ${p.steps.map(s => `<div class="fgp-step${progress[s.id] ? ' done' : ''}" data-step="${esc(s.id)}">
          <input type="checkbox" aria-label="Done: ${esc(s.title)}" ${progress[s.id] ? 'checked' : ''} ${onToggle ? '' : 'disabled'}/>
          <div style="flex:1;min-width:0;">
            <div class="fgp-title">${esc(s.title)}<span class="fgp-due">by ${esc(short(s.due))}</span></div>
            <div class="fgp-detail">${esc(s.detail)}</div>
            ${s.because.map(b => `<span class="fgp-why">Because you said: ${esc(b)}</span>`).join('')}
            ${s.resources.length ? `<div class="fgp-res">${s.resources.map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.title)} ↗</a>`).join('')}</div>` : ''}
          </div>
        </div>`).join('')}
      </div>`;
    }).join('')}`;
  if (onToggle) el.querySelectorAll('.fgp-step input').forEach(cb => cb.addEventListener('change', () => {
    const id = cb.closest('.fgp-step').dataset.step;
    progress[id] = cb.checked;
    if (!cb.checked) delete progress[id];
    cb.closest('.fgp-step').classList.toggle('done', cb.checked);
    const n = steps.filter(s => progress[s.id]).length;
    el.querySelector('#fgpPct').textContent = `${n} of ${steps.length} done`;
    el.querySelector('.fgp-bar i').style.width = (steps.length ? Math.round(n / steps.length * 100) : 0) + '%';
    onToggle(progress);
  }));
}

async function rulesFor(place) {
  const st = (place && place.state || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(st) || !place.county || typeof sb === 'undefined' || !sb) return [];
  try {
    const { data } = await sb.from('fair_grade_rules').select('*').eq('state_code', st).eq('active', true);
    return (data || []).filter(r => (r.counties || []).some(c => key(c) === key(place.county)));
  } catch (_) { return []; }
}

const LOCAL = uid => 'fg_onboarding_' + uid;
async function loadMine(uid) {
  if (typeof sb !== 'undefined' && sb && uid && uid !== 'demo') {
    const { data, error } = await sb.from('user_onboarding').select('*').eq('user_id', uid).maybeSingle();
    if (!error && data) return { ...data, source: 'db' };
  }
  try { const v = JSON.parse(localStorage.getItem(LOCAL(uid)) || 'null'); if (v) return { ...v, source: 'local' }; } catch (_) {}
  return null;
}
async function saveMine(uid, row) {
  try { localStorage.setItem(LOCAL(uid), JSON.stringify(row)); } catch (_) {}
  if (typeof sb === 'undefined' || !sb || !uid || uid === 'demo') return { ok: true, local: true };
  const { error } = await sb.from('user_onboarding').upsert([{ user_id: uid, ...row }], { onConflict: 'user_id' });
  return { ok: !error, local: !!error, error };
}

async function mount(opts) {
  injectCss();
  const el = document.getElementById(opts.section);
  const nextEl = opts.next && document.getElementById(opts.next);
  if (!el || !window.FG_PLAN) return;
  const uid = (typeof currentUser !== 'undefined' && currentUser && currentUser.id) || 'demo';
  let row = await loadMine(uid);
  if (!row && uid === 'demo') row = { role: opts.role, answers: { struggles: [], date_known: 'none' }, progress: {} };
  if (!row || !row.answers) {
    el.innerHTML = `<div class="fgp-empty"><p>Answer a few questions about what feels hard - finding a topic, funding, judges, anything - and we'll build you a step-by-step plan with the exact resources for each step.</p><a class="btn-primary" href="/onboarding">Build my plan (5 minutes) →</a></div>`;
    if (nextEl) nextEl.innerHTML = `<p class="text-sm text-muted" style="margin:0 0 10px;">You haven't built your plan yet.</p><a class="btn-primary" href="/onboarding">Build my plan →</a>`;
    return;
  }
  const role = row.role || opts.role;
  const rules = await rulesFor(row.answers.place);
  const plan = window.FG_PLAN.build(role, row.answers, { rules });
  const progress = row.progress || {};
  const save = async p => { row.progress = p; await saveMine(uid, { role, answers: row.answers, progress: p, completed_at: row.completed_at || new Date().toISOString() }); drawNext(); };
  render(el, plan, progress, save);
  function drawNext() {
    if (!nextEl) return;
    const open = [...plan.phases].sort((a, b) => a.start - b.start).flatMap(p => p.steps).filter(s => !progress[s.id]).slice(0, 3);
    nextEl.innerHTML = (noticeHtml(plan)) + (open.length
      ? `<ol class="fgp-next" style="margin:0 0 10px;padding-left:20px;">${open.map(s => `<li><strong>${esc(s.title)}</strong> <span class="text-xs text-muted">by ${esc(short(s.due))}</span>${s.resources[0] ? ` · <a href="${esc(s.resources[0].url)}" target="_blank" rel="noopener">${esc(s.resources[0].title)}</a>` : ''}</li>`).join('')}</ol>`
      : '<p class="text-sm" style="margin:0 0 10px;">Every step is done. Brilliant work.</p>') +
      `<a class="btn-xs" href="#" onclick="showSection('plan');return false;">See my whole plan →</a>`;
  }
  drawNext();
}

window.FG_PLAN_VIEW = { render, mount, rulesFor, loadMine, saveMine };
})();
