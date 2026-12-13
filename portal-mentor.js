/* ================================================================
   FairGame - portal-mentor.js

   The mentor side of the supervised channel. Deliberately narrow: a
   mentor can see the students they were matched with, message them on
   the record, log their hours, and sign the conduct policy. There is
   no student directory and no search - a mentor can only ever reach
   the one student an admin matched them to.
   ================================================================ */

'use strict';

let mentorPairs = [];
let policySignedAt = null;

const POLICY_VERSION = '2026-01';

// Preview mode (no database): two made-up matches so every section has
// something to show.
const DEMO_PAIRS = [
  { id: 'd1', student_name: 'Jordan Park', topic: 'Does mulch keep garden soil cooler?', status: 'active', total_hours: 4.5, session_count: 3,
    milestones: { topic: true, proposal: true, design: true, data: false } },
  { id: 'd2', student_name: 'Ava Mitchell', topic: 'Which paper towel absorbs the most water?', status: 'active', total_hours: 1, session_count: 1,
    milestones: { topic: true } },
];
const DEMO_SESSIONS = [
  { pair_id: 'd1', date: '2026-12-04', hours: 1.5, notes: 'Set up the three soil beds and the thermometers. Next step: take readings at 8 AM and 4 PM for a week.' },
  { pair_id: 'd2', date: '2026-12-02', hours: 1, notes: 'Picked the paper towel question. Next step: write the research plan and show it to Ms. Ortiz.' },
  { pair_id: 'd1', date: '2026-11-20', hours: 1.5, notes: 'Went through the design planner. Changed the control to bare soil.' },
];

requireAuth('mentor', async (user) => {
  document.getElementById('welcomeName').textContent =
    user.user_metadata?.name || user.email?.split('@')[0] || 'mentor';

  // The thread panel markup is shared with the student portal.
  const mount = document.getElementById('mentorThreadMount');
  if (mount) mount.innerHTML = mtThreadPanelHTML();

  await loadMentorHome();
  window.FGMyPlan?.mount({
    role: 'mentor', user,
    autoTicks: () => {
      const t = {};
      if (policySignedAt) t['m-start:1'] = 'Signed ' + new Date(policySignedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (mentorPairs.some(m => Number(m.session_count || 0) > 0)) t['m-start:2'] = 'In your Session Log';
      return t;
    },
    homeAnchor: document.querySelector('#sec-home .kpi-row'),
    section: document.getElementById('sec-plan'),
  });
  renderMentorResources();
  window.FGMentorPlanner?.mount({
    user,
    section: document.getElementById('sec-nextsession'),
    getPairs: () => mentorPairs,
    getLast: async (pairId) => {
      if (!sb) return DEMO_SESSIONS.find(r => r.pair_id === pairId) || null;
      const { data } = await sb.from('mentorship_sessions').select('date,notes')
        .eq('pair_id', pairId).order('date', { ascending: false }).limit(1);
      return data?.[0] || null;
    },
    toLog: async (pairId, notes) => {
      showSection('sessions');
      history.replaceState(null, '', '#sessions');
      await loadSessionSection();
      document.getElementById('sessPair').value = pairId;
      const box = document.getElementById('sessNotes');
      box.value = notes;
      document.getElementById('sessDate').focus();
    },
  });

  onSectionLoad('students', loadMentorStudents);
  onSectionLoad('sessions', loadSessionSection);
  onSectionLoad('policy',   loadPolicyState);
});

/* ── Home ──────────────────────────────────────────────────────── */
async function loadMentorHome() {
  if (!sb) {
    mentorPairs = DEMO_PAIRS;
    document.getElementById('kStudents').textContent = mentorPairs.length;
    document.getElementById('kHours').textContent    = mentorPairs.reduce((s, m) => s + Number(m.total_hours || 0), 0).toFixed(1);
    document.getElementById('kSessions').textContent = mentorPairs.reduce((s, m) => s + Number(m.session_count || 0), 0);
    document.getElementById('kPolicy').textContent = 'No';
    mtRenderMentorships('homeMatchList', mentorPairs, 'mentor');
    return;
  }

  try {
    mentorPairs = fgRows(await sb.from('mentorships').select('*')
      .eq('mentor_user_id', currentUser.id)
      .order('created_at', { ascending: false }));
  } catch (e) {
    console.warn('[Mentor] match read failed:', e.message);
    fgError('homeMatchList', loadMentorHome);
    return;
  }

  const active = mentorPairs.filter(m => m.status === 'active');
  document.getElementById('kStudents').textContent = active.length;
  document.getElementById('kHours').textContent    = mentorPairs.reduce((s, m) => s + Number(m.total_hours || 0), 0).toFixed(1);
  document.getElementById('kSessions').textContent = mentorPairs.reduce((s, m) => s + Number(m.session_count || 0), 0);

  // Attestation is per person, so it is read from mentor_attestations
  // and holds even for a mentor who has not been matched yet.
  try {
    const { data } = await sb.from('mentor_attestations')
      .select('signed_at').eq('user_id', currentUser.id).maybeSingle();
    policySignedAt = data?.signed_at || null;
  } catch (e) { policySignedAt = null; }

  document.getElementById('kPolicy').textContent = policySignedAt ? 'Yes' : 'No';
  document.getElementById('policyAlert').style.display = policySignedAt ? 'none' : 'flex';

  mtRenderMentorships('homeMatchList', mentorPairs, 'mentor');
  if (!mentorPairs.length) {
    fgEmpty('homeMatchList', 'You have not been matched with a student yet - check back later.');
  }
}

async function loadMentorStudents() {
  await mtLoadMentorships('mentorMatchList', 'mentor');
}

/* ── Session log ───────────────────────────────────────────────── */
async function loadSessionSection() {
  const sel = document.getElementById('sessPair');
  sel.innerHTML = '<option value="">– Choose –</option>' +
    mentorPairs.filter(m => m.status === 'active')
      .map(m => `<option value="${mtEsc(m.id)}">${mtEsc(m.student_name)}</option>`).join('');
  await loadSessionHistory();
}

async function loadSessionHistory() {
  if (!sb && mentorPairs.length) { renderSessionHistory(DEMO_SESSIONS); return; }
  if (!sb || !mentorPairs.length) {
    fgEmpty('sessionHistory', 'No sessions logged yet. After you meet with your student, add the session above.');
    return;
  }
  const ids = mentorPairs.map(m => m.id);
  return fgLoad('sessionHistory',
    async () => fgRows(await sb.from('mentorship_sessions').select('*')
      .in('pair_id', ids).order('date', { ascending: false }).limit(25)),
    renderSessionHistory,
    { empty: 'No sessions logged yet. After you meet with your student, add the session above.' });
}

function renderSessionHistory(rows) {
  const nameFor = id => mentorPairs.find(m => m.id === id)?.student_name || 'Student';
  document.getElementById('sessionHistory').innerHTML = rows.map(s => `
    <div class="flex items-center gap-12" style="padding:11px 16px;border-bottom:1px solid var(--gray-100,#eef1ee);">
      <div style="flex:1;">
        <div class="fw-500 text-sm" style="color:var(--g900);">${mtEsc(nameFor(s.pair_id))}</div>
        <div class="text-xs text-muted" style="line-height:1.5;margin-top:2px;">${mtEsc(s.notes || "–")}</div>
      </div>
      <div class="text-xs text-muted" style="white-space:nowrap;text-align:right;">
        ${new Date(s.date + 'T00:00').toLocaleDateString()}<br/>
        <strong style="color:var(--g700);">${s.hours}h</strong>
      </div>
    </div>`).join('');
}

async function logMentorSession() {
  const pairId = document.getElementById('sessPair').value;
  const date   = document.getElementById('sessDate').value;
  const hours  = parseFloat(document.getElementById('sessHours').value);
  const notes  = document.getElementById('sessNotes').value.trim();

  if (!pairId)         { showMsg('sessMsg', 'Choose a student.', 'err'); return; }
  if (!date || !hours) { showMsg('sessMsg', 'Date and hours are required.', 'err'); return; }
  if (!sb)             { showMsg('sessMsg', 'This is a preview, so sessions are not saved.', 'info'); return; }

  showMsg('sessMsg', 'Saving…', 'info');
  const { error } = await sb.from('mentorship_sessions').insert([{
    pair_id: pairId, date, hours, notes, logged_by: currentUser.id
  }]);
  if (error) { showMsg('sessMsg', error.message, 'err'); return; }

  // Totals are recalculated by a database trigger, so re-reading the
  // pairs is what picks them up - the browser never does the arithmetic.
  showMsg('sessMsg', 'Session saved.', 'ok');
  document.getElementById('sessDate').value  = '';
  document.getElementById('sessHours').value = '';
  document.getElementById('sessNotes').value = '';
  await loadMentorHome();
  await loadSessionHistory();
  window.FGMyPlan?.refresh();
  window.FGMentorPlanner?.refresh();
}
window.logMentorSession = logMentorSession;

/* ── Conduct policy ────────────────────────────────────────────── */
async function loadPolicyState() {
  const el = document.getElementById('policySigned');
  if (policySignedAt) {
    el.textContent = 'Signed ' + new Date(policySignedAt).toLocaleString() + '.';
    document.getElementById('policyAgree').checked  = true;
    document.getElementById('policyAgree').disabled = true;
  } else {
    el.textContent = 'You can sign now. It applies to every student you are matched with.';
  }
}

async function signPolicy() {
  if (!document.getElementById('policyAgree').checked) {
    showMsg('policyMsg', 'Tick the box to confirm you agree.', 'err');
    return;
  }
  showMsg('policyMsg', 'Recording…', 'info');

  // Recorded per person, not per match, so signing once covers every
  // student this mentor is matched with now or later. mentorships is
  // admin-only under RLS, so this goes through a security-definer
  // function rather than a direct update.
  const { error } = await sb.rpc('fg_attest_conduct_policy', { p_version: POLICY_VERSION });
  if (error) { showMsg('policyMsg', error.message, 'err'); return; }

  showMsg('policyMsg', 'Signed. Thank you.', 'ok');
  portalLog('mentor_policy_attested', {});
  await loadMentorHome();
  await loadPolicyState();
  window.FGMyPlan?.refresh();
}
window.signPolicy = signPolicy;

/* ── Resources ─────────────────────────────────────────────────
   Drawn from the shared catalog so new mentor files show up here
   without editing this page. */
function renderMentorResources() {
  const box = document.getElementById('mentorResList');
  if (!box || !window.FG_RESOURCES) return;
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mine = FG_RESOURCES.list.filter(r => r.roles.includes('mentor'));
  // Mentor guides first, then the student sheets.
  mine.sort((a, b) => (b.roles[0] === 'mentor') - (a.roles[0] === 'mentor'));
  box.innerHTML = mine.map(r =>
    '<a class="mp-res" href="' + esc(r.h) + '" target="_blank" rel="noopener"><span class="mp-res-kind">' + esc(r.h.split('.').pop().toUpperCase()) +
    '</span><span class="mp-res-t">' + esc(r.t) + '</span><span class="mp-res-d">' + esc(r.d) + '</span></a>').join('');
}
