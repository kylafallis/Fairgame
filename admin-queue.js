/* ================================================================
   FairGame - admin-queue.js

   "What needs you", at the top of the admin dashboard. One list of
   everything waiting on an admin, safety first, then by how long it
   has waited: messages held for review, account requests, students
   asking for a mentor, judges to review and mentorships that have not
   started. Each row says how many, how long the oldest has waited and
   opens the right page.

   Under it, the fairs coming up in the next 60 days with how many
   judges each has asked for, and a line on the past week's sign-ups.

   Reads only. Nothing here changes a record.

   API: FGAdminQueue.mount({ section, sb, demo, go }), FGAdminQueue.refresh()
   ================================================================ */
(function () {
  'use strict';

  const DAY = 86400000, SLOW = 7, SOON = 60, THIN = 45;
  let o = {}, busy = false;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ageDays = ts => ts ? Math.max(0, Math.floor((Date.now() - new Date(ts)) / DAY)) : null;
  const ago = n => n == null ? '' : n === 0 ? 'today' : n === 1 ? '1 day' : n + ' days';
  const localDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]) : null; };
  const midnight = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const daysUntil = s => { const d = localDate(s); return d ? Math.round((d - midnight()) / DAY) : null; };
  const isoAhead = n => { const d = new Date(midnight().getTime() + n * DAY); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const rows = r => (r && !r.error && Array.isArray(r.data)) ? r.data : null;

  /* ── Reading ── */
  async function read() {
    const sb = o.sb && o.sb();
    if (!sb) return o.demo ? o.demo() : null;
    const since = new Date(Date.now() - 14 * DAY).toISOString();
    const safe = p => p.then(x => x, () => ({ error: true }));
    const [req, jud, msg, men, fairs, recentJ, recentR] = await Promise.all([
      safe(sb.from('portal_requests').select('id,type,status,created_at').in('status', ['pending', 'interest'])),
      safe(sb.from('judges').select('id,created_at').eq('status', 'unverified')),
      safe(sb.from('mentor_messages').select('id,created_at').eq('flagged', true).is('reviewed_at', null)),
      safe(sb.from('mentorships').select('id,status,created_at').eq('status', 'pending')),
      safe(sb.from('fairs').select('id,school_name,fair_date,student_count').gte('fair_date', isoAhead(0)).lte('fair_date', isoAhead(SOON)).order('fair_date')),
      safe(sb.from('judges').select('created_at').gte('created_at', since)),
      safe(sb.from('portal_requests').select('created_at').gte('created_at', since)),
    ]);
    const F = rows(fairs) || [];
    let asks = [];
    if (F.length) {
      const r = await safe(sb.from('judge_requests').select('fair_id,status').in('fair_id', F.map(f => f.id)));
      asks = rows(r) || [];
    }
    return {
      requests: rows(req), judges: rows(jud), messages: rows(msg), mentorships: rows(men),
      fairs: F.map(f => ({ ...f, asked: asks.filter(a => a.fair_id === f.id).length })),
      recentJudges: rows(recentJ), recentRequests: rows(recentR),
    };
  }

  /* ── Shaping ── */
  function queue(d) {
    const R = d.requests || [];
    const acct = R.filter(r => ['teacher', 'ambassador', 'mentor'].includes(r.type));
    const stu = R.filter(r => r.type === 'student_mentor_request');
    const list = [
      { key: 'review', items: d.messages, one: 'message held for review', many: 'messages held for review', sub: 'Read these first. They involve a student.', section: 'review', safety: true },
      { key: 'acct', items: d.requests ? acct : null, one: 'account request', many: 'account requests', sub: kinds(acct), section: 'approvals' },
      { key: 'stu', items: d.requests ? stu : null, one: 'student asking for a mentor', many: 'students asking for a mentor', sub: 'Match them with a mentor from the request.', section: 'approvals' },
      { key: 'judges', items: d.judges, one: 'judge to review', many: 'judges to review', sub: 'Check each profile, then approve.', section: 'judges' },
      { key: 'men', items: d.mentorships, one: 'mentorship waiting to start', many: 'mentorships waiting to start', sub: 'Matched, and not active yet.', section: 'mentors' },
    ];
    return list.map(x => {
      if (x.items == null) return { ...x, n: null };
      const ages = x.items.map(i => ageDays(i.created_at)).filter(a => a != null);
      return { ...x, n: x.items.length, oldest: ages.length ? Math.max(...ages) : null };
    });
  }
  function kinds(a) {
    const c = t => a.filter(r => r.type === t).length, parts = [];
    [['teacher', 'teacher', 'teachers'], ['ambassador', 'ambassador', 'ambassadors'], ['mentor', 'mentor', 'mentors']].forEach(([t, one, many]) => { const n = c(t); if (n) parts.push(n + ' ' + (n === 1 ? one : many)); });
    return parts.length ? parts.join(', ') + '.' : '';
  }

  /* ── Drawing ── */
  function render(d) {
    const sec = o.section; if (!sec) return;
    if (!d) { sec.innerHTML = ''; return; }
    const Q = queue(d), live = Q.filter(x => x.n), failed = Q.filter(x => x.n == null);
    // Safety first, then the longest wait.
    live.sort((a, b) => (b.safety ? 1 : 0) - (a.safety ? 1 : 0) || (b.oldest ?? -1) - (a.oldest ?? -1));
    const total = live.reduce((a, x) => a + x.n, 0), slow = live.filter(x => x.oldest >= SLOW).length;
    const head = !total ? 'Nothing is waiting on you.'
      : `${total} ${total === 1 ? 'thing is' : 'things are'} waiting on you${slow ? `, and ${slow === 1 ? 'one group has' : slow + ' groups have'} waited over a week` : ''}.`;

    const F = d.fairs || [];
    const wk = n => (n || []).filter(r => ageDays(r.created_at) < 7).length, prev = n => (n || []).filter(r => { const a = ageDays(r.created_at); return a >= 7 && a < 14; }).length;
    const week = d.recentJudges || d.recentRequests ? `In the past week, ${wk(d.recentJudges)} ${wk(d.recentJudges) === 1 ? 'judge' : 'judges'} and ${wk(d.recentRequests)} account ${wk(d.recentRequests) === 1 ? 'request' : 'requests'} came in, against ${prev(d.recentJudges)} and ${prev(d.recentRequests)} the week before.` : '';

    sec.innerHTML = `<div class="aq">
      <div class="card aq-main">
        <div class="card-header"><h3>What needs you</h3><span class="aq-when">Checked ${esc(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }))}</span></div>
        <p class="aq-head">${esc(head)}</p>
        ${live.length ? `<ul class="aq-list">${live.map(x => `<li class="aq-row${x.safety ? ' is-safety' : x.oldest >= SLOW ? ' is-slow' : ''}">
            <span class="aq-n">${x.n}</span>
            <span class="aq-t"><span class="aq-l">${esc(x.n === 1 ? x.one : x.many)}</span><span class="aq-s">${esc(x.sub)}</span></span>
            <span class="aq-age">${x.oldest == null ? '' : x.oldest === 0 ? (x.n === 1 ? 'Came in <b>today</b>' : 'All came in <b>today</b>') : `${x.n === 1 ? 'Waiting' : 'Oldest waiting'} <b>${esc(ago(x.oldest))}</b>`}</span>
            <button type="button" class="btn-xs" data-go="${esc(x.section)}">Open</button></li>`).join('')}</ul>`
          : `<p class="aq-clear">Approvals, judges, flagged messages and new mentorships are all clear.</p>`}
        ${failed.length ? `<p class="aq-fail">Could not read ${failed.map(x => esc(x.many)).join(', ')}. Use Refresh to try again.</p>` : ''}
      </div>
      <div class="card aq-side">
        <div class="card-header"><h3>Fairs in the next 60 days</h3></div>
        ${F.length ? `<ul class="aq-fairs">${F.map(f => { const n = daysUntil(f.fair_date), thin = !f.asked && n <= THIN; return `<li>
            <span class="aq-fd"><span class="aq-fdm">${esc(localDate(f.fair_date).toLocaleDateString('en-US', { month: 'short' }))}</span><span class="aq-fdd">${localDate(f.fair_date).getDate()}</span></span>
            <span class="aq-ft"><span class="aq-fn">${esc(f.school_name || 'Unnamed fair')}</span><span class="aq-fs">${n === 0 ? 'Today' : 'In ' + ago(n)}${f.student_count ? ' · ' + f.student_count + ' students' : ''}</span></span>
            <span class="chip ${thin ? 'chip-wait' : f.asked ? 'chip-ok' : 'chip-off'}">${f.asked ? f.asked + (f.asked === 1 ? ' judge asked' : ' judges asked') : 'No judges asked'}</span></li>`; }).join('')}</ul>`
          : `<p class="aq-none">No fairs on the calendar in the next 60 days.</p>`}
        ${week ? `<p class="aq-week">${esc(week)}</p>` : ''}
      </div>
    </div>`;
  }

  async function refresh() {
    if (busy || !o.section) return; busy = true;
    try { render(await read()); } catch (e) { console.warn('[Admin queue]', e); } finally { busy = false; }
  }

  function mount(opts) {
    o = opts || {}; if (!o.section) return;
    o.section.closest('.portal-section')?.classList.add('aq-on');
    o.section.addEventListener('click', e => {
      const b = e.target.closest('[data-go]'); if (!b) return;
      const s = b.dataset.go;
      if (o.go) o.go(s); else window.showSection?.(s, document.querySelector(`[data-section=${s}]`));
    });
    refresh();
  }

  window.FGAdminQueue = { mount, refresh };
})();
