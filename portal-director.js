/* Run a Fair: the director side of fair registration (migration 27).
   Teachers, state and regional staff, and admins start a fair, set its
   dates and categories, share its join code, and accept the projects
   students register. All writes go through the fg_* functions or the
   row policies in migration 27; nothing here trusts the page. */

const DIR_KEY = 'fg_director_fair';
let dirFairs = [];
let dirFair = null;      // the fair being set up
let dirEntries = [];

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(d) {
  if (!d) return '–';
  const [y, m, day] = String(d).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
const STATUS_LABEL = {
  submitted: 'Waiting on teacher', teacher_approved: 'Teacher approved', accepted: 'Accepted',
  returned: 'Returned to student', withdrawn: 'Withdrawn',
  draft: 'Draft', open: 'Open', closed: 'Closed', archived: 'Archived',
};
const STATUS_CHIP = {
  submitted: 'chip-pending', teacher_approved: 'chip-interest', accepted: 'chip-verified',
  returned: 'chip-unverified', withdrawn: 'chip-declined',
  draft: 'chip-planning', open: 'chip-verified', closed: 'chip-declined', archived: 'chip-declined',
};
function chip(status) {
  return `<span class="chip ${STATUS_CHIP[status] || ''}">${esc(STATUS_LABEL[status] || status)}</span>`;
}

requireAuth(['teacher', 'state_director', 'regional_coordinator'], () => {
  const back = document.getElementById('backToPortal');
  if (back && typeof ROLE_ROUTES !== 'undefined' && ROLE_ROUTES[currentRole]) back.href = ROLE_ROUTES[currentRole];
  wireDirector();
  onSectionLoad('fairs', loadFairs);
  onSectionLoad('setup', loadSetup);
  onSectionLoad('entries', loadEntries);
});

function wireDirector() {
  document.getElementById('nfCreate').addEventListener('click', createFair);
  document.getElementById('sSave').addEventListener('click', saveSetup);
  document.getElementById('sCopyCode').addEventListener('click', () => {
    const code = document.getElementById('sJoinCode').textContent;
    navigator.clipboard?.writeText(code).then(() => fgToast('Join code copied'));
  });
  document.getElementById('catAdd').addEventListener('click', addCategory);
  document.getElementById('sIsef').addEventListener('click', addIsefCategories);
  document.getElementById('coAdd').addEventListener('click', addCoDirector);
  document.getElementById('csvBtn').addEventListener('click', downloadCsv);
  document.getElementById('fairList').addEventListener('click', e => {
    const b = e.target.closest('button[data-fair]');
    if (!b) return;
    pickFair(b.dataset.fair, b.dataset.go);
  });
  document.getElementById('catRows').addEventListener('click', e => {
    const b = e.target.closest('button[data-cat]');
    if (b) removeCategory(b.dataset.cat, b.dataset.name);
  });
  document.getElementById('entryRows').addEventListener('click', e => {
    const b = e.target.closest('button[data-entry]');
    if (b) decide(b.dataset.entry, b.dataset.action);
  });
}

/* ── My Fairs ─────────────────────────────────────────────── */
async function loadFairs() {
  await fgLoad('fairList', async () => {
    dirFairs = fgRows(await sb.from('hosted_fairs')
      .select('id,name,level,status,fair_date,registration_deadline,join_code')
      .order('created_at', { ascending: false }));
    return dirFairs;
  }, rows => {
    document.getElementById('fairList').innerHTML = `<table class="data-table">
      <thead><tr><th>Fair</th><th>Date</th><th>Deadline</th><th>Code</th><th>Status</th><th></th></tr></thead>
      <tbody>${rows.map(f => `<tr>
        <td class="col-name">${esc(f.name)}<div class="col-sm text-muted">${esc(f.level)}</div></td>
        <td>${fmtDate(f.fair_date)}</td><td>${fmtDate(f.registration_deadline)}</td>
        <td class="col-mono">${esc(f.join_code)}</td><td>${chip(f.status)}</td>
        <td style="white-space:nowrap;">
          <button class="btn-xs" type="button" data-fair="${esc(f.id)}" data-go="setup">Set up</button>
          <button class="btn-xs approve" type="button" data-fair="${esc(f.id)}" data-go="entries">Entries</button>
          <a class="btn-xs" href="/fair-judging?fair=${encodeURIComponent(f.id)}">Judging</a>
        </td></tr>`).join('')}</tbody></table>`;
  }, { empty: "You aren't running a fair yet. Start one below." });
  const saved = localStorage.getItem(DIR_KEY);
  if (!dirFair && saved && dirFairs.some(f => f.id === saved)) dirFair = { id: saved };
  showFairName();
}

function pickFair(id, go) {
  dirFair = { id };
  localStorage.setItem(DIR_KEY, id);
  showFairName();
  showSection(go || 'setup');
}

function showFairName() {
  const f = dirFairs.find(x => x.id === dirFair?.id);
  document.getElementById('topbarFair').textContent = f ? f.name : '';
}

async function createFair() {
  const name = document.getElementById('nfName').value.trim();
  if (name.length < 3) { showMsg('nfMsg', 'Give the fair a name of at least 3 letters.', 'err'); return; }
  const btn = document.getElementById('nfCreate');
  btn.disabled = true;
  showMsg('nfMsg', 'Starting your fair…', 'info');
  const { data, error } = await sb.rpc('fg_create_hosted_fair', {
    p_name: name,
    p_level: document.getElementById('nfLevel').value,
    p_host_org: document.getElementById('nfHost').value.trim() || null,
    p_fair_date: document.getElementById('nfDate').value || null,
    p_use_isef_categories: document.getElementById('nfIsef').checked,
  });
  btn.disabled = false;
  if (error) { showMsg('nfMsg', error.message, 'err'); return; }
  ['nfName', 'nfHost', 'nfDate'].forEach(id => { document.getElementById(id).value = ''; });
  showMsg('nfMsg', 'Your fair is saved as a draft. Set the dates and open it when you are ready.', 'ok');
  await loadFairs();
  pickFair(data, 'setup');
}

/* ── Setup ────────────────────────────────────────────────── */
async function loadSetup() {
  const empty = document.getElementById('setupEmpty');
  const body = document.getElementById('setupBody');
  if (!dirFair?.id) { empty.style.display = ''; body.style.display = 'none'; return; }
  const { data, error } = await sb.from('hosted_fairs').select('*').eq('id', dirFair.id).maybeSingle();
  if (error || !data) { empty.style.display = ''; body.style.display = 'none'; fgError(empty, loadSetup); return; }
  dirFair = data;
  empty.style.display = 'none'; body.style.display = '';
  document.getElementById('setupTitle').textContent = data.name;
  document.getElementById('sJoinCode').textContent = data.join_code;
  const c = document.getElementById('sStatusChip');
  c.className = 'chip ' + (STATUS_CHIP[data.status] || ''); c.textContent = STATUS_LABEL[data.status];
  const set = (id, v) => { document.getElementById(id).value = v == null ? '' : v; };
  set('sName', data.name); set('sStatus', data.status); set('sHost', data.host_org);
  set('sLevel', data.level); set('sCity', data.city); set('sCounty', data.county);
  set('sDate', data.fair_date); set('sOpens', data.registration_opens);
  set('sDeadline', data.registration_deadline); set('sTeam', String(data.max_team_size));
  set('sGradeMin', data.grade_min); set('sGradeMax', data.grade_max);
  set('sDivisions', (data.divisions || []).join(', '));
  loadCategories();
}

async function saveSetup() {
  if (!dirFair?.id) return;
  const v = id => document.getElementById(id).value.trim();
  const gmin = parseInt(v('sGradeMin'), 10), gmax = parseInt(v('sGradeMax'), 10);
  if (v('sName').length < 3) { showMsg('sMsg', 'The fair needs a name.', 'err'); return; }
  if (!(gmin >= 1 && gmax <= 12 && gmin <= gmax)) { showMsg('sMsg', 'Grades go from 1 to 12, lowest first.', 'err'); return; }
  if (v('sOpens') && v('sDeadline') && v('sDeadline') < v('sOpens')) { showMsg('sMsg', 'The deadline is before registration opens.', 'err'); return; }
  if (v('sStatus') === 'open' && !v('sDeadline')) { showMsg('sMsg', 'Set a registration deadline before opening the fair.', 'err'); return; }
  const patch = {
    name: v('sName'), status: v('sStatus'), host_org: v('sHost') || null, level: v('sLevel'),
    city: v('sCity') || null, county: v('sCounty') || null, fair_date: v('sDate') || null,
    registration_opens: v('sOpens') || null, registration_deadline: v('sDeadline') || null,
    max_team_size: parseInt(v('sTeam'), 10), grade_min: gmin, grade_max: gmax,
    divisions: v('sDivisions').split(',').map(s => s.trim()).filter(Boolean).slice(0, 12),
  };
  showMsg('sMsg', 'Saving…', 'info');
  const { error } = await sb.from('hosted_fairs').update(patch).eq('id', dirFair.id);
  if (error) { showMsg('sMsg', error.message, 'err'); return; }
  showMsg('sMsg', 'Saved.', 'ok');
  await loadFairs();
  loadSetup();
}

async function loadCategories() {
  await fgLoad('catRows', async () =>
    fgRows(await sb.from('fair_categories').select('id,name,code,sort_order')
      .eq('fair_id', dirFair.id).order('sort_order').order('name')),
  rows => {
    document.getElementById('catRows').innerHTML = rows.map(c => `<tr>
      <td class="col-mono">${esc(c.code || '')}</td><td>${esc(c.name)}</td>
      <td style="text-align:right;"><button class="btn-xs danger" type="button" data-cat="${esc(c.id)}" data-name="${esc(c.name)}">Remove</button></td></tr>`).join('');
  }, { empty: 'No categories yet. Students can still register without one.' });
}

async function addCategory() {
  const name = document.getElementById('catName').value.trim();
  const code = document.getElementById('catCode').value.trim().toUpperCase() || null;
  if (name.length < 2) { showMsg('catMsg', 'Type a category name.', 'err'); return; }
  const { error } = await sb.from('fair_categories').insert({ fair_id: dirFair.id, name, code, sort_order: 100 });
  if (error) { showMsg('catMsg', /duplicate/i.test(error.message) ? 'That category is already on the list.' : error.message, 'err'); return; }
  document.getElementById('catName').value = ''; document.getElementById('catCode').value = '';
  showMsg('catMsg', 'Added.', 'ok');
  loadCategories();
}

async function addIsefCategories() {
  const { data: isef, error } = await sb.rpc('fg_isef_categories');
  if (error) { showMsg('catMsg', error.message, 'err'); return; }
  const have = new Set(fgRows(await sb.from('fair_categories').select('name').eq('fair_id', dirFair.id)).map(c => c.name));
  const add = (isef || []).filter(c => !have.has(c.name))
    .map((c, i) => ({ fair_id: dirFair.id, name: c.name, code: c.code, sort_order: i + 1 }));
  if (!add.length) { showMsg('catMsg', 'All 22 ISEF categories are already on the list.', 'ok'); return; }
  const res = await sb.from('fair_categories').insert(add);
  if (res.error) { showMsg('catMsg', res.error.message, 'err'); return; }
  showMsg('catMsg', `Added ${add.length} categories.`, 'ok');
  loadCategories();
}

async function removeCategory(id, name) {
  if (!confirm(`Remove "${name}"? Projects already in it keep their details but lose the category.`)) return;
  const { error } = await sb.from('fair_categories').delete().eq('id', id);
  if (error) { showMsg('catMsg', error.message, 'err'); return; }
  loadCategories();
}

async function addCoDirector() {
  const email = document.getElementById('coEmail').value.trim();
  if (!email.includes('@')) { showMsg('coMsg', 'Type their email address.', 'err'); return; }
  const { data, error } = await sb.rpc('fg_add_fair_director', { p_fair: dirFair.id, p_email: email });
  if (error) { showMsg('coMsg', error.message, 'err'); return; }
  if (data === 'not_found') { showMsg('coMsg', 'No teacher or fair staff account uses that email yet.', 'err'); return; }
  document.getElementById('coEmail').value = '';
  showMsg('coMsg', 'Added. They will see this fair under Run a Fair.', 'ok');
}

/* ── Entries ──────────────────────────────────────────────── */
async function loadEntries() {
  if (!dirFair?.id) { fgEmpty('entryRows', 'Choose a fair on My Fairs to see its projects.'); return; }
  const f = dirFairs.find(x => x.id === dirFair.id);
  document.getElementById('entriesTitle').textContent = f ? `Entries for ${f.name}` : 'Entries';
  await fgLoad('entryRows', async () => {
    const { data, error } = await sb.rpc('fg_fair_entries', { p_fair: dirFair.id });
    dirEntries = fgRows({ data, error });
    renderKpis();
    return dirEntries;
  }, rows => {
    document.getElementById('entryRows').innerHTML = rows.map(e => {
      const names = (e.members || []).map(m => esc(m.name) + (m.grade ? ` <span class="text-muted">(${esc(m.grade)})</span>` : '')).join('<br>');
      const acts = [];
      if (['submitted', 'teacher_approved'].includes(e.status)) acts.push(['accept', 'Accept', 'approve']);
      if (['submitted', 'teacher_approved', 'accepted'].includes(e.status)) acts.push(['return', 'Return', '']);
      if (e.status !== 'withdrawn') acts.push(['withdraw', 'Withdraw', 'danger']);
      const note = e.director_note || e.teacher_note;
      return `<tr>
        <td class="col-mono">${esc(e.entry_number || '')}</td>
        <td class="col-name">${esc(e.title)}${note ? `<div class="col-sm text-muted">Note: ${esc(note)}</div>` : ''}</td>
        <td class="col-sm">${names}</td><td class="col-sm">${esc(e.category || '–')}${e.division ? `<br>${esc(e.division)}` : ''}</td>
        <td class="col-sm">${esc(e.teacher_email || 'None named')}</td><td>${chip(e.status)}</td>
        <td style="white-space:nowrap;">${acts.map(([a, l, cls]) => `<button class="btn-xs ${cls}" type="button" data-entry="${esc(e.id)}" data-action="${a}">${l}</button>`).join(' ')}</td></tr>`;
    }).join('');
  }, { empty: 'No projects yet. Share the join code with your students.' });
}

function renderKpis() {
  const count = s => dirEntries.filter(e => s.includes(e.status)).length;
  const live = dirEntries.filter(e => e.status !== 'withdrawn');
  document.getElementById('kTotal').textContent = live.length;
  document.getElementById('kWaiting').textContent = count(['submitted', 'teacher_approved']);
  document.getElementById('kAccepted').textContent = count(['accepted']);
  document.getElementById('kStudents').textContent = live.reduce((n, e) => n + (e.members || []).length, 0);
  const badge = document.getElementById('navEntryBadge');
  const waiting = count(['teacher_approved']);
  badge.textContent = waiting; badge.style.display = waiting ? '' : 'none';
}

async function decide(id, action) {
  let note = null;
  if (action === 'return') {
    note = prompt('What should the student fix? They will see this note.');
    if (note === null) return;
  }
  if (action === 'withdraw' && !confirm('Withdraw this project from the fair?')) return;
  const { error } = await sb.rpc('fg_decide_entry', { p_entry: id, p_action: action, p_note: note });
  if (error) { fgToast(esc(error.message), 'err'); return; }
  loadEntries();
}

/* Spreadsheet export. A cell starting with = + - or @ is prefixed so a
   project title can't run as a formula when the file is opened. */
function csvCell(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
function downloadCsv() {
  if (!dirEntries.length) { fgToast('There are no projects to download yet.', 'err'); return; }
  const head = ['Project number', 'Title', 'Category', 'Division', 'Status', 'Teacher email',
    'Student', 'Grade', 'School', 'Lead', 'Guardian', 'Guardian email', 'Submitted'];
  const lines = [head.map(csvCell).join(',')];
  dirEntries.forEach(e => (e.members || [{}]).forEach(m => lines.push([
    e.entry_number, e.title, e.category, e.division, STATUS_LABEL[e.status] || e.status, e.teacher_email,
    m.name, m.grade, m.school, m.lead ? 'Yes' : 'No', m.guardian_name, m.guardian_email,
    (e.submitted_at || '').slice(0, 10),
  ].map(csvCell).join(','))));
  const f = dirFairs.find(x => x.id === dirFair.id);
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = ((f?.name || 'fair').replace(/[^\w-]+/g, '-') + '-entries.csv').toLowerCase();
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
