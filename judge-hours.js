/* FairGame judge volunteer hours.
   Counts hours only for fairs that have already happened, lets the judge set
   the real length of each day, and gives a printable record and a CSV for an
   employer's volunteer program. Hours are kept in this browser. */
(function () {
  const DEFAULT_HOURS = 4;
  let key = 'fg_judge_hours_guest', saved = {}, rows = [], who = { name: '', email: '' };

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = d => String(d || '').slice(0, 10);
  const isPast = d => { const t = new Date(day(d) + 'T00:00:00'); const n = new Date(); n.setHours(0, 0, 0, 0); return !isNaN(t) && t < n; };
  const nice = d => { const t = new Date(day(d) + 'T00:00:00'); return isNaN(t) ? 'Date not set' : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
  const fmt = h => (Math.round(h * 10) / 10).toString().replace(/\.0$/, '');
  const hoursFor = r => { const v = parseFloat(saved[r.id]); return isNaN(v) ? DEFAULT_HOURS : v; };

  function totals() {
    const past = rows.filter(r => isPast(r.fair_date)), next = rows.filter(r => !isPast(r.fair_date));
    return {
      judged: past.reduce((a, r) => a + hoursFor(r), 0), fairs: past.length,
      planned: next.length * DEFAULT_HOURS, upcoming: next.length,
    };
  }

  /* The cell for the Hours column of the Confirmed Fairs table. */
  function cell(r) {
    if (!isPast(r.fair_date)) return `<span class="jh-planned">${DEFAULT_HOURS} planned</span>`;
    return `<label class="jh-input"><span class="sr-only">Hours judged at ${esc(r.school)}</span>
      <input type="number" min="0" max="16" step="0.5" inputmode="decimal" value="${fmt(hoursFor(r))}" data-jh="${esc(r.id)}"> hrs</label>`;
  }

  function summary() {
    const el = document.getElementById('hoursRecord');
    if (!el) return;
    const t = totals();
    el.innerHTML = `
      <div class="card jh-card">
        <div class="jh-nums">
          <div><b id="jhJudged">${fmt(t.judged)}</b><span>hours judged</span></div>
          <div><b>${t.fairs}</b><span>fair${t.fairs === 1 ? '' : 's'} judged</span></div>
          <div><b>${t.planned}</b><span>hours planned</span></div>
        </div>
        <div class="jh-body">
          <p>Many employers match volunteer hours or count them toward service goals. If a fair day ran longer or shorter than ${DEFAULT_HOURS} hours, change it in the list above. Your hours are saved on this device.</p>
          <div class="jh-actions">
            <button class="btn-primary" type="button" data-jh-act="print" ${t.fairs ? '' : 'disabled'}>Print my record</button>
            <button class="btn-outline" type="button" data-jh-act="csv" ${t.fairs ? '' : 'disabled'}>Download as a spreadsheet</button>
            ${t.fairs ? '' : '<span class="jh-wait">Your record fills in after your first fair.</span>'}
          </div>
        </div>
      </div>`;
    el.querySelector('[data-jh-act=print]').onclick = print;
    el.querySelector('[data-jh-act=csv]').onclick = csv;
  }

  function judgedRows() { return rows.filter(r => isPast(r.fair_date)).sort((a, b) => day(a.fair_date).localeCompare(day(b.fair_date))); }

  function print() {
    let sheet = document.getElementById('jhPrint');
    if (!sheet) { sheet = document.createElement('div'); sheet.id = 'jhPrint'; document.body.appendChild(sheet); }
    const list = judgedRows(), t = totals();
    const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    sheet.innerHTML = `
      <div class="jh-p-head"><img src="/files/brand/fairgame-logo-forestgreen.svg" alt="" width="40" height="40"><div><b>FairGame Initiative</b><span>fairgameinitiative.org</span></div></div>
      <h1>Volunteer judging record</h1>
      <p class="jh-p-who">${esc(who.name || 'FairGame judge')}${who.email ? ' &middot; ' + esc(who.email) : ''}</p>
      <table>
        <thead><tr><th>Date</th><th>School</th><th>Fair contact</th><th>Hours</th></tr></thead>
        <tbody>${list.map(r => `<tr><td>${nice(r.fair_date)}</td><td>${esc(r.school)}</td><td>${esc(r.teacher_name)}</td><td>${fmt(hoursFor(r))}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3">Total</td><td>${fmt(t.judged)}</td></tr></tfoot>
      </table>
      <p class="jh-p-note">Prepared from the FairGame judge portal on ${today}. It lists the fairs this judge accepted through FairGame, with the hours the judge entered for each day.</p>`;
    document.body.classList.add('jh-printing');
    const done = () => { document.body.classList.remove('jh-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  function csv() {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [['Date', 'School', 'Fair contact', 'Hours'].map(q).join(',')]
      .concat(judgedRows().map(r => [day(r.fair_date), r.school, r.teacher_name, fmt(hoursFor(r))].map(q).join(',')))
      .concat([['', '', 'Total', fmt(totals().judged)].map(q).join(',')]);
    const url = URL.createObjectURL(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'fairgame-volunteer-hours.csv' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function onInput(e) {
    const inp = e.target.closest('[data-jh]');
    if (!inp) return;
    let v = parseFloat(inp.value);
    if (isNaN(v)) return;
    v = Math.min(16, Math.max(0, Math.round(v * 2) / 2));
    saved[inp.dataset.jh] = v;
    try { localStorage.setItem(key, JSON.stringify(saved)); } catch {}
    if (e.type === 'change') inp.value = fmt(v);
    const t = totals();
    const big = document.getElementById('jhJudged'); if (big) big.textContent = fmt(t.judged);
    window.FGJudgeHours.onTotal?.(t);
  }
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);

  window.FGJudgeHours = {
    onTotal: null,
    setJudge({ id, name, email }) {
      key = 'fg_judge_hours_' + (id || 'guest');
      who = { name: name || '', email: email || '' };
      try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { saved = {}; }
    },
    cell,
    render(list) { rows = list || []; summary(); const t = totals(); this.onTotal?.(t); return t; },
  };
})();
