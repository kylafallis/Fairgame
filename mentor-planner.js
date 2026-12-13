/* ================================================================
   FairGame - mentor-planner.js

   Next Session: a plan for the mentor's next meeting with one student.
   The stage comes from the match's milestones (the first one not yet
   done), and the mentor can change it if the student has moved on.
   Each stage gives a timed agenda, questions to ask, things to watch
   for, and one sheet to look at together. The agreed next step can be
   copied straight into the Session Log.

   Nothing here writes to the database. The mentor's stage choice and
   draft next step are kept on this device only.

   mount({ user, section, getPairs, getLast(pairId) -> Promise<{date,notes}|null>,
           toLog(pairId, notes) })
   ================================================================ */
(function () {
  'use strict';

  const STAGES = [
    { key: 'topic', label: 'Question', title: 'Find a question worth testing',
      goal: 'Leave with one question the student cares about and can test with what they have.',
      agenda: [[5, 'Check in: what have they noticed or wondered about since you last talked?'],
               [15, 'Go through their list of ideas together. For each one, ask what they would measure.'],
               [7, 'Pick one, or pick two to compare before next time.'],
               [3, 'Agree one next step and when it will be done.']],
      ask: ['What made you curious about this?', 'What would you actually measure?', 'Could you run it more than once with what you have at home or at school?', 'Who would care about the answer?'],
      watch: ['A question that is really a report topic, like "How do volcanoes work?"', 'An idea that needs equipment or approvals they cannot get in time'],
      res: 'brainstorm', example: 'Narrow the list to two questions and say what each would measure' },
    { key: 'proposal', label: 'Plan', title: 'Write the plan and get it approved',
      goal: 'The plan is clear enough that their teacher can approve it without questions.',
      agenda: [[5, 'Check in: has the teacher seen the idea yet?'],
               [15, 'Read their research plan together, out loud. Stop at anything vague.'],
               [7, 'Go through the safety check and any approval forms their fair needs.'],
               [3, 'Agree one next step and when it will be done.']],
      ask: ['If I wanted to repeat your project, could I from this page?', 'What will you change, and what stays the same?', 'Which forms does your fair need before you start?', 'What is the riskiest part, and how will you make it safe?'],
      watch: ['Starting the experiment before approval, which can disqualify the project', 'Anything with people, animals, bacteria or chemicals, which needs extra forms'],
      res: 'safety-check', example: 'Send the research plan to the teacher for approval by Friday' },
    { key: 'design', label: 'Design', title: 'Design a fair test',
      goal: 'One thing changes, everything else stays the same, and there are enough trials to trust the result.',
      agenda: [[5, 'Check in: is the plan approved?'],
               [15, 'Fill in the design planner together: what changes, what is measured, what stays the same.'],
               [7, 'Count trials and materials. Is there time and money for it?'],
               [3, 'Agree one next step and when it will be done.']],
      ask: ['What is your control, and why?', 'How many times will you repeat it?', 'What could go wrong on the day you run it?', 'How will you write down what happens?'],
      watch: ['Changing two things at once', 'Only one trial per condition'],
      res: 'design-planner', example: 'Buy materials and run one practice trial' },
    { key: 'data', label: 'Data', title: 'Run it and record everything',
      goal: 'Trials are running, every entry is dated, and surprises are written down, not thrown out.',
      agenda: [[5, 'Check in: how many trials are done?'],
               [12, 'Look at their notebook or data sheet together. Are entries dated? Are units written?'],
               [10, 'Talk through anything odd. What might explain it?'],
               [3, 'Agree one next step and when it will be done.']],
      ask: ['What surprised you so far?', 'Is anything different between trials that should be the same?', 'What will you do with a result that does not fit?', 'Are you on track for the number of trials you planned?'],
      watch: ['Leaving out results that do not fit', 'A notebook filled in from memory days later'],
      res: 'lab-notebook', example: 'Finish the remaining trials and photograph the setup' },
    { key: 'board', label: 'Results', title: 'Make sense of the results and build the board',
      goal: 'The student can say in one sentence what they found, and the board shows it.',
      agenda: [[5, 'Check in: is all the data in?'],
               [12, 'Make one graph together. Ask what it shows before you say anything.'],
               [10, 'Sketch the board layout: question, method, results, conclusion.'],
               [3, 'Agree one next step and when it will be done.']],
      ask: ['In one sentence, what did you find?', 'Does it support your hypothesis? It is fine if not.', 'What would you do differently next time?', 'Which graph shows your result best?'],
      watch: ['A conclusion that claims more than the data shows', 'A board with too much text to read from a step away'],
      res: 'graph-templates', example: 'Draft the conclusion and print the main graph' },
    { key: 'competed', label: 'Fair', title: 'Get ready to explain it',
      goal: 'The student can give a short talk and answer questions calmly.',
      agenda: [[5, 'Check in: when is the fair, and is the board done?'],
               [10, 'Have them give their talk to you without stopping them.'],
               [12, 'Ask three judge questions, then talk about the answers.'],
               [3, 'Agree one next step and when it will be done.']],
      ask: ['Tell me about your project in two minutes.', 'What is the most important thing you learned?', 'What are the limits of your results?', 'Where would you take it next?'],
      watch: ['Reading the board word for word', 'Memorized answers that fall apart on a follow-up question'],
      res: 'judge-questions', example: 'Practice the talk twice with a timer, once in front of family' },
    { key: 'after', label: 'After', title: 'Look back after the fair',
      goal: 'The student knows what went well, what to change, and whether they want to go further.',
      agenda: [[5, 'Celebrate, whatever the result.'],
               [12, 'What did the judges ask? What would they answer differently now?'],
               [10, 'Talk about next steps: a regional fair, another project, or a thank-you to people who helped.'],
               [3, 'Agree how and whether you will stay in touch.']],
      ask: ['What are you proudest of?', 'What question from a judge stuck with you?', 'What would you try next year?', 'Who should we thank?'],
      watch: ['Focusing only on the score'],
      res: 'thank-you-list', example: 'Write thank-you notes to the teacher and judges' },
  ];
  const KEYS = STAGES.map(s => s.key);
  const LENGTHS = [30, 45, 60];

  let o = {}, uid = 'demo', st = { pair: null, stage: {}, len: 30, next: {} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_mplan_' + uid) || '{}')); } catch (e) {} };
  const save = () => { try { localStorage.setItem('fg_mplan_' + uid, JSON.stringify(st)); } catch (e) {} };

  function autoStage(p) {
    const m = p.milestones || {};
    const k = KEYS.slice(0, 6).find(k => !m[k]);
    return k || 'after';
  }
  const stageOf = p => st.stage[p.id] || autoStage(p);
  const pairs = () => (o.getPairs ? o.getPairs() : []).filter(p => p.status === 'active');

  // Stretch a 30-minute agenda to the chosen length. The opening and
  // closing stay short; the extra time goes to the main activity.
  function scale(agenda, len) {
    const extra = len - agenda.reduce((a, [m]) => a + m, 0);
    const mid = agenda.slice(1, -1).reduce((a, [m]) => a + m, 0);
    const mins = agenda.map(([m], i) => (i === 0 || i === agenda.length - 1) ? m : m + Math.round(extra * m / mid / 5) * 5);
    mins[1] += len - mins.reduce((a, b) => a + b, 0);
    let t = 0;
    return agenda.map(([, txt], i) => { const a = t; t += mins[i]; return { from: a, to: t, txt }; });
  }

  async function render() {
    const el = o.section; if (!el) return;
    const list = pairs();
    if (!list.length) {
      el.innerHTML = head() + `<div class="card"><div class="card-body"><p class="mpl-empty">Once you are matched with a student, a plan for each session shows here.</p></div></div>`;
      return;
    }
    if (!list.some(p => p.id === st.pair)) st.pair = list[0].id;
    const p = list.find(x => x.id === st.pair);
    const key = stageOf(p), s = STAGES.find(x => x.key === key), auto = autoStage(p);
    const res = window.FG_RESOURCES && FG_RESOURCES.byId[s.res];
    const rows = scale(s.agenda, st.len);
    const idx = KEYS.indexOf(key);

    el.innerHTML = head() + `
      ${list.length > 1 ? `<div class="mpl-who" role="tablist" aria-label="Student">${list.map(x => `
        <button role="tab" aria-selected="${x.id === p.id}" class="mpl-who-b${x.id === p.id ? ' on' : ''}" data-pair="${esc(x.id)}">
          <b>${esc(x.student_name)}</b><span>${esc(STAGES.find(y => y.key === stageOf(x)).label)}</span></button>`).join('')}</div>` : ''}
      <div class="mpl-grid">
        <div class="card mpl-plan">
          <div class="mpl-head">
            <div class="mpl-kicker">${esc(p.student_name)}${p.topic ? ' · ' + esc(p.topic) : ''}</div>
            <h3>${esc(s.title)}</h3>
            <p>${esc(s.goal)}</p>
          </div>
          <ol class="mpl-track" aria-label="Where ${esc(p.student_name)} is">${STAGES.map((x, i) => `
            <li class="${i < idx ? 'done' : i === idx ? 'now' : ''}"><button data-stage="${x.key}" aria-pressed="${i === idx}" title="${esc(x.title)}">${esc(x.label)}</button></li>`).join('')}</ol>
          <p class="mpl-note">${key === auto
            ? 'Picked from the milestones FairGame has for this match. Tap another stage if they have moved on.'
            : `You moved this from ${esc(STAGES.find(x => x.key === auto).label)}. <button class="mpl-link" data-reset="1">Go back to the milestones</button>`}</p>
          <div class="mpl-len"><span>Session length</span>${LENGTHS.map(n => `<button data-len="${n}" aria-pressed="${n === st.len}" class="${n === st.len ? 'on' : ''}">${n} min</button>`).join('')}</div>
          <ol class="mpl-agenda">${rows.map(r => `<li><time>${r.from}–${r.to} min</time><span>${esc(r.txt)}</span></li>`).join('')}</ol>
          <div class="mpl-last" id="mplLast"></div>
        </div>
        <div class="mpl-side">
          <div class="card">
            <div class="card-header"><h3>Questions to ask</h3></div>
            <ul class="mpl-ask">${s.ask.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
            <div class="mpl-tip">Ask, then wait. The student should do most of the talking, and most of the fixing.</div>
          </div>
          <div class="card">
            <div class="card-header"><h3>Watch for</h3></div>
            <ul class="mpl-watch">${s.watch.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
            ${res ? `<a class="mpl-res" href="${esc(res.h)}" target="_blank" rel="noopener"><span>Look at together</span><b>${esc(res.t)}</b></a>` : ''}
          </div>
        </div>
      </div>
      <div class="card mpl-close">
        <div class="card-body">
          <label for="mplNext" class="form-label">The next step you agree on</label>
          <div class="mpl-close-row">
            <input id="mplNext" type="text" maxlength="200" value="${esc(st.next[p.id] || '')}" placeholder="For example: ${esc(s.example)}"/>
            <button class="btn-primary" id="mplLog">Use as my session notes</button>
          </div>
          <p class="mpl-small">This fills in the Session Log for ${esc(p.student_name)}. You add the date and hours there.</p>
        </div>
      </div>`;

    el.querySelectorAll('[data-pair]').forEach(b => b.onclick = () => { st.pair = b.dataset.pair; save(); render(); });
    el.querySelectorAll('[data-stage]').forEach(b => b.onclick = () => {
      if (b.dataset.stage === auto) delete st.stage[p.id]; else st.stage[p.id] = b.dataset.stage;
      save(); render();
    });
    el.querySelector('[data-reset]')?.addEventListener('click', () => { delete st.stage[p.id]; save(); render(); });
    el.querySelectorAll('[data-len]').forEach(b => b.onclick = () => { st.len = +b.dataset.len; save(); render(); });
    const inp = el.querySelector('#mplNext');
    let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.next[p.id] = inp.value.trim(); save(); }, 400); };
    el.querySelector('#mplLog').onclick = () => {
      const next = inp.value.trim();
      const step = next && /^[A-Z][a-z]/.test(next) ? next[0].toLowerCase() + next.slice(1) : next;
      const notes = `Worked on: ${s.title.toLowerCase()}.` + (step ? ` Next step: ${step}.`.replace(/\.\.$/, '.') : '');
      o.toLog && o.toLog(p.id, notes);
    };

    const box = el.querySelector('#mplLast');
    try {
      const last = o.getLast ? await o.getLast(p.id) : null;
      if (box.isConnected) box.innerHTML = last
        ? `<b>Last time${last.date ? ', ' + esc(new Date(last.date + 'T00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })) : ''}</b><p>${esc(last.notes || 'No notes were written.')}</p><span>Start by asking how that went.</span>`
        : `<b>First session</b><p>Spend the first few minutes getting to know each other: their classes, what they like, and how they like to work.</p>`;
    } catch (e) { box.innerHTML = ''; }
  }

  function head() {
    return `<div class="section-heading"><h2>Next Session</h2><p>A plan for your next meeting, based on where your student is</p></div>`;
  }

  window.FGMentorPlanner = {
    stages: STAGES, autoStage, scale,
    mount(opts) { o = opts || {}; uid = (o.user && o.user.id) || 'demo'; load(); render(); },
    refresh: render,
  };
})();
