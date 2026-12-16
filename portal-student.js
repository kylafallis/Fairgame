'use strict';

let studentId = null;
let projectData = {};

/* ── Getting Started steps ──
   Step 1 reads the saved project. Steps 2-4 are remembered on this device
   when the student does them here (opening Resources, asking for a mentor,
   posting an introduction). */
const STEPS = [
  { key: 'project',   title: 'Set up your project',          desc: 'Add a title, field and short description so we can match resources and mentors.', go: 'project' },
  { key: 'resources', title: 'Look through your resources',  desc: 'The Research Guide, display board template and project proposal form.',          go: 'resources' },
  { key: 'mentor',    title: 'Ask for a mentor',             desc: 'We match you with a volunteer in your project\'s field.',                          go: 'mentor' },
  { key: 'intro',     title: 'Introduce yourself',           desc: 'Say hello to other students in the community.',                                   go: 'community' },
];
function stepStore() {
  try { return JSON.parse(localStorage.getItem('fg_steps_' + (studentId || 'demo')) || '{}'); } catch (e) { return {}; }
}
function markStep(key) {
  const s = stepStore(); if (s[key]) return;
  s[key] = Date.now();
  try { localStorage.setItem('fg_steps_' + (studentId || 'demo'), JSON.stringify(s)); } catch (e) {}
  renderNextSteps();
}
window.markStep = markStep;
let showAllSteps = false;
function renderNextSteps() {
  const list = document.getElementById('nextStepsList'); if (!list) return;
  const saved = stepStore();
  const done = STEPS.map(st => st.key === 'project' ? !!projectData.title : !!saved[st.key]);
  const n = done.filter(Boolean).length;
  document.getElementById('nextStepsCount').textContent = `${n} of ${STEPS.length} done`;
  document.getElementById('nextStepsBar').style.width = (n / STEPS.length * 100) + '%';
  const next = done.indexOf(false);
  if (next === -1 && !showAllSteps) {
    list.innerHTML = `<div class="steps-all">You're all set. Ask for Help is always in the menu if you get stuck. <button class="btn-xs" onclick="toggleSteps()">Show steps</button></div>`;
    return;
  }
  list.innerHTML = '<ol class="steps">' + STEPS.map((st, i) => `
    <li class="step${done[i] ? ' is-done' : ''}${i === next ? ' is-next' : ''}">
      <span class="step-mark" aria-hidden="true">${done[i] ? '✓' : i + 1}</span>
      <div class="step-text"><div class="step-t">${st.title}${done[i] ? '<span class="sr-only"> (done)</span>' : ''}</div><div class="step-d">${st.desc}</div></div>
      ${done[i] ? '' : `<button class="${i === next ? 'btn-primary' : 'btn-xs'}" onclick="showSection('${st.go}')">${i === next ? 'Start' : 'Open'}</button>`}
    </li>`).join('') + '</ol>'
    + `<p class="steps-help">Stuck on anything? <a href="#help" onclick="showSection('help');return false;">Ask for Help</a> reaches the FairGame team.</p>`;
}
function toggleSteps() { showAllSteps = !showAllSteps; renderNextSteps(); }
window.toggleSteps = toggleSteps;

/* ── Init ── */
requireAuth('student', async (user) => {
  studentId = user.id;
  const name = user.user_metadata?.name || user.email?.split('@')[0] || 'there';
  document.getElementById('welcomeName').textContent = name;
  await loadProject();
  renderNextSteps();
  window.FGPractice?.mount({ user, section: document.getElementById('sec-practice') });
  window.FGBoard?.mount({ user, section: document.getElementById('sec-board'), title: projectData?.title && projectData.title !== 'Demo Project' ? projectData.title : '' });
  // Sources: the reading goal follows the plan (3 up to grade 6, 10 for ISEF, 5 otherwise).
  window.FGSources?.mount({
    user, section: document.getElementById('sec-sources'),
    goal: () => {
      let plan = {}; try { plan = JSON.parse(localStorage.getItem('fg_plan_student_' + (user?.id || 'demo')) || '{}'); } catch (_) {}
      const g = parseInt(plan.grade || projectData?.grade, 10);
      return g && g <= 6 ? 3 : plan.goal === 'isef' ? 10 : 5;
    },
  });
  window.FGDataLog?.mount({ user, section: document.getElementById('sec-datalog') });
  // Approvals: the questions start from the plan's answers.
  const planAnswers = () => { try { return JSON.parse(localStorage.getItem('fg_plan_student_' + (user?.id || 'demo')) || '{}'); } catch (_) { return {}; } };
  window.FGApprovals?.mount({ user, section: document.getElementById('sec-approvals'), plan: planAnswers,
    name: () => projectData?.title && projectData.title !== 'Demo Project' ? projectData.title : '' });
  window.FGMyPlan?.mount({
    role: 'student', user,
    autoTicks: () => {
      const p = window.FGPractice?.stats() || {}, t = {};
      if (p.runs) t['practice:0'] = 'Timed in the Practice Room';
      if (p.notes >= 10) t['practice:1'] = 'Notes on ' + p.notes + ' questions in the Practice Room';
      const src = window.FGSources?.stats();
      if (src && src.noted >= src.goal) t['research:0'] = src.noted + ' sources with notes in Sources';
      if (src && src.cited >= 1) t['research:2'] = 'Your reference list is started in Sources';
      if (window.FGDataLog?.stats().graphed) t['analysis:0'] = 'Averaged and graphed in the Data Log';
      // Every approval step except the last ("keep a copy") is done once the before-you-start papers are signed.
      const ap = window.FGApprovals?.stats();
      if (ap && ap.ready && window.FGPlan) {
        const ph = (FGPlan.build('student', planAnswers(), FGPlan.fmt(new Date())).phases || []).find(p => p.key === 'approvals');
        if (ph) ph.tasks.slice(0, -1).forEach((_, i) => { t['approvals:' + i] = 'Signed, in Approvals'; });
      }
      const b = window.FGBoard?.stats();
      if (b && b.filled >= 6) t['display:0'] = 'Laid out in the Board Planner';
      if (b && b.filled === b.of && !b.over) t['display:1'] = 'Every part fits the word limit in the Board Planner';
      return t;
    },
    prefill: { grade: String(parseInt(projectData.grade, 10) || ''), stage: projectData.stage || '' , field: projectData.field || '' },
    homeAnchor: document.querySelector('#sec-home .kpi-row'),
    section: document.getElementById('sec-plan'),
  });
  onSectionLoad('resources', () => markStep('resources'));
  // Ready for the fair: reads the tools above, so it goes on after them and redraws on each visit to the dashboard.
  window.FGReady?.mount({ anchor: document.getElementById('mpHomeCard') || document.querySelector('#sec-home .kpi-row'), plan: planAnswers });
  onSectionLoad('home', () => window.FGReady?.refresh());
  loadMilestones();
  loadNotes();
  loadMessages();
});

/* ── Project ── */
async function loadProject() {
  if (!sb) {
    projectData = { title: 'Demo Project', field: 'Environmental Science', stage: 'experiment', school: 'Demo High School', description: 'Testing water filtration.' };
    renderProjectDisplay(projectData);
    document.getElementById('kProjectStatus').textContent = 'In Progress';
    document.getElementById('kField').textContent = 'Env. Science';
    return;
  }
  const { data } = await sb.from('student_projects').select('*').eq('student_id', studentId).maybeSingle();
  if (data) {
    projectData = data;
    renderProjectDisplay(data);
    document.getElementById('kProjectStatus').textContent = stageLabel(data.stage);
    document.getElementById('kField').textContent = shortField(data.field) || '–';
    // Pre-fill modal fields
    document.getElementById('projTitle').value  = data.title  || '';
    document.getElementById('projField').value  = data.field  || '';
    document.getElementById('projGrade').value  = data.grade  || '';
    document.getElementById('projStage').value  = data.stage  || 'planning';
    document.getElementById('projSchool').value = data.school || '';
    document.getElementById('projDesc').value   = data.description || '';
  } else {
    document.getElementById('kProjectStatus').textContent = 'Not set';
    document.getElementById('kField').textContent = '–';
  }
}

function renderProjectDisplay(d) {
  if (!d || !d.title) return;
  document.getElementById('projectDisplay').innerHTML = `
    <div style="display:grid;gap:14px;">
      <div>
        <div class="text-xs text-muted" style="margin-bottom:2px;">Project Title</div>
        <div class="text-serif fw-600" style="font-size:1.05rem;color:var(--g900);">${fgEsc(d.title)}</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;">
        <div><div class="text-xs text-muted">Field</div><div class="text-sm fw-500">${fgEsc(d.field || '–')}</div></div>
        <div><div class="text-xs text-muted">Grade</div><div class="text-sm fw-500">${fgEsc(d.grade || '–')}</div></div>
        <div><div class="text-xs text-muted">Stage</div><div class="text-sm fw-500">${stageLabel(d.stage)}</div></div>
        <div><div class="text-xs text-muted">School</div><div class="text-sm fw-500">${fgEsc(d.school || '–')}</div></div>
      </div>
      ${d.description ? `<div><div class="text-xs text-muted" style="margin-bottom:4px;">Description / Hypothesis</div><p class="text-sm" style="line-height:1.6;color:var(--gray-700,#3d453d);">${fgEsc(d.description)}</p></div>` : ''}
    </div>
  `;
}

function stageLabel(s) {
  const map = { planning:'Planning', research:'Researching', experiment:'Experimenting', analysis:'Analyzing', display:'Building Board', registered:'Registered' };
  return map[s] || s || '–';
}
function shortField(f) {
  if (!f) return '';
  const m = { 'Biology / Life Sciences':'Biology', 'Physics / Engineering':'Physics/Eng', 'Environmental Science':'Env. Science', 'Computer Science / Math':'CS / Math', 'Medicine / Health':'Medicine' };
  return m[f] || f;
}

async function saveProject() {
  const title  = document.getElementById('projTitle').value.trim();
  const field  = document.getElementById('projField').value;
  const grade  = document.getElementById('projGrade').value.trim();
  const stage  = document.getElementById('projStage').value;
  const school = document.getElementById('projSchool').value.trim();
  const desc   = document.getElementById('projDesc').value.trim();
  if (!title) { showMsg('projectMsg', 'Project title is required.', 'err'); return; }
  showMsg('projectMsg', 'Saving…', 'info');
  const row = { student_id: studentId, title, field, grade, stage, school, description: desc, updated_at: new Date().toISOString() };
  if (sb) {
    const { error } = await sb.from('student_projects').upsert([row], { onConflict: 'student_id' });
    if (error) { showMsg('projectMsg', error.message, 'err'); return; }
  }
  showMsg('projectMsg', 'Saved!', 'ok');
  projectData = row;
  renderNextSteps();
  renderProjectDisplay(row);
  document.getElementById('kProjectStatus').textContent = stageLabel(stage);
  document.getElementById('kField').textContent = shortField(field) || '–';
  setTimeout(() => closeModal('editProjectModal'), 1200);
  portalLog('project_updated', { title });
}
window.saveProject = saveProject;

/* ── Milestones (localStorage) ──
   Kept per student, so two students sharing a school computer each see
   their own ticks. An older shared copy is read once as a starting point. */
const msKey = () => 'fg_milestones_' + (studentId || 'demo');
function loadMilestones() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(msKey()) || localStorage.getItem('fg_milestones') || '{}'); } catch (_) { saved = {}; }
  for (let i = 1; i <= 7; i++) {
    const el = document.getElementById('ms' + i);
    if (el) el.checked = !!saved['ms' + i];
  }
  renderMilestoneCount();
}
function renderMilestoneCount() {
  const boxes = [...document.querySelectorAll('#milestoneList input[type=checkbox]')];
  const n = boxes.filter(b => b.checked).length;
  boxes.forEach(b => b.closest('.milestone-item')?.classList.toggle('is-done', b.checked));
  const c = document.getElementById('milestoneCount'), bar = document.getElementById('milestoneBar');
  if (c) c.textContent = n === boxes.length ? 'All done' : `${n} of ${boxes.length} done`;
  if (bar) bar.style.width = (boxes.length ? n / boxes.length * 100 : 0) + '%';
}
function saveMilestones() {
  const out = {};
  for (let i = 1; i <= 7; i++) {
    const el = document.getElementById('ms' + i);
    if (el) out['ms' + i] = el.checked;
  }
  try { localStorage.setItem(msKey(), JSON.stringify(out)); } catch (_) {}
  renderMilestoneCount();
}
window.saveMilestones = saveMilestones;

/* ── Notes (localStorage) ── */
function loadNotes() {
  document.getElementById('projectNotes').value = localStorage.getItem('fg_student_notes') || '';
}
function saveNotes() {
  localStorage.setItem('fg_student_notes', document.getElementById('projectNotes').value);
  showMsg('notesMsg', 'Notes saved.', 'ok');
}
window.saveNotes = saveNotes;

/* ── Messages count ── */
async function loadMessages() {
  if (!sb) { document.getElementById('kMessages').textContent = '0'; return; }
  const { count } = await sb.from('messages').select('*', { count: 'exact', head: true }).eq('to_user_id', studentId).eq('read', false);
  document.getElementById('kMessages').textContent = count ?? '0';
}

/* ── Help / Contact ── */
async function sendHelpMessage() {
  const topic   = document.getElementById('helpTopic').value;
  const message = document.getElementById('helpMessage').value.trim();
  if (!topic || !message) { showMsg('helpMsg', 'Please select a topic and write your message.', 'err'); return; }
  showMsg('helpMsg', 'Sending…', 'info');
  if (sb) {
    // Query builders have no .catch(); the email below goes either way.
    try {
      await sb.from('messages').insert([{
        from_user_id: studentId, from_role: 'student', to_role: 'admin',
        subject: topic, body: message
      }]);
    } catch { /* offline */ }
  }
  const sub  = encodeURIComponent(`FairGame Student Question - ${topic}`);
  const body = encodeURIComponent(`Topic: ${topic}\n\n${message}`);
  window.open(`mailto:fairgameinitiative@outlook.com?subject=${sub}&body=${body}`);
  document.getElementById('helpTopic').value = '';
  document.getElementById('helpMessage').value = '';
  showMsg('helpMsg', "Message sent! We'll reply within 48 hours.", 'ok');
  portalLog('help_message_sent', { topic });
}
window.sendHelpMessage = sendHelpMessage;

async function scheduleCall() {
  const date  = document.getElementById('callDate').value;
  const time  = document.getElementById('callTime').value;
  const notes = document.getElementById('callNotes').value.trim();
  if (!date) { showMsg('callMsg', 'Please select a date.', 'err'); return; }
  showMsg('callMsg', 'Sending…', 'info');
  if (sb) {
    try {
      await sb.from('messages').insert([{
        from_user_id: studentId, from_role: 'student', to_role: 'admin',
        subject: `Call Request - ${date} ${time}`,
        body: notes || '(No additional notes)'
      }]);
    } catch { /* offline */ }
  }
  const sub  = encodeURIComponent(`FairGame Call Request - ${date}`);
  const bod  = encodeURIComponent(`Hi FairGame Team,\n\nI'd like to schedule a 30-minute call on ${date} (${time}).\n\n${notes}`);
  window.open(`mailto:fairgameinitiative@outlook.com?subject=${sub}&body=${bod}`);
  showMsg('callMsg', "Request sent! We'll confirm within 48 hours.", 'ok');
}
window.scheduleCall = scheduleCall;

/* ── Mentor request ── */
async function requestMentor() {
  showMsg('mentorMsg', 'Sending…', 'info');
  const name  = currentUser?.user_metadata?.name || currentUser?.email || 'A student';
  const field = projectData.field || '';
  const title = projectData.title || '';

  // This used to send a message and open a mailto, which meant a student
  // could press it and never appear in the matching queue - the queue
  // reads portal_requests, and nothing here ever wrote one. It does now.
  if (sb) {
    const { error } = await sb.rpc('fg_create_student_request', {
      p_topics: field ? [field] : null,
      p_format: projectData.format || null,
      p_title:  title || null,
      p_desc:   projectData.description || null,
      p_grade:  projectData.grade || null,
      p_school: projectData.school || null,
    });
    if (error) { showMsg('mentorMsg', error.message, 'err'); return; }
  }

  showMsg('mentorMsg',
    "You're in the queue. We match on your project's field, so fill in My Project if you haven't - it makes a better match.",
    'ok');
  markStep('mentor');
  portalLog('mentor_requested', { field, title });
}
window.requestMentor = requestMentor;

/* ── Community posts ── */
async function loadCommunityPosts() {
  // The standalone "no posts" node is redundant now that fgLoad owns the
  // container and paints its own empty state.
  const legacyEmpty = document.getElementById('noPostsMsg');
  if (legacyEmpty) legacyEmpty.style.display = 'none';
  if (!sb) { fgEmpty('communityPostsList', 'Nothing posted yet. Use + Post to share a question or an update.'); return; }
  return fgLoad('communityPostsList',
    async () => fgRows(await sb.from('community_posts').select('*').eq('audience', 'student').order('created_at', { ascending: false }).limit(20)),
    renderCommunityPosts,
    { empty: 'Nothing posted yet. Use + Post to share a question or an update.' });
}

function renderCommunityPosts(posts) {
  const list = document.getElementById('communityPostsList');
  list.innerHTML = posts.map(p => {
    const initials = (p.author_name || 'U').split(' ').map(w => w[0]).join('').slice(0,2).toUpperCase();
    return `<div style="padding:14px;border:1.5px solid var(--gray-200,#e2e6e2);border-radius:3px;">
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
        <div style="width:32px;height:32px;border-radius:50%;background:var(--g500);display:flex;align-items:center;justify-content:center;font-size:.78rem;color:white;font-weight:600;flex-shrink:0;">${initials}</div>
        <div>
          <div class="text-sm fw-500" style="color:var(--g900);">${p.author_name || 'Student'}</div>
          <div class="text-xs text-muted">${new Date(p.created_at).toLocaleDateString()}</div>
        </div>
      </div>
      <p class="text-sm" style="line-height:1.6;color:var(--gray-700,#3d453d);">${p.body}</p>
    </div>`;
  }).join('');
}

async function postIntro() {
  const text = document.getElementById('introText').value.trim();
  if (!text) { showMsg('introMsg', 'Please write something first.', 'err'); return; }
  await _submitPost(text, 'introMsg');
  if (document.getElementById('introMsg').classList.contains('ok')) {
    markStep('intro');
    setTimeout(() => closeModal('introModal'), 1400);
    document.getElementById('introText').value = '';
  }
}
window.postIntro = postIntro;

async function submitPost() {
  const text = document.getElementById('postText').value.trim();
  if (!text) { showMsg('postMsg', 'Please write something first.', 'err'); return; }
  await _submitPost(text, 'postMsg');
  if (document.getElementById('postMsg').classList.contains('ok')) {
    setTimeout(() => closeModal('postModal'), 1400);
    document.getElementById('postText').value = '';
  }
}
window.submitPost = submitPost;

async function _submitPost(body, msgId) {
  showMsg(msgId, 'Posting…', 'info');
  const authorName = currentUser?.user_metadata?.name || currentUser?.email?.split('@')[0] || 'Student';
  if (sb) {
    const { error } = await sb.from('community_posts').insert([{
      author_id: studentId, author_role: 'student', author_name: authorName,
      body, audience: 'student', created_at: new Date().toISOString()
    }]);
    if (error) { showMsg(msgId, error.message, 'err'); return; }
  }
  showMsg(msgId, 'Posted!', 'ok');
  loadCommunityPosts();
}

/* ── Mentor channel ── */
async function loadMentorSection() {
  // A student may have been matched before they created an account, in
  // which case the match carries their email but not their user id.
  if (sb) { try { await sb.rpc('fg_link_own_mentorships'); } catch (e) {} }
  // The thread panel markup lives in mentor-thread.js so the student
  // and mentor portals cannot drift apart.
  const mount = document.getElementById('mentorThreadMount');
  if (mount && !mount.innerHTML.trim()) mount.innerHTML = mtThreadPanelHTML();
  mtCloseThread();
  await mtLoadMentorships('mentorMatchList', 'student');
}

/* ── Section loaders ── */
onSectionLoad('community', loadCommunityPosts);
onSectionLoad('mentor',    loadMentorSection);
