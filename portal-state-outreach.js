/* ================================================================
   FairGame - portal-state-outreach.js
   Three things on the state portal for state directors and regional
   fair directors:

   1. Their own judge sign-up link (fg_my_judge_link, migration 22),
      on the Judges tab and the Email & Outreach tab, with how many
      judges have applied through it.
   2. Email & Outreach: two rows of tabs (who it's for, what it's about)
      draft a full email from outreach-templates.js. They edit it, then
      copy it, open it in their own email app, or send it from here via
      the send-outreach Edge Function to the people FairGame has for
      their area. Judges' addresses never reach this page.
   3. Preview accounts: the teacher, student, club leader and judge
      portals (and the onboarding quiz) in demo mode, in a frame.

   Uses SP, esc, stateName, fmtDate from portal-state.js.
   ================================================================ */

'use strict';

const OT = { audience: 'judges', topic: 'recruit', counts: null, link: null, edited: false, ready: false };
const OT_NOUN = { judges: ['judge', 'judges'], schools: ['school contact', 'school contacts'], clubs: ['club leader', 'club leaders'], directors: ['regional fair director', 'regional fair directors'], everyone: ['person', 'people'] };
const SITE = location.origin;
// Clean URLs on the live site; the .html files when testing locally.
const page = p => /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? p.replace(/^\/([\w-]+)/, '/$1.html') : p;
const longDate = d => {
  if (!d) return '';
  const t = new Date(String(d).length === 10 ? d + 'T12:00:00' : d);
  return isNaN(t) ? '' : t.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
};
const plural = (n, a) => `${n} ${OT_NOUN[a][n === 1 ? 0 : 1]}`;

/* ── 1. Judge sign-up link ─────────────────────────────────────── */
function judgeLinkUrl() { return OT.link ? SITE + OT.link.path : ''; }

async function loadJudgeLink() {
  const boxes = document.querySelectorAll('.jl-box');
  if (!OT.link) {
    boxes.forEach(b => { b.innerHTML = '<div class="spinner-wrap"><div class="spinner"></div></div>'; });
    try {
      if (!sb) OT.link = { code: 'dir-demo1234', path: '/volunteer?src=dir-demo1234#judge', signups: 3, active: 2 };
      else {
        const { data, error } = await sb.rpc('fg_my_judge_link', { p_state: SP.state, p_region: SP.region });
        if (error) throw new Error(/does not exist|schema cache/i.test(error.message) ? 'Run migration 22 to turn on judge sign-up links.' : error.message);
        OT.link = data;
      }
    } catch (e) {
      boxes.forEach(b => { b.innerHTML = `<p class="text-sm text-muted" style="margin:0;">${esc(e.message)}</p>`; });
      return;
    }
  }
  const area = SP.data?.region ? SP.data.region.name : stateName(SP.state);
  boxes.forEach((b, i) => {
    b.innerHTML = `
      <p class="text-sm text-muted" style="margin:0 0 10px;">Anyone who signs up as a judge through this link is added to ${esc(area)} and counted as yours. Paste it into emails, flyers, newsletters or social posts.</p>
      <div class="jl-row"><input id="jlInput${i}" readonly value="${esc(judgeLinkUrl())}" onclick="this.select()"/><button class="btn-primary" type="button" onclick="copyText(document.getElementById('jlInput${i}').value, this)">Copy</button></div>
      <div class="jl-stats"><span><strong>${OT.link.signups}</strong> signed up through it</span><span><strong>${OT.link.active}</strong> approved so far</span>
      <a href="#" onclick="openOutreach('judges','recruit');return false;" style="margin-left:auto;">Draft a judge recruiting email →</a></div>`;
  });
}
window.loadJudgeLink = loadJudgeLink;

async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); }
  catch (_) {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    document.execCommand('copy'); t.remove();
  }
  if (btn) { const old = btn.textContent; btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = old; }, 1800); }
}
window.copyText = copyText;

/* ── 2. Email & Outreach ───────────────────────────────────────── */
function senderTitle() {
  if (SP.role === 'regional_coordinator' || SP.region) return 'Regional Fair Director';
  return 'State Director';
}
function areaName() {
  const st = stateName(SP.state);
  const r = SP.data?.region?.name;
  if (!r) return st;
  return new RegExp(st, 'i').test(r) ? r : `${r} ${st}`;
}

async function loadOutreach() {
  await loadJudgeLink();
  if (!OT.ready) {
    OT.ready = true;
    document.getElementById('otSender').value = currentUser?.user_metadata?.name || currentUser?.user_metadata?.full_name || '';
    document.getElementById('otTitle').value = senderTitle();
    document.getElementById('otArea').value = areaName();
  }
  fillFairSelect();
  await loadCounts();
  drawTabs();
  draftOutreach(false);   // keeps an edited draft when coming back to the tab
  loadOutreachHistory();
}
window.loadOutreach = loadOutreach;

function openOutreach(audience, topic) {
  OT.audience = audience; OT.topic = topic; OT.edited = false;
  showSection('outreach');
}
window.openOutreach = openOutreach;

function fillFairSelect() {
  const sel = document.getElementById('otFair');
  const cur = sel.value;
  const today = new Date().toISOString().slice(0, 10);
  const fairs = [...(SP.data?.fairs || [])].sort((a, b) => {
    const da = a.event_start_date || a.judging_date || '9999', db = b.event_start_date || b.judging_date || '9999';
    const fa = da >= today ? 0 : 1, fb = db >= today ? 0 : 1;
    return fa - fb || da.localeCompare(db);
  });
  sel.innerHTML = '<option value="">No particular fair</option>' + fairs.map(f => {
    const d = f.event_start_date || f.judging_date;
    return `<option value="${esc(f.id)}">${esc(f.name)}${d ? ' · ' + esc(fmtDate(d)) : ''}</option>`;
  }).join('');
  if (cur && fairs.some(f => f.id === cur)) sel.value = cur;
  else { const next = fairs.find(f => (f.event_start_date || '') >= today); if (next) sel.value = next.id; }
}

async function loadCounts() {
  if (!sb) { OT.counts = { judges: 42, schools: 12, clubs: 4, directors: 3, everyone: 58, can_email_directors: SP.role !== 'regional_coordinator' }; return; }
  const { data, error } = await sb.rpc('fg_outreach_counts', { p_state: SP.state, p_region: SP.region });
  OT.counts = error ? null : data;
  OT.countsError = error ? (/does not exist|schema cache/i.test(error.message) ? 'Run migration 22 to send from here.' : error.message) : null;
}

function drawTabs() {
  const A = FG_OUTREACH.AUDIENCES.filter(([k]) => k !== 'directors' || (OT.counts ? OT.counts.can_email_directors : SP.role !== 'regional_coordinator' && !SP.region));
  if (!A.some(([k]) => k === OT.audience)) OT.audience = 'judges';
  const aEl = document.getElementById('otAudience');
  aEl.innerHTML = A.map(([k, l]) => `<button type="button" role="tab" data-k="${k}" class="${k === OT.audience ? 'on' : ''}" aria-selected="${k === OT.audience}">${esc(l)}${OT.counts && OT.counts[k] != null ? `<span class="n">${OT.counts[k]}</span>` : ''}</button>`).join('');
  const tEl = document.getElementById('otTopic');
  tEl.innerHTML = FG_OUTREACH.TOPICS.map(([k, l]) => `<button type="button" role="tab" data-k="${k}" class="${k === OT.topic ? 'on' : ''}" aria-selected="${k === OT.topic}">${esc(l)}</button>`).join('');
  const pick = (el, key) => el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    if (OT.edited && !confirm('Replace your edited email with a fresh draft?')) return;
    OT[key] = b.dataset.k; OT.edited = false;
    drawTabs(); draftOutreach(true);
  }));
  pick(aEl, 'audience'); pick(tEl, 'topic');
  document.getElementById('otHint').textContent = FG_OUTREACH.TOPIC_HINTS[OT.topic] || '';
  document.getElementById('otNoteHint').textContent = ['update', 'other'].includes(OT.topic) ? '(this is your message)' : '(optional, added to the email)';
}

function values() {
  const f = (SP.data?.fairs || []).find(x => x.id === document.getElementById('otFair').value);
  const place = f ? [f.venue_name, f.city].filter(Boolean).join(', ') : '';
  return {
    area: document.getElementById('otArea').value,
    state: stateName(SP.state),
    fair_name: f?.name || '',
    fair_date: f ? longDate(f.event_start_date || f.judging_date) : '',
    fair_place: place,
    reg_deadline: f ? longDate(f.registration_deadline) : '',
    fair_link: f?.slug ? SITE + page('/fair') + '?f=' + encodeURIComponent(f.slug) : (f?.website_url || ''),
    judge_link: (OT.audience === 'judges' && OT.topic === 'fair' && f?.judge_signup_url) || judgeLinkUrl(),
    join_link: SITE + page('/login'),
    sender_name: document.getElementById('otSender').value,
    sender_title: document.getElementById('otTitle').value,
    note: document.getElementById('otNote').value,
  };
}

function draftOutreach(force) {
  if (OT.edited && !force) { checkDraft(); return; }
  const { subject, body } = FG_OUTREACH.fill(OT.audience, OT.topic, values());
  document.getElementById('otSubject').value = subject;
  document.getElementById('otBody').value = body;
  OT.edited = false;
  document.getElementById('otEditedNote').style.display = 'none';
  checkDraft();
}
window.draftOutreach = draftOutreach;

function otEdited() {
  OT.edited = true;
  document.getElementById('otEditedNote').style.display = '';
  checkDraft();
}
window.otEdited = otEdited;

function missingParts() {
  const txt = document.getElementById('otSubject').value + '\n' + document.getElementById('otBody').value;
  return [...new Set((txt.match(/\[[^\]\n]{2,40}\]/g) || []))];
}

function checkDraft() {
  const miss = missingParts();
  const box = document.getElementById('otMissing');
  if (miss.length) {
    box.innerHTML = `<strong>Fill these in before sending:</strong> ${miss.map(esc).join(', ')}. ${miss.some(m => /fair|deadline/.test(m)) ? 'Pick a fair above, or type the details into the email.' : 'Type them into the email or the boxes above.'}`;
    box.style.display = '';
  } else box.style.display = 'none';
  const n = OT.counts ? OT.counts[OT.audience] : null;
  const sendBtn = document.getElementById('otSendBtn');
  const sub = document.getElementById('otSendSub');
  if (OT.countsError) {
    sub.textContent = OT.countsError; sendBtn.disabled = true; document.getElementById('otTestBtn').disabled = true;
  } else {
    sendBtn.textContent = n ? `Send to ${plural(n, OT.audience)}` : 'Send';
    sendBtn.disabled = !n || !!miss.length;
    document.getElementById('otTestBtn').disabled = !!miss.length;
    sub.textContent = n
      ? `Each person gets their own copy with their first name, and replies come to you. ${OT.audience === 'judges' || OT.audience === 'everyone' ? 'Judges\' addresses stay private, even from you.' : ''}`
      : `FairGame doesn't have any ${OT_NOUN[OT.audience][1]} for your area yet. You can still copy the email and send it yourself.`;
  }
}

function finalText(kind) {
  const s = FG_OUTREACH.undash(document.getElementById('otSubject').value).replace(/\{first_name\}/g, 'there');
  const b = FG_OUTREACH.undash(document.getElementById('otBody').value).replace(/\{first_name\}/g, 'there');
  return kind === 'subject' ? s : kind === 'body' ? b : `Subject: ${s}\n\n${b}`;
}

function copyOutreach(kind, btn) {
  const miss = missingParts();
  copyText(finalText(kind), btn);
  if (miss.length) showMsg('otMsg', `Copied. It still has ${miss.join(', ')} in it, so fill that in before you send.`, 'info');
}
window.copyOutreach = copyOutreach;

function mailtoOutreach() {
  const url = 'mailto:?subject=' + encodeURIComponent(finalText('subject')) + '&body=' + encodeURIComponent(finalText('body'));
  if (url.length > 1900) {
    copyText(finalText('body'));
    showMsg('otMsg', 'This email is too long to hand to your email app directly, so the body is on your clipboard. Your email app is opening with the subject; paste the body in.', 'info');
    location.href = 'mailto:?subject=' + encodeURIComponent(finalText('subject'));
    return;
  }
  location.href = url;
}
window.mailtoOutreach = mailtoOutreach;

async function sendOutreach(test) {
  const n = OT.counts ? OT.counts[OT.audience] : 0;
  if (missingParts().length) { checkDraft(); return; }
  const subject = document.getElementById('otSubject').value.trim();
  const body = document.getElementById('otBody').value.trim();
  if (!subject) { showMsg('otMsg', 'Add a subject line.', 'err'); return; }
  if (!test && !confirm(`Send "${FG_OUTREACH.undash(subject)}" to ${plural(n, OT.audience)}?\n\nEach person gets their own copy, and replies come to ${currentUser?.email || 'you'}. This can't be undone.`)) return;
  if (!sb) { showMsg('otMsg', test ? 'Preview mode - no test was sent.' : 'Preview mode - nothing was sent.', 'info'); return; }
  const btn = document.getElementById(test ? 'otTestBtn' : 'otSendBtn');
  const old = btn.textContent;
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    const { data, error } = await sb.functions.invoke('send-outreach', { body: {
      audience: OT.audience, topic: OT.topic, subject, body, state: SP.state, region_id: SP.region, test,
    } });
    if (error) {
      const res = error.context;
      let m = error.message;
      if (res && typeof res.status === 'number') {
        if (res.status === 404) m = 'Sending from the dashboard is not switched on yet. Copy the email and send it yourself for now.';
        else { try { m = (await res.json()).error || m; } catch (_) {} }
      } else if (/Failed to send a request|Failed to fetch/i.test(m)) m = 'Sending from the dashboard is not switched on yet. Copy the email and send it yourself for now.';
      throw new Error(m);
    }
    if (data?.error) throw new Error(data.error);
    showMsg('otMsg', test
      ? `Test sent to ${currentUser?.email}. Check your inbox (and spam folder).`
      : `Sent to ${data.sent} of ${plural(data.recipients, OT.audience)}${data.failed ? `; ${data.failed} could not be sent` : ''}.`, data.failed ? 'info' : 'ok');
    if (!test) loadOutreachHistory();
  } catch (e) {
    showMsg('otMsg', e.message || 'Could not send.', 'err');
  } finally {
    btn.textContent = old; checkDraft();
  }
}
window.sendOutreach = sendOutreach;

async function loadOutreachHistory() {
  const tb = document.getElementById('otHistory');
  if (!sb) { fgEmpty(tb, 'Nothing sent yet.'); return; }
  const { data, error } = await sb.rpc('fg_outreach_history', { p_state: SP.state, p_region: SP.region });
  if (error) { fgEmpty(tb, /does not exist|schema cache/i.test(error.message) ? 'Run migration 22 to keep a record of sent emails.' : error.message); return; }
  const rows = data || [];
  if (!rows.length) { fgEmpty(tb, 'Nothing sent yet.'); return; }
  const label = Object.fromEntries(FG_OUTREACH.AUDIENCES);
  tb.innerHTML = rows.map(r => `<tr>
    <td class="col-sm">${esc(fmtDate(r.created_at))}</td>
    <td class="col-sm">${esc(label[r.audience] || r.audience)}${r.test ? ' <span class="chip chip-pending">Test</span>' : ''}</td>
    <td>${esc(r.subject)}</td>
    <td class="col-sm">${r.sent_count}${r.failed_count ? ` <span class="text-red text-xs">(${r.failed_count} failed)</span>` : ''}</td>
    <td class="col-sm">${r.mine ? 'You' : esc(r.sender_name || '')}</td></tr>`).join('');
}
window.loadOutreachHistory = loadOutreachHistory;

/* ── 3. Preview accounts ───────────────────────────────────────── */
const PREVIEWS = [
  ['teacher', 'School (teacher)', '/portal-teacher?demo=true', 'What a school\'s fair contact sees after accepting your invitation: their fair, judge matching, students, documents, and their personal plan.'],
  ['student', 'Student', '/portal-student?demo=true', 'A student\'s portal: their project, resources, mentor, community and their personal plan.'],
  ['ambassador', 'Student club leader', '/portal-ambassador?demo=true', 'What a student club leader sees once they are 13+ and (if under 18) a parent has given permission.'],
  ['judge', 'Judge', '/portal-judge?demo=true', 'A volunteer judge\'s portal, for judges who sign up through your link.'],
  ['quiz_t', 'Teacher quiz', '/onboarding?demo=true&role=teacher', 'The onboarding quiz a new teacher takes, and the plan it builds.'],
  ['quiz_s', 'Student quiz', '/onboarding?demo=true&role=student', 'The onboarding quiz a new student takes, and the plan it builds.'],
];
let pvCurrent = 'teacher';

function loadPreviews() {
  const tabs = document.getElementById('pvTabs');
  tabs.innerHTML = PREVIEWS.map(([k, l]) => `<button type="button" role="tab" data-k="${k}" class="${k === pvCurrent ? 'on' : ''}" aria-selected="${k === pvCurrent}">${esc(l)}</button>`).join('');
  tabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { pvCurrent = b.dataset.k; loadPreviews(); }));
  const [, , path, about] = PREVIEWS.find(p => p[0] === pvCurrent);
  const url = page(path.split('?')[0]) + '?' + path.split('?')[1];
  document.getElementById('pvAbout').textContent = about;
  document.getElementById('pvOpen').href = url;
  const frame = document.getElementById('pvFrame');
  if (frame.getAttribute('src') !== url) frame.setAttribute('src', url);
}
window.loadPreviews = loadPreviews;
