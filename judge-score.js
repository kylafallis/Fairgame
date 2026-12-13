/* Score projects on a phone (migration 30).
   A judge sees the projects a fair director assigned to them: number,
   title, abstract and category, never the students' names. Each criterion
   is a row of big buttons; the weighted total updates as they tap. Every
   change saves as a draft; Submit sends the finished score. If the gym's
   wifi drops, the score waits on the phone and goes out when it's back.
   The server checks the assignment, the range of every score and whether
   judging is open, so nothing here is trusted. */

const PENDING_KEY = 'fg_judge_pending';
let jsFairs = [];
let jsFair = null;
let jsProject = null;
let jsFilter = 'todo';
let jsDraft = null;          // { scores: {}, strength, next_step, conflict }
let jsSaveTimer = null;

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const $ = id => document.getElementById(id);
const STATUS = { not_started: 'Not started', draft: 'Draft', submitted: 'Submitted' };
const CHIP = { not_started: 'chip-declined', draft: 'chip-pending', submitted: 'chip-verified' };

requireAuth(['judge', 'teacher', 'mentor', 'ambassador', 'state_director', 'regional_coordinator'], () => {
  if (typeof ROLE_ROUTES !== 'undefined' && ROLE_ROUTES[currentRole]) $('jsBack').href = ROLE_ROUTES[currentRole];
  $('jsDraft').addEventListener('click', () => save(false));
  $('jsSubmit').addEventListener('click', () => save(true));
  window.addEventListener('online', flushPending);
  window.addEventListener('popstate', () => { if (jsProject) closeProject(); });
  load();
});

async function load() {
  if (!sb) { $('jsBody').innerHTML = '<div class="js-empty">Preview mode has no projects to score.</div>'; return; }
  const { data, error } = await sb.rpc('fg_my_judging');
  if (error) { $('jsBody').innerHTML = '<div class="js-empty">Your projects could not load. Check your connection and refresh.</div>'; return; }
  jsFairs = data || [];
  await flushPending();
  const want = new URLSearchParams(location.search).get('fair');
  jsFair = jsFairs.find(f => f.fair_id === want) || jsFairs.find(f => f.judging_status === 'open') || jsFairs[0] || null;
  renderList();
}

/* ── The list of assigned projects ─────────────────────────────── */

function renderList() {
  $('jsFoot').style.display = 'none';
  if (!jsFair) {
    $('jsBody').innerHTML = '<div class="js-empty">No projects are assigned to you yet. The fair director assigns projects before judging opens, so check back on fair day.</div>';
    return;
  }
  const projects = jsFair.projects || [];
  const done = projects.filter(p => p.status === 'submitted').length;
  const pct = projects.length ? Math.round(100 * done / projects.length) : 0;
  const shown = projects.filter(p => jsFilter === 'all' || p.status !== 'submitted');
  const pick = jsFairs.length > 1
    ? '<select id="jsFairPick" style="margin-bottom:10px;width:100%;">' + jsFairs.map(f =>
        `<option value="${esc(f.fair_id)}"${f.fair_id === jsFair.fair_id ? ' selected' : ''}>${esc(f.name)}</option>`).join('') + '</select>'
    : '';
  const closed = jsFair.judging_status !== 'open'
    ? '<p class="js-note"><strong>Judging is closed for this fair.</strong> You can look at your scores but not change them.</p>' : '';
  $('jsBody').innerHTML = pick +
    `<p style="margin:0;"><strong>${esc(jsFair.name)}</strong></p>` +
    `<div class="js-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>` +
    `<p class="js-note">${done} of ${projects.length} submitted</p>` + closed +
    `<div class="js-filter"><button type="button" data-f="todo" aria-pressed="${jsFilter === 'todo'}">Still to score</button>` +
    `<button type="button" data-f="all" aria-pressed="${jsFilter === 'all'}">All projects</button></div>` +
    (shown.length ? shown.map(p =>
      `<button type="button" class="js-proj" data-entry="${esc(p.entry_id)}">` +
      `<span class="num">${esc(p.entry_number || '–')}</span>` +
      `<span class="ttl">${esc(p.title)}<small>${esc([p.category, p.division].filter(Boolean).join(' · '))}</small></span>` +
      `<span class="chip ${CHIP[p.status] || ''}">${esc(p.conflict ? 'Conflict' : STATUS[p.status] || p.status)}</span></button>`).join('')
      : '<div class="js-empty">Every project is submitted. Thank you for judging.</div>');
  const fp = $('jsFairPick');
  if (fp) fp.addEventListener('change', () => { jsFair = jsFairs.find(f => f.fair_id === fp.value); renderList(); });
  $('jsBody').querySelectorAll('.js-filter button').forEach(b => b.addEventListener('click', () => { jsFilter = b.dataset.f; renderList(); }));
  $('jsBody').querySelectorAll('.js-proj').forEach(b => b.addEventListener('click', () => openProject(b.dataset.entry)));
}

/* ── One project ───────────────────────────────────────────────── */

function openProject(entryId) {
  jsProject = (jsFair.projects || []).find(p => p.entry_id === entryId);
  if (!jsProject) return;
  const pending = readPending()[entryId];
  jsDraft = pending || {
    scores: Object.assign({}, jsProject.scores || {}),
    strength: jsProject.strength || '', next_step: jsProject.next_step || '', conflict: !!jsProject.conflict,
  };
  history.pushState({ entry: entryId }, '');
  renderProject();
  window.scrollTo(0, 0);
}

function closeProject() {
  if (jsSaveTimer) save(false, true);   // send the last change before leaving
  jsSaveTimer = null;
  jsProject = null;
  renderList();
}

function renderProject() {
  const p = jsProject, open = jsFair.judging_status === 'open';
  const dis = open ? '' : ' disabled';
  const crits = (jsFair.rubric || []).map(c => {
    const cur = jsDraft.scores[c.id];
    const pts = [];
    for (let v = 0; v <= c.max_score; v++) {
      pts.push(`<button type="button" data-c="${esc(c.id)}" data-v="${v}" aria-pressed="${Number(cur) === v || Number(cur) === v + 0.5}"${dis}>${v}</button>`);
    }
    const half = cur != null && Number(cur) % 1 !== 0;
    return `<div class="js-crit"><h3>${esc(c.name)} <span class="js-note">(${esc(Number(c.weight))}%)</span></h3>` +
      (c.description ? `<p>${esc(c.description)}</p>` : '') +
      `<div class="js-pts" role="group" aria-label="${esc(c.name)}">${pts.join('')}</div>` +
      `<label class="js-half"><input type="checkbox" data-half="${esc(c.id)}"${half ? ' checked' : ''}${cur == null || Number(cur) >= c.max_score ? ' disabled' : dis}> Add half a point</label></div>`;
  }).join('');
  $('jsBody').innerHTML =
    `<p><button type="button" class="btn-xs" id="jsBackList">← All projects</button></p>` +
    `<p class="js-note" style="margin:0;">${esc(p.entry_number || '')} · ${esc([p.category, p.division].filter(Boolean).join(' · '))}</p>` +
    `<h2 style="margin:4px 0 10px;font-size:1.25rem;">${esc(p.title)}</h2>` +
    (p.abstract ? `<details class="js-abstract"><summary>Abstract</summary>${esc(p.abstract)}</details>` : '') +
    `<label class="js-crit" style="display:block;"><input type="checkbox" id="jsConflict"${jsDraft.conflict ? ' checked' : ''}${dis}> ` +
    `<strong>I know a student on this project</strong><br><span class="js-note">Mark this instead of scoring. The director will send another judge.</span></label>` +
    `<div id="jsCrits"${jsDraft.conflict ? ' style="display:none;"' : ''}>${crits}` +
    `<div class="js-crit"><h3>One strength</h3><p>The student will read this after results are published. Your name is not shown.</p>` +
    `<textarea class="js-text" id="jsStrength" maxlength="500"${dis}>${esc(jsDraft.strength)}</textarea></div>` +
    `<div class="js-crit"><h3>One next step</h3><p>Something specific they could try next time.</p>` +
    `<textarea class="js-text" id="jsNext" maxlength="500"${dis}>${esc(jsDraft.next_step)}</textarea></div></div>`;
  $('jsFoot').style.display = open ? '' : 'none';
  $('jsBackList').addEventListener('click', () => history.back());
  $('jsCrits').addEventListener('click', e => {
    const b = e.target.closest('button[data-c]');
    if (!b) return;
    const half = $('jsBody').querySelector(`input[data-half="${b.dataset.c}"]`);
    jsDraft.scores[b.dataset.c] = Number(b.dataset.v);
    if (half) half.checked = false;
    renderProject();
    queueSave();
  });
  $('jsCrits').addEventListener('change', e => {
    const h = e.target.closest('input[data-half]');
    if (!h) return;
    const cur = Math.floor(Number(jsDraft.scores[h.dataset.half] || 0));
    jsDraft.scores[h.dataset.half] = h.checked ? cur + 0.5 : cur;
    renderProject();
    queueSave();
  });
  $('jsConflict').addEventListener('change', e => { jsDraft.conflict = e.target.checked; renderProject(); queueSave(); });
  ['jsStrength', 'jsNext'].forEach(id => $(id).addEventListener('input', e => {
    jsDraft[id === 'jsStrength' ? 'strength' : 'next_step'] = e.target.value;
    queueSave();
  }));
  showTotal();
}

function total() {
  const rubric = jsFair.rubric || [];
  if (!rubric.length || rubric.some(c => jsDraft.scores[c.id] == null)) return null;
  const w = rubric.reduce((a, c) => a + Number(c.weight), 0);
  return Math.round(10000 * rubric.reduce((a, c) => a + Number(jsDraft.scores[c.id]) / c.max_score * Number(c.weight), 0) / w) / 100;
}
function showTotal() {
  const t = total();
  $('jsTotal').textContent = jsDraft.conflict ? 'Conflict' : (t == null ? `${Object.keys(jsDraft.scores).length} of ${(jsFair.rubric || []).length}` : `${t} / 100`);
  $('jsSubmit').textContent = jsProject.status === 'submitted' ? 'Update' : 'Submit';
}

/* ── Saving ────────────────────────────────────────────────────── */

function queueSave() {
  showTotal();
  $('jsSave').textContent = 'Saving…';
  clearTimeout(jsSaveTimer);
  jsSaveTimer = setTimeout(() => save(false, true), 900);
}

async function save(submit, quiet) {
  clearTimeout(jsSaveTimer);
  jsSaveTimer = null;
  const proj = jsProject;
  if (!proj) return;
  if (submit && !jsDraft.conflict && total() == null) {
    fgToast('Score every criterion before you submit.', 'err');
    return;
  }
  const entry = proj.entry_id, body = JSON.parse(JSON.stringify(jsDraft));
  $('jsSubmit').disabled = true;
  const { data, error } = await sendScore(entry, body, submit);
  $('jsSubmit').disabled = false;
  if (error) {
    if (isOffline(error)) {
      keepPending(entry, body, submit);
      $('jsSave').textContent = 'Saved on this phone. It will send when you are back online.';
    } else {
      $('jsSave').textContent = '';
      fgToast(esc(error.message || 'That score could not be saved.'), 'err');
    }
    return;
  }
  dropPending(entry);
  Object.assign(proj, {
    scores: body.scores, strength: body.strength, next_step: body.next_step,
    conflict: body.conflict, status: data.status, total: data.total,
  });
  if (jsProject !== proj) return;
  $('jsSave').textContent = data.status === 'submitted' ? 'Submitted' : 'Draft saved';
  showTotal();
  if (submit) {
    fgToast(body.conflict ? 'Marked as a conflict. Thank you.' : `Submitted: ${data.total} / 100`);
    if (!quiet) history.back();
  }
}

function sendScore(entry, body, submit) {
  return sb.rpc('fg_save_score', {
    p_entry: entry, p_scores: body.scores, p_strength: body.strength || null,
    p_next_step: body.next_step || null, p_conflict: !!body.conflict, p_submit: !!submit,
  });
}
function isOffline(error) {
  return !navigator.onLine || /fetch|network|load failed/i.test(String(error.message || ''));
}

/* Scores that could not be sent wait in localStorage, keyed by project. */
function readPending() {
  try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}'); } catch (_) { return {}; }
}
function keepPending(entry, body, submit) {
  const all = readPending();
  all[entry] = Object.assign({}, body, { submit: !!(submit || (all[entry] && all[entry].submit)) });
  localStorage.setItem(PENDING_KEY, JSON.stringify(all));
}
function dropPending(entry) {
  const all = readPending();
  delete all[entry];
  localStorage.setItem(PENDING_KEY, JSON.stringify(all));
}
async function flushPending() {
  const all = readPending();
  for (const entry of Object.keys(all)) {
    const { data, error } = await sendScore(entry, all[entry], all[entry].submit);
    if (error && isOffline(error)) return;
    dropPending(entry);
    if (error) { fgToast(esc('A score saved on this phone was not accepted: ' + (error.message || '')), 'err'); continue; }
    jsFairs.forEach(f => (f.projects || []).forEach(p => {
      if (p.entry_id === entry) Object.assign(p, { scores: all[entry].scores, status: data.status, total: data.total, conflict: all[entry].conflict });
    }));
  }
}
