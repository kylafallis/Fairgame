/* ================================================================
   FairGame - score-tally.js

   Scores and Awards, in the teacher portal. On fair day the scoring
   team types each judge's total for each project. The page averages
   them, evens out judges who score harder or easier than the rest,
   ranks projects within each category and names the places. It points
   out projects with only one score, judges who disagree by 15 points
   or more, and places too close to call.

   How judges are evened out: each score is treated as the project's
   level plus that judge's lean. The page finds both by going back and
   forth a few times, for judges who scored at least three projects that
   someone else also scored, and takes each lean off that judge's scores.
   The page says in plain words how far each judge leaned.

   Outputs: a printed awards list in announcement order (third place
   first) and a CSV for the certificate mail merge.

   Saved on this device only, in localStorage fg_tally_<uid>.

   API: FGTally.mount({ user, section, students }), FGTally.refresh()
   ================================================================ */
(function () {
  'use strict';

  const DISAGREE = 15, CLOSE = 0.5;
  let o = {}, uid = 'demo', st = { judges: [], projects: [], s: {}, places: 3, adjust: true, view: 'enter' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_tally_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_tally_' + uid, JSON.stringify(st)); } catch (e) {} }, 300); };
  const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
  const r1 = n => Math.round(n * 10) / 10;
  const id = () => Math.random().toString(36).slice(2, 8);
  const PLACE = ['First place', 'Second place', 'Third place', 'Fourth place', 'Fifth place'];

  /* ── The numbers ── */
  function model() {
    const J = st.judges, P = st.projects;
    const score = (p, j) => { const v = num(st.s[p.id + ':' + j.id]); return v != null && v >= 0 && v <= 100 ? v : null; };
    const raw = P.map(p => { const vals = J.map(j => score(p, j)).filter(v => v != null); return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null; });
    // Each judge's lean: fit score = project level + judge lean, a few rounds
    // back and forth. Only judges with three or more shared projects get one.
    const shared = J.map(j => P.filter(p => score(p, j) != null && J.some(k => k !== j && score(p, k) != null)).length);
    const off = J.map(() => 0);
    for (let round = 0; round < 25; round++) {
      const lvl = P.map(p => { const v = J.map((j, k) => score(p, j) == null ? null : score(p, j) - off[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
      J.forEach((j, k) => {
        if (shared[k] < 3) { off[k] = 0; return; }
        const g = P.map((p, i) => score(p, j) == null || lvl[i] == null ? null : score(p, j) - lvl[i]).filter(x => x != null);
        off[k] = g.reduce((a, b) => a + b, 0) / g.length;
      });
      const used = off.filter((_, k) => shared[k] >= 3), mid = used.length ? used.reduce((a, b) => a + b, 0) / used.length : 0;
      J.forEach((_, k) => { if (shared[k] >= 3) off[k] -= mid; });
    }
    const offs = J.map((j, k) => ({ j, n: shared[k], scored: P.filter(p => score(p, j) != null).length, off: off[k] }));
    const rows = P.map((p, i) => {
      const vals = J.map((j, k) => { const v = score(p, j); return v == null ? null : { j, v, adj: v - (st.adjust ? offs[k].off : 0) }; }).filter(Boolean);
      const final = vals.length ? vals.reduce((a, b) => a + b.adj, 0) / vals.length : null;
      const spread = vals.length > 1 ? Math.max(...vals.map(x => x.v)) - Math.min(...vals.map(x => x.v)) : 0;
      const bad = J.some(j => { const v = st.s[p.id + ':' + j.id]; return v !== '' && v != null && (num(v) == null || num(v) < 0 || num(v) > 100); });
      return { p, i, n: vals.length, raw: raw[i], final, spread, bad };
    });
    // Rank inside each category by the final score.
    const cats = [...new Set(P.map(p => p.cat || 'All projects'))];
    const byCat = cats.map(c => {
      const list = rows.filter(r => (r.p.cat || 'All projects') === c && r.final != null).sort((a, b) => b.final - a.final);
      const rawRank = [...list].sort((a, b) => b.raw - a.raw);
      list.forEach((r, k) => { r.rank = k + 1; r.rawRank = rawRank.indexOf(r) + 1; r.close = (k > 0 && list[k - 1].final - r.final < CLOSE) || (k < list.length - 1 && r.final - list[k + 1].final < CLOSE); });
      return { c, list };
    });
    return { rows, offs, byCat };
  }

  function stats() { const m = model(); return { scored: m.rows.filter(r => r.n).length, projects: st.projects.length }; }

  /* ── Views ── */
  function setup() {
    return `<div class="card st-setup"><div class="card-body st-setup-grid">
      <div><span class="form-label">Judges</span>
        <div class="st-chips">${st.judges.map((j, i) => `<span class="st-chip">${esc(j.name)}<button aria-label="Remove ${esc(j.name)}" data-rmj="${i}">×</button></span>`).join('')}
        <form id="stAddJ"><input id="stJ" placeholder="${st.judges.length ? 'Add a judge' : 'Like: Dr. Chen'}" aria-label="Add a judge"/><button class="btn-xs" type="submit">Add</button></form></div></div>
      <div class="st-opts"><span class="form-label">Places in each category</span>
        <div class="st-seg" role="radiogroup" aria-label="Places in each category">${[1, 2, 3, 5].map(n => `<button role="radio" aria-checked="${st.places === n}" data-places="${n}">${n}</button>`).join('')}</div></div>
    </div></div>`;
  }

  function enter(m) {
    const cats = [...new Set(st.projects.map(p => p.cat).filter(Boolean))];
    return `<div class="card"><div class="card-header"><h3>Scores out of 100</h3><div class="st-hdr-act">
        ${o.students ? '<button class="btn-xs" id="stFill">Fill from my student list</button>' : ''}</div></div>
      <div class="st-scroll"><table class="st-table">
        <thead><tr><th>#</th><th>Student</th><th>Project</th><th>Category</th>${st.judges.map(j => `<th class="n">${esc(j.name)}</th>`).join('')}<th class="n">Average</th><th></th></tr></thead>
        <tbody>${m.rows.map(r => `<tr class="${r.n < 2 && r.n ? 'is-thin' : ''}">
          <td class="st-num">${r.i + 1}</td>
          <td><input data-p="${r.i}" data-f="name" value="${esc(r.p.name)}" aria-label="Student"/></td>
          <td><input data-p="${r.i}" data-f="title" value="${esc(r.p.title)}" aria-label="Project title"/></td>
          <td><input data-p="${r.i}" data-f="cat" value="${esc(r.p.cat)}" list="stCats" aria-label="Category"/></td>
          ${st.judges.map(j => { const v = st.s[r.p.id + ':' + j.id] ?? ''; const bad = v !== '' && (num(v) == null || num(v) < 0 || num(v) > 100);
            return `<td class="n"><input inputmode="decimal" data-sc="${r.p.id}:${j.id}" value="${esc(v)}" aria-label="${esc(j.name)} score for ${esc(r.p.name || 'project ' + (r.i + 1))}"${bad ? ' class="is-bad"' : ''}/></td>`; }).join('')}
          <td class="n st-avg" data-avg="${r.i}">${r.raw == null ? '–' : r1(r.raw)}</td>
          <td><button class="st-x" data-delp="${r.i}" aria-label="Remove project ${r.i + 1}">×</button></td></tr>`).join('')}</tbody>
      </table><datalist id="stCats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></div>
      <div class="st-foot"><button class="btn-outline" id="stAddP">Add a project</button><span id="stCount">${countLine(m)}</span></div>
    </div>`;
  }
  const countLine = m => {
    const done = m.rows.filter(r => r.n >= 2).length, one = m.rows.filter(r => r.n === 1).length;
    return `${done} of ${m.rows.length} projects have two or more scores${one ? `, ${one} ${one === 1 ? 'has' : 'have'} one` : ''}.`;
  };

  function checks(m) {
    const thin = m.rows.filter(r => r.n === 1), far = m.rows.filter(r => r.spread >= DISAGREE), bad = m.rows.filter(r => r.bad);
    const close = []; m.byCat.forEach(c => c.list.forEach(r => { if (r.close && r.rank <= st.places + 1) close.push(r); }));
    const name = r => esc(r.p.name || 'Project ' + (r.i + 1));
    const items = [
      ...bad.map(r => `<li class="is-warn"><b>${name(r)}</b> has a score that is not a number from 0 to 100.</li>`),
      ...thin.map(r => `<li><b>${name(r)}</b> has only one score. A second judge makes the result fairer.</li>`),
      ...far.map(r => `<li><b>${name(r)}</b>: the judges are ${Math.round(r.spread)} points apart. Worth asking them to compare notes.</li>`),
      ...(close.length ? [`<li><b>Too close to call:</b> ${close.map(name).join(', ')}. These are within half a point of the next place. A short second look settles it.</li>`] : []),
    ];
    return `<div class="card st-checks"><div class="card-header"><h3>Before you announce</h3>${items.length ? '' : '<span class="chip chip-ok">All clear</span>'}</div>
      <div class="card-body">${items.length ? `<ul>${items.join('')}</ul>` : '<p class="st-muted">Every project has two or more scores, no judges disagree by 15 points, and no places are too close to call.</p>'}</div></div>`;
  }

  function judgesCard(m) {
    const lines = m.offs.filter(x => x.scored);
    if (!lines.length) return '';
    return `<div class="card st-judges"><div class="card-header"><h3>How each judge scored</h3>
        <label class="st-toggle"><input type="checkbox" id="stAdj" ${st.adjust ? 'checked' : ''}/> Even out harder and easier judges</label></div>
      <ul class="st-jl">${lines.map(x => {
        const d = r1(x.off), w = Math.min(50, Math.abs(d) * 5);
        const say = x.n < 3 ? `Scored ${x.scored} project${x.scored === 1 ? '' : 's'}. Too few shared with other judges to compare, so no change.`
          : Math.abs(d) < 1 ? 'Close to the other judges on the same projects. No real change.'
          : `Scored about ${Math.abs(d)} points ${d > 0 ? 'higher' : 'lower'} than the judges as a group on the same projects${st.adjust ? `, so ${Math.abs(d)} is ${d > 0 ? 'taken off' : 'added to'} each of their scores` : ''}.`;
        return `<li><div class="st-jn"><b>${esc(x.j.name)}</b><span>${say}</span></div>
          <div class="st-bar" aria-hidden="true"><i class="${d > 0 ? 'up' : 'down'}" style="${d > 0 ? 'left:50%' : 'right:50%'};width:${x.n >= 3 ? w : 0}%"></i></div></li>`;
      }).join('')}</ul>
      <p class="st-muted st-pad">Some judges score every project higher or lower than others. Evening this out keeps a student from winning or losing a place because of which judge they drew.</p>
    </div>`;
  }

  function awards(m) {
    const any = m.byCat.some(c => c.list.length);
    if (!any) return '';
    return `<div class="card st-awards"><div class="card-header"><h3>Places</h3><div class="st-hdr-act">
        <button class="btn-xs" id="stCsv">Download for certificates</button><button class="btn-xs" id="stPrint">Print the awards list</button></div></div>
      <div class="st-cats">${m.byCat.filter(c => c.list.length).map(c => `<div class="st-cat"><h4>${esc(c.c)}</h4><ol>${c.list.map(r => {
        const won = r.rank <= st.places, moved = st.adjust ? r.rawRank - r.rank : 0;
        const tags = [r.close && r.rank <= st.places + 1 ? '<em class="st-tag st-tag-close">Too close to call</em>' : '',
          r.n === 1 ? '<em class="st-tag st-tag-close">One score</em>' : '',
          moved ? `<em class="st-tag" title="Place before evening out: ${r.rawRank}">${moved > 0 ? 'Up ' + moved : 'Down ' + -moved} after evening out</em>` : ''].join('');
        return `<li class="${won ? 'is-won' : ''}"><span class="st-rk">${r.rank}</span><div><b>${esc(r.p.name || 'Project ' + (r.i + 1))}</b><span>${esc(r.p.title)}</span>${tags ? `<p class="st-tags">${tags}</p>` : ''}</div>
          <span class="st-sc">${r1(r.final)}</span></li>`;
      }).join('')}</ol></div>`).join('')}</div>
    </div>`;
  }

  function render() {
    const el = o.section; if (!el) return;
    const m = model();
    el.innerHTML = `<div class="section-heading"><h2>Scores and Awards</h2><p>Type each judge’s total, then see the places for every category</p></div>
      ${setup()}
      ${st.judges.length ? enter(m) : '<div class="card"><div class="card-body st-muted">Add your judges above to start the score table.</div></div>'}
      <div class="st-grid" id="stOut">${out(m)}</div>`;
    wire(el); wireOut(el);
  }
  const out = m => `<div class="st-col">${awards(m)}</div><div class="st-col">${checks(m)}${judgesCard(m)}</div>`;
  function update(el) {
    const m = model();
    m.rows.forEach(r => { const c = el.querySelector(`[data-avg="${r.i}"]`); if (c) c.textContent = r.raw == null ? '–' : r1(r.raw); });
    const c = el.querySelector('#stCount'); if (c) c.innerHTML = countLine(m);
    el.querySelector('#stOut').innerHTML = out(m); wireOut(el);
  }

  function wire(el) {
    el.querySelector('#stAddJ').onsubmit = e => {
      e.preventDefault(); const v = el.querySelector('#stJ').value.trim();
      if (!v || st.judges.length >= 12) return;
      st.judges.push({ id: id(), name: v }); if (!st.projects.length) st.projects.push({ id: id(), name: '', title: '', cat: '' });
      save(); render(); el.querySelector('#stJ')?.focus();
    };
    el.querySelectorAll('[data-rmj]').forEach(b => b.onclick = () => {
      const j = st.judges[+b.dataset.rmj];
      if (st.projects.some(p => num(st.s[p.id + ':' + j.id]) != null) && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Remove?'; b.classList.add('is-sure'); return; }
      st.judges.splice(+b.dataset.rmj, 1); Object.keys(st.s).forEach(k => k.endsWith(':' + j.id) && delete st.s[k]); save(); render();
    });
    el.querySelectorAll('[data-places]').forEach(b => b.onclick = () => { st.places = +b.dataset.places; save(); render(); });
    el.querySelectorAll('[data-p]').forEach(f => f.onchange = () => { st.projects[+f.dataset.p][f.dataset.f] = f.value.trim(); save(); update(el); });
    el.querySelectorAll('[data-sc]').forEach(f => f.onchange = () => {
      const v = f.value.trim(); if (v === '') delete st.s[f.dataset.sc]; else st.s[f.dataset.sc] = v;
      f.classList.toggle('is-bad', v !== '' && (num(v) == null || num(v) < 0 || num(v) > 100)); save(); update(el);
    });
    el.querySelectorAll('[data-delp]').forEach(b => b.onclick = () => {
      const p = st.projects[+b.dataset.delp];
      if (st.judges.some(j => num(st.s[p.id + ':' + j.id]) != null) && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Remove?'; b.classList.add('is-sure'); return; }
      st.projects.splice(+b.dataset.delp, 1); Object.keys(st.s).forEach(k => k.startsWith(p.id + ':') && delete st.s[k]); save(); render();
    });
    el.querySelector('#stAddP')?.addEventListener('click', () => {
      const last = st.projects[st.projects.length - 1];
      st.projects.push({ id: id(), name: '', title: '', cat: last?.cat || '' }); save(); render();
      el.querySelector(`[data-p="${st.projects.length - 1}"][data-f="name"]`)?.focus();
    });
    el.querySelector('#stFill')?.addEventListener('click', async () => {
      const list = await o.students(); const have = new Set(st.projects.map(p => p.name.toLowerCase()));
      st.projects = st.projects.filter(p => p.name || p.title || st.judges.some(j => st.s[p.id + ':' + j.id] != null));
      (list || []).forEach(s => { if (s.full_name && !have.has(s.full_name.toLowerCase())) st.projects.push({ id: id(), name: s.full_name, title: s.project_title || '', cat: s.project_field || '' }); });
      save(); render();
    });
  }
  function wireOut(el) {
    el.querySelector('#stAdj')?.addEventListener('change', e => { st.adjust = e.target.checked; save(); update(el); });
    el.querySelector('#stCsv')?.addEventListener('click', csv);
    el.querySelector('#stPrint')?.addEventListener('click', print);
  }

  /* ── Outputs ── */
  function winners() {
    const m = model(), out = [];
    m.byCat.forEach(c => c.list.forEach(r => { if (r.rank <= st.places) out.push({ cat: c.c, place: PLACE[r.rank - 1] || 'Place ' + r.rank, r }); }));
    return out;
  }
  function csv() {
    const q = v => { let x = String(v ?? ''); if (/^[=+\-@\t\r]/.test(x)) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lines = [['Student', 'Project', 'Category', 'Award', 'Score'].join(',')];
    winners().forEach(w => lines.push([w.r.p.name, w.r.p.title, w.cat, w.place, r1(w.r.final)].map(q).join(',')));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = 'fair-awards.csv';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function print() {
    const m = model();
    let box = document.getElementById('stPrintBox'); if (!box) { box = document.createElement('div'); box.id = 'stPrintBox'; document.body.appendChild(box); }
    const school = o.school ? o.school() : '';
    box.innerHTML = `<div class="st-p-head"><b>FairGame</b><span>${esc(school)}</span></div>
      <h1>Awards</h1><p class="st-p-sub">Read each category from the bottom up, so first place comes last.</p>
      ${m.byCat.filter(c => c.list.length).map(c => `<h2>${esc(c.c)}</h2><table><tbody>${c.list.filter(r => r.rank <= st.places).sort((a, b) => b.rank - a.rank).map(r =>
        `<tr><th>${esc(PLACE[r.rank - 1] || 'Place ' + r.rank)}</th><td><b>${esc(r.p.name)}</b><br>${esc(r.p.title)}</td><td class="n">${r1(r.final)}</td></tr>`).join('')}</tbody></table>`).join('')}
      <p class="st-p-foot">Thank the judges by name before the first award.</p>`;
    document.body.classList.add('st-printing');
    const done = () => { document.body.classList.remove('st-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  window.FGTally = {
    stats, model,
    refresh() { if (o.section) render(); },
    mount(opts) { o = opts || {}; uid = (o.user && o.user.id) || 'demo'; load(); render(); },
  };
})();
