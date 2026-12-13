/* FairGame "My Plan": the setup questions, the plan page and the dashboard card.
   Uses plan-engine.js (FGPlan) and resource-catalog.js (FG_RESOURCES).

   A portal calls:
     FGMyPlan.mount({ role, user, prefill, homeAnchor, section, extraAnswers, autoTicks })
   role         'student' | 'teacher' | 'judge' | 'mentor' | 'ambassador'
   user         the signed-in Supabase user
   prefill      answers already known elsewhere (grade, stage...)
   homeAnchor   element on the dashboard the plan card goes after
   section      the element the full plan is drawn into
   extraAnswers answers kept somewhere else (the teacher setup) that the
                plan should read; the questions here then only ask what is missing

   Answers are kept on the account (user metadata) so they follow the person
   to any device, with a copy on this device so the plan draws at once. */
(function () {
'use strict';
const $ = id => document.getElementById(id);
function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function nice(s) { const d = FGPlan.parse(s); return MONTHS[d.getMonth()] + ' ' + d.getDate(); }
function range(a, b) { return a === b ? nice(a) : nice(a) + ' to ' + nice(b); }

// ── Questions per role ───────────────────────────────────────
const Q = {
  student: [
    { k: 'grade', q: 'What grade are you in?', type: 'chips', opts: [5, 6, 7, 8, 9, 10, 11, 12].map(g => [String(g), 'Grade ' + g]) },
    { k: 'fairDate', q: 'When is your science fair?', hint: 'Your teacher or your fair’s page will have it. If you are not sure, we plan for 12 weeks and you can add it later.', type: 'date' },
    { k: 'type', q: 'What kind of project is it?', type: 'cards', opts: [
      ['experiment', 'An experiment', 'Change one thing and measure what happens'],
      ['engineering', 'An engineering design', 'Build something, test it and make it better'],
      ['computational', 'Code or data', 'Write a program or study a dataset'],
      ['', 'Not sure yet', 'We will plan for an experiment, and you can change it'] ] },
    { k: 'stage', q: 'Where are you right now?', type: 'cards', opts: [
      ['planning', 'Still choosing a topic', ''], ['research', 'Reading about my topic', ''],
      ['experiment', 'Doing the experiment or build', ''], ['analysis', 'Looking at my results', ''],
      ['display', 'Making my board', ''] ] },
    { k: 'special', q: 'Does your project use any of these?', hint: 'These need a teacher’s or committee’s approval before you start, so we add time for it.', type: 'multi', opts: [
      ['humans', 'People', 'Surveys, tests or measurements of anyone'], ['animals', 'Animals', 'Including pets and fish'],
      ['microbes', 'Bacteria, mold or yeast', 'Anything you grow'], ['chemicals', 'Chemicals', 'Beyond normal kitchen items'] ], none: 'None of these' },
    { k: 'goal', q: 'How far do you want this project to go?', type: 'cards', opts: [
      ['school', 'My school fair', 'A strong, finished project'], ['state', 'District or state', 'Moving up to the next fair'],
      ['isef', 'The top competitions', 'Like ISEF, with a full research paper'] ] },
    { k: 'hours', q: 'How much time can you give it each week?', type: 'chips', opts: [['low', '1 to 2 hours'], ['mid', '3 to 5 hours'], ['high', '6 hours or more']] },
    { k: 'team', q: 'Are you working alone or with a team?', type: 'chips', opts: [['solo', 'Alone'], ['team', 'With a team']] },
  ],
  teacher: [
    { k: 'fair_date', q: 'When is your fair?', hint: 'If you are not sure, we plan for a spring fair and you can change it.', type: 'date' },
  ],
  judge: [
    { k: 'fairDate', q: 'When are you judging next?', hint: 'If you do not know yet, we plan four weeks out.', type: 'date' },
    { k: 'firstTime', q: 'Have you judged a science fair before?', type: 'chips', opts: [['yes', 'This is my first time'], ['no', 'I have judged before']] },
    { k: 'format', q: 'Will you judge in person or online?', type: 'chips', opts: [['in-person', 'In person'], ['virtual', 'Online']] },
  ],
  ambassador: [
    { k: 'fairDate', q: 'When is your school’s fair?', hint: 'If there is no date yet, we plan for ten weeks.', type: 'date' },
    { k: 'goalStudents', q: 'How many students do you hope to bring in?', type: 'chips', opts: [['10', 'About 10'], ['25', 'About 25'], ['50', '50 or more']] },
    { k: 'ownProject', q: 'Are you doing a project of your own too?', type: 'chips', opts: [['yes', 'Yes'], ['no', 'Not this year']] },
  ],
};
Q.mentor = [
  { k: 'fairDate', q: 'When is your student’s fair?', hint: 'If you do not know yet, we plan for ten weeks.', type: 'date' },
  { k: 'stage', q: 'Where is the project now?', type: 'chips', opts: [['start', 'Choosing a question'], ['research', 'Research and design'], ['experiment', 'Running the experiment'], ['writeup', 'Analysis and the board']] },
  { k: 'firstTime', q: 'Have you mentored a student before?', type: 'chips', opts: [['yes', 'This is my first time'], ['no', 'I have mentored before']] },
];

let S = null;   // state for the mounted plan

function store() { return 'fg_plan_' + S.role + '_' + (S.user?.id || 'demo'); }
function doneKey() { return 'fg_plan_done_' + S.role + '_' + (S.user?.id || 'demo'); }
function loadAnswers() {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(store()) || 'null'); } catch (_) {}
  const meta = S.user?.user_metadata?.['fg_plan_' + S.role] || null;
  // Whichever copy was saved last wins.
  if (meta && (!local || (meta._at || '') >= (local._at || ''))) return meta;
  return local;
}
async function saveAnswers(a) {
  a._at = new Date().toISOString();
  try { localStorage.setItem(store(), JSON.stringify(a)); } catch (_) {}
  if (window.sb && S.user) {
    try { await sb.auth.updateUser({ data: { ['fg_plan_' + S.role]: a } }); } catch (_) { /* the copy on this device still works */ }
  }
}
function ownTicks() { try { return JSON.parse(localStorage.getItem(doneKey()) || '{}'); } catch (_) { return {}; } }
// Steps the portal can see are done on its own (a signed policy, a timed practice run).
// They come from opts.autoTicks as { 'phase:index': 'short note' } and cannot be unticked here.
function autoTicks() { try { return (S.autoTicks && S.autoTicks()) || {}; } catch (_) { return {}; } }
function ticks() { return Object.assign(ownTicks(), autoTicks()); }
function setTick(id, on) { const t = ownTicks(); if (on) t[id] = 1; else delete t[id]; try { localStorage.setItem(doneKey(), JSON.stringify(t)); } catch (_) {} }

// ── Setup dialog ─────────────────────────────────────────────
let step = 0, draft = {};
function questions() {
  const extra = S.extraAnswers ? S.extraAnswers() : null;
  return Q[S.role].filter(q => !(extra && extra[q.k]));
}
async function openSetup() {
  draft = Object.assign({}, S.prefill || {}, S.answers || {});
  if (!questions().length) {   // everything is already known from elsewhere
    S.answers = draft; await saveAnswers(S.answers); render(); showSection(S.sectionId); return;
  }
  step = 0;
  ensureDialog();
  renderQ();
  $('mpSetup').classList.add('open');
  setTimeout(() => $('mpSetup').querySelector('.mp-q button, .mp-q input')?.focus(), 30);
}
function closeSetup() { $('mpSetup').classList.remove('open'); }
function ensureDialog() {
  if ($('mpSetup')) return;
  const d = document.createElement('div');
  d.className = 'modal-overlay'; d.id = 'mpSetup';
  d.innerHTML = '<div class="modal-box mp-setup" role="dialog" aria-modal="true" aria-labelledby="mpQTitle">'
    + '<div class="mp-setup-top"><span id="mpStepNo"></span><button type="button" class="btn-ghost" id="mpClose">Close</button></div>'
    + '<div class="mp-setup-bar" aria-hidden="true"><i id="mpSetupBar"></i></div>'
    + '<div class="mp-q" id="mpQ"></div>'
    + '<div class="modal-actions"><button type="button" class="btn-ghost" id="mpBack">Back</button><button type="button" class="btn-primary" id="mpNext">Next</button></div></div>';
  document.body.appendChild(d);
  $('mpClose').onclick = closeSetup;
  $('mpBack').onclick = () => { if (step > 0) { step--; renderQ(); } };
  $('mpNext').onclick = next;
  d.addEventListener('click', e => { if (e.target === d) closeSetup(); });
  d.addEventListener('keydown', e => { if (e.key === 'Escape') closeSetup(); });
}
function renderQ() {
  const qs = questions(), q = qs[step];
  $('mpStepNo').textContent = 'Question ' + (step + 1) + ' of ' + qs.length;
  $('mpSetupBar').style.width = ((step + 1) / qs.length * 100) + '%';
  $('mpBack').style.visibility = step ? 'visible' : 'hidden';
  $('mpNext').textContent = step === qs.length - 1 ? 'Build my plan' : 'Next';
  const v = draft[q.k];
  let body = '<h3 id="mpQTitle">' + esc(q.q) + '</h3>' + (q.hint ? '<p class="modal-sub">' + esc(q.hint) + '</p>' : '');
  if (q.type === 'date') {
    body += '<label class="mp-date"><span class="sr-only">' + esc(q.q) + '</span><input type="date" id="mpDate" value="' + esc(v || '') + '" min="' + FGPlan.fmt(new Date()) + '"/></label>'
      + '<button type="button" class="mp-skip" data-v="">I don’t know yet</button>';
  } else if (q.type === 'multi') {
    const sel = Array.isArray(v) ? v : [];
    body += '<div class="mp-cards">' + q.opts.map(o => '<button type="button" class="mp-card" aria-pressed="' + sel.includes(o[0]) + '" data-v="' + esc(o[0]) + '"><b>' + esc(o[1]) + '</b>' + (o[2] ? '<span>' + esc(o[2]) + '</span>' : '') + '</button>').join('')
      + '<button type="button" class="mp-card mp-none" aria-pressed="' + (Array.isArray(v) && !v.length) + '" data-v=""><b>' + esc(q.none) + '</b></button></div>';
  } else {
    const cls = q.type === 'cards' ? 'mp-cards' : 'mp-chips', item = q.type === 'cards' ? 'mp-card' : 'mp-chip';
    body += '<div class="' + cls + '" role="radiogroup" aria-labelledby="mpQTitle">' + q.opts.map(o => '<button type="button" role="radio" class="' + item + '" aria-checked="' + (String(v ?? '') === o[0] && (o[0] !== '' || v === '')) + '" data-v="' + esc(o[0]) + '"><b>' + esc(o[1]) + '</b>' + (o[2] ? '<span>' + esc(o[2]) + '</span>' : '') + '</button>').join('') + '</div>';
  }
  $('mpQ').innerHTML = body;
  $('mpQ').querySelectorAll('[data-v]').forEach(b => b.onclick = () => choose(q, b));
}
function choose(q, b) {
  const v = b.dataset.v;
  if (q.type === 'multi') {
    let sel = Array.isArray(draft[q.k]) ? draft[q.k].slice() : [];
    if (!v) sel = []; else sel = sel.includes(v) ? sel.filter(x => x !== v) : sel.concat(v);
    draft[q.k] = sel;
    $('mpQ').querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v ? sel.includes(x.dataset.v) : !sel.length));
    return;
  }
  draft[q.k] = v;
  if (q.type === 'date') { $('mpDate').value = ''; }
  $('mpQ').querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-checked', x === b));
  setTimeout(next, 160);   // one tap answers; Back is there to change it
}
async function next() {
  const qs = questions(), q = qs[step];
  if (q.type === 'date') { const d = $('mpDate').value; if (d) draft[q.k] = d; else if (draft[q.k] && !FGPlan.valid(draft[q.k])) draft[q.k] = ''; }
  if (step < qs.length - 1) { step++; renderQ(); return; }
  $('mpNext').disabled = true; $('mpNext').textContent = 'Building…';
  S.answers = Object.assign({}, draft);
  await saveAnswers(S.answers);
  $('mpNext').disabled = false;
  closeSetup();
  render();
  window.fgTrack?.('plan-built', { role: S.role });
  if (typeof showSection === 'function') showSection(S.sectionId);
}

// ── Drawing the plan ─────────────────────────────────────────
function allAnswers() { return Object.assign({}, S.extraAnswers ? S.extraAnswers() || {} : {}, S.answers || {}); }
function build() {
  const plan = FGPlan.build(S.role, allAnswers(), FGPlan.fmt(new Date()));
  // A phase whose every task is ticked counts as done, even ahead of its dates,
  // and "Right now" moves on to the next one.
  const t = ticks();
  plan.phases.forEach(p => { if (!p.done && p.tasks.length && p.tasks.every((_, i) => t[p.key + ':' + i])) { p.status = 'done'; p.ticked = true; } });
  if (plan.now && plan.now.status === 'done') plan.now = plan.phases.find(p => p.status === 'now' || p.status === 'late') || plan.phases.find(p => p.status === 'next') || null;
  return plan;
}

const LOAD = { comfortable: 'Plenty of time', steady: 'On a good pace', tight: 'Tight on time' };
const STATUS = { done: 'Done', now: 'Now', late: 'Running behind', next: 'Coming up' };

function seasonBar(plan, today) {
  const ph = plan.phases.filter(p => !p.done);
  if (!ph.length) return '';
  const from = ph.reduce((m, p) => p.start < m ? p.start : m, ph[0].start);
  const to = ph.reduce((m, p) => p.end > m ? p.end : m, plan.fair);
  const span = Math.max(1, FGPlan.diff(from, to));
  const pos = s => Math.min(100, Math.max(0, FGPlan.diff(from, s) / span * 100));
  // Phases that overlap (a teacher's judge search) sit on a second row.
  const rows = [[], []];
  ph.forEach(p => { const r = rows[0].some(q => p.start < q.end && q.start < p.end) ? 1 : 0; rows[r].push(p); });
  const seg = p => '<a href="#mp-' + p.key + '" class="mp-seg is-' + p.status + '" style="left:' + pos(p.start).toFixed(2) + '%;width:' + Math.max(1.5, pos(p.end) - pos(p.start)).toFixed(2) + '%" title="' + esc(p.label + ', ' + range(p.start, p.end)) + '"><span>' + esc(p.label) + '</span></a>';
  return '<div class="mp-season" aria-label="Your season from ' + nice(from) + ' to ' + nice(to) + '">'
    + rows.filter(r => r.length).map(r => '<div class="mp-season-row">' + r.map(seg).join('') + '</div>').join('')
    + '<div class="mp-today" style="left:' + pos(today).toFixed(2) + '%"><span>Today</span></div>'
    + plan.milestones.map(m => '<div class="mp-flag" style="left:' + pos(m.date).toFixed(2) + '%" title="' + esc(m.label + ', ' + nice(m.date)) + '"></div>').join('')
    + '<div class="mp-season-ends"><span>' + nice(from) + '</span><span>' + nice(to) + '</span></div></div>';
}
function resCard(r) {
  return '<a class="mp-res" href="' + esc(r.href) + '" target="_blank" rel="noopener" data-res="' + esc(r.id) + '">'
    + '<span class="mp-res-kind">' + esc(r.kind) + '</span><span class="mp-res-t">' + esc(r.title) + '</span>'
    + '<span class="mp-res-d">' + esc(r.desc) + '</span>' + (r.why ? '<span class="mp-res-why">' + esc(r.why) + '</span>' : '') + '</a>';
}
function taskList(p) {
  const t = ticks();
  return '<ul class="mp-tasks">' + p.tasks.map((x, i) => {
    const id = p.key + ':' + i, on = !!t[id] || !!p.done, auto = typeof autoTicks()[id] === 'string' ? autoTicks()[id] : '';
    return '<li><label><input type="checkbox" data-tick="' + esc(id) + '"' + (on ? ' checked' : '') + (p.done || auto ? ' disabled' : '') + '/><span>' + esc(x)
      + (auto ? '<em class="mp-auto">' + esc(auto) + '</em>' : '') + '</span></label></li>';
  }).join('') + '</ul>';
}
function phaseProgress(p) { const t = ticks(); const n = p.tasks.filter((_, i) => t[p.key + ':' + i]).length; return p.done ? 1 : n / (p.tasks.length || 1); }

function render() {
  const ex = S.extraAnswers ? S.extraAnswers() : null;
  const plan = S.answers || (ex && Object.keys(ex).length) ? build() : null;
  const today = FGPlan.fmt(new Date());
  drawHome(plan);
  const sec = S.section; if (!sec) return;
  if (!plan) {
    sec.innerHTML = '<div class="section-heading"><h2>My Plan</h2><p>A timeline and reading list built around you</p></div>'
      + '<div class="card mp-empty"><div class="card-body"><div class="mp-empty-t">Answer a few questions and get your own plan</div>'
      + '<p>' + esc(INTRO[S.role]) + '</p><button class="btn-primary" type="button" data-mp-open>Build my plan</button></div></div>';
    wire(sec); return;
  }
  const now = plan.now;
  sec.innerHTML = '<div class="section-heading mp-head"><div><h2>My Plan</h2><p class="mp-summary">' + esc(plan.summary) + '</p></div>'
    + '<button class="btn-outline" type="button" data-mp-open>Change my answers</button></div>'
    + '<div class="card mp-overview"><div class="card-body">'
    + '<div class="mp-load is-' + plan.load + '"><b>' + LOAD[plan.load] + '.</b> ' + esc(plan.loadNote) + '</div>'
    + seasonBar(plan, today)
    + (plan.fairKnown ? '' : '<p class="mp-note">Your fair date is an estimate. <button type="button" class="mp-link" data-mp-open>Add the real date</button> and every date here moves to fit.</p>')
    + notice()
    + '</div></div>'
    + (now ? '<div class="card mp-now"><div class="card-header"><h3>Right now: ' + esc(now.label) + '</h3><span class="steps-count">' + range(now.start, now.end) + '</span></div>'
      + '<div class="card-body"><div class="mp-now-grid"><div>' + taskList(now) + '</div>'
      + (now.resources.length ? '<div class="mp-res-list">' + now.resources.map(resCard).join('') + '</div>' : '') + '</div></div></div>' : '')
    + '<div class="card"><div class="card-header"><h3>The whole plan</h3><span class="steps-count">' + plan.phases.filter(p => p.done).length + ' of ' + plan.phases.length + ' done</span></div>'
    + '<ol class="mp-timeline">' + plan.phases.map(p => '<li id="mp-' + p.key + '" class="mp-phase is-' + p.status + '">'
      + '<div class="mp-phase-mark" aria-hidden="true"></div>'
      + '<details' + (p === now ? ' open' : '') + '><summary><span class="mp-phase-t">' + esc(p.label) + '</span>'
      + '<span class="mp-phase-when">' + (p.done ? '' : range(p.start, p.end)) + '</span>'
      + '<span class="mp-pill is-' + p.status + '">' + STATUS[p.status] + '</span>'
      + '<span class="mp-phase-bar" aria-hidden="true"><i style="width:' + Math.round(phaseProgress(p) * 100) + '%"></i></span></summary>'
      + '<div class="mp-phase-body">' + taskList(p) + (p.resources.length ? '<div class="mp-res-list">' + p.resources.map(resCard).join('') + '</div>' : '') + '</div></details></li>').join('')
    + '</ol>'
    + '<div class="mp-milestones">' + plan.milestones.map(m => '<div class="mp-ms"><span class="mp-ms-date">' + nice(m.date) + '</span><span>' + esc(m.label) + '</span></div>').join('') + '</div></div>';
  wire(sec);
}
function notice() {
  const n = S.notice && S.notice();
  return n ? '<p class="mp-note">' + esc(n.text) + ' <button type="button" class="mp-link" id="mpNotice">' + esc(n.label) + '</button></p>' : '';
}
const INTRO = {
  student: 'Tell us your grade, your fair date and what kind of project you are doing. We lay out each step with dates and pick the worksheets that fit your project.',
  teacher: 'We use your school setup answers and your fair date to lay out the season, from approval to certificates, with the templates for each step.',
  judge: 'Tell us when you are judging and whether it is your first time. We lay out what to read and when.',
  mentor: 'Tell us when your student’s fair is and where their project stands. We lay out each check-in stage with what to ask.',
  ambassador: 'Tell us your school’s fair date and your goal. We lay out the recruiting weeks with the templates for each one.',
};
function drawHome(plan) {
  if (!S.homeAnchor) return;
  let card = $('mpHomeCard');
  if (!card) { card = document.createElement('div'); card.id = 'mpHomeCard'; card.className = 'card mp-home'; S.homeAnchor.insertAdjacentElement('afterend', card); }
  if (!plan) {
    card.innerHTML = '<div class="card-body mp-home-empty"><div><div class="mp-home-t">Get a plan made for you</div><p>' + esc(INTRO[S.role]) + '</p></div><button class="btn-primary" type="button" data-mp-open>Build my plan</button></div>';
  } else {
    const now = plan.now, ms = plan.milestones.find(m => m.date >= FGPlan.fmt(new Date()));
    const days = ms ? FGPlan.diff(FGPlan.fmt(new Date()), ms.date) : null;
    card.innerHTML = '<div class="card-header"><h3>Your plan</h3><a class="btn-xs" href="#' + S.sectionId + '" data-mp-go>Open plan</a></div>'
      + '<div class="card-body mp-home-grid">'
      + '<div><div class="mp-k">Right now</div><div class="mp-v">' + esc(now ? now.label : 'All done') + '</div>' + (now ? '<div class="mp-s">' + range(now.start, now.end) + '</div>' : '') + '</div>'
      + (ms ? '<div><div class="mp-k">Next date</div><div class="mp-v">' + (days === 0 ? 'Today' : days + ' day' + (days === 1 ? '' : 's')) + '</div><div class="mp-s">' + esc(ms.label.split('.')[0]) + ', ' + nice(ms.date) + '</div></div>' : '')
      + '<div><div class="mp-k">Pace</div><div class="mp-v mp-pace is-' + plan.load + '">' + LOAD[plan.load] + '</div><div class="mp-s">' + esc(plan.summary.split(' · ')[0]) + '</div></div>'
      + '</div>';
  }
  wire(card);
}
function wire(root) {
  root.querySelectorAll('[data-mp-go]').forEach(a => a.onclick = e => { e.preventDefault(); showSection(S.sectionId); });
  const nb = root.querySelector('#mpNotice'); if (nb && S.notice) nb.onclick = () => S.notice().act();
  root.querySelectorAll('[data-mp-open]').forEach(b => b.onclick = openSetup);
  root.querySelectorAll('[data-tick]').forEach(c => c.onchange = () => { setTick(c.dataset.tick, c.checked); render(); });
  root.querySelectorAll('[data-res]').forEach(a => a.addEventListener('click', () => {
    if (window.sb) sb.from('resource_downloads').insert([{ resource: a.querySelector('.mp-res-t').textContent, path: a.getAttribute('href'), user_type: S.role, page: location.pathname + '#plan', ts: new Date().toISOString() }]).then(() => {}, () => {});
  }));
}

function mount(opts) {
  if (!window.FGPlan || !window.FG_RESOURCES) return;
  S = Object.assign({ role: 'student', sectionId: 'plan' }, opts);
  S.answers = loadAnswers();
  render();
}
window.FGMyPlan = { mount, open: () => openSetup(), refresh: () => S && render() };
})();
