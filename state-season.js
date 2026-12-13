/* ================================================================
   FairGame - state-season.js

   Season, in the state portal: every fair on one strip from the first
   fair date to the last, grouped by region, with a judge check for
   each fair. It reads the same overview the rest of the portal uses
   (SP.data, regionIndex, fairRegion, ck, countyOf, esc, openFair from
   portal-state.js) and writes nothing.

   Judge check: the active judges FairGame has in the fair's region
   (or its county, when the county is not in a region yet), against the
   number the fair says it needs. Two fairs in the same region on the
   same day share that pool, so they are flagged together.

   "Add the season to a calendar" downloads an .ics file of fair dates.
   ================================================================ */
(function () {
  'use strict';

  const MS_DAY = 864e5;
  const day = d => new Date(d + 'T12:00:00');
  const short = d => day(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const LEVEL = { school: 'School', district: 'District', regional: 'Regional', state: 'State', county: 'County' };

  function model() {
    const d = typeof SP !== 'undefined' && SP.data; if (!d) return null;
    const idx = regionIndex();
    const active = (d.judges || []).filter(j => j.status === 'active');
    const fairs = (d.fairs || []).filter(f => f.verification_status !== 'retired').map(f => {
      const r = fairRegion(f, idx);
      const pool = active.filter(j => r ? idx[ck(countyOf(j))]?.id === r.id : ck(countyOf(j)) === ck(f.county));
      return { f, r, pool: pool.length, need: Number(f.judges_needed_count) || null, date: f.event_start_date || null };
    });
    // Same region, same day: they draw on one pool of judges.
    const byKey = {};
    fairs.forEach(x => { if (x.date) (byKey[(x.r ? x.r.id : 'c:' + ck(x.f.county)) + '|' + x.date] ||= []).push(x); });
    Object.values(byKey).forEach(g => { if (g.length > 1) g.forEach(x => { x.clash = g.filter(y => y !== x).map(y => y.f.name); }); });
    fairs.forEach(x => {
      const share = x.clash ? Math.floor(x.pool / (x.clash.length + 1)) : x.pool;
      x.share = share;
      x.state = !x.date ? 'nodate' : !x.need ? 'nocount' : share >= x.need ? 'ok' : 'short';
      x.gap = x.need ? Math.max(0, x.need - share) : 0;
    });
    return { d, fairs, regions: d.regions || [] };
  }

  function strip(m) {
    const dated = m.fairs.filter(x => x.date).sort((a, b) => a.date.localeCompare(b.date));
    if (!dated.length) return `<div class="ss-none">No fair has a date yet. Once fairs add their dates, the season shows here.</div>`;
    const first = day(dated[0].date), last = day(dated[dated.length - 1].date);
    const today = new Date();
    // Start at this month when the season is coming up soon, so "today" is on the strip.
    const lead = (first - today) / MS_DAY;
    const from = lead > 0 && lead < 200 ? today : first;
    const start = new Date(from.getFullYear(), from.getMonth(), 1);
    const end = new Date(last.getFullYear(), last.getMonth() + 1, 1);
    const span = end - start;
    const pos = t => ((t - start) / span * 100).toFixed(2) + '%';
    const months = [];
    for (let t = new Date(start); t < end; t = new Date(t.getFullYear(), t.getMonth() + 1, 1)) months.push(t);
    const lanes = [...m.regions.map(r => ({ key: r.id, name: r.name, items: dated.filter(x => x.r && x.r.id === r.id) })),
      { key: 'none', name: 'Not in a region', items: dated.filter(x => !x.r) }].filter(l => l.items.length);

    return `<div class="ss-strip" role="img" aria-label="Fair dates from ${esc(short(dated[0].date))} to ${esc(short(dated[dated.length - 1].date))}">
      <div class="ss-months">${months.map(t => `<span style="left:${pos(t)}">${t.toLocaleDateString('en-US', { month: 'short' })}</span>`).join('')}</div>
      ${lanes.map(l => {
        // Fairs on the same day in one lane stack instead of covering each other.
        const seen = {}; l.items.forEach(x => { x.row = seen[x.date] = (seen[x.date] ?? -1) + 1; });
        const rows = Math.max(...Object.values(seen)) + 1;
        return `<div class="ss-lane"><div class="ss-lane-name">${esc(l.name)}</div><div class="ss-lane-track" style="min-height:${58 + (rows - 1) * 40}px">
        ${months.map(t => `<i style="left:${pos(t)}"></i>`).join('')}
        ${today > start && today < end ? `<b class="ss-today" style="left:${pos(today)}" title="Today"></b>` : ''}
        ${l.items.map(x => `<button class="ss-fair ss-${x.state}" style="left:${pos(day(x.date))};top:${29 + x.row * 40}px" data-fair="${esc(x.f.id)}" title="${esc(x.f.name)}, ${esc(short(x.date))}"><span>${esc(short(x.date))}</span></button>`).join('')}
      </div></div>`; }).join('')}
      <div class="ss-key"><span><i class="ss-ok"></i>Enough judges</span><span><i class="ss-short"></i>Short of judges</span><span><i class="ss-nocount"></i>Has not said how many</span>${today > start && today < end ? '<span><b class="ss-today-k"></b>Today</span>' : ''}</div>
    </div>`;
  }

  function table(m) {
    const order = { short: 0, nocount: 1, ok: 2, nodate: 3 };
    const rows = [...m.fairs].sort((a, b) => order[a.state] - order[b.state] || String(a.date || '9').localeCompare(String(b.date || '9')));
    const label = x => x.state === 'ok' ? ['chip-active', 'Covered']
      : x.state === 'short' ? ['ss-chip-short', `Short by ${x.gap}`]
      : x.state === 'nocount' ? ['chip-wait', 'Need not set']
      : ['chip-off', 'No date'];
    return `<table class="data-table ss-table"><thead><tr><th>Fair</th><th>Date</th><th>Judges needed</th><th>Judges nearby</th><th>Check</th></tr></thead><tbody>
      ${rows.map(x => { const [c, t] = label(x); return `<tr>
        <td class="col-name"><button class="ss-name" data-fair="${esc(x.f.id)}">${esc(x.f.name)}</button><div class="ss-sub">${esc(LEVEL[x.f.level] || '')}${x.r ? ' · ' + esc(x.r.name) : x.f.county ? ' · ' + esc(x.f.county) + ' County' : ''}</div></td>
        <td class="col-sm">${x.date ? esc(short(x.date)) : '<span class="text-muted">Not set</span>'}</td>
        <td>${x.need ?? '<span class="text-muted">Not set</span>'}</td>
        <td>${x.pool}${x.clash ? `<div class="ss-sub">Shared with ${esc(x.clash.join(', '))} on the same day</div>` : ''}</td>
        <td><span class="chip ${c}">${esc(t)}</span></td></tr>`; }).join('')}
    </tbody></table>`;
  }

  function advice(m) {
    const low = m.fairs.filter(x => x.state === 'short'), nocount = m.fairs.filter(x => x.state === 'nocount'),
          nodate = m.fairs.filter(x => x.state === 'nodate'), clash = m.fairs.filter(x => x.clash);
    const out = [];
    if (low.length) out.push(`<li><b>${low.length} fair${low.length > 1 ? 's are' : ' is'} short of judges.</b> Together they need ${low.reduce((a, x) => a + x.gap, 0)} more. Sharing the judge sign-up link in those counties is the quickest fix. The <a href="/files/coordinators/fairgame-judge-recruitment-kit.pdf" target="_blank" rel="noopener">Judge Recruitment Kit</a> has messages you can copy.</li>`);
    if (clash.length) out.push(`<li><b>${clash.length} fairs fall on the same day in the same region.</b> They draw on one group of judges, so the counts above are split between them.</li>`);
    if (nocount.length) out.push(`<li><b>${nocount.length} fair${nocount.length > 1 ? 's have' : ' has'} not said how many judges ${nocount.length > 1 ? 'they need' : 'it needs'}.</b> About one judge for every five projects is a good starting number.</li>`);
    if (nodate.length) out.push(`<li><b>${nodate.length} fair${nodate.length > 1 ? 's have' : ' has'} no date.</b> ${nodate.length > 1 ? 'They stay' : 'It stays'} off the strip until a date is added.</li>`);
    return out.length ? `<ul class="ss-advice">${out.join('')}</ul>` : `<p class="ss-good">Every fair with a date has enough judges nearby.</p>`;
  }

  function ics(m) {
    const dated = m.fairs.filter(x => x.date);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const clean = s => String(s || '').replace(/[\\;,]/g, m => '\\' + m).replace(/\r?\n/g, ' ');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FairGame//Season//EN', 'CALSCALE:GREGORIAN'];
    dated.forEach(x => {
      const a = x.date.replace(/-/g, ''), b = new Date(day(x.date).getTime() + MS_DAY).toISOString().slice(0, 10).replace(/-/g, '');
      lines.push('BEGIN:VEVENT', `UID:${clean(x.f.id)}@fairgameinitiative.org`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${a}`, `DTEND;VALUE=DATE:${b}`,
        `SUMMARY:${clean(x.f.name)}`, `LOCATION:${clean([x.f.city, x.f.county && x.f.county + ' County'].filter(Boolean).join(', '))}`, 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
    const a = document.createElement('a'); a.href = url; a.download = 'fairgame-season.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function render() {
    const el = document.getElementById('seasonBody'); if (!el) return;
    const m = model(); if (!m) return;
    const dated = m.fairs.filter(x => x.date).length;
    el.innerHTML = `
      <div class="card ss-card">
        <div class="card-header"><h3>The season</h3><button class="btn-outline btn-sm ss-ics" ${dated ? '' : 'disabled'}>Add the season to a calendar</button></div>
        <div class="card-body">${strip(m)}</div>
      </div>
      <div class="card ss-next"><div class="card-header"><h3>What to do next</h3></div><div class="card-body">${advice(m)}</div></div>
      <div class="card"><div class="card-header"><h3>Judges for each fair</h3></div><div class="card-body-flush">${table(m)}</div>
        <p class="ss-small ss-foot">Judges nearby means active judges in the fair’s region, or in its county if that county is not in a region yet.</p></div>`;
    el.querySelectorAll('[data-fair]').forEach(b => b.onclick = () => typeof openFair === 'function' && openFair(b.dataset.fair));
    el.querySelector('.ss-ics').onclick = () => ics(m);
  }

  window.FGSeason = { model, render };
})();
