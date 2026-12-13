/* ================================================================
   FairGame - data-log.js

   Data Log, in the student portal. The student names what they
   changed (the conditions) and what they measured, then types each
   trial into a table. The page works out the average and range for
   each condition, draws a bar graph with every trial shown as a dot,
   and writes one plain sentence about the result. It also points out
   when two conditions' trials overlap, so the student can say whether
   a difference is bigger than the normal variation.

   The graph downloads as a picture for the board, the table as a CSV,
   and the sentence can go straight into the Board Planner's result.

   Saved on this device only, in localStorage fg_data_<uid>.

   API: FGDataLog.mount({ user, section }), FGDataLog.stats()
   ================================================================ */
(function () {
  'use strict';

  let o = {}, uid = 'demo';
  let st = { iv: '', dv: '', unit: '', conds: [], rows: [] };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_data_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_data_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 350); };

  const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
  const round = n => { const a = Math.abs(n); const d = a >= 100 ? 0 : a >= 10 ? 1 : 2; return +n.toFixed(d); };
  const show = n => n == null ? '–' : String(round(n));
  const unit = () => !st.unit ? '' : /^[°%]/.test(st.unit) ? st.unit : ' ' + st.unit;
  // Lowercase a name's first letter mid-sentence, but leave acronyms and times like 4 PM alone.
  const lc = x => /^[A-Z][a-z]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x;

  function summary() {
    return st.conds.map((c, i) => {
      const vals = st.rows.map(r => num(r.v[i])).filter(v => v != null);
      const n = vals.length;
      return { c, i, vals, n, mean: n ? vals.reduce((a, b) => a + b, 0) / n : null, min: n ? Math.min(...vals) : null, max: n ? Math.max(...vals) : null };
    });
  }
  function stats() {
    const s = summary();
    return { conds: s.length, trials: s.length ? Math.min(...s.map(x => x.n)) : 0, graphed: s.length >= 2 && s.every(x => x.n >= 3) };
  }

  function sentence(s) {
    const ok = s.filter(x => x.n);
    if (ok.length < 2 || !st.dv) return '';
    const hi = ok.reduce((a, b) => b.mean > a.mean ? b : a), lo = ok.reduce((a, b) => b.mean < a.mean ? b : a);
    if (hi === lo || round(hi.mean) === round(lo.mean)) return `Every condition had about the same average ${lc(st.dv)}.`;
    const diff = round(hi.mean - lo.mean);
    return `${hi.c} had the highest average ${lc(st.dv)} (${show(hi.mean)}${unit()}) and ${lc(lo.c)} had the lowest (${show(lo.mean)}${unit()}), a difference of ${diff}${unit()}.`;
  }
  function overlaps(s) {
    const ok = s.filter(x => x.n >= 2).sort((a, b) => b.mean - a.mean), out = [];
    for (let i = 0; i < ok.length - 1; i++) {
      const a = ok[i], b = ok[i + 1];
      if (a.min <= b.max) out.push(`The trials for ${a.c} (${show(a.min)} to ${show(a.max)}) and ${b.c} (${show(b.min)} to ${show(b.max)}) overlap, so that difference may be normal variation. More trials would tell you.`);
    }
    return out;
  }

  /* Bar graph of the averages, starting at zero, with each trial as a dot. */
  function graph(s, forPicture) {
    const W = 540, H = 330, L = 58, R = 12, T = 34, B = 58;
    const ok = s.filter(x => x.n);
    if (!ok.length) return '';
    const top = Math.max(...ok.map(x => x.max));
    const bottom = Math.min(0, ...ok.map(x => x.min));
    const step = niceStep((top - bottom) / 5), yMax = Math.ceil(top / step) * step, yMin = Math.floor(bottom / step) * step;
    const y = v => T + (H - T - B) * (1 - (v - yMin) / (yMax - yMin || 1));
    const band = (W - L - R) / s.length, bw = Math.min(84, band * 0.6);
    const ticks = []; for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(+v.toFixed(6));
    const font = forPicture ? 'font-family="DM Sans, Arial, sans-serif"' : '';
    return `<svg class="dl-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average ${esc(st.dv)} for each condition" xmlns="http://www.w3.org/2000/svg" ${font}>
      ${forPicture ? `<rect width="${W}" height="${H}" fill="#fff"/>` : ''}
      ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 0 ? '#1c3a1c' : '#e3e8e3'}" stroke-width="1"/>
        <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12.5" fill="#6b756b">${round(v)}</text>`).join('')}
      <text x="14" y="${(T + H - B) / 2}" transform="rotate(-90 14 ${(T + H - B) / 2})" text-anchor="middle" font-size="12.5" fill="#6b756b">${esc(st.dv)}${st.unit ? ' (' + esc(st.unit) + ')' : ''}</text>
      ${s.map((x, k) => {
        const cx = L + band * k + band / 2;
        const bar = x.n ? `<rect x="${cx - bw / 2}" y="${Math.min(y(x.mean), y(0))}" width="${bw}" height="${Math.abs(y(0) - y(x.mean))}" fill="#357a38"/>
          <text x="${cx}" y="${y(Math.max(x.mean, x.max)) - 10}" text-anchor="middle" font-size="14" font-weight="600" fill="#1c3a1c">${show(x.mean)}</text>` : '';
        const dots = x.vals.map((v, j) => `<circle cx="${cx - bw / 2 + bw * (j + 1) / (x.vals.length + 1)}" cy="${y(v)}" r="3.6" fill="#fff" stroke="#1c3a1c" stroke-width="1.5"/>`).join('');
        return bar + dots + `<text x="${cx}" y="${H - B + 22}" text-anchor="middle" font-size="14" fill="#1c3a1c">${esc(x.c)}</text>`;
      }).join('')}
      <text x="${L}" y="${H - 10}" font-size="12" fill="#6b756b">Bars show the average. Dots show each trial.</text>
    </svg>`;
  }
  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }

  function setup() {
    return `<div class="card dl-setup"><div class="card-header"><h3>Set up your table</h3></div><div class="card-body dl-setup-grid">
      <label><span class="form-label">What you changed</span><input id="dlIv" value="${esc(st.iv)}" placeholder="Like: type of ground cover"/></label>
      <label><span class="form-label">What you measured</span><input id="dlDv" value="${esc(st.dv)}" placeholder="Like: soil temperature at 4 PM"/></label>
      <label class="dl-unit"><span class="form-label">Unit</span><input id="dlUnit" value="${esc(st.unit)}" placeholder="°F, cm, seconds"/></label>
      <div class="dl-conds"><span class="form-label">Conditions you tested</span>
        <div class="dl-chips">${st.conds.map((c, i) => `<span class="dl-chip">${esc(c)}<button aria-label="Remove ${esc(c)}" data-rm="${i}">×</button></span>`).join('')}
          <form id="dlAdd"><input id="dlCond" placeholder="${st.conds.length ? 'Add another' : 'Like: Bare soil'}" aria-label="Add a condition"/><button class="btn-xs" type="submit">Add</button></form></div>
        ${st.conds.length === 1 ? '<p class="dl-hint">Add at least one more, including your control.</p>' : ''}</div>
    </div></div>`;
  }

  function table(s) {
    if (!st.conds.length) return '';
    return `<div class="card"><div class="card-header"><h3>Trials</h3><div class="dl-actions">
        <button class="btn-xs" id="dlCsv">Download table</button></div></div>
      <div class="dl-scroll"><table class="dl-table">
        <thead><tr><th>Trial</th><th>Date</th>${st.conds.map(c => `<th class="n">${esc(c)}</th>`).join('')}<th>Notes</th><th></th></tr></thead>
        <tbody>${st.rows.map((r, ri) => `<tr>
          <td class="dl-tn">${ri + 1}</td>
          <td><input type="date" data-r="${ri}" data-f="date" value="${esc(r.date || '')}" aria-label="Trial ${ri + 1} date"/></td>
          ${st.conds.map((c, ci) => `<td class="n"><input inputmode="decimal" data-r="${ri}" data-c="${ci}" value="${esc(r.v[ci] ?? '')}" aria-label="Trial ${ri + 1}, ${esc(c)}"${r.v[ci] !== '' && r.v[ci] != null && num(r.v[ci]) == null ? ' class="is-bad"' : ''}/></td>`).join('')}
          <td><input data-r="${ri}" data-f="note" value="${esc(r.note || '')}" placeholder="Anything that went wrong" aria-label="Trial ${ri + 1} notes"/></td>
          <td><button class="dl-x" data-del="${ri}" aria-label="Remove trial ${ri + 1}">×</button></td></tr>`).join('')}</tbody>
        <tfoot id="dlTfoot">${tfoot(s)}</tfoot></table></div>
      <div class="dl-foot"><button class="btn-outline" id="dlRow">Add a trial</button>
        <span id="dlEnough">${enough(s)}</span></div>
    </div>`;
  }

  function tfoot(s) {
    return `<tr><th colspan="2">Average</th>${s.map(x => `<td class="n"><b>${show(x.mean)}</b></td>`).join('')}<td colspan="2"></td></tr>
          <tr><th colspan="2">Range</th>${s.map(x => `<td class="n">${x.n ? show(x.min) + ' to ' + show(x.max) : '–'}</td>`).join('')}<td colspan="2"></td></tr>
          <tr><th colspan="2">Trials</th>${s.map(x => `<td class="n${x.n && x.n < 3 ? ' dl-few' : ''}">${x.n}</td>`).join('')}<td colspan="2"></td></tr>`;
  }
  const enough = s => s.some(x => x.n < 3) ? 'Aim for at least three trials of every condition.' : '<b class="dl-good">Three or more trials of every condition.</b>';

  function result(s) {
    const sent = sentence(s), ov = overlaps(s), boardHas = (() => { try { return !!JSON.parse(localStorage.getItem('fg_board_' + uid) || '{}').v?.result; } catch (e) { return false; } })();
    if (!s.some(x => x.n)) return '';
    return `<div class="card dl-result"><div class="card-header"><h3>Your graph</h3><button class="btn-xs" id="dlPng">Download for the board</button></div>
      <div class="dl-res-body"><div class="dl-graph">${graph(s)}</div><div class="dl-side">
      ${sent ? `<div class="dl-say"><span class="form-label">What the graph shows</span><p id="dlSent">${esc(sent)}</p>
        <div class="dl-say-act"><button class="btn-xs" id="dlCopy">Copy</button>${window.FGBoard?.setPart ? `<button class="btn-xs" id="dlBoard">${boardHas ? 'Replace the result on my board' : 'Use as the result on my board'}</button>` : ''}<span class="dl-done" id="dlDone" aria-live="polite"></span></div></div>` : ''}
      ${ov.length ? `<div class="dl-note"><b>Is the difference real?</b>${ov.map(x => `<p>${esc(x)}</p>`).join('')}</div>` : ''}
    </div></div></div>`;
  }

  function render() {
    const el = o.section; if (!el) return;
    const s = summary();
    el.innerHTML = `<div class="section-heading"><h2>Data Log</h2><p>Record every trial, then see the averages and a graph you can put on your board</p></div>
      ${setup()}
      <div class="dl-grid">${table(s)}<div id="dlRes">${result(s)}</div></div>`;
    wire(el); wireResult(el);
  }

  function wire(el) {
    const bind = (id, k) => { const f = el.querySelector(id); f.onchange = () => { st[k] = f.value.trim(); save(); render(); }; };
    bind('#dlIv', 'iv'); bind('#dlDv', 'dv'); bind('#dlUnit', 'unit');
    el.querySelector('#dlAdd').onsubmit = e => {
      e.preventDefault(); const v = el.querySelector('#dlCond').value.trim();
      if (!v || st.conds.includes(v) || st.conds.length >= 8) return;
      st.conds.push(v); if (!st.rows.length) st.rows = [{ date: '', v: [], note: '' }];
      save(); render(); el.querySelector('#dlCond')?.focus();
    };
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => {
      const i = +b.dataset.rm; st.conds.splice(i, 1); st.rows.forEach(r => r.v.splice(i, 1)); save(); render();
    });
    el.querySelectorAll('[data-r]').forEach(f => {
      const r = st.rows[+f.dataset.r];
      f.onchange = () => {
        if (f.dataset.c != null) { r.v[+f.dataset.c] = f.value.trim(); f.classList.toggle('is-bad', f.value.trim() !== '' && num(f.value) == null); }
        else r[f.dataset.f] = f.value;
        save(); update(el);
      };
    });
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { st.rows.splice(+b.dataset.del, 1); save(); render(); });
    el.querySelector('#dlRow')?.addEventListener('click', () => {
      const last = st.rows[st.rows.length - 1]; let date = '';
      if (last?.date) { const d = new Date(last.date + 'T12:00'); d.setDate(d.getDate() + 1); date = d.toISOString().slice(0, 10); }
      st.rows.push({ date, v: [], note: '' }); save(); render();
      el.querySelector(`[data-r="${st.rows.length - 1}"][data-c="0"]`)?.focus();
    });
    el.querySelector('#dlCsv')?.addEventListener('click', csv);
  }

  function update(el) {
    const s = summary();
    el.querySelector('#dlTfoot').innerHTML = tfoot(s);
    el.querySelector('#dlEnough').innerHTML = enough(s);
    el.querySelector('#dlRes').innerHTML = result(s);
    wireResult(el);
  }
  function wireResult(el) {
    el.querySelector('#dlPng')?.addEventListener('click', png);
    el.querySelector('#dlCopy')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(el.querySelector('#dlSent').textContent).then(() => done('Copied'), () => done('Select the sentence to copy it'));
    });
    el.querySelector('#dlBoard')?.addEventListener('click', () => {
      window.FGBoard.setPart('result', el.querySelector('#dlSent').textContent);
      done('Added to your Board Planner'); el.querySelector('#dlBoard').textContent = 'Replace the result on my board';
    });
    function done(m) { const d = el.querySelector('#dlDone'); if (d) d.textContent = m; }
  }

  function download(name, blob) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const fileName = ext => (st.dv || 'data-log').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.' + ext;
  function csv() {
    // Quote fields, and keep text that starts like a formula from running in a spreadsheet.
    const q = v => { let x = String(v ?? ''); if (/^[=+@\t\r]/.test(x) || (/^-/.test(x) && isNaN(+x))) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lines = [['Trial', 'Date', ...st.conds.map(c => c + (st.unit ? ` (${st.unit})` : '')), 'Notes'].map(q).join(',')];
    st.rows.forEach((r, i) => lines.push([i + 1, r.date || '', ...st.conds.map((_, c) => r.v[c] ?? ''), r.note || ''].map(q).join(',')));
    const s = summary(); lines.push(['Average', '', ...s.map(x => x.n ? round(x.mean) : ''), ''].map(q).join(','));
    download(fileName('csv'), new Blob([lines.join('\n')], { type: 'text/csv' }));
  }
  function png() {
    const svg = graph(summary(), true), img = new Image(), k = 3;
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = 600 * k; c.height = 320 * k;
      const g = c.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0);
      c.toBlob(b => b && download(fileName('png'), b), 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  window.FGDataLog = {
    stats,
    mount(opts) { o = opts || {}; uid = (o.user && o.user.id) || 'demo'; load(); render(); },
  };
})();
