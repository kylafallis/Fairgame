/* FairGame student Practice Room.
   Two tools: a talk timer that walks a student through the six parts of a
   fair presentation, and the twelve questions judges ask most, with a place
   to keep notes for each answer. Everything is saved in this browser only. */
(function () {
  const PARTS = [
    { t: 'Opening',                          s: 20, p: 'My name is ____. My project asks ____. I chose it because ____.' },
    { t: 'The question and why it matters',  s: 30, p: 'Explain the problem behind your question and who would care about the answer.' },
    { t: 'What I did',                       s: 60, p: 'Name your independent variable, your dependent variable, what you kept the same, and how many trials you ran.' },
    { t: 'What I found',                     s: 60, p: 'Give your key numbers out loud. Point to your graph while you say them.' },
    { t: 'What it means',                    s: 45, p: 'Say whether your results supported your hypothesis, and what the result suggests.' },
    { t: 'What I would do next',             s: 25, p: 'One thing you would improve and one follow-up experiment.' },
  ];
  const QUESTIONS = [
    'Why did you choose this topic?',
    'Can you explain your hypothesis?',
    'What were your variables, and how did you control them?',
    'How many trials did you run, and why that many?',
    'What surprised you about your results?',
    'Did your results support your hypothesis?',
    'What other factors might have affected your results?',
    'How confident are you in your conclusions?',
    'If you could do it again, what would you change?',
    'What would be your next step in this research?',
    'How does your project relate to real-world uses?',
    'What did you learn that you did not expect?',
  ];
  const LENGTHS = { full: { label: '4 minutes', k: 1 }, short: { label: '2 minutes', k: 0.5 } };

  let root, key, state, timer = null;
  const run = { on: false, part: 0, used: [], started: 0, banked: 0, done: false };

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const target = i => PARTS[i].s * LENGTHS[state.len].k * 1000;
  const total = () => PARTS.reduce((a, _, i) => a + target(i), 0);

  function load() {
    try { state = JSON.parse(localStorage.getItem(key)) || {}; } catch { state = {}; }
    state.len = state.len in LENGTHS ? state.len : 'full';
    state.tab = state.tab === 'qa' ? 'qa' : 'talk';
    state.notes = Array.isArray(state.notes) ? state.notes : [];
    state.runs = Array.isArray(state.runs) ? state.runs : [];
    state.q = Math.min(Math.max(0, state.q | 0), QUESTIONS.length - 1);
  }
  const save = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch {} window.FGMyPlan?.refresh(); };

  function elapsed() { return run.banked + (run.on ? Date.now() - run.started : 0); }

  /* ── Shell ── */
  function render() {
    const practiced = state.notes.filter(n => n && n.trim()).length;
    const best = state.runs.filter(r => r.len === state.len).sort((a, b) => Math.abs(a.ms - a.target) - Math.abs(b.ms - b.target))[0];
    root.innerHTML = `
      <div class="section-heading">
        <h2>Practice Room</h2>
        <p>Rehearse your talk part by part, then work through the questions judges ask most.</p>
      </div>
      <div class="pr-stats">
        <div><b>${state.runs.length}</b><span>practice run${state.runs.length === 1 ? '' : 's'}</span></div>
        <div><b>${best ? mmss(best.ms) : '-'}</b><span>closest to ${mmss(total())}</span></div>
        <div><b>${practiced} of ${QUESTIONS.length}</b><span>questions with notes</span></div>
      </div>
      <div class="pr-tabs" role="tablist" aria-label="Practice tools">
        <button role="tab" id="prTabTalk" aria-selected="${state.tab === 'talk'}" aria-controls="prPanel" data-tab="talk">Talk timer</button>
        <button role="tab" id="prTabQa" aria-selected="${state.tab === 'qa'}" aria-controls="prPanel" data-tab="qa">Judge questions</button>
      </div>
      <div id="prPanel" role="tabpanel" aria-labelledby="${state.tab === 'talk' ? 'prTabTalk' : 'prTabQa'}"></div>`;
    root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; save(); render(); });
    state.tab === 'talk' ? renderTalk() : renderQa();
  }

  /* ── Talk timer ── */
  function bar() {
    const sum = total();
    return `<div class="pr-bar" aria-hidden="true">${PARTS.map((p, i) => {
      const w = (target(i) / sum * 100).toFixed(2);
      const cls = i < run.part || run.done ? 'is-done' : i === run.part && (run.on || run.banked) ? 'is-now' : '';
      let fill = 0;
      if (i < run.used.length) fill = 100;
      else if (i === run.part && !run.done) fill = Math.min(100, elapsed() / target(i) * 100);
      // A finished part is flagged when it ran a quarter or more over; the part being spoken is flagged once it passes its time.
      const over = i < run.used.length ? run.used[i] > target(i) * 1.25 : i === run.part && !run.done && elapsed() > target(i);
      return `<div class="pr-seg ${cls}${over ? ' is-over' : ''}" style="width:${w}%"><i style="width:${fill}%"></i><span>${esc(p.t)}</span></div>`;
    }).join('')}</div>`;
  }

  function renderTalk() {
    const panel = root.querySelector('#prPanel');
    if (run.done) return renderResults(panel);
    const i = run.part, p = PARTS[i], ms = elapsed(), left = target(i) - ms;
    const fresh = !run.on && !run.banked && i === 0;
    panel.innerHTML = `
      <div class="card pr-talk">
        <div class="pr-talk-top">
          <div class="pr-len" role="radiogroup" aria-label="Talk length">
            ${Object.entries(LENGTHS).map(([k, v]) => `<button role="radio" aria-checked="${state.len === k}" data-len="${k}" ${fresh ? '' : 'disabled'}>${v.label}</button>`).join('')}
          </div>
          <span class="pr-step">Part ${i + 1} of ${PARTS.length}</span>
        </div>
        ${bar()}
        <div class="pr-now">
          <div>
            <div class="pr-kicker">${mmss(target(i))} for this part</div>
            <h3>${esc(p.t)}</h3>
            <p class="pr-prompt">${esc(p.p)}</p>
          </div>
          <div class="pr-clock${left < 0 ? ' is-over' : left < 5000 && run.on ? ' is-near' : ''}" aria-live="off">
            <b id="prClock">${left < 0 ? '+' + mmss(-left) : mmss(left)}</b>
            <span>${left < 0 ? 'over' : 'left'}</span>
          </div>
        </div>
        <div class="pr-actions">
          <button class="btn-primary" data-act="go">${run.on ? 'Pause' : fresh ? 'Start talking' : 'Keep going'}</button>
          <button class="btn-outline" data-act="next" ${fresh ? 'disabled' : ''}>${i === PARTS.length - 1 ? 'Finish' : 'Next part'}</button>
          ${fresh ? '' : '<button class="btn-ghost" data-act="reset">Start over</button>'}
          <span class="pr-keys">Space starts and pauses. N moves to the next part.</span>
        </div>
      </div>
      <p class="pr-foot">Want it on paper? The <a href="/files/students/fairgame-presentation-practice-script.pdf" target="_blank" rel="noopener">Presentation Practice Script</a> has the same six parts with space to write your lines.</p>`;
    panel.querySelectorAll('[data-len]').forEach(b => b.onclick = () => { state.len = b.dataset.len; save(); render(); });
    panel.querySelector('[data-act=go]').onclick = toggle;
    panel.querySelector('[data-act=next]').onclick = next;
    panel.querySelector('[data-act=reset]')?.addEventListener('click', reset);
  }

  function tick() {
    const clock = root.querySelector('#prClock');
    if (!clock) return;
    const left = target(run.part) - elapsed();
    // Redraw fully when the clock crosses a threshold, otherwise just the numbers and the bar fill.
    const wrap = clock.parentElement, over = left < 0, near = left < 5000 && !over;
    if (wrap.classList.contains('is-over') !== over || wrap.classList.contains('is-near') !== near) return renderTalk();
    clock.textContent = over ? '+' + mmss(-left) : mmss(left);
    const seg = root.querySelectorAll('.pr-seg')[run.part];
    if (seg) seg.querySelector('i').style.width = Math.min(100, elapsed() / target(run.part) * 100) + '%';
  }

  function toggle() {
    if (run.on) { run.banked = elapsed(); run.on = false; clearInterval(timer); }
    else { run.started = Date.now(); run.on = true; timer = setInterval(tick, 250); }
    renderTalk();
  }
  function next() {
    if (!run.on && !run.banked) return;
    run.used.push(elapsed());
    run.banked = 0; run.started = Date.now();
    if (run.part === PARTS.length - 1) {
      run.on = false; clearInterval(timer); run.done = true;
      const ms = run.used.reduce((a, b) => a + b, 0);
      state.runs.unshift({ at: Date.now(), len: state.len, ms, target: total(), parts: run.used.slice() });
      state.runs = state.runs.slice(0, 20); save();
      return render();
    }
    run.part++;
    renderTalk();
  }
  function reset() { clearInterval(timer); Object.assign(run, { on: false, part: 0, used: [], started: 0, banked: 0, done: false }); render(); }

  function renderResults(panel) {
    const ms = run.used.reduce((a, b) => a + b, 0), goal = total(), diff = ms - goal;
    const worst = run.used.map((u, i) => ({ i, d: u - target(i) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
    const tip = Math.abs(diff) <= 15000
      ? 'That is close enough to your time. Next, try it with a friend who asks you a question at the end.'
      : `The part to work on is ${PARTS[worst.i].t.toLowerCase()}, which ran ${mmss(Math.abs(worst.d))} ${worst.d > 0 ? 'long' : 'short'}.`;
    const prev = state.runs.filter(r => r.len === state.len).slice(1, 4);
    panel.innerHTML = `
      <div class="card pr-talk">
        <div class="pr-result-head">
          <div>
            <div class="pr-kicker">Run finished</div>
            <h3>${mmss(ms)} <small>of ${mmss(goal)}</small></h3>
            <p class="pr-prompt">${diff > 0 ? mmss(diff) + ' over' : diff < 0 ? mmss(-diff) + ' under' : 'Right on time'}. ${esc(tip)}</p>
          </div>
          <div class="pr-actions"><button class="btn-primary" data-act="reset">Practice again</button></div>
        </div>
        <table class="pr-table">
          <thead><tr><th scope="col">Part</th><th scope="col">Goal</th><th scope="col">You</th><th scope="col">Difference</th></tr></thead>
          <tbody>${PARTS.map((p, i) => {
            const d = run.used[i] - target(i), big = Math.abs(d) > target(i) * 0.25;
            return `<tr><td>${esc(p.t)}</td><td>${mmss(target(i))}</td><td>${mmss(run.used[i])}</td>
              <td class="${big ? (d > 0 ? 'is-over' : 'is-under') : 'is-ok'}">${Math.abs(d) < 1000 ? 'on time' : (d > 0 ? '+' : '-') + mmss(Math.abs(d))}</td></tr>`;
          }).join('')}</tbody>
        </table>
        ${prev.length ? `<p class="pr-foot">Earlier runs at this length: ${prev.map(r => mmss(r.ms)).join(', ')}.</p>` : ''}
      </div>`;
    panel.querySelector('[data-act=reset]').onclick = reset;
  }

  /* ── Judge questions ── */
  function renderQa() {
    const panel = root.querySelector('#prPanel'), i = state.q;
    panel.innerHTML = `
      <div class="card pr-qa">
        <div class="pr-dots" role="list" aria-label="Questions">
          ${QUESTIONS.map((q, j) => `<button role="listitem" class="${j === i ? 'is-now' : ''}${state.notes[j] && state.notes[j].trim() ? ' is-done' : ''}" data-q="${j}" aria-label="Question ${j + 1}${state.notes[j] && state.notes[j].trim() ? ', has notes' : ''}">${j + 1}</button>`).join('')}
        </div>
        <div class="pr-kicker">Question ${i + 1} of ${QUESTIONS.length}</div>
        <h3 class="pr-q">${esc(QUESTIONS[i])}</h3>
        <p class="pr-prompt">Say your answer out loud first. Then write down the key points and any numbers you used.</p>
        <label class="sr-only" for="prNote">Notes for your answer</label>
        <textarea id="prNote" rows="5" maxlength="2000" placeholder="Notes for your answer">${esc(state.notes[i] || '')}</textarea>
        <div class="pr-actions">
          <button class="btn-outline" data-act="prev" ${i === 0 ? 'disabled' : ''}>Previous</button>
          <button class="btn-primary" data-act="nextq">${i === QUESTIONS.length - 1 ? 'Back to question 1' : 'Next question'}</button>
          <button class="btn-ghost" data-act="rand">Surprise me</button>
          <span class="pr-saved" id="prSaved" aria-live="polite"></span>
        </div>
      </div>
      <div class="pr-tip"><b>What judges look for.</b> Answer directly, use your real numbers, and say honestly when something is unknown rather than guessing. Judges score understanding, not perfection.</div>`;
    const note = panel.querySelector('#prNote');
    let t;
    note.oninput = () => {
      state.notes[i] = note.value; clearTimeout(t);
      t = setTimeout(() => {
        save();
        panel.querySelector('#prSaved').textContent = 'Saved on this device';
        const dot = panel.querySelector(`[data-q="${i}"]`); dot.classList.toggle('is-done', !!note.value.trim());
        const stat = root.querySelectorAll('.pr-stats b')[2];
        if (stat) stat.textContent = state.notes.filter(n => n && n.trim()).length + ' of ' + QUESTIONS.length;
      }, 400);
    };
    const go = j => { save(); state.q = j; save(); renderQa(); root.querySelector('#prNote')?.focus(); };
    panel.querySelectorAll('[data-q]').forEach(b => b.onclick = () => go(+b.dataset.q));
    panel.querySelector('[data-act=prev]').onclick = () => go(i - 1);
    panel.querySelector('[data-act=nextq]').onclick = () => go((i + 1) % QUESTIONS.length);
    panel.querySelector('[data-act=rand]').onclick = () => {
      const open = QUESTIONS.map((_, j) => j).filter(j => j !== i && !(state.notes[j] && state.notes[j].trim()));
      const pool = open.length ? open : QUESTIONS.map((_, j) => j).filter(j => j !== i);
      go(pool[Math.floor(Math.random() * pool.length)]);
    };
  }

  /* Keyboard shortcuts for the timer, only while the Practice Room is showing. */
  document.addEventListener('keydown', e => {
    if (!root || !root.classList.contains('active') || state.tab !== 'talk' || run.done) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, select')) return;
    if (e.key === ' ' && !e.target.closest('button, a')) { e.preventDefault(); toggle(); }
    else if (e.key === 'n' || e.key === 'N') next();
  });

  window.FGPractice = {
    // Read by My Plan to tick the practice steps on its own.
    stats() { return state ? { runs: state.runs.length, notes: state.notes.filter(n => n && n.trim()).length } : { runs: 0, notes: 0 }; },
    mount({ user, section }) {
      root = section; if (!root) return;
      key = 'fg_practice_' + (user && user.id ? user.id : 'guest');
      load(); render();
    },
  };
})();
