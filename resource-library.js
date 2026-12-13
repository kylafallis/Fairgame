/* FairGame resource library (templates page).
   Draws every resource in resource-catalog.js, grouped by the stage of the
   season it helps with, with audience tabs and a search box. */
(function () {
'use strict';
const CAT = window.FG_RESOURCES;
const grid = document.getElementById('libBody');
if (!CAT || !grid) return;

const WHO = [
  ['all', 'All resources'], ['student', 'Students'], ['teacher', 'Teachers'],
  ['judge', 'Judges'], ['mentor', 'Mentors'], ['ambassador', 'Student ambassadors'],
];
const WHO_SHORT = { student: 'Students', teacher: 'Teachers', judge: 'Judges', mentor: 'Mentors', ambassador: 'Ambassadors' };
// Stages in season order, with a heading and one line on when to use them.
const STAGES = [
  ['topic', 'Choosing a topic', 'Turn what a student wonders about into one question they can test.'],
  ['research', 'Background research', 'Find, read and keep track of sources.'],
  ['approvals', 'Approvals and safety', 'Get the right signatures before any work starts.'],
  ['design', 'Planning the experiment', 'Variables, materials, budget and a calendar.'],
  ['experiment', 'Running the experiment', 'Notebooks, data sheets and what to do when it goes wrong.'],
  ['analysis', 'Analyzing the data', 'Graphs, statistics and spreadsheets.'],
  ['writeup', 'Writing it up', 'Abstract, paper, references and thank-yous.'],
  ['display', 'The display board', 'Layouts and a checklist for the board.'],
  ['practice', 'Practicing for judges', 'The rubric, likely questions and a two-minute pitch.'],
  ['approve', 'Getting your school on board', 'Proposals, one-pagers and the full setup guide.'],
  ['team', 'Building a team', 'Roles for helpers and a year-long timeline.'],
  ['fund', 'Covering the costs', 'Budgets and letters to sponsors.'],
  ['recruit', 'Bringing students in', 'Letters home, interest surveys and a family night.'],
  ['kickoff', 'Classroom kickoff and curriculum', 'Decks, lessons, posters and supply lists.'],
  ['checkins', 'Checking progress', 'Rubrics, trackers and support for every learner.'],
  ['judges', 'Finding judges', 'Invitations and volunteer forms.'],
  ['fairday', 'Fair day', 'Scoring rubrics, signs, name tags and the day-of checklist.'],
  ['after', 'After the fair', 'Certificates, thank-yous and a survey.'],
  ['j-prepare', 'Before you judge', 'Welcome guide, FAQ and code of conduct.'],
  ['j-calibrate', 'Learning the scoring', 'The rubric, sample questions and a practice project.'],
  ['j-day', 'Judging day', 'Score cards for the day.'],
  ['m-start', 'Starting as a mentor', 'How mentoring works and a plan for the first check-in.'],
  ['m-guide', 'Guiding the project', 'Sheets worth looking at together during check-ins.'],
  ['m-final', 'Before judging', 'Help your student practice like a judge will ask.'],
  ['a-launch', 'Starting as an ambassador', 'What the program is and how to join.'],
  ['a-recruit', 'Recruiting students', 'Emails and a bring-a-friend program.'],
  ['a-connect', 'Finding mentors and judges', 'Reaching out to scientists and researchers.'],
  ['a-after', 'After the fair', 'Thank-you notes and telling your story.'],
];
const KIND = { pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel' };
const ICON = {
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  docx: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  pptx: '<rect x="3" y="4" width="18" height="13"/><line x1="12" y1="17" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/>',
  xlsx: '<rect x="3" y="3" width="18" height="18"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/>',
};
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ext = r => r.h.split('.').pop().toLowerCase();
const grades = r => r.grades[0] <= 5 && r.grades[1] >= 12 ? '' : r.grades[0] === r.grades[1] ? 'Grade ' + r.grades[0] : 'Grades ' + r.grades[0] + ' to ' + r.grades[1];
const phaseFor = (r, who) => (who !== 'all' && r.by && r.by[who]) || r.phase;

let who = 'all', q = '';
const tabs = document.getElementById('libTabs');
const search = document.getElementById('libSearch');
const count = document.getElementById('libCount');
const totalEl = document.getElementById('heroTotalRes');
if (totalEl) totalEl.textContent = CAT.list.length;

tabs.innerHTML = WHO.map(([k, l]) => '<button type="button" class="tpl-filter-btn" role="tab" data-who="' + k + '" aria-selected="false">' + l + '</button>').join('');

function card(r) {
  const k = ext(r), g = grades(r);
  return '<div class="tpl-card">'
    + '<div class="tpl-card-type"><svg class="type-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' + (ICON[k] || ICON.pdf) + '</svg>' + (KIND[k] || k.toUpperCase()) + (g ? '<span class="lib-grades">' + g + '</span>' : '') + '</div>'
    + '<div class="tpl-card-title">' + esc(r.t) + '</div>'
    + '<div class="tpl-card-desc">' + esc(r.d) + '</div>'
    + '<div class="tpl-card-footer"><span class="tpl-card-for">' + esc(r.roles.map(x => WHO_SHORT[x]).join(', ')) + '</span>'
    + '<a class="tpl-dl-btn" href="' + esc(r.h) + '" target="_blank" rel="noopener" data-res="' + esc(r.id) + '" aria-label="Download ' + esc(r.t) + '">Download</a></div>'
    + '</div>';
}

function render() {
  tabs.querySelectorAll('[data-who]').forEach(b => {
    const on = b.dataset.who === who; b.classList.toggle('active', on); b.setAttribute('aria-selected', on);
  });
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = CAT.list.filter(r => (who === 'all' || r.roles.includes(who))
    && words.every(w => (r.t + ' ' + r.d + ' ' + r.tags.join(' ')).toLowerCase().includes(w)));
  count.textContent = list.length === 1 ? '1 resource' : list.length + ' resources';
  if (!list.length) {
    grid.innerHTML = '<div class="lib-empty"><p>Nothing matches “' + esc(q) + '”' + (who === 'all' ? '' : ' for ' + WHO_SHORT[who].toLowerCase()) + '.</p>'
      + '<button type="button" class="tpl-dl-btn" id="libClear">Show everything</button></div>';
    return;
  }
  grid.innerHTML = STAGES.map(([key, title, line]) => {
    const rs = list.filter(r => phaseFor(r, who) === key);
    if (!rs.length) return '';
    return '<section class="tpl-section" aria-labelledby="st-' + key + '"><div class="tpl-section-head"><h2 id="st-' + key + '">' + title + '</h2>'
      + '<span class="tpl-section-count">' + rs.length + (rs.length === 1 ? ' resource' : ' resources') + '</span></div>'
      + '<p class="lib-line">' + line + '</p><div class="tpl-grid">' + rs.map(card).join('') + '</div></section>';
  }).join('');
}

tabs.addEventListener('click', e => {
  const b = e.target.closest('[data-who]'); if (!b) return;
  who = b.dataset.who;
  history.replaceState(null, '', who === 'all' ? location.pathname + location.search : '#' + who);
  render();
  // If the reader was far down the old list, bring the new one into view.
  const top = count.getBoundingClientRect().top;
  if (top < 0) window.scrollTo({ top: window.scrollY + top - 150 });
});
let t = null;
search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = search.value.trim(); render(); }, 120); });
grid.addEventListener('click', e => {
  if (e.target.id === 'libClear') { who = 'all'; q = ''; search.value = ''; render(); search.focus(); return; }
  const a = e.target.closest('a[data-res]'); if (!a) return;
  const r = CAT.byId[a.dataset.res];
  if (r && typeof window.fgLogDownload === 'function') window.fgLogDownload(r.h.replace(/^\//, ''), r.t);
});

const fromHash = location.hash.slice(1);
if (WHO.some(([k]) => k === fromHash)) who = fromHash;
render();
})();
