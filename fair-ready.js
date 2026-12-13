/* ================================================================
   FairGame - fair-ready.js

   Ready for the Fair, on the student dashboard. One card that reads
   the student's own tools and shows, in five steps, how close the
   project is to fair day: approvals signed, sources read, data
   graphed, board written and talk practiced. Each step opens the page
   where the student finishes it.

   It only reads what the other tools already keep on this device
   (FGApprovals, FGSources, FGDataLog, FGBoard, FGPractice) and the
   fair date from My Plan. It saves nothing of its own.

   API: FGReady.mount({ anchor, plan }), FGReady.refresh()
   ================================================================ */
(function () {
  'use strict';

  let o = {}, card = null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  /* Each step: state is 'done', 'part' or 'none'. */
  function steps() {
    const ap = window.FGApprovals?.stats(), sr = window.FGSources?.stats(), dl = window.FGDataLog?.stats(),
      bd = window.FGBoard?.stats(), pr = window.FGPractice?.stats();
    const L = [];
    if (ap) L.push({ k: 'approvals', t: 'Approvals', state: ap.ready ? 'done' : ap.signedBefore ? 'part' : 'none',
      line: ap.ready ? 'Signed before you start' : `${ap.signedBefore} of ${ap.before} signed` });
    if (sr) L.push({ k: 'sources', t: 'Sources', state: sr.noted >= sr.goal ? 'done' : sr.n ? 'part' : 'none',
      line: sr.noted >= sr.goal ? `${sr.noted} with notes` : `${sr.noted} of ${sr.goal} with notes` });
    if (dl) L.push({ k: 'datalog', t: 'Data', state: dl.graphed ? 'done' : dl.conds ? 'part' : 'none',
      line: dl.graphed ? 'Averaged and graphed' : dl.conds ? `${plural(dl.conds, 'condition')}, ${dl.trials < 3 ? 'needs 3 trials each' : 'needs a second condition'}` : 'No data yet' });
    if (bd) L.push({ k: 'board', t: 'Board', state: bd.filled === bd.of && !bd.over ? 'done' : bd.filled ? 'part' : 'none',
      line: bd.filled === bd.of && !bd.over ? 'Every part written' : bd.over ? `${plural(bd.over, 'part')} over the word limit` : `${bd.filled} of ${bd.of} parts written` });
    if (pr) L.push({ k: 'practice', t: 'Practice', state: pr.runs >= 3 ? 'done' : pr.runs ? 'part' : 'none',
      line: pr.runs >= 3 ? `${plural(pr.runs, 'timed run')}` : pr.runs ? `${plural(pr.runs, 'timed run')} of 3` : 'Not timed yet' });
    return L;
  }

  function weeks() {
    const p = (o.plan && o.plan()) || {}, d = p.fairDate;
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
    const days = Math.ceil((new Date(d + 'T12:00:00') - new Date()) / 86400000);
    return days < 0 ? null : days;
  }

  function render() {
    if (!card) return;
    const L = steps(); if (!L.length) { card.hidden = true; return; }
    card.hidden = false;
    const ready = L.filter(s => s.state === 'done').length, days = weeks(), next = L.find(s => s.state !== 'done');
    const when = days == null ? '' : days === 0 ? 'The fair is today. ' : days < 14 ? `The fair is in ${plural(days, 'day')}. ` : `The fair is in ${Math.round(days / 7)} weeks. `;
    const lead = ready === L.length ? when + 'Everything here is ready. Bring your notebook and copies of your signed forms.'
      : when + `${ready} of ${L.length} ${ready === 1 ? 'is' : 'are'} ready. Next: ${next.t.toLowerCase()}.`;
    card.innerHTML = `
      <div class="card-header"><h3>Ready for the fair</h3><span class="fr-count">${ready} of ${L.length}</span></div>
      <div class="fr-body">
        <p class="fr-lead">${esc(lead)}</p>
        <ol class="fr-path">${L.map((s, i) => `<li class="fr-step is-${s.state}${s === next ? ' is-next' : ''}">
          <button type="button" data-go="${s.k}" aria-label="${esc(s.t)}: ${esc(s.line)}. Open ${esc(s.t)}.">
            <span class="fr-mark" aria-hidden="true">${i + 1}</span>
            <span class="fr-t">${esc(s.t)}</span>
            <span class="fr-l">${esc(s.line)}</span>
          </button></li>`).join('')}</ol>
      </div>`;
  }

  function mount(opts) {
    o = opts || {};
    if (!o.anchor) return;
    card = document.getElementById('frCard');
    if (!card) {
      card = document.createElement('div'); card.id = 'frCard'; card.className = 'card fr-card';
      o.anchor.insertAdjacentElement('afterend', card);
      card.addEventListener('click', e => {
        const b = e.target.closest('[data-go]'); if (!b) return;
        window.showSection?.(b.dataset.go, document.querySelector(`.pnav-link[data-section="${b.dataset.go}"]`));
      });
    }
    render();
  }

  window.FGReady = { mount, refresh: render };
})();
