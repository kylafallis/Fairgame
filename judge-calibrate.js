/* ================================================================
   FairGame - judge-calibrate.js

   Practice Scoring, in the judge portal. The judge reads one sample
   grade 7 project (the same one as the Practice Scoring Sample PDF),
   scores it on the FairGame rubric, and then compares each score with
   an experienced judge's, with the reasons. A difference of one or two
   points per criterion is normal; three or more is pointed out, with
   which way it leans.

   Saved on this device only, in localStorage fg_calib_<id>.

   API: FGCalibrate.mount({ user, section }), FGCalibrate.stats()
   ================================================================ */
(function () {
  'use strict';

  const CRIT = [
    { k: 'sci', t: 'Scientific Thought', w: 3, ref: 7, d: 'Is the question clear and testable, and does the student understand the science behind it?',
      why: 'A clear, testable question and a hypothesis with a reason behind it. The background on why plants reflect green light is right for grade 7.' },
    { k: 'cre', t: 'Creative Ability', w: 3, ref: 6, d: 'Is the design the student’s own, and does it test the question well?',
      why: 'A sensible, low-cost design. It missed one key control: the filters let through different amounts of light.' },
    { k: 'tho', t: 'Thoroughness', w: 1.5, ref: 5, d: 'Enough trials and data to trust the result?',
      why: 'Two trials and 30 seeds per color is a fair start. Three or more trials would make the result much stronger.' },
    { k: 'ski', t: 'Skill', w: 1.5, ref: 7, d: 'Was the work done carefully, with steady technique?',
      why: 'Careful daily counts, a timer for the lamp and the same water each day. Good, steady technique.' },
    { k: 'cla', t: 'Clarity', w: 1, ref: 8, d: 'Can the student explain the work and the results?',
      why: 'Explained the work well and spotted the brightness problem during the interview.' },
  ];
  const REF_TOTAL = CRIT.reduce((a, c) => a + c.ref * c.w, 0);

  let o = {}, uid = 'demo', st = { s: {}, shown: false, fb: { good: '', next: '' }, tab: 'read' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = () => { try { Object.assign(st, JSON.parse(localStorage.getItem('fg_calib_' + uid) || '{}')); } catch (e) {} };
  let t; const save = () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem('fg_calib_' + uid, JSON.stringify(st)); } catch (e) {} window.FGMyPlan?.refresh(); }, 300); };
  const scored = () => CRIT.every(c => Number.isInteger(st.s[c.k]));
  const total = () => CRIT.reduce((a, c) => a + (st.s[c.k] || 0) * c.w, 0);
  const fmt = n => (Math.round(n * 10) / 10).toString();

  function stats() { return { scored: scored(), compared: !!st.shown && scored(), total: scored() ? total() : null }; }

  function project() {
    return `<div class="jc-proj">
      <div class="jc-kicker">Grade 7 · Plant science</div>
      <h3>Does the color of light change how fast radish seeds sprout?</h3>
      <div class="jc-block"><b>Abstract, as the student wrote it</b>
        <p>I wanted to know if plants care what color light they get. I put radish seeds in four boxes under one lamp and covered each box with a different color of cellophane: clear, red, blue and green. I checked the seeds every day for 7 days and counted how many sprouted. I did the whole experiment twice. Seeds under green light sprouted the slowest and the fewest sprouted. Seeds under blue light sprouted the fastest. My hypothesis that green light would be worst was correct.</p></div>
      <div class="jc-two">
        <div class="jc-block"><b>Method</b>
          <dl class="jc-dl">
            <dt>Seeds</dt><dd>15 radish seeds per box on a wet paper towel, from one packet</dd>
            <dt>Light</dt><dd>One desk lamp 30 cm above all four boxes, 12 hours a day on a timer</dd>
            <dt>Changed</dt><dd>Clear, red, blue or green cellophane over each box</dd>
            <dt>Same</dt><dd>Water (10 mL each morning), paper towel, seed packet, room</dd>
            <dt>Trials</dt><dd>2 full trials, one week apart</dd>
          </dl></div>
        <div class="jc-block"><b>Results, both trials (30 seeds per color)</b>
          <table class="jc-data"><thead><tr><th>Light</th><th>Sprouted by day 7</th><th>Average day</th></tr></thead><tbody>
            <tr><td>Clear</td><td>28 (93%)</td><td>3.1</td></tr><tr><td>Red</td><td>27 (90%)</td><td>3.4</td></tr>
            <tr><td>Blue</td><td>29 (97%)</td><td>3.0</td></tr><tr><td>Green</td><td>19 (63%)</td><td>4.6</td></tr></tbody></table>
          <b class="jc-mt">Conclusion on the board</b>
          <p><em>Green light slows sprouting. Blue light is the best light for radish seeds. Farmers should use blue lights.</em></p></div>
      </div>
      <div class="jc-block"><b>From the interview</b>
        <dl class="jc-talk">
          <dt>You</dt><dd>Why do you think green did worse?</dd>
          <dt>Student</dt><dd>Plants are green because they reflect green light, so they can’t use it as well.</dd>
          <dt>You</dt><dd>Did each box get the same amount of light?</dd>
          <dt>Student</dt><dd>It was the same lamp, so yes. Oh, but the green cellophane was darker. I didn’t measure that.</dd>
          <dt>You</dt><dd>What would you do next?</dd>
          <dt>Student</dt><dd>Use a light meter so the boxes get the same brightness, and do more trials.</dd>
        </dl></div>
    </div>`;
  }

  function scorer() {
    return `<div class="jc-score">
      ${CRIT.map(c => `<div class="jc-crit">
        <div class="jc-crit-h"><b>${esc(c.t)}</b><span>× ${c.w}</span></div>
        <p>${esc(c.d)}</p>
        <div class="jc-scale" role="radiogroup" aria-label="${esc(c.t)} score">${Array.from({ length: 11 }, (_, n) =>
          `<button role="radio" aria-checked="${st.s[c.k] === n}" data-c="${c.k}" data-n="${n}"${st.shown ? ' disabled' : ''}>${n}</button>`).join('')}</div>
      </div>`).join('')}
      <div class="jc-total"><span>Your total</span><b class="${scored() ? '' : 'is-partial'}">${fmt(total())}</b><span>out of 100</span></div>
      ${st.shown ? '' : `<button class="btn-primary jc-go" ${scored() ? '' : 'disabled'}>Compare with an experienced judge</button>
      ${scored() ? '' : `<p class="jc-small">${CRIT.filter(c => !Number.isInteger(st.s[c.k])).length} of 5 still to score.</p>`}`}
    </div>`;
  }

  function compare() {
    const rows = CRIT.map(c => ({ c, me: st.s[c.k], d: st.s[c.k] - c.ref }));
    const far = rows.filter(r => Math.abs(r.d) >= 3);
    const lean = rows.reduce((a, r) => a + r.d, 0);
    const diff = total() - REF_TOTAL;
    const head = Math.abs(diff) <= 8 && !far.length ? 'Your scores are close to an experienced judge’s.'
      : diff > 8 ? 'You scored this project higher than an experienced judge did.'
      : diff < -8 ? 'You scored this project lower than an experienced judge did.'
      : 'Your total is close, but some criteria are far apart.';
    return `<div class="jc-cmp">
      <div class="jc-cmp-head">
        <div><span>You</span><b>${fmt(total())}</b></div>
        <div><span>Experienced judge</span><b>${fmt(REF_TOTAL)}</b></div>
        <p>${esc(head)} A difference of one or two points on each criterion is normal.</p>
      </div>
      <ol class="jc-rows">${rows.map(r => `<li class="${Math.abs(r.d) >= 3 ? 'is-far' : ''}">
        <div class="jc-row-h"><b>${esc(r.c.t)}</b><span>You ${r.me}, judge ${r.c.ref}${r.d ? ` (${r.d > 0 ? '+' : ''}${r.d})` : ''}</span></div>
        <div class="jc-line" aria-hidden="true"><i class="ref" style="left:${r.c.ref * 10}%"></i><i class="me" style="left:${r.me * 10}%"></i></div>
        <p>${esc(r.c.why)}</p></li>`).join('')}</ol>
      ${far.length ? `<div class="jc-note"><b>Worth a second look</b>${far.map(r => `<p>On ${esc(r.c.t)} you were ${Math.abs(r.d)} points ${r.d > 0 ? 'higher' : 'lower'}. ${r.d > 0 ? 'Check whether the project really shows this, not just the effort behind it.' : 'Remember this is a seventh grader. Score against strong grade 7 work, not a lab report.'}</p>`).join('')}</div>` : ''}
      <div class="jc-note jc-note-soft"><b>Where judges often differ on this one</b>
        <p>The conclusion goes further than the data. Blue (97%) and clear (93%) are only two seeds apart, so “blue is best” is not supported. That belongs in one criterion, not taken off twice.</p>
        <p>Credit what the student realized out loud. Spotting the brightness problem in the interview counts toward Clarity.</p></div>
      <div class="jc-ln"><span class="jc-key me"></span>You <span class="jc-key ref"></span>Experienced judge
        <button class="jc-link" data-again="1">Score it again</button></div>
    </div>`;
  }

  function feedback() {
    return `<div class="card jc-fb"><div class="card-header"><h3>Write the feedback</h3></div><div class="card-body">
      <p class="jc-small jc-top">On fair day you write one strength and one next step on every card. Practice it here.</p>
      <label class="form-label" for="jcGood">One strength, named specifically</label>
      <textarea id="jcGood" rows="2" placeholder="What did this student do well?">${esc(st.fb.good)}</textarea>
      <label class="form-label" for="jcNext">One next step they could act on</label>
      <textarea id="jcNext" rows="2" placeholder="What one change would make it stronger?">${esc(st.fb.next)}</textarea>
      ${st.shown ? `<div class="jc-ex"><b>An experienced judge wrote</b><p>“You kept the water, seeds and timing the same every day, and your counts are careful. Next time, measure the brightness under each filter so you know it is the color, not the darkness, that slows sprouting.”</p></div>` : ''}
    </div></div>`;
  }

  function render() {
    const el = o.section; if (!el) return;
    el.innerHTML = `
      <div class="section-heading"><h2>Practice Scoring</h2><p>Score one sample project, then see how an experienced judge scored it and why</p></div>
      <div class="jc-grid">
        <div class="card jc-left">${project()}</div>
        <div class="jc-right">
          <div class="card"><div class="card-header"><h3>${st.shown ? 'How you compare' : 'Your scores'}</h3></div>
            ${st.shown && scored() ? compare() : scorer()}</div>
          ${feedback()}
        </div>
      </div>`;
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { st.s[b.dataset.c] = +b.dataset.n; save(); render(); });
    el.querySelector('.jc-go')?.addEventListener('click', () => { st.shown = true; save(); render(); el.querySelector('.jc-right').scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    el.querySelector('[data-again]')?.addEventListener('click', () => { st.shown = false; st.s = {}; save(); render(); });
    [['#jcGood', 'good'], ['#jcNext', 'next']].forEach(([id, k]) => { const f = el.querySelector(id); f.oninput = () => { st.fb[k] = f.value; save(); }; });
  }

  window.FGCalibrate = {
    criteria: CRIT, stats,
    mount(opts) { o = opts || {}; uid = (o.user && o.user.id) || 'demo'; load(); render(); },
  };
})();
