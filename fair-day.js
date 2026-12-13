/* FairGame teacher Fair Day planner.
   From the number of projects, judges, judges per project and minutes per
   visit, it works out how long judging takes, builds the day's schedule and
   splits the projects among the judges. Settings are kept in this browser. */
(function () {
  const BLOCK = 90, BREAK = 10;           // judging runs in blocks of up to 90 minutes, with a short break
  let root, key, get = () => ({}), s;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clock = m => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return ((h + 11) % 12 + 1) + ':' + String(mm).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); };
  const dur = m => { const h = Math.floor(m / 60), mm = Math.round(m % 60); return h ? h + ' hr' + (h > 1 ? 's' : '') + (mm ? ' ' + mm + ' min' : '') : mm + ' min'; };
  const toMin = t => { const [h, m] = String(t || '8:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

  function load() {
    const d = get() || {};
    try { s = JSON.parse(localStorage.getItem(key)) || {}; } catch { s = {}; }
    s.projects = s.projects || d.projects || 30;
    s.judges = s.judges || d.judges || 6;
    s.per = [2, 3].includes(s.per) ? s.per : 2;
    s.visit = [8, 10, 12].includes(s.visit) ? s.visit : 10;
    s.start = s.start || '08:00';
    s.awards = s.awards === 'later' ? 'later' : 'same';
  }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(s)); } catch {} };

  /* ── The numbers ── */
  function plan(o) {
    const P = Math.max(1, o.projects | 0), J = Math.max(1, o.judges | 0), r = Math.min(o.per, J);
    const visits = P * r, most = Math.ceil(visits / J);
    const judging = most * o.visit;
    const blocks = Math.max(1, Math.ceil(judging / BLOCK));
    const judgingWithBreaks = judging + (blocks - 1) * BREAK;
    // How many judges keep everyone's judging under two and a half hours.
    const need = Math.ceil(visits / Math.floor(150 / o.visit));
    // Each project goes to the r judges with the fewest projects so far; ties go to the judge who has
    // shared the fewest projects with the judges already picked. Loads stay even and every pair of
    // judges overlaps about equally, which makes their scores easier to compare.
    const lists = Array.from({ length: J }, () => []), load = Array(J).fill(0);
    const met = Array.from({ length: J }, () => Array(J).fill(0));
    for (let p = 0; p < P; p++) {
      const pick = [];
      for (let k = 0; k < r; k++) {
        let best = -1, bk = null;
        for (let j = 0; j < J; j++) {
          if (pick.includes(j)) continue;
          const key = [load[j], pick.reduce((a, q) => a + met[j][q], 0), (j - p % J + J) % J];
          if (!bk || key[0] < bk[0] || (key[0] === bk[0] && (key[1] < bk[1] || (key[1] === bk[1] && key[2] < bk[2])))) { best = j; bk = key; }
        }
        pick.forEach(q => { met[best][q]++; met[q][best]++; });
        pick.push(best); load[best]++; lists[best].push(p + 1);
      }
    }
    return { P, J, r, visits, most, judging, blocks, judgingWithBreaks, need, lists, short: o.per > J };
  }

  function schedule(o, x) {
    const out = []; let t = toMin(o.start);
    const add = (len, what, note, who) => { out.push({ at: t, len, what, note, who }); t += len; };
    add(45, 'Students arrive and set up boards', 'Tables numbered 1 to ' + x.P + '. Check each board against the display and safety rules.', 'Students, volunteers');
    out.push({ at: t - 30, len: 30, what: 'Judges check in', note: 'Name tags, score sheets and table lists. Walk through the rubric together and score one sample project as a group.', who: 'Judges', side: true });
    let left = x.judging;
    for (let b = 1; b <= x.blocks; b++) {
      const len = Math.min(BLOCK, left); left -= len;
      add(len, x.blocks > 1 ? 'Judging, part ' + b + ' of ' + x.blocks : 'Judging',
        b === 1 ? 'About ' + o.visit + ' minutes a project: the student talks, the judge asks questions, then scores before moving on.' : 'Judges continue down their table lists.', 'Judges, students at boards');
      if (b < x.blocks) add(BREAK, 'Short break', 'Water and a stretch for judges and students.', 'Everyone');
    }
    add(40, 'Scores in and ranked', 'Judges hand in sheets. Two people total each project and check that no project is missing a score.', 'Judges, scoring team');
    out.push({ at: t - 40, len: 40, what: 'Families and visitors walk the fair', note: 'Students stay at their boards to talk about their work.', who: 'Students, families', side: true });
    if (o.awards === 'same') add(30, 'Awards', 'Thank the judges by name before the first award.', 'Everyone');
    add(20, 'Clean up', 'Boards go home with students or into storage for the next fair.', 'Students, volunteers');
    return { rows: out.sort((a, b) => a.at - b.at || (a.side ? 1 : -1)), end: t };
  }

  /* ── Drawing ── */
  function chips(name, opts, val) {
    return `<div class="fd-seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(v) === String(val)}" data-set="${name}" data-v="${v}">${l}</button>`).join('')}</div>`;
  }

  function render() {
    if (!root) return;
    const d = get() || {}, x = plan(s), day = schedule(s, x);
    const long = x.judging > 150;
    const msg = x.short
      ? `<b>You need at least ${s.per} judges</b> for every project to be seen by ${s.per}. With ${x.J}, each project gets ${x.r}.`
      : long
        ? `<b>Each judge sees up to ${x.most} projects, about ${dur(x.judging)} of judging.</b> That is a long day. With ${x.need} judges it would be under two and a half hours, so ${x.need - x.J} more would help.`
        : `<b>Each judge sees up to ${x.most} projects, about ${dur(x.judging)} of judging.</b> That is a comfortable load.`;
    root.innerHTML = `
      <div class="section-heading flex justify-between items-center" style="flex-wrap:wrap;gap:12px;">
        <div><h2>Fair Day</h2><p>Set your numbers and get a schedule and a table list for every judge.</p></div>
        <button class="btn-primary" type="button" data-act="print">Print run sheet</button>
      </div>
      <div class="card fd-inputs">
        <div class="fd-field"><label for="fdProjects">Projects</label><input id="fdProjects" type="number" min="1" max="500" value="${x.P}" data-num="projects">
          ${d.projectsNote ? `<small>${esc(d.projectsNote)}</small>` : ''}</div>
        <div class="fd-field"><label for="fdJudges">Judges</label><input id="fdJudges" type="number" min="1" max="200" value="${x.J}" data-num="judges"></div>
        <div class="fd-field"><span class="fd-label">Judges per project</span>${chips('per', [[2, '2'], [3, '3']], s.per)}</div>
        <div class="fd-field"><span class="fd-label">Minutes per project</span>${chips('visit', [[8, '8'], [10, '10'], [12, '12']], s.visit)}</div>
        <div class="fd-field"><label for="fdStart">Students arrive</label><input id="fdStart" type="time" value="${esc(s.start)}" data-time="start"></div>
        <div class="fd-field"><span class="fd-label">Awards</span>${chips('awards', [['same', 'Same day'], ['later', 'Another day']], s.awards)}</div>
      </div>
      <div class="fd-load${long || x.short ? ' is-tight' : ''}">${msg}</div>
      <div class="fd-grid">
        <div class="card">
          <div class="card-header"><h3>Schedule${d.date ? ' for ' + esc(d.date) : ''}</h3><span class="fd-span">${clock(toMin(s.start))} to ${clock(day.end)}</span></div>
          <ol class="fd-day">${day.rows.map(r => `
            <li class="${r.side ? 'is-side' : ''}">
              <time>${clock(r.at)}</time>
              <div><b>${esc(r.what)}</b> <span class="fd-len">${dur(r.len)}</span><p>${esc(r.note)}</p><small>${esc(r.who)}</small></div>
            </li>`).join('')}</ol>
        </div>
        <div class="card">
          <div class="card-header"><h3>Table lists</h3><span class="fd-span">${x.visits} visits in all</span></div>
          <div class="fd-lists">${x.lists.map((l, i) => `
            <div class="fd-judge"><div class="fd-judge-top"><b>Judge ${i + 1}</b><span>${l.length} projects, ${dur(l.length * s.visit)}</span></div>
              <div class="fd-tables">${l.map(n => `<span>${n}</span>`).join('')}</div></div>`).join('')}</div>
          <p class="fd-note">Every project is seen by ${x.r} different judge${x.r === 1 ? '' : 's'}. Write each judge's name next to their number on the printed sheet, and give judges with the right background the tables in their field if you can.</p>
        </div>
      </div>`;
    wire();
  }

  function wire() {
    root.querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
      const k = b.dataset.set; s[k] = k === 'awards' ? b.dataset.v : +b.dataset.v; save(); render();
    });
    root.querySelectorAll('[data-num]').forEach(i => i.onchange = () => {
      const v = Math.round(+i.value); if (v > 0) { s[i.dataset.num] = Math.min(+i.max, v); save(); } render();
    });
    root.querySelectorAll('[data-time]').forEach(i => i.onchange = () => { if (i.value) { s.start = i.value; save(); render(); } });
    root.querySelector('[data-act=print]').onclick = print;
  }

  function print() {
    const d = get() || {}, x = plan(s), day = schedule(s, x);
    let sheet = document.getElementById('fdPrint');
    if (!sheet) { sheet = document.createElement('div'); sheet.id = 'fdPrint'; document.body.appendChild(sheet); }
    sheet.innerHTML = `
      <div class="fd-p-head"><img src="/files/brand/fairgame-logo-forestgreen.svg" alt="" width="36" height="36"><div><b>${esc(d.school || 'Science fair')} run sheet</b><span>${esc(d.date || '')}${d.date ? ' &middot; ' : ''}${x.P} projects &middot; ${x.J} judges &middot; ${x.r} judges per project</span></div></div>
      <h2>Schedule</h2>
      <table><tbody>${day.rows.map(r => `<tr class="${r.side ? 'is-side' : ''}"><td>${clock(r.at)}</td><td><b>${esc(r.what)}</b> (${dur(r.len)})<br>${esc(r.note)}</td><td>${esc(r.who)}</td></tr>`).join('')}</tbody></table>
      <h2>Table lists</h2>
      <table class="fd-p-lists"><thead><tr><th>Judge</th><th>Name</th><th>Tables</th></tr></thead><tbody>
        ${x.lists.map((l, i) => `<tr><td>${i + 1}</td><td class="fd-p-blank"></td><td>${l.join(', ')}</td></tr>`).join('')}</tbody></table>
      <p class="fd-p-note">Made with the FairGame teacher portal. fairgameinitiative.org</p>`;
    document.body.classList.add('fd-printing');
    const done = () => { document.body.classList.remove('fd-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  window.FGFairDay = {
    plan, schedule,
    mount({ user, section, defaults }) {
      root = section; get = defaults || get;
      key = 'fg_fairday_' + (user && user.id ? user.id : 'guest');
      load(); render();
    },
    refresh() { if (!root) return; const keep = JSON.stringify(s); load(); if (JSON.stringify(s) !== keep) save(); render(); },
  };
})();
