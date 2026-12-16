/* ── State ── */
let allStudents = [], ambassadorId = null;
let activeDocStudentId = null;

const DEMO_STUDENTS = [
  { id:'s1', full_name:'Priya Sharma',  grade_level:'10th', project_title:'Microplastics in Olentangy River', project_field:'Environmental Science', paperwork_status:'uploaded', mentor_id:'m1' },
  { id:'s2', full_name:'Marcus Lee',    grade_level:'9th',  project_title:'Solar Cell Efficiency Optimizer',  project_field:'Physics / Engineering',  paperwork_status:'pending',  mentor_id:null },
  { id:'s3', full_name:'Sofia Reyes',   grade_level:'11th', project_title:'CRISPR in E. Coli',                project_field:'Biology / Life Sciences',paperwork_status:'verified', mentor_id:'m2' },
  { id:'s4', full_name:'James Okafor',  grade_level:'9th',  project_title:null,                               project_field:null,                     paperwork_status:'pending',  mentor_id:null },
];

/* ── Init ── */
requireAuth('ambassador', async (user) => {
  ambassadorId = user.id;
  await loadStudents();
  // Outreach loads first so My Plan can tick the recruiting steps it already shows.
  const planAnswers = () => { try { return JSON.parse(localStorage.getItem('fg_plan_ambassador_' + (user?.id || 'demo')) || '{}'); } catch (_) { return {}; } };
  window.FGOutreach?.mount({ user, section: document.getElementById('sec-outreach'), plan: planAnswers });
  window.FGMyPlan?.mount({
    role: 'ambassador', user,
    homeAnchor: document.getElementById('homeKpis'),
    section: document.getElementById('sec-plan'),
    autoTicks: () => {
      const o = window.FGOutreach?.stats(), t = {};
      if (o && o.classes >= 2) t['a-recruit:0'] = o.classes + ' class visits in Outreach';
      if (o && o.emails >= 1) t['a-recruit:1'] = 'Logged in Outreach';
      if (o && o.friends >= 1) t['a-recruit:2'] = 'Started, in Outreach';
      return t;
    },
  });
  onSectionLoad('outreach', () => window.FGOutreach?.refresh());
  onSectionLoad('documents', populateDocSelect);
  window.FGClubMeetings?.mount({ user, section: document.getElementById('sec-club'), getStudents: () => allStudents });
  onSectionLoad('club', () => window.FGClubMeetings?.refresh());
});

async function loadStudents() {
  if (!sb) { allStudents = DEMO_STUDENTS; }
  else {
    try { allStudents = fgRows(await sb.from('students').select('*').eq('ambassador_id', ambassadorId).order('full_name')); }
    catch (e) {
      console.warn('[Ambassador] student read failed:', e.message);
      fgError('studentTbody', loadStudents);
      fgError('recentStudentsTable', loadStudents);
      return;
    }
  }
  renderStudentTable(allStudents);
  renderHomeStats(allStudents);
  renderRecentStudents(allStudents.slice(0, 5));
  renderNextSteps();
}

/* ── Next steps ──
   The first two tick themselves off from the roster; the check-in call is
   remembered on this device once a meeting request has been sent. */
let showAllSteps = false;
const stepKey = () => 'fg_amb_steps_' + (ambassadorId || 'demo');
function stepStore() { try { return JSON.parse(localStorage.getItem(stepKey()) || '{}'); } catch (_) { return {}; } }
function markStep(k) { const s = stepStore(); if (s[k]) return; s[k] = Date.now(); try { localStorage.setItem(stepKey(), JSON.stringify(s)); } catch (_) {} renderNextSteps(); }
function renderNextSteps() {
  const list = document.getElementById('nextStepsList'); if (!list) return;
  const total = allStudents.length;
  const missing = allStudents.filter(s => (s.paperwork_status || 'pending') === 'pending').length;
  const steps = [
    { title: 'Add your club members', go: () => openModal('addStudentModal'), cta: 'Add student',
      desc: 'Put every student who is entering on your roster.', done: total > 0 },
    { title: 'Upload paperwork for each student', go: () => showSection('documents', document.querySelector('[data-section=documents]')), cta: 'Upload',
      desc: total ? `${missing} of ${total} students still need a permission slip or project proposal.` : 'Permission slips and project proposals, one set per student.',
      done: total > 0 && missing === 0 },
    { title: 'Schedule a check-in with the FairGame team', go: () => showSection('schedule', document.querySelector('[data-section=schedule]')), cta: 'Schedule',
      desc: 'A short call to plan your fair and answer questions.', done: !!stepStore().meeting }
  ];
  const n = steps.filter(s => s.done).length;
  document.getElementById('nextStepsCount').textContent = `${n} of ${steps.length} done`;
  document.getElementById('nextStepsBar').style.width = (n / steps.length * 100) + '%';
  const next = steps.findIndex(s => !s.done);
  if (next === -1 && !showAllSteps) {
    list.innerHTML = `<div class="steps-all">You're all set. Schedule a Meeting is always in the menu. <button class="btn-xs" onclick="toggleSteps()">Show steps</button></div>`;
    return;
  }
  list.innerHTML = '<ol class="steps">' + steps.map((st, i) => `
    <li class="step${st.done ? ' is-done' : ''}${i === next ? ' is-next' : ''}">
      <span class="step-mark" aria-hidden="true">${st.done ? '✓' : i + 1}</span>
      <div class="step-text"><div class="step-t">${st.title}${st.done ? '<span class="sr-only"> (done)</span>' : ''}</div><div class="step-d">${st.desc}</div></div>
      ${st.done ? '' : `<button class="${i === next ? 'btn-primary' : 'btn-xs'}" data-step="${i}">${st.cta}</button>`}
    </li>`).join('') + '</ol>';
  list.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => steps[+b.dataset.step].go()));
}
function toggleSteps() { showAllSteps = !showAllSteps; renderNextSteps(); }
window.toggleSteps = toggleSteps;

function renderHomeStats(students) {
  document.getElementById('kStudents').textContent = students.length;
  document.getElementById('kDocs').textContent     = students.filter(s => s.paperwork_status !== 'pending').length;
  document.getElementById('kMentored').textContent = students.filter(s => s.mentor_id).length;
  document.getElementById('kReady').textContent    = students.filter(s => s.paperwork_status === 'verified').length;
}

function renderRecentStudents(students) {
  const el = document.getElementById('recentStudentsTable');
  if (!students.length) { fgEmpty(el, 'No students yet - add your first student using the button above.'); return; }
  el.innerHTML = `<table class="data-table">
    <thead><tr><th>Name</th><th>Project</th><th>Paperwork</th></tr></thead>
    <tbody>${students.map(s => `<tr>
      <td class="col-name">${fgEsc(s.full_name)}</td>
      <td class="col-sm text-muted">${s.project_title || '<em>Not set</em>'}</td>
      <td>${fgChip(s.paperwork_status||'pending')}</td>
    </tr>`).join('')}</tbody>
  </table>`;
}

function renderStudentTable(students) {
  const tbody = document.getElementById('studentTbody');
  document.getElementById('studentCountLabel').textContent = `${students.length} Student${students.length !== 1 ? 's' : ''}`;
  if (!students.length) {
    fgEmpty(tbody, 'No students yet. Use "+ Add Student" to get started.');
    return;
  }
  tbody.innerHTML = students.map(s => `<tr>
    <td class="col-name">${fgEsc(s.full_name)}</td>
    <td class="col-sm">${s.grade_level || '–'}</td>
    <td class="col-sm" style="max-width:200px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.project_title || '<span class="text-muted"><em>Not set</em></span>'}</td>
    <td class="col-sm text-muted">${s.project_field || '–'}</td>
    <td>${fgChip(s.paperwork_status||'pending')}</td>
    <td class="col-sm">${s.mentor_id ? '<span class="text-green">Assigned</span>' : '<span class="text-muted">None</span>'}</td>
    <td style="white-space:nowrap;">
      <button class="btn-xs" onclick="openUploadFor(${fgJsArg(s.id)},${fgJsArg(s.full_name)})">Upload</button>
      <button class="btn-xs" onclick="viewDocSection(${fgJsArg(s.id)},${fgJsArg(s.full_name)})">Files</button>
    </td>
  </tr>`).join('');
}

function filterStudents(q) {
  const f = q.toLowerCase();
  renderStudentTable(q ? allStudents.filter(s =>
    s.full_name?.toLowerCase().includes(f) || s.project_title?.toLowerCase().includes(f) || s.project_field?.toLowerCase().includes(f)
  ) : allStudents);
}
window.filterStudents = filterStudents;

/* ── Add student ── */
async function saveStudent() {
  const name  = document.getElementById('snName').value.trim();
  const grade = document.getElementById('snGrade').value.trim();
  const email = document.getElementById('snEmail').value.trim();
  const field = document.getElementById('snField').value;
  const title = document.getElementById('snTitle').value.trim();
  const desc  = document.getElementById('snDesc').value.trim();
  if (!name) { showMsg('addStudentMsg','Student name is required.','err'); return; }
  showMsg('addStudentMsg','Saving…','info');
  const row = { full_name: name, grade_level: grade, email, project_field: field, project_title: title, abstract: desc, ambassador_id: ambassadorId, paperwork_status: 'pending' };
  if (sb) {
    const { error } = await sb.from('students').insert([row]);
    if (error) { showMsg('addStudentMsg', error.message, 'err'); return; }
  } else { row.id = 'local_'+Date.now(); allStudents.push(row); }
  showMsg('addStudentMsg','Student added!','ok');
  setTimeout(() => { closeModal('addStudentModal'); loadStudents(); }, 1200);
  portalLog('student_added', { name });
}
window.saveStudent = saveStudent;

/* ── Documents ── */
function populateDocSelect() {
  const sel = document.getElementById('docStudentSelect');
  sel.innerHTML = '<option value="">– Choose a student –</option>' +
    allStudents.map(s => `<option value="${fgEsc(s.id)}">${fgEsc(s.full_name)}</option>`).join('');
}

async function loadStudentDocs(studentId) {
  if (!studentId) return;
  activeDocStudentId = studentId;
  const student = allStudents.find(s => s.id === studentId);
  document.getElementById('docVaultTitle').textContent = student?.name + ' - Documents';
  document.getElementById('docVaultCard').style.display = 'block';
  document.getElementById('uploadStudentId').value = studentId;
  document.getElementById('uploadFor').textContent = 'Uploading for: ' + (student?.name || '');
  const list = document.getElementById('docList');
  if (!sb) { fgEmpty(list, 'Connect Supabase to view documents.'); return; }
  return fgLoad(list,
    async () => fgRows(await sb.from('documents').select('*').eq('student_id', studentId).order('created_at', { ascending: false })),
    (docs) => renderDocList(list, docs),
    { empty: 'No files yet - click Upload File to add the first one.' });
}

function renderDocList(list, docs) {
  list.innerHTML = docs.map(d => `
    <div class="flex items-center gap-12" style="padding:10px 0;border-bottom:var(--border,1px solid #e2e6e2);">
      <div style="flex:1;">
        <div class="fw-500" style="font-size:.86rem;color:#1c3a1c;">${d.file_name}</div>
        <div class="text-xs text-muted">${d.file_type} · ${new Date(d.created_at).toLocaleDateString()}</div>
      </div>
      <button class="btn-xs" onclick="downloadDoc(${fgJsArg(d.storage_path)})">Download</button>
    </div>`).join('');
}
window.loadStudentDocs = loadStudentDocs;

function openUploadFor(studentId, studentName) {
  document.getElementById('uploadStudentId').value = studentId;
  document.getElementById('uploadFor').textContent = 'Uploading for: ' + studentName;
  openModal('uploadModal');
}
function viewDocSection(studentId, studentName) {
  showSection('documents', document.querySelector('[data-section="documents"]'));
  setTimeout(() => {
    document.getElementById('docStudentSelect').value = studentId;
    loadStudentDocs(studentId);
  }, 50);
}
window.openUploadFor = openUploadFor;
window.viewDocSection = viewDocSection;

function previewFile(input) {
  const f = input.files[0];
  document.getElementById('filePreview').textContent = f ? f.name + ' (' + (f.size/1024/1024).toFixed(1) + 'MB)' : '';
}
window.previewFile = previewFile;

async function doUpload() {
  const studentId = document.getElementById('uploadStudentId').value;
  const docType   = document.getElementById('docType').value;
  const fileInput = document.getElementById('docFile');
  if (!fileInput.files.length) { showMsg('uploadMsg','Select a file first.','err'); return; }
  const file = fileInput.files[0];
  if (file.size > 10 * 1024 * 1024) { showMsg('uploadMsg','File must be under 10MB.','err'); return; }
  showMsg('uploadMsg','Uploading…','info');
  const path = `students/${ambassadorId}/${studentId}/${Date.now()}_${file.name.replace(/\s+/g,'_')}`;
  if (sb) {
    const { error: upErr } = await uploadPortalFile('student-docs', path, file);
    if (upErr) { showMsg('uploadMsg','Upload failed - check file type and size.','err'); return; }
    await sb.from('documents').insert([{ owner_id: ambassadorId, owner_type: 'ambassador', student_id: studentId, storage_path: path, file_name: file.name, file_type: docType, size_bytes: file.size }]);
    await sb.from('students').update({ paperwork_status: 'uploaded' }).eq('id', studentId);
  }
  showMsg('uploadMsg','Uploaded successfully!','ok');
  fileInput.value = ''; document.getElementById('filePreview').textContent = '';
  setTimeout(() => { closeModal('uploadModal'); loadStudents(); if (activeDocStudentId === studentId) loadStudentDocs(studentId); }, 1400);
}
window.doUpload = doUpload;

async function downloadDoc(path) {
  const url = await getSignedUrl('student-docs', path);
  if (url) window.open(url); else alert('Could not generate download link.');
}
window.downloadDoc = downloadDoc;

/* ── Schedule ── */
async function requestMeeting() {
  const date  = document.getElementById('schedDate').value;
  const time  = document.getElementById('schedTime').value;
  const notes = document.getElementById('schedNotes').value.trim();
  if (!date || !notes) { showMsg('schedMsg','Please set a date and describe what you need help with.','err'); return; }
  showMsg('schedMsg','Sending…','info');
  if (sb) { try { await sb.from('messages').insert([{ from_user_id: ambassadorId, from_role:'ambassador', to_role:'admin', subject:`Meeting Request - ${date} ${time}`, body: notes }]); } catch { /* the email below still goes */ } }
  const sub  = encodeURIComponent(`FairGame Meeting Request - ${date}`);
  const body = encodeURIComponent(`Hi FairGame Team,\n\nI'd like to schedule a meeting on ${date} (${time}).\n\n${notes}`);
  window.open(`mailto:fairgameinitiative@outlook.com?subject=${sub}&body=${body}`);
  showMsg('schedMsg',"Request sent! We'll confirm within 48 hours.",'ok');
  markStep('meeting');
}
window.requestMeeting = requestMeeting;
