let teacherId = null, currentFair = null, savedCounty = '', teacherStudents = [];

const DEMO_JUDGES = [
  { id:'j1', code:'EN-163-7X', name:'Dr. Robert Davis', expertise:['Environmental Science','Physics / Engineering'], city:'Lima, Allen County', available_level:'Any level', status:'active', email:'rdavis@univ.edu' },
  { id:'j2', code:'BI-163-K2', name:'Dr. Laura Chen',   expertise:['Biology / Life Sciences'], city:'Lima, Allen County', available_level:'School fair', status:'active', email:'lchen@osu.edu' },
  { id:'j3', code:'CH-489-Q5', name:'Mark Thompson',    expertise:['Chemistry'],               city:'Columbus, Franklin County', available_level:'District fair', status:'active', email:'' },
];

const TIMELINE = [
  { m:'Months 1–2', task:'Get administrator approval and set fair date' },
  { m:'Months 3–4', task:'Register with OAS and set up ProjectBoard' },
  { m:'Months 5–6', task:'Begin recruiting judges and find sponsors' },
  { m:'Month 7',    task:'Open student registration, send announcements' },
  { m:'Months 8–9', task:'Run topic selection and design workshops' },
  { m:'Month 10',   task:'Confirm judges and finalise logistics' },
  { m:'Month 11',   task:'Final student check-ins and display board prep' },
  { m:'Month 12',   task:'Science fair day → awards → post-event follow-up' },
];

requireAuth('teacher', async (user) => {
  teacherId = user.id;
  renderTimeline();
  if (sb) {
    const { data: fair } = await sb.from('fairs').select('*').eq('teacher_user_id', teacherId).order('created_at',{ascending:false}).limit(1).single().catch(()=>({ data:null }));
    if (fair) prefillFair(fair);
    else document.getElementById('fairAlert').style.display = 'block';
  } else { document.getElementById('fairAlert').style.display = 'block'; }
  onSectionLoad('judges', loadJudgeSection);
  onSectionLoad('students', loadTeacherStudents);
  onSectionLoad('documents', loadSchoolDocs);
  // My Plan reads the school setup answers and the registered fair date.
  window.FGMyPlan?.mount({
    role: 'teacher', user, sectionId: 'timeline',
    extraAnswers: () => Object.assign({}, window.fgTeacherAnswers || {}, currentFair?.fair_date ? { fair_date: currentFair.fair_date } : {}),
    homeAnchor: document.getElementById('teacherKpis'),
    autoTicks: () => window.FGClass?.stats().flagged ? { 'checkins:2': 'Flagged in Class Progress' } : {},
    section: document.getElementById('sec-timeline'),
    notice: () => window.fgTeacherAnswers && Object.keys(window.fgTeacherAnswers).length > 3 ? null
      : { text: 'Finish your school setup and the plan adds approval, funding, recruiting and judge steps where you need them.', label: 'Finish school setup', act: () => window.openTeacherOnboarding?.() },
  });
  window.addEventListener('fg:teacher-answers', () => window.FGMyPlan?.refresh());
  // Fair Day reads the fair details each time it opens, so a new project count or date shows up.
  window.FGFairDay?.mount({
    user, section: document.getElementById('sec-fairday'),
    defaults: () => {
      const est = parseInt(document.getElementById('fStudents')?.value, 10);
      const n = est > 0 ? est : teacherStudents.length;
      return {
        projects: n || null,
        projectsNote: est > 0 ? 'From your fair details' : teacherStudents.length ? 'Students on your list' : '',
        date: currentFair?.fair_date ? fgNiceDate(currentFair.fair_date) : '',
        school: document.getElementById('fSchool')?.value.trim() || '',
      };
    },
  });
  onSectionLoad('fairday', () => window.FGFairDay?.refresh());
  // Scores and Awards can fill its project list from the student list.
  window.FGTally?.mount({
    user, section: document.getElementById('sec-scores'),
    school: () => document.getElementById('fSchool')?.value.trim() || '',
    students: async () => { if (!teacherStudents.length && sb) await loadTeacherStudents(); return teacherStudents; },
  });
  // Class Progress: the student list plus the fair date sets each checkpoint's due date.
  window.FGClass?.mount({
    user, section: document.getElementById('sec-progress'),
    school: () => document.getElementById('fSchool')?.value.trim() || '',
    fairDate: () => currentFair?.fair_date || '',
    students: async () => { if (!teacherStudents.length && sb) await loadTeacherStudents(); return teacherStudents; },
  });
  onSectionLoad('progress', () => window.FGClass?.refresh());
  window.fgTeacherReadyUser = user;
  window.dispatchEvent(new CustomEvent('fg:teacher-ready', { detail: { user } }));
});

// "2027-03-14" -> "Sun, Mar 14, 2027" (read as a local date, not UTC)
function fgNiceDate(d) {
  if (!d) return '';
  const t = new Date(String(d).slice(0, 10) + 'T00:00:00');
  return isNaN(t) ? String(d) : t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function prefillFair(fair) {
  currentFair = fair; savedCounty = fair.county || '';
  const map = { fSchool:'school_name', fTeacher:'teacher_name', fEmail:'teacher_email', fCity:'city', fCounty:'county', fStudents:'student_count' };
  Object.entries(map).forEach(([id, key]) => { const el = document.getElementById(id); if (el && fair[key]) el.value = fair[key]; });
  if (fair.fair_date) document.getElementById('fDate').value = fair.fair_date;
  if (fair.program_type) document.getElementById('fProgram').value = fair.program_type;
  const days = fair.fair_date ? Math.ceil((new Date(fair.fair_date) - new Date()) / 86400000) : null;
  document.getElementById('kFairDate').textContent  = days && days > 0 ? days : '–';
  document.getElementById('kStudents').textContent  = fair.student_count || '–';
  document.getElementById('kStatus').textContent    = fgStatusWord(fair.status || 'planning');
  document.getElementById('kConfirmed').textContent = '0';
  document.getElementById('teacherKpis').style.display = '';
  document.getElementById('fairAlert').style.display = 'none';
  window.FGMyPlan?.refresh();
  const chip = document.getElementById('fairStatusChip');
  chip.outerHTML = fgChip(fair.status || 'planning').replace('<span ', '<span id="fairStatusChip" ');
  const summary = document.getElementById('fairSummary');
  summary.innerHTML = `<div class="detail-grid">
    <div><div class="detail-item-label">School</div><div class="detail-item-value">${fair.school_name}</div></div>
    <div><div class="detail-item-label">Fair Date</div><div class="detail-item-value">${fgNiceDate(fair.fair_date) || 'Not set yet'}</div></div>
    <div><div class="detail-item-label">County</div><div class="detail-item-value">${fair.county || '–'}</div></div>
    <div><div class="detail-item-label">Program Type</div><div class="detail-item-value">${fair.program_type || '–'}</div></div>
  </div>`;
}

async function saveFair() {
  const school  = document.getElementById('fSchool').value.trim();
  const teacher = document.getElementById('fTeacher').value.trim();
  const email   = document.getElementById('fEmail').value.trim();
  const county  = document.getElementById('fCounty').value.trim();
  if (!school || !teacher || !email) { showMsg('fairMsg','School name, your name, and email are required.','err'); return; }
  showMsg('fairMsg','Saving…','info');
  savedCounty = county;
  const categories = ['Biology','Chemistry','Physics','Environmental','CS/Math','Medicine'].filter((_,i) => document.getElementById('fc'+(i+1)).checked);
  const row = {
    school_name: school, teacher_name: teacher, teacher_email: email,
    city: document.getElementById('fCity').value.trim(),
    county, fair_date: document.getElementById('fDate').value || null,
    student_count: parseInt(document.getElementById('fStudents').value)||0,
    program_type: document.getElementById('fProgram').value,
    project_areas: categories,
    teacher_user_id: teacherId, status: 'planning'
  };
  if (sb) {
    const q = currentFair
      ? sb.from('fairs').update(row).eq('id', currentFair.id)
      : sb.from('fairs').insert([row]);
    const { data, error } = await q.select().single();
    if (error) { showMsg('fairMsg', error.message, 'err'); return; }
    currentFair = data;
    prefillFair(data);
  }
  showMsg('fairMsg', 'Fair saved! Check Judge Matching for judges in your area.', 'ok');
  document.getElementById('fairAlert').style.display = 'none';
  portalLog('fair_saved', { school, county });
}
window.saveFair = saveFair;

async function loadJudgeSection() {
  const grid = document.getElementById('judgeMatchGrid');
  if (!savedCounty) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><p>Add your fair and its county to see judges near you.</p>'
      + '<button class="btn-primary mt-8" onclick="showSection(\'fair\',document.querySelector(\'[data-section=fair]\'))">Set up my fair →</button></div>';
    return;
  }
  fgSpinner(grid);

  const schoolCity   = (document.getElementById('fCity')?.value.trim() || '').toLowerCase();
  const schoolCounty = savedCounty.toLowerCase();

  let judges = DEMO_JUDGES;
  if (sb) {
    // Fetch all active judges - we'll filter by travel range client-side.
    // A failed read gets its own message; it is not "no judges nearby".
    try { judges = fgRows(await sb.from('judges').select('*').eq('status','active')); }
    catch (e) { console.warn('[Teacher] judge read failed:', e.message); fgError(grid, loadJudgeSection); return; }
  }

  // Filter: judge must be willing to travel to the school's county, OR be statewide
  // The network is national now: a judge in another state is never
  // "nearby", whatever their travel range says.
  const fairState = currentFair?.state_code;
  judges = judges.filter(j => {
    if (fairState && j.state_code && (j.country || 'US') === 'US' && j.state_code !== fairState) return false;
    if (!j.county && !j.city) return true; // no location data - show anyway
    const jCounty = (j.county || '').toLowerCase();
    const jCity   = (j.city   || '').toLowerCase();
    if (j.travel_miles >= 9999 || j.travel_range === 'statewide') return true; // statewide
    // Same county is always fine
    if (schoolCounty && jCounty && jCounty.includes(schoolCounty.split(' ')[0])) return true;
    if (schoolCounty && jCity.includes(schoolCounty.split(' ')[0]))              return true;
    // Otherwise require travel_miles to be meaningful (>= 20) as a generous fallback
    return (j.travel_miles || 10) >= 20;
  });

  if (!judges.length) {
    fgEmpty(grid, 'No judges have listed your area yet - check back later, or use the custom invitation below to reach out directly.');
    return;
  }

  const travelLabel = m => {
    if (!m || m >= 9999) return 'Statewide';
    if (m <= 10) return 'Within 10 mi';
    if (m <= 20) return '10–20 mi';
    if (m <= 30) return '20–30 mi';
    if (m <= 40) return '30–40 mi';
    return `Up to ${m} mi`;
  };

  grid.innerHTML = judges.map(j => `
    <div class="card" style="margin:0;">
      <div class="card-body">
        <div class="col-mono mb-4">${j.code || '–'}</div>
        <div class="fw-500" style="font-size:.88rem;color:var(--g900);margin-bottom:2px;">${fgEsc(j.name)}</div>
        <div class="text-sm text-muted mb-4">${fgEsc((j.expertise||[]).join(', '))}</div>
        <div class="text-xs text-muted mb-4">${fgEsc(j.city || '–')}</div>
        <div class="text-xs text-muted mb-16" style="color:var(--g600);">Travels: ${travelLabel(j.travel_miles)} · ${j.available_level || 'Any level'}</div>
        <button class="btn-primary w-full" onclick="requestJudge(${fgJsArg(j.id)},${fgJsArg(j.name)})" style="justify-content:center;font-size:.78rem;padding:8px;">Request →</button>
      </div>
    </div>`).join('');
}

async function requestJudge(judgeId, judgeName) {
  const school  = document.getElementById('fSchool').value.trim() || 'our school';
  const date    = document.getElementById('fDate').value || null;
  const teacher = document.getElementById('fTeacher').value.trim();
  const tEmail  = document.getElementById('fEmail').value.trim();

  if (!tEmail) { showMsg('customInviteMsg', 'Add your email above so the judge can reply to you.', 'err'); return; }

  if (sb) {
    // The id is made here so the notify function can be handed it.
    const id = crypto.randomUUID();
    const { error } = await sb.from('judge_requests').insert([{
      id,
      judge_id:      judgeId,
      judge_name:    judgeName,
      teacher_name:  teacher,
      teacher_email: tEmail,
      school,
      fair_date:     date,
      status:        'pending',
      fair_id:       currentFair?.id || null
    }]);
    if (error) { showMsg('customInviteMsg', 'That request did not save. Please try again.', 'err'); return; }

    /* supabase/functions/judge-request-notify emails the judge, with you
       as Reply-To, and sends you a copy saying it went out. */
    let sent = false;
    try { sent = !!(await sb.functions.invoke('judge-request-notify', { body: { id } })).data?.sent; } catch { /* below */ }
    portalLog('judge_request', { judgeId, school, emailed: sent });
    if (!sent) {
      showMsg('customInviteMsg', `Your request is saved, but the email to ${judgeName} did not go out. Please write to fairgameinitiative@outlook.com and we will pass it on.`, 'err');
      return;
    }
  }

  showMsg('customInviteMsg', `Request sent to ${judgeName}. We emailed them, and they will reply to you at ${tEmail}.`, 'ok');
}
window.requestJudge = requestJudge;

async function sendCustomInvite() {
  const email = document.getElementById('customJudgeEmail').value.trim();
  if (!email) { showMsg('customInviteMsg','Enter an email address.','err'); return; }
  const school   = document.getElementById('fSchool').value.trim() || 'our school';
  const date     = document.getElementById('fDate').value || 'TBD';
  const teacher  = document.getElementById('fTeacher').value.trim();
  const sub  = encodeURIComponent(`Science Fair Judge Invitation - ${school}`);
  const body = encodeURIComponent(`Hi,\n\nI'm coordinating the science fair at ${school} on ${date}. Would you be interested in serving as a judge? It's typically a 3–5 hour commitment.\n\nPlease reply if you're available and I'll send full details.\n\nThank you,\n${teacher}`);
  window.open(`mailto:${email}?subject=${sub}&body=${body}`);
  showMsg('customInviteMsg', 'Email opened - edit the message before sending.', 'ok');
}
window.sendCustomInvite = sendCustomInvite;

async function loadTeacherStudents() {
  return fgLoad('teacherStudentTbody',
    async () => {
      if (!sb) return [];
      teacherStudents = fgRows(await sb.from('students').select('*').eq('teacher_user_id', teacherId).order('full_name'));
      return teacherStudents;
    },
    renderTeacherStudentTable,
    { empty: 'No students yet - add your first with the button above.' });
}

function renderTeacherStudentTable(students) {
  const tbody = document.getElementById('teacherStudentTbody');
  tbody.innerHTML = students.map(s => `<tr>
    <td class="col-name">${fgEsc(s.full_name)}</td>
    <td class="col-sm">${s.grade_level||'–'}</td>
    <td class="col-sm">${s.project_title||'<em class="text-muted">Not set</em>'}</td>
    <td class="col-sm">${s.project_field||'–'}</td>
    <td>${fgChip(s.paperwork_status||'pending')}</td>
    <td><button class="btn-xs" onclick="showSection('documents',document.querySelector('[data-section=documents]'))">Upload</button></td>
  </tr>`).join('');
}

async function saveTeacherStudent() {
  const name  = document.getElementById('tsnName').value.trim();
  if (!name) { showMsg('addTeacherStudentMsg','Name required.','err'); return; }
  showMsg('addTeacherStudentMsg','Saving…','info');
  const row = { full_name: name, grade_level: document.getElementById('tsnGrade').value.trim(), email: document.getElementById('tsnEmail').value.trim(), project_field: document.getElementById('tsnField').value, project_title: document.getElementById('tsnTitle').value.trim(), teacher_user_id: teacherId, paperwork_status: 'pending' };
  if (sb) { const { error } = await sb.from('students').insert([row]); if (error) { showMsg('addTeacherStudentMsg', error.message, 'err'); return; } }
  showMsg('addTeacherStudentMsg','Student added!','ok');
  setTimeout(() => { closeModal('addTeacherStudentModal'); loadTeacherStudents(); }, 1200);
}
window.saveTeacherStudent = saveTeacherStudent;

async function loadSchoolDocs() {
  return fgLoad('schoolDocList',
    async () => sb ? fgRows(await sb.from('documents').select('*').eq('owner_id', teacherId).eq('owner_type','teacher').order('created_at',{ascending:false})) : [],
    renderSchoolDocs,
    { empty: 'Nothing uploaded yet. Pick a document type above and add your first file.' });
}

function renderSchoolDocs(docs) {
  const list = document.getElementById('schoolDocList');
  list.innerHTML = docs.map(d => `
    <div class="flex items-center gap-12" style="padding:10px 0;border-bottom:var(--border,1px solid #e2e6e2);">
      <div style="flex:1;"><div class="fw-500 text-sm" style="color:var(--g900);">${d.file_name}</div><div class="text-xs text-muted">${d.file_type} · ${new Date(d.created_at).toLocaleDateString()}</div></div>
      <button class="btn-xs" onclick="dlDoc(${fgJsArg(d.storage_path)})">Download</button>
    </div>`).join('');
}

function previewTeacherDoc(input) { document.getElementById('teacherDocPreview').textContent = input.files[0] ? input.files[0].name : ''; }
window.previewTeacherDoc = previewTeacherDoc;

async function uploadTeacherDoc() {
  const fileInput = document.getElementById('teacherDocFile');
  if (!fileInput.files.length) { showMsg('teacherDocMsg','Select a file.','err'); return; }
  const file = fileInput.files[0];
  if (file.size > 10*1024*1024) { showMsg('teacherDocMsg','Max 10MB.','err'); return; }
  const docType = document.getElementById('teacherDocType').value;
  showMsg('teacherDocMsg','Uploading…','info');
  const path = `teachers/${teacherId}/${Date.now()}_${file.name.replace(/\s+/g,'_')}`;
  if (sb) {
    const { error } = await uploadPortalFile('student-docs', path, file);
    if (error) { showMsg('teacherDocMsg','Upload failed.','err'); return; }
    await sb.from('documents').insert([{ owner_id: teacherId, owner_type:'teacher', storage_path: path, file_name: file.name, file_type: docType, size_bytes: file.size }]);
  }
  showMsg('teacherDocMsg','Uploaded!','ok');
  fileInput.value = ''; document.getElementById('teacherDocPreview').textContent = '';
  loadSchoolDocs();
}
window.uploadTeacherDoc = uploadTeacherDoc;

async function dlDoc(path) { const url = await getSignedUrl('student-docs', path); if (url) window.open(url); }
window.dlDoc = dlDoc;

function renderTimeline() {
  if (!document.getElementById('timelineBody')) return;   // replaced by My Plan
  const saved = JSON.parse(localStorage.getItem('fg_tl')||'{}');
  document.getElementById('timelineBody').innerHTML = TIMELINE.map((t,i) => `
    <div class="flex items-center gap-12" style="padding:12px 0;border-bottom:var(--border,1px solid #e2e6e2);">
      <input type="checkbox" id="tl${i}" ${saved[i]?'checked':''} onchange="saveTl(${i},this.checked)" style="width:16px;height:16px;accent-color:var(--g600);flex-shrink:0;"/>
      <div>
        <div class="text-xs text-muted">${t.m}</div>
        <div class="text-sm fw-500" style="${saved[i]?'text-decoration:line-through;color:var(--gray-400)':''}">${t.task}</div>
      </div>
    </div>`).join('');
  const n = TIMELINE.filter((_, i) => saved[i]).length;
  const c = document.getElementById('tlCount'), bar = document.getElementById('tlBar');
  if (c) c.textContent = n === TIMELINE.length ? 'All done' : `${n} of ${TIMELINE.length} done`;
  if (bar) bar.style.width = (n / TIMELINE.length * 100) + '%';
}
function saveTl(i, v) { const s = JSON.parse(localStorage.getItem('fg_tl')||'{}'); s[i]=v; localStorage.setItem('fg_tl',JSON.stringify(s)); renderTimeline(); }
window.saveTl = saveTl;
