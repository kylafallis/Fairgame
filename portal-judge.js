let judgeRecord = null;
let profileLocation = null;
const EXP_LABELS = ['Biology / Life Sciences','Chemistry / Biochemistry','Physics / Engineering','Environmental Science','Computer Science / Math','Medicine / Health Sciences'];
const DEMO_REQS = [
  { id:'r1', school:'Bath High School',  fair_date:'2027-03-13', teacher_name:'Ms. Williams', teacher_email:'mwilliams@bath.edu', message:'35 projects across biology and environmental science.', status:'pending' },
  { id:'r2', school:'Lima Senior HS',    fair_date:'2027-03-20', teacher_name:'Mr. Perez',    teacher_email:'jperez@lima.edu',    message:'District-level fair, all STEM fields.', status:'pending' },
];

// Request-card state, declared before requireAuth (see note below).
let _lastReqs = [];
const _esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STATUS_WORD = { pending: 'Waiting for you', accepted: 'Accepted', declined: 'Declined' };

// Declared before requireAuth: in preview mode it calls back synchronously,
// before anything further down the file has been initialised.
const EMPTY_JOKES = [
  "No requests yet - even Schrödinger's cat hasn't observed one. Check back soon.",
  "Zero requests. Much like dark matter, they exist - just not here yet.",
  "Nothing yet. Your inbox is currently in its ground state. Excitation imminent.",
  "No requests yet. The control group has no data. Science is patient.",
];

// Next accepted fair date, read by My Plan (declared before requireAuth for preview mode).
let judgeNextFair = null;

// Preview-mode fairs for the Confirmed Fairs page and the hours record.
const DEMO_CONFIRMED = [
  { id:'c1', school:'Demo Middle School',  fair_date:'2026-03-14', teacher_name:'Ms. Rivera', status:'accepted' },
  { id:'c2', school:'Demo High School',    fair_date:'2026-04-18', teacher_name:'Mr. Okafor', status:'accepted' },
  { id:'c3', school:'Demo STEM Academy',   fair_date:'2027-03-06', teacher_name:'Dr. Haines', status:'accepted' },
];

requireAuth('judge', async (user) => {
  if (window.FGJudgeHours) FGJudgeHours.onTotal = t => {
    document.getElementById('kHours').textContent = (Math.round(t.judged * 10) / 10) + 'h';
  };
  const locEl = document.getElementById('pLocation');
  if (locEl && window.FG_GEO) profileLocation = FG_GEO.mountPicker(locEl, { prefix: 'p' });
  if (sb) {
    const { data } = await sb.from('judges').select('*').eq('email', user.email).maybeSingle().catch(()=>({ data: null }));
    judgeRecord = data;
    if (data) prefillProfile(data);
    else {
      // Judge signed in via magic link but record not found - show their email at minimum
      document.getElementById('navUserEmail').textContent = user.email;
    }
  }
  window.FGJudgeHours?.setJudge({ id: judgeRecord?.id || user.id, name: judgeRecord?.name, email: judgeRecord?.email || user.email });
  await loadRequests();
  loadConfirmed();
  window.FGCalibrate?.mount({ user, section: document.getElementById('sec-calibrate') });
  window.FGJudgeNotes?.mount({ user, section: document.getElementById('sec-notes') });
  // My Plan: the next accepted fair fills in the date question.
  window.FGMyPlan?.mount({
    role: 'judge', user,
    autoTicks: () => {
      const t = {};
      if ((judgeRecord?.expertise || []).length) t['j-prepare:2'] = 'On your profile';
      if (window.FGCalibrate?.stats().compared) t['j-calibrate:0'] = 'Scored in Practice Scoring';
      const jn = window.FGJudgeNotes?.stats();
      if (jn && jn.good) t['j-day:1'] = 'A strength noted for every project in Judging Notes';
      if (jn && jn.next) t['j-day:2'] = 'A next step noted for every project in Judging Notes';
      return t;
    },
    extraAnswers: () => judgeNextFair ? { fairDate: judgeNextFair } : {},
    homeAnchor: document.querySelector('#sec-home .kpi-row'),
    section: document.getElementById('sec-plan'),
  });
  onSectionLoad('confirmed', loadConfirmed);
});

function prefillProfile(j) {
  document.getElementById('profileCode').textContent = j.code || '–';
  document.getElementById('kCode').textContent       = j.code || '–';
  document.getElementById('pName').value    = j.name   || '';
  document.getElementById('pOrg').value     = j.org    || '';

  // Older rows hold "Columbus, Franklin County" in city; the picker
  // keeps the part before the comma and the state from state_code.
  profileLocation?.set(j);

  // Travel range
  const travel = j.travel_range || j.travel_miles;
  if (travel) {
    const sel = document.getElementById('pTravel');
    const known = ['10','20','30','40','60','100','statewide'];
    if (known.includes(String(travel))) {
      sel.value = String(travel);
    } else {
      sel.value = 'other';
      const oth = document.getElementById('pTravelOther');
      if (oth) { oth.style.display = 'block'; oth.value = travel; }
    }
  }

  if (j.available_level) document.getElementById('pLevel').value = j.available_level;
  document.getElementById('pLinkedIn').value  = j.linkedin   || '';
  document.getElementById('pWorkEmail').value = j.work_email || '';
  document.getElementById('pVirtual').checked = !!j.virtual_ok;
  ['pg1','pg2','pg3'].forEach(id => { const el = document.getElementById(id); el.checked = (j.preferred_grade_bands || []).includes(el.value); });
  document.querySelectorAll('#pMonths input').forEach(i => { i.checked = (j.available_months || []).includes(i.value); });
  showRefLink(j.code);
  (j.expertise || []).forEach(exp => {
    EXP_LABELS.forEach((lbl, i) => { if (exp.includes(lbl.split('/')[0].trim())) document.getElementById('pe'+(i+1)).checked = true; });
  });

  // Checkbox: checked = visible (active), unchecked = hidden (inactive)
  document.getElementById('pActive').checked = (j.status === 'active');
}

/* The judge's referral link, and how many people have used it. The count
   comes from an RPC because a judge cannot read other judges' rows. */
async function showRefLink(code) {
  const input = document.getElementById('refLink');
  if (!input) return;
  input.value = code ? 'https://fairgameinitiative.org/volunteer.html?ref=' + encodeURIComponent(code) + '#judge' : 'Save your profile to get a link';
  if (!code || !sb) return;
  const { data, error } = await sb.rpc('fg_my_referral_count');
  const el = document.getElementById('refCount');
  if (!error && el) el.textContent = data ? data + ' judge' + (data === 1 ? '' : 's') + ' joined with your link' : '';
}

async function copyRefLink(btn) {
  const input = document.getElementById('refLink');
  try { await navigator.clipboard.writeText(input.value); }
  catch (_) { input.select(); document.execCommand('copy'); }
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
}
window.copyRefLink = copyRefLink;

/* Same rule as the volunteer form (script.js): a pasted address with or
   without the scheme, country subdomains allowed. Null if not LinkedIn. */
function normalizeLinkedIn(raw) {
  const host = (raw || '').trim().replace(/\/+$/, '').replace(/^https?:\/\//i, '');
  if (!/^([a-z0-9-]+\.)?linkedin\.com\/\S+$/i.test(host)) return null;
  return 'https://' + (/^[a-z0-9-]+\.linkedin\.com/i.test(host) ? host : 'www.' + host);
}

const LEVEL_TO_PREFERRED = {
  'School fair':   ['school'],
  'District fair': ['district', 'regional'],
  'State fair':    ['state'],
  'Any level':     ['school', 'district', 'regional', 'state'],
};

function handlePTravelOther(sel) {
  const oth = document.getElementById('pTravelOther');
  if (oth) oth.style.display = sel.value === 'other' ? 'block' : 'none';
}
window.handlePTravelOther = handlePTravelOther;

function updateActiveLabel() {}
window.updateActiveLabel = updateActiveLabel;

async function saveVisibility() {
  const box = document.getElementById('pActive');
  const visible = box.checked;
  if (!sb || !judgeRecord?.id) {
    showMsg('visMsg', visible ? 'You are on the judge map.' : 'You are off the judge map.');
    return;
  }
  const status = visible ? 'active' : 'inactive';
  box.disabled = true;
  let error;
  try { ({ error } = await sb.from('judges').update({ status }).eq('id', judgeRecord.id)); }
  catch (e) { error = e; }
  box.disabled = false;
  if (error) {
    box.checked = !visible;   // put the box back so it matches what is saved
    showMsg('visMsg', 'That did not save. Check your connection and try again.', 'err');
    return;
  }
  judgeRecord.status = status;
  showMsg('visMsg', visible ? 'You are on the judge map. Teachers can now find you.' : 'You are off the judge map. Requests you already have stay open.');
}
window.saveVisibility = saveVisibility;

async function saveProfile() {
  const expertise  = EXP_LABELS.filter((_,i) => document.getElementById('pe'+(i+1)).checked);
  const loc = profileLocation ? await profileLocation.read() : { ok: false, error: 'The location list did not load - refresh the page.' };
  if (!loc.ok) { showMsg('profileMsg', loc.error, 'err'); return; }
  const city = loc.value.city || '';
  const travelSel  = document.getElementById('pTravel').value;
  const travelNum  = document.getElementById('pTravelOther')?.value;
  const travel_range = travelSel === 'other' ? (travelNum || 'other') : travelSel;
  const travel_miles = travelSel === 'statewide' ? 9999
    : travelSel === 'other' ? (parseInt(travelNum) || 50)
    : (parseInt(travelSel) || 10);
  const code = judgeRecord?.code || generateJudgeCode(expertise, city);
  const linkedRaw = document.getElementById('pLinkedIn').value.trim();
  const linkedin  = linkedRaw ? normalizeLinkedIn(linkedRaw) : null;
  if (linkedRaw && !linkedin) { showMsg('profileMsg', 'That does not look like a LinkedIn profile address.', 'err'); return; }
  const workEmail = document.getElementById('pWorkEmail').value.trim();
  const grades    = ['pg1','pg2','pg3'].filter(id => document.getElementById(id).checked).map(id => document.getElementById(id).value);
  const level     = document.getElementById('pLevel').value;

  const updates = {
    name:            document.getElementById('pName').value.trim(),
    org:             document.getElementById('pOrg').value.trim(),
    city:            loc.value.city,
    state_code:      loc.value.state_code,
    postal_code:     loc.value.postal_code,
    latitude:        loc.value.latitude,
    longitude:       loc.value.longitude,
    geocode_source:  loc.value.geocode_source,
    geocoded_at:     loc.value.latitude != null ? new Date().toISOString() : null,
    country:         loc.value.country,
    region:          loc.value.region,
    travel_range,
    travel_miles,
    available_level: level,
    preferred_levels:      LEVEL_TO_PREFERRED[level] || [],
    preferred_grade_bands: grades,
    available_months:      [...document.querySelectorAll('#pMonths input:checked')].map(i => i.value),
    virtual_ok:            document.getElementById('pVirtual').checked,
    linkedin,
    work_email:            workEmail || null,
    expertise,
    status:          document.getElementById('pActive').checked ? 'active' : 'inactive',
    code
  };

  if (sb && judgeRecord?.id) {
    // Columns from migrations 14 and 15 may not exist yet; save the rest.
    let { error } = await sb.from('judges').update(updates).eq('id', judgeRecord.id);
    for (let i = 0; error && i < 20; i++) {
      const m = (error.message || '').match(/'(\w+)' column|column "?(?:\w+\.)?(\w+)"? (?:of relation \S+ )?does not exist/);
      const col = m && (m[1] || m[2]);
      if (!col || !(col in updates)) break;
      delete updates[col];
      ({ error } = await sb.from('judges').update(updates).eq('id', judgeRecord.id));
    }
    if (error) { showMsg('profileMsg', error.message, 'err'); return; }
    Object.assign(judgeRecord, updates);
  }
  document.getElementById('profileCode').textContent = code;
  document.getElementById('kCode').textContent       = code;
  showRefLink(code);
  showMsg('profileMsg', 'Profile saved!', 'ok');
  window.FGMyPlan?.refresh();
}
window.saveProfile = saveProfile;

async function setPassword() {
  const pw      = document.getElementById('newPw').value;
  const confirm = document.getElementById('newPwConfirm').value;
  if (!pw || pw.length < 8) { showMsg('pwMsg','Password must be at least 8 characters.','err'); return; }
  if (pw !== confirm)       { showMsg('pwMsg','Passwords do not match.','err'); return; }
  if (!sb)                  { showMsg('pwMsg','Not connected.','err'); return; }
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) { showMsg('pwMsg', error.message, 'err'); return; }
  showMsg('pwMsg','Password set! You can now sign in with email and password.','ok');
  document.getElementById('newPw').value = '';
  document.getElementById('newPwConfirm').value = '';
}
window.setPassword = setPassword;


async function loadRequests() {
  let reqs = [];
  if (sb && judgeRecord?.id) {
    try { reqs = fgRows(await sb.from('judge_requests').select('*').eq('judge_id', judgeRecord.id).order('created_at',{ascending:false})); }
    catch (e) {
      console.warn('[Judge] request read failed:', e.message);
      fgError('homeRequests', loadRequests);
      fgError('requestsList', loadRequests);
      return;
    }
  } else if (!sb) {
    // dev/demo mode only
    reqs = DEMO_REQS;
  }
  const pending = reqs.filter(r => r.status === 'pending').length;
  document.getElementById('kPending').textContent = pending;
  const badge = document.getElementById('reqBadge');
  if (pending > 0) { badge.textContent = pending; badge.style.display = 'inline-block'; } else { badge.style.display = 'none'; }

  const emptyJoke = EMPTY_JOKES[Math.floor(Math.random() * EMPTY_JOKES.length)];

  const renderReqs = (container, max) => {
    if (!container) return;
    const show = max ? reqs.slice(0, max) : reqs;
    if (!show.length) { container.innerHTML = `<div class="empty-state"><p>${emptyJoke}</p></div>`; return; }
    container.innerHTML = show.map(reqCard).join('');
  };
  _lastReqs = reqs;

  renderReqs(document.getElementById('homeRequests'), 3);
  renderReqs(document.getElementById('requestsList'), 0);
}

// ── Request cards ─────────────────────────────────────────────

// "2026-03-14" -> "Sat, Mar 14, 2026" plus how far away it is
function fairWhen(d) {
  if (!d) return 'Date not set yet';
  const t = new Date(String(d).slice(0, 10) + 'T00:00:00');
  if (isNaN(t)) return _esc(d);
  const nice = t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((t - today) / 86400000);
  const rel = days > 1 ? `in ${days} days` : days === 1 ? 'tomorrow' : days === 0 ? 'today' : 'already happened';
  return `${nice} <span class="req-rel">· ${rel}</span>`;
}

function reqCard(r) {
  const id = _esc(r.id);
  const who = r.teacher_email
    ? `<a href="mailto:${_esc(r.teacher_email)}">${_esc(r.teacher_name || r.teacher_email)}</a>`
    : _esc(r.teacher_name || 'the teacher');
  let actions = '';
  if (r._confirmDecline) {
    actions = `<div class="req-confirm" role="group" aria-label="Confirm decline">
        <span>Decline ${_esc(r.school)}'s request?</span>
        <button class="btn-outline req-danger" onclick="respond('${id}','declined')">Yes, decline</button>
        <button class="btn-xs" onclick="cancelDecline('${id}')">Keep it</button></div>`;
  } else if (r._justDone) {
    const accepted = r.status === 'accepted';
    const teacher = _esc(r.teacher_name || 'the teacher');
    const said = r._emailed
      ? (accepted ? `Accepted. It is now in Confirmed Fairs, and we emailed ${teacher} your address so they can send the details.`
                  : `Declined. We let ${teacher} know.`)
      : (accepted ? `Accepted. It is now in Confirmed Fairs. We could not email ${teacher}, so please let them know.`
                  : `Declined. We could not email ${teacher}, so please let them know.`);
    actions = `<div class="req-done" role="status">
        <span>${said}</span>
        ${accepted && r.teacher_email ? `<a class="btn-xs" href="mailto:${_esc(r.teacher_email)}?subject=${encodeURIComponent('Science Fair Judge Confirmation')}&body=${encodeURIComponent(`Hi,\n\nI'm happy to confirm - I'll be there to judge. Please send any materials I'll need.\n\nBest,\n${document.getElementById('pName')?.value || ''}`)}">Email ${_esc(r.teacher_name || 'the teacher')}</a>` : ''}
        <button class="btn-xs" onclick="respond('${id}','pending')">Undo</button></div>`;
  } else if (r.status === 'pending') {
    actions = `<div class="flex gap-8"><button class="btn-primary" onclick="respond('${id}','accepted')">Accept</button><button class="btn-outline" onclick="askDecline('${id}')">Decline</button></div>`;
  }
  return `
      <div class="card req-card req-${_esc(r.status)}">
        <div class="card-body">
          <div class="req-head">
            <span class="req-school">${_esc(r.school)}</span>
            <span class="chip chip-${_esc(r.status)}">${STATUS_WORD[r.status] || _esc(r.status)}</span>
          </div>
          <div class="req-when">${fairWhen(r.fair_date)}</div>
          <div class="req-from">From ${who}</div>
          ${r.message ? `<blockquote class="req-msg">${_esc(r.message)}</blockquote>` : ''}
          ${actions}
        </div>
      </div>`;
}

function redrawReqs() {
  const pending = _lastReqs.filter(r => r.status === 'pending').length;
  document.getElementById('kPending').textContent = pending;
  const badge = document.getElementById('reqBadge');
  if (pending > 0) { badge.textContent = pending; badge.style.display = 'inline-block'; } else { badge.style.display = 'none'; }
  const home = document.getElementById('homeRequests'), all = document.getElementById('requestsList');
  if (home && _lastReqs.length) home.innerHTML = _lastReqs.slice(0, 3).map(reqCard).join('');
  if (all && _lastReqs.length) all.innerHTML = _lastReqs.map(reqCard).join('');
}

function askDecline(reqId) {
  _lastReqs.forEach(r => { r._confirmDecline = r.id === reqId; });
  redrawReqs();
}
function cancelDecline(reqId) {
  const r = _lastReqs.find(x => x.id === reqId); if (r) r._confirmDecline = false;
  redrawReqs();
}
window.askDecline = askDecline;
window.cancelDecline = cancelDecline;

/* Accept and Decline go through supabase/functions/judge-request-reply,
   which saves the answer and emails the teacher (with the judge as
   Reply-To on an accept). If the function cannot be reached, the answer
   is saved here and the card asks the judge to tell the teacher. Undo
   puts the request back to pending directly; the teacher's email cannot
   be taken back, so the judge is told if one went. */
async function respond(reqId, status) {
  const r = _lastReqs.find(x => x.id === reqId);
  let emailed = false;
  if (sb) {
    if (status === 'pending') {
      const { error } = await sb.from('judge_requests')
        .update({ status, responded_at: null })
        .eq('id', reqId);
      if (error) { fgToast('That did not save. Please try again.', 'err'); return; }
    } else {
      let saved = false;
      try {
        const { data, error } = await sb.functions.invoke('judge-request-reply', { body: { id: reqId, status } });
        if (error) throw error;
        if (data?.ok) { saved = true; emailed = !!data.emailed; }
        else if (data?.reason === 'already answered') { saved = true; if (data.status) status = data.status; }
      } catch (e) {
        console.warn('[Judge] reply function failed, saving directly:', e?.message || e);
        const { error } = await sb.from('judge_requests')
          .update({ status, responded_at: new Date().toISOString() })
          .eq('id', reqId);
        saved = !error;
      }
      if (!saved) { fgToast('That did not save. Please try again.', 'err'); return; }
    }
  }
  if (r) {
    if (status === 'pending' && r._emailed) {
      fgToast(`We already emailed ${_esc(r.teacher_name || 'the teacher')} your answer. If it has changed, please let them know.`, 'info', 9000);
    }
    r.status = status; r._confirmDecline = false; r._justDone = status !== 'pending';
    r._emailed = status === 'pending' ? false : emailed;
  }
  redrawReqs();
  if (status === 'accepted' || status === 'pending') loadConfirmed();
}
window.respond = respond;

async function loadConfirmed() {
  // Totals reset up front so an empty or failed read never leaves the
  // previous count sitting next to an empty table.
  setConfirmedTotals(0);
  return fgLoad('confirmedTbody',
    async () => {
      if (!sb) return DEMO_CONFIRMED;
      if (!judgeRecord?.id) return [];
      return fgRows(await sb.from('judge_requests').select('*')
        .eq('judge_id', judgeRecord.id).eq('status','accepted').order('fair_date'));
    },
    renderConfirmed,
    { empty: 'No confirmed fairs yet. Fairs you accept in Match Requests will show here.' });
}

// Hours come from judge-hours.js: only fairs that have happened count, at
// the length the judge set for each day (4 hours unless they changed it).
function setConfirmedTotals(n, reqs) {
  document.getElementById('kConfirmed').textContent = n;
  if (window.FGJudgeHours) FGJudgeHours.render(reqs || []);
  else document.getElementById('kHours').textContent = '0h';
}

function isPast(d) {
  if (!d) return false;
  const t = new Date(String(d).slice(0, 10) + 'T00:00:00');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return !isNaN(t) && t < today;
}

function renderConfirmed(reqs) {
  const next = (reqs || []).map(r => String(r.fair_date || '').slice(0, 10)).filter(d => d && !isPast(d)).sort()[0] || null;
  if (next !== judgeNextFair) { judgeNextFair = next; window.FGMyPlan?.refresh(); }
  setConfirmedTotals(reqs.length, reqs);
  document.getElementById('confirmedTbody').innerHTML = reqs.map(r => `<tr>
    <td class="col-name">${_esc(r.school)}</td>
    <td class="col-sm">${fairWhen(r.fair_date)}</td>
    <td class="col-sm">${_esc(r.teacher_name)}</td>
    <td>${fgChip(isPast(r.fair_date) ? 'closed' : 'confirmed', isPast(r.fair_date) ? 'Judged' : 'Upcoming')}</td>
    <td class="col-sm">${window.FGJudgeHours ? FGJudgeHours.cell(r) : ''}</td>
    <td><a href="/files/judges/2026-Judging-Score-Cards-Vertical-layout.pdf" target="_blank" class="btn-xs">Score Cards</a></td>
  </tr>`).join('');
}
