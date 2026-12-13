/* FairGame student ambassador Club Meetings.
   A ready 45-minute plan for each club meeting in season order, attendance
   for each meeting, and a list of club members to check in with, built from
   the My Students list. Kept in this browser. */
(function () {
  const PLANS = [
    { id: 'kickoff', t: 'Kickoff: what a science fair is', goal: 'Everyone leaves knowing what the season looks like and wanting to start.',
      agenda: [[10, 'Welcome, names, and one thing each person is curious about'], [15, 'Look at two past projects together. What question did each one ask?'], [15, 'Walk through the season calendar and the fair date'], [5, 'Sign up for the club list and pick the next meeting time']],
      bring: ['Sign-up sheet', 'Two printed past projects or photos', 'The fair date from your teacher'], res: 'project-calendars' },
    { id: 'question', t: 'Finding a question', goal: 'Each member leaves with three questions they could test.',
      agenda: [[5, 'Warm up: list things you noticed this week that surprised you'], [20, 'Work through the brainstorming worksheet in pairs'], [15, 'Share questions. The group asks: can you measure it, and can you test it at home or school?'], [5, 'Everyone circles a favorite to bring next time']],
      bring: ['A Topic Brainstorming Worksheet for each person', 'Sticky notes'], res: 'brainstorm', skipWhen: 'titles' },
    { id: 'hypothesis', t: 'From question to hypothesis', goal: 'Each member writes an if-then-because hypothesis for their question.',
      agenda: [[5, 'Read one sample hypothesis aloud and take it apart together'], [15, 'Write a first hypothesis on the worksheet'], [15, 'Swap with a partner: is it testable, and does it name what changes?'], [10, 'Rewrite and share one with the group']],
      bring: ['A Hypothesis Worksheet for each person', 'Pencils'], res: 'hypothesis' },
    { id: 'design', t: 'Planning the experiment', goal: 'Everyone names their variables, what stays the same, and how many trials.',
      agenda: [[10, 'Quick game: spot the variable in three silly experiments'], [20, 'Fill in the experiment planner'], [10, 'Check materials and safety: does anything need an adult or an approval form?'], [5, 'Set a start date for the first trial']],
      bring: ['Experimental Design Planner', 'Safety Check and Risk Assessment'], res: 'design-planner' },
    { id: 'data', t: 'Data day: tables and graphs', goal: 'Everyone turns their numbers into a clear table and one graph.',
      agenda: [[10, 'Show a messy graph and a clear one. What makes the difference?'], [20, 'Build a data table and pick the right graph type'], [10, 'Pairs check each other: are the axes labeled with units?'], [5, 'List what is still missing']],
      bring: ['Graph and Chart Templates', 'Laptops or graph paper', 'Data from trials so far'], res: 'graph-templates' },
    { id: 'board', t: 'Board building night', goal: 'Every board has a layout and a title, even if it is not finished.',
      agenda: [[5, 'Look at the board template and the checklist together'], [30, 'Lay out sections with paper before gluing anything'], [10, 'Walk around and leave one sticky note of praise and one question on each board']],
      bring: ['Trifold boards', 'Glue sticks and scissors', 'Display Board Checklist'], res: 'board-checklist' },
    { id: 'mock', t: 'Mock judging', goal: 'Everyone gives their talk once and answers two judge questions.',
      agenda: [[5, 'Explain how judges score and what they look for'], [30, 'Groups of three: one talks, one judges, one times. Rotate.'], [10, 'Each person writes down one thing to fix before the fair']],
      bring: ['The Anticipated Q&A Flashcards', 'A timer, or the Practice Room in the student portal'], res: 'qa-flashcards' },
    { id: 'after', t: 'After the fair', goal: 'The club celebrates, writes down what worked, and plans next year.',
      agenda: [[10, 'Celebrate: everyone shares their favorite moment'], [15, 'What worked and what to change, written on the board'], [15, 'Thank-you notes to judges, mentors and teachers'], [5, 'Who wants to lead next year?']],
      bring: ['Thank-you cards', 'Snacks if allowed'], res: 'thank-you-list' },
  ];

  let root, key, store, students = () => [];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const nice = d => { const t = new Date(d + 'T00:00:00'); return isNaN(t) ? d : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

  function load() {
    try { store = JSON.parse(localStorage.getItem(key)) || {}; } catch { store = {}; }
    store.held = store.held || {}; store.att = store.att || {};
  }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(store)); } catch {} };

  /* The plan to show: the one picked by hand, or the first not yet held.
     Finding a question is skipped once most members already have a project title. */
  function suggested() {
    const list = students(), titled = list.filter(s => s.project_title).length;
    const most = list.length && titled / list.length >= 0.75;
    return PLANS.find(p => !store.held[p.id] && !(p.skipWhen === 'titles' && most)) || PLANS[PLANS.length - 1];
  }
  const current = () => PLANS.find(p => p.id === store.pick && !store.held[p.id]) || suggested();

  function checkins() {
    const list = students(), meetings = Object.keys(store.att).sort().slice(-3);
    const groups = [
      { t: 'Still picking a topic', who: list.filter(s => !s.project_title), tip: 'Sit with them at the next meeting and go through the brainstorming worksheet.' },
      { t: 'Paperwork not in yet', who: list.filter(s => (s.paperwork_status || 'pending') === 'pending'), tip: 'Remind them which forms their teacher needs, and by when.' },
      { t: 'No mentor yet', who: list.filter(s => !s.mentor_id), tip: 'They can ask for one from their student portal, or you can tell your teacher.' },
    ];
    if (meetings.length >= 2) groups.push({ t: 'Missed the last ' + meetings.length + ' meetings', who: list.filter(s => meetings.every(d => !(store.att[d] || []).includes(s.id))), tip: 'A friendly message asking how their project is going is often enough.' });
    return groups.filter(g => g.who.length);
  }

  function render() {
    if (!root) return;
    const p = current(), list = students(), date = store.date || today(), here = store.att[date] || [];
    const res = window.FG_RESOURCES && FG_RESOURCES.byId[p.res];
    let at = 0;
    const heldCount = Object.keys(store.held).length;
    const groups = checkins();
    root.innerHTML = `
      <div class="section-heading"><h2>Club Meetings</h2><p>A ready plan for each meeting, attendance, and who to check in with.</p></div>
      <div class="cm-grid">
        <div class="card cm-plan">
          <div class="cm-plan-head">
            <div><div class="cm-kicker">Meeting ${PLANS.indexOf(p) + 1} of ${PLANS.length} &middot; 45 minutes</div><h3>${esc(p.t)}</h3><p>${esc(p.goal)}</p></div>
          </div>
          <ol class="cm-agenda">${p.agenda.map(([m, what]) => { const row = `<li><time>${at}&ndash;${at + m} min</time><span>${esc(what)}</span></li>`; at += m; return row; }).join('')}</ol>
          <div class="cm-bring"><b>Bring</b><ul>${p.bring.map(b => `<li>${esc(b)}</li>`).join('')}</ul></div>
          ${res ? `<a class="cm-res" href="${esc(res.h)}" target="_blank" rel="noopener"><span>Print for this meeting</span><b>${esc(res.t)}</b></a>` : ''}
        </div>
        <div class="card cm-att">
          <div class="card-header"><h3>Attendance</h3><span class="cm-count">${here.length} of ${list.length} here</span></div>
          <div class="cm-att-body">
            <label class="cm-date">Meeting date <input type="date" value="${esc(date)}" data-act="date"></label>
            ${list.length ? `<ul class="cm-people">${list.map(s => `<li><label><input type="checkbox" data-sid="${esc(s.id)}" ${here.includes(s.id) ? 'checked' : ''}><span>${esc(s.full_name)}</span></label></li>`).join('')}</ul>`
              : '<p class="cm-empty">Add club members in My Students and they will show here.</p>'}
            <button class="btn-primary" type="button" data-act="held">Mark this meeting as held</button>
            <p class="cm-small">This moves the plan to the next meeting. ${heldCount ? heldCount + ' held so far.' : ''}</p>
          </div>
        </div>
      </div>
      <div class="card cm-check">
        <div class="card-header"><h3>Who to check in with</h3></div>
        ${groups.length ? `<div class="cm-groups">${groups.map(g => `
          <div class="cm-group"><b>${esc(g.t)}</b><span class="cm-n">${g.who.length}</span>
            <p class="cm-names">${g.who.map(s => esc(s.full_name)).join(', ')}</p><p class="cm-small">${esc(g.tip)}</p></div>`).join('')}</div>`
          : '<p class="cm-empty" style="padding:16px 22px;">Everyone has a topic, a mentor and their paperwork in. Nice work.</p>'}
      </div>
      <div class="card cm-lib">
        <div class="card-header"><h3>All meeting plans</h3></div>
        <ol class="cm-lib-list">${PLANS.map((x, i) => `
          <li class="${x.id === p.id ? 'is-now' : ''}${store.held[x.id] ? ' is-held' : ''}">
            <span class="cm-lib-n">${i + 1}</span><span class="cm-lib-t">${esc(x.t)}</span>
            ${store.held[x.id] ? `<span class="cm-lib-s">Held ${nice(store.held[x.id])}</span><button class="btn-xs" type="button" data-undo="${x.id}">Undo</button>`
              : x.id === p.id ? '<span class="cm-lib-s">Showing now</span>' : `<button class="btn-xs" type="button" data-pick="${x.id}">Use this plan</button>`}
          </li>`).join('')}</ol>
      </div>`;
    wire(p, date);
  }

  function wire(p, date) {
    root.querySelector('[data-act=date]').onchange = e => { if (e.target.value) { store.date = e.target.value; save(); render(); } };
    root.querySelectorAll('[data-sid]').forEach(c => c.onchange = () => {
      const set = new Set(store.att[date] || []); c.checked ? set.add(c.dataset.sid) : set.delete(c.dataset.sid);
      store.att[date] = [...set]; save();
      root.querySelector('.cm-count').textContent = set.size + ' of ' + students().length + ' here';
    });
    root.querySelector('[data-act=held]').onclick = () => { store.held[p.id] = date; store.pick = null; store.att[date] = store.att[date] || []; store.date = null; save(); render(); };
    root.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { store.pick = b.dataset.pick; save(); render(); root.scrollIntoView?.({ block: 'start' }); });
    root.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { delete store.held[b.dataset.undo]; save(); render(); });
  }

  window.FGClubMeetings = {
    plans: PLANS,
    mount({ user, section, getStudents }) {
      root = section; students = getStudents || students;
      key = 'fg_club_' + (user && user.id ? user.id : 'guest');
      load(); render();
    },
    refresh: () => render(),
  };
})();
