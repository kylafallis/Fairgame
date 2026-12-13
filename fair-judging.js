/* Judging for one hosted fair (migration 30): rubric, judges, assignments,
   opening and closing, results and certificate list. Opens with
   ?fair=<id>, or the fair last picked on Run a Fair. Every action is a
   fg_* function that checks the caller directs this fair. */

const FJ_DIR_KEY = 'fg_director_fair';
const FJ_FLAGS = {
  unassigned: 'No judges', missing_scores: 'Scores missing', conflict: 'A judge had a conflict',
  single_score: 'Only one score', wide_spread: 'Judges far apart', tie: 'Tie',
};
const FJ_STATUS = {
  setup: 'Setting up', open: 'Judging open', closed: 'Judging closed', published: 'Results published',
};
let fjFair = null;
let fjData = null;
let fjResults = [];

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function csvCell(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
const fj$ = id => document.getElementById(id);

requireAuth(['teacher', 'state_director', 'regional_coordinator'], () => {
  fjFair = new URLSearchParams(location.search).get('fair') || localStorage.getItem(FJ_DIR_KEY);
  if (!fjFair) {
    fj$('fjFairName').textContent = 'Pick a fair on Run a Fair first, then open Judging from there.';
    return;
  }
  fj$('fjJudgeAdd').addEventListener('click', addJudge);
  fj$('fjAssign').addEventListener('click', autoAssign);
  fj$('fjResultsCsv').addEventListener('click', resultsCsv);
  fj$('fjCertCsv').addEventListener('click', certificatesCsv);
  fj$('fjJudges').addEventListener('click', e => {
    const b = e.target.closest('button[data-remove]');
    if (b) removeJudge(b.dataset.remove, b.dataset.name);
  });
  fj$('fjEntries').addEventListener('change', e => {
    const s = e.target.closest('select[data-entry]');
    if (s && s.value) setAssignment(s.dataset.entry, s.value, true);
  });
  fj$('fjEntries').addEventListener('click', e => {
    const b = e.target.closest('button[data-unassign]');
    if (b) setAssignment(b.dataset.entry, b.dataset.unassign, false);
  });
  fj$('fjStatus').addEventListener('click', e => {
    const b = e.target.closest('button[data-status]');
    if (b) setStatus(b.dataset.status);
  });
  fj$('fjRubric').addEventListener('click', e => {
    if (e.target.id === 'fjDefault') useDefault();
    if (e.target.id === 'fjCritAdd') addCritRow();
    if (e.target.id === 'fjRubricSave') saveRubric();
    const del = e.target.closest('button[data-del]');
    if (del) del.closest('.fj-crit').remove();
  });
  load();
});

async function rpc(name, args) {
  const { data, error } = await sb.rpc(name, args);
  if (error) { fgToast(esc(error.message || 'That did not work.'), 'err'); throw error; }
  return data;
}

async function load() {
  try {
    fjData = await rpc('fg_judging_overview', { p_fair: fjFair });
  } catch (_) {
    fj$('fjFairName').textContent = "This fair could not load. You may not be one of its directors.";
    return;
  }
  const f = fjData.fair;
  fj$('fjFairName').textContent = `${f.name}${f.fair_date ? ' · ' + f.fair_date : ''}`;
  fj$('fjSteps').innerHTML = ['setup', 'open', 'closed', 'published']
    .map(s => `<span class="${s === f.judging_status ? 'on' : ''}">${FJ_STATUS[s]}</span>`).join('');
  fj$('fjPer').value = f.judges_per_entry || 3;
  renderRubric();
  renderJudges();
  renderEntries();
  renderStatus();
  await loadResults();
}

/* ── 1. Rubric ─────────────────────────────────────────────── */

function renderRubric() {
  const r = fjData.rubric || [];
  const locked = fjData.rubric_locked;
  if (!r.length) {
    fj$('fjRubric').innerHTML = '<p>No rubric yet. The FairGame rubric weights Scientific Thought or Engineering Goals 30%, Creative Ability 30%, Thoroughness 15%, Skill 15% and Clarity 10%, each scored 0 to 10.</p>' +
      '<div class="fj-row"><button class="btn-primary" id="fjDefault" type="button">Use the FairGame rubric</button></div>';
    return;
  }
  if (locked) {
    fj$('fjRubric').innerHTML = '<p class="fj-small">Judges have submitted scores, so the rubric is locked.</p>' +
      '<table class="data-table"><thead><tr><th>Criterion</th><th>Weight</th><th>Scored out of</th></tr></thead><tbody>' +
      r.map(c => `<tr><td>${esc(c.name)}<div class="fj-small">${esc(c.description || '')}</div></td><td>${esc(Number(c.weight))}%</td><td>${esc(c.max_score)}</td></tr>`).join('') +
      '</tbody></table>';
    return;
  }
  fj$('fjRubric').innerHTML = '<p class="fj-small">Weights should add up to 100. Saving clears any draft scores, so finish the rubric before judging opens.</p>' +
    '<div id="fjCrits">' + r.map(critRow).join('') + '</div>' +
    '<div class="fj-row"><button class="btn-xs" id="fjCritAdd" type="button">Add a criterion</button>' +
    '<button class="btn-primary" id="fjRubricSave" type="button">Save rubric</button>' +
    '<span class="fj-small" id="fjWeightSum"></span></div>';
  fj$('fjCrits').addEventListener('input', showWeightSum);
  showWeightSum();
}

function critRow(c) {
  c = c || {};
  return `<div class="fj-crit">
    <input type="text" data-k="name" maxlength="80" placeholder="Criterion" value="${esc(c.name || '')}" aria-label="Criterion">
    <input type="text" data-k="description" maxlength="300" placeholder="What judges look for" value="${esc(c.description || '')}" aria-label="What judges look for">
    <input type="number" data-k="weight" min="1" max="100" step="1" placeholder="Weight" value="${esc(c.weight != null ? Number(c.weight) : '')}" aria-label="Weight">
    <input type="number" data-k="max_score" min="1" max="20" step="1" value="${esc(c.max_score || 10)}" aria-label="Scored out of">
    <button class="btn-xs" type="button" data-del="1" aria-label="Remove">✕</button></div>`;
}
function addCritRow() { fj$('fjCrits').insertAdjacentHTML('beforeend', critRow()); showWeightSum(); }
function readCrits() {
  return [...document.querySelectorAll('#fjCrits .fj-crit')].map(row => {
    const o = {};
    row.querySelectorAll('input[data-k]').forEach(i => { o[i.dataset.k] = i.value.trim(); });
    return { name: o.name, description: o.description, weight: Number(o.weight), max_score: Number(o.max_score) || 10 };
  }).filter(c => c.name);
}
function showWeightSum() {
  const el = fj$('fjWeightSum');
  if (!el) return;
  const sum = readCrits().reduce((a, c) => a + (c.weight || 0), 0);
  el.textContent = `Weights add up to ${sum}.`;
  el.style.color = sum === 100 ? '' : '#a33';
}
async function saveRubric() {
  const crits = readCrits();
  if (!crits.length) { fgToast('Add at least one criterion.', 'err'); return; }
  if (crits.some(c => !(c.weight > 0))) { fgToast('Give every criterion a weight.', 'err'); return; }
  const sum = crits.reduce((a, c) => a + c.weight, 0);
  if (sum !== 100 && !confirm(`The weights add up to ${sum}, not 100. Totals are still scaled to 100. Save anyway?`)) return;
  try { await rpc('fg_set_rubric', { p_fair: fjFair, p_criteria: crits }); } catch (_) { return; }
  fgToast('Rubric saved');
  load();
}
async function useDefault() {
  try { await rpc('fg_use_default_rubric', { p_fair: fjFair }); } catch (_) { return; }
  fgToast('FairGame rubric added. You can change it until judging opens.');
  load();
}

/* ── 2. Judges ─────────────────────────────────────────────── */

function renderJudges() {
  const js = fjData.judges || [];
  const avg = fjData.fair_average;
  if (!js.length) { fj$('fjJudges').innerHTML = '<p class="fj-small">No judges yet.</p>'; return; }
  fj$('fjJudges').innerHTML = '<table class="data-table"><thead><tr><th>Judge</th><th>Projects</th><th>Submitted</th><th>Average given</th><th></th></tr></thead><tbody>' +
    js.map(j => {
      const off = avg != null && j.average_given != null && Math.abs(j.average_given - avg) >= 10;
      return `<tr><td>${esc(j.name)}<div class="fj-small">${esc(j.email)}</div></td>
        <td>${esc(j.assigned)}</td><td>${esc(j.submitted)}</td>
        <td>${j.average_given == null ? '–' : esc(j.average_given)}${off ? ` <span class="fj-flag">${j.average_given > avg ? 'Scores high' : 'Scores low'}</span>` : ''}</td>
        <td><button class="btn-xs" type="button" data-remove="${esc(j.user_id)}" data-name="${esc(j.name)}">Remove</button></td></tr>`;
    }).join('') + '</tbody></table>' +
    (avg != null ? `<p class="fj-small">The fair's average so far is ${esc(avg)}. A judge 10 or more points away is marked, so you can look before results go out.</p>` : '');
}

async function addJudge() {
  const email = fj$('fjJudgeEmail').value.trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) { fgToast('Enter the email of their FairGame account.', 'err'); return; }
  let r;
  try { r = await rpc('fg_add_fair_judge', { p_fair: fjFair, p_email: email }); } catch (_) { return; }
  if (r === 'not_found') { showMsg('fjMsg', 'No FairGame account uses that email. Ask them to sign up as a judge first.', 'err'); return; }
  if (r === 'not_allowed') { showMsg('fjMsg', "That account can't judge. Students and parents can't be judges.", 'err'); return; }
  fj$('fjJudgeEmail').value = '';
  fgToast('Judge added');
  load();
}

async function removeJudge(id, name) {
  if (!confirm(`Remove ${name} from this fair's judges?`)) return;
  let r;
  try { r = await rpc('fg_remove_fair_judge', { p_fair: fjFair, p_user: id }); } catch (_) { return; }
  if (r === 'has_scores') { showMsg('fjMsg', 'This judge has submitted scores, so they stay on the fair.', 'err'); return; }
  load();
}

/* ── 3. Assignments ────────────────────────────────────────── */

function judgeName(id) {
  const j = (fjData.judges || []).find(x => x.user_id === id);
  return j ? j.name : 'Removed judge';
}

function renderEntries() {
  const es = fjData.entries || [];
  if (!es.length) { fj$('fjEntries').innerHTML = '<p class="fj-small">No accepted projects yet. Accept projects on the Entries page first.</p>'; return; }
  const judges = fjData.judges || [];
  fj$('fjEntries').innerHTML = '<table class="data-table"><thead><tr><th>Project</th><th>Judges</th><th>Add</th></tr></thead><tbody>' +
    es.map(e => {
      const on = (e.judges || []).map(j => j.user_id);
      const opts = judges.filter(j => !on.includes(j.user_id));
      return `<tr><td><strong>${esc(e.entry_number || '')}</strong> ${esc(e.title)}<div class="fj-small">${esc([e.category, e.division].filter(Boolean).join(' · '))}</div></td>
        <td>${(e.judges || []).map(j => `<div>${esc(judgeName(j.user_id))} <span class="fj-small">${esc(j.conflict ? 'conflict' : j.status.replace('_', ' '))}</span>
          <button class="btn-xs" type="button" data-entry="${esc(e.id)}" data-unassign="${esc(j.user_id)}" aria-label="Take off">✕</button></div>`).join('') || '<span class="fj-flag">None</span>'}</td>
        <td>${opts.length ? `<select data-entry="${esc(e.id)}"><option value="">Add a judge…</option>${opts.map(j => `<option value="${esc(j.user_id)}">${esc(j.name)}</option>`).join('')}</select>` : ''}</td></tr>`;
    }).join('') + '</tbody></table>';
}

async function autoAssign() {
  const per = Math.max(1, Math.min(6, parseInt(fj$('fjPer').value, 10) || 3));
  let n;
  try { n = await rpc('fg_auto_assign_judges', { p_fair: fjFair, p_per_entry: per }); } catch (_) { return; }
  fgToast(n ? `${n} assignments made` : 'Every project already has its judges, or there are not enough judges.');
  load();
}

async function setAssignment(entry, judge, on) {
  let r;
  try { r = await rpc('fg_set_judge_assignment', { p_entry: entry, p_judge: judge, p_assigned: on }); } catch (_) { return; }
  const why = {
    own_student: "That judge is the students' teacher, so they can't judge this project.",
    has_score: 'That judge already submitted a score for this project.',
    not_accepted: 'Only accepted projects can be judged.',
    not_a_judge: 'Add them as a judge first.',
  }[r];
  if (why) showMsg('fjMsg', why, 'err');
  load();
}

/* ── 4. Status ─────────────────────────────────────────────── */

function renderStatus() {
  const s = fjData.fair.judging_status;
  const msg = {
    setup: 'Judges can see their projects once you open judging. Check the rubric and assignments first.',
    open: 'Judges can score now. Close judging when every score is in; scores lock when you close.',
    closed: 'Scores are locked. Check the results below, then publish so students see their place and feedback. Reopen if a score needs fixing.',
    published: 'Students can see their place and their anonymous feedback.',
  }[s];
  const btns = {
    setup: [['open', 'Open judging', 'btn-primary']],
    open: [['closed', 'Close judging', 'btn-primary'], ['setup', 'Back to set-up', 'btn-xs']],
    closed: [['published', 'Publish results to students', 'btn-primary'], ['open', 'Reopen judging', 'btn-xs']],
    published: [['closed', 'Hide results again', 'btn-xs']],
  }[s] || [];
  fj$('fjStatus').innerHTML = `<p><strong>${esc(FJ_STATUS[s] || s)}.</strong> ${esc(msg || '')}</p><div class="fj-row">` +
    btns.map(([v, label, cls]) => `<button class="${cls}" type="button" data-status="${v}">${label}</button>`).join('') + '</div>';
}

async function setStatus(s) {
  if (s === 'published') {
    const flagged = fjResults.filter(r => (r.flags || []).some(f => f !== 'tie')).length;
    const note = flagged ? `${flagged} project(s) still have a flag in the results. ` : '';
    if (!confirm(note + 'Publish results? Students will see their place and the judges\' written feedback, without judge names.')) return;
  }
  if (s === 'closed' && fjData.fair.judging_status === 'open') {
    const missing = fjResults.filter(r => (r.flags || []).includes('missing_scores')).length;
    if (missing && !confirm(`${missing} project(s) are still missing scores. Close judging anyway?`)) return;
  }
  let r;
  try { r = await rpc('fg_set_judging_status', { p_fair: fjFair, p_status: s }); } catch (_) { return; }
  if (r === 'no_rubric') { showMsg('fjMsg', 'Add a rubric before opening judging.', 'err'); return; }
  if (r === 'no_assignments') { showMsg('fjMsg', 'Assign judges to projects before opening judging.', 'err'); return; }
  fgToast(FJ_STATUS[r] || 'Saved');
  load();
}

/* ── 5. Results ────────────────────────────────────────────── */

async function loadResults() {
  const { data, error } = await sb.rpc('fg_judging_results', { p_fair: fjFair });
  if (error) { fj$('fjResults').innerHTML = '<p class="fj-small">Results could not load.</p>'; return; }
  fjResults = data || [];
  if (!fjResults.length) { fj$('fjResults').innerHTML = '<p class="fj-small">No accepted projects yet.</p>'; return; }
  let group = null;
  const rows = [];
  fjResults.forEach(r => {
    const g = [r.category || 'No category', r.division].filter(Boolean).join(' · ');
    if (g !== group) { group = g; rows.push(`<tr><td colspan="5" style="background:#f4f6f4;"><strong>${esc(g)}</strong></td></tr>`); }
    rows.push(`<tr><td>${r.place == null ? '–' : esc(r.place)}</td>
      <td><strong>${esc(r.entry_number || '')}</strong> ${esc(r.title)}<div class="fj-small">${esc(r.students || '')}</div></td>
      <td>${r.average == null ? '–' : esc(r.average)}${r.low != null && r.high !== r.low ? `<div class="fj-small">${esc(r.low)} to ${esc(r.high)}</div>` : ''}</td>
      <td>${esc(r.submitted)} of ${esc(r.assigned)}</td>
      <td>${(r.flags || []).map(f => `<span class="fj-flag">${esc(FJ_FLAGS[f] || f)}</span>`).join('')}</td></tr>`);
  });
  fj$('fjResults').innerHTML = '<table class="data-table"><thead><tr><th>Place</th><th>Project</th><th>Average</th><th>Scores in</th><th>Check</th></tr></thead><tbody>' +
    rows.join('') + '</tbody></table>';
}

function download(name, head, rows) {
  const lines = [head.map(csvCell).join(',')].concat(rows.map(r => r.map(csvCell).join(',')));
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = ((fjData?.fair?.name || 'fair').replace(/[^\w-]+/g, '-') + '-' + name + '.csv').toLowerCase();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function resultsCsv() {
  if (!fjResults.length) { fgToast('There are no results yet.', 'err'); return; }
  download('results',
    ['Category', 'Division', 'Place', 'Project number', 'Title', 'Students', 'Average', 'Lowest', 'Highest', 'Scores in', 'Judges assigned', 'Checks'],
    fjResults.map(r => [r.category, r.division, r.place, r.entry_number, r.title, r.students, r.average, r.low, r.high,
      r.submitted, r.assigned, (r.flags || []).map(f => FJ_FLAGS[f] || f).join('; ')]));
}

async function certificatesCsv() {
  const { data, error } = await sb.rpc('fg_judging_certificates', { p_fair: fjFair, p_places: 3 });
  if (error) { fgToast(esc(error.message || 'The certificate list could not load.'), 'err'); return; }
  if (!data || !data.length) { fgToast('There are no students to list yet.', 'err'); return; }
  download('certificates',
    ['Student', 'School', 'Project', 'Project number', 'Category', 'Division', 'Award', 'Fair', 'Date'],
    data.map(c => [c.student_name, c.school, c.project_title, c.entry_number, c.category, c.division, c.award, c.fair_name, c.fair_date]));
}
