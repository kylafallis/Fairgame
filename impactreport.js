/* ── IMPACT REPORT LOGIC ─────────────────────────────────── */
//
// Every figure on this page is read live from the database, except the partner
// school list below, which is kept here by hand with a public source for each
// school's enrollment. Nothing on this page is a sample or an estimate.
//
// Most tables are readable only by admins (row-level security), so a visitor who
// is not signed in as an admin sees the public figures and a note, never zeros.

// Chart.js comes from a CDN that some school networks block. Without it the
// numbers, tables and lists still build, and each chart shows its figures as a list.
if (window.Chart) {
  Chart.defaults.font.family = "'DM Sans', system-ui, sans-serif";
  Chart.defaults.font.size   = 12;
  Chart.defaults.color       = '#6b756b';
}
const GREEN = '#357a38';

/* Partner schools. "Students reached" is the sum of their enrollment.
   Add a school only once it is confirmed as a partner, with its NCES record. */
const PARTNER_SCHOOLS = [
  { name: 'Bath High School', city: 'Lima, OH', grades: '9–12', students: 437,
    year: '2024–25', nces: '390457602335' },
  { name: 'Lima South Science-Technology Magnet', city: 'Lima, OH', grades: 'K–8', students: 172,
    year: '2024–25', nces: '390442201160' },
];
const NCES_URL = id => 'https://nces.ed.gov/ccd/schoolsearch/school_detail.asp?ID=' + id;

/* Targets for next year are plans, not results; "Now" is filled in live. */
const GOALS = [
  { key: 'schools',     metric: 'Partner schools',      target: 25   },
  { key: 'judges',      metric: 'Judges signed up',     target: 100  },
  { key: 'pairs',       metric: 'Mentorship pairs',     target: 25   },
  { key: 'downloads',   metric: 'Resources downloaded', target: 2000 },
  { key: 'members',     metric: 'Portal members',       target: 300  },
  { key: 'subscribers', metric: 'Email subscribers',    target: 500  },
];

const RECORDS_START = { y: 2026, m: 2 }; // March 2026, when the site began logging visits
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmt = n => typeof n === 'number' ? n.toLocaleString() : n;
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : s;

function setKPI(id, val, note) {
  const el = document.getElementById(id);
  if (el) el.textContent = fmt(val);
  if (note !== undefined) {
    const n = document.getElementById(id + 'Delta');
    if (n) n.textContent = note;
  }
}

async function count(q) {
  const { count: c, error } = await q;
  if (error) throw error;
  return c || 0;
}

async function isAdmin() {
  if (!sb) return false;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return false;
    const { data } = await sb.rpc('fg_is_admin');
    return data === true;
  } catch (e) { return false; }
}

/* ── Public figures: partner schools and the judge network ── */
function buildPublic() {
  const students = PARTNER_SCHOOLS.reduce((s, x) => s + x.students, 0);
  setKPI('kpiSchools', PARTNER_SCHOOLS.length);
  setKPI('kpiStudents', students, 'Total enrollment at partner schools');
  buildSchoolTable();
  return { schools: PARTNER_SCHOOLS.length };
}

async function buildJudges() {
  const el = document.getElementById('judgeActivity');
  const none = () => { setKPI('kpiJudges', '–'); setKPI('kpiStates', '–');
    if (el) el.innerHTML = '<p class="card-empty">The judge figures did not load. Refresh the page to try again.</p>'; return {}; };
  if (!sb) return none();
  const { data, error } = await sb.from('judges_public').select('state_code, virtual_ok');
  if (error || !data) return none();
  const states = new Set(data.map(j => j.state_code).filter(Boolean)).size;
  const virtual = data.filter(j => j.virtual_ok).length;
  setKPI('kpiJudges', data.length);
  setKPI('kpiStates', states);
  if (el) el.innerHTML = `
    <div class="stat-row">
      <div class="stat-box"><div class="stat-n">${fmt(data.length)}</div><div class="stat-l">Judges</div></div>
      <div class="stat-box"><div class="stat-n">${fmt(states)}</div><div class="stat-l">States</div></div>
      <div class="stat-box"><div class="stat-n">${fmt(virtual)}</div><div class="stat-l">Will judge online</div></div>
    </div>
    <p class="card-line" id="judgeRequestsLine" hidden></p>
    <a href="/judgemap.html" class="btn btn-outline btn-sm">View Judge Map →</a>`;
  return { judges: data.length };
}

function buildSchoolTable() {
  const el = document.getElementById('schoolTable');
  if (!el) return;
  if (!PARTNER_SCHOOLS.length) { el.innerHTML = '<p class="card-empty">No partner schools are listed yet.</p>'; return; }
  const total = PARTNER_SCHOOLS.reduce((s, x) => s + x.students, 0);
  el.innerHTML = `<table class="table-simple">
    <thead><tr><th>School</th><th>Grades</th><th class="num">Students</th><th>Source</th></tr></thead>
    <tbody>${PARTNER_SCHOOLS.map(s => `
      <tr>
        <td><span class="school-name">${esc(s.name)}</span><span class="school-city">${esc(s.city)}</span></td>
        <td>${esc(s.grades)}</td>
        <td class="num">${fmt(s.students)}</td>
        <td><a href="${NCES_URL(s.nces)}" target="_blank" rel="noopener">NCES ${esc(s.year)}</a></td>
      </tr>`).join('')}
      <tr class="total-row"><td>Total</td><td></td><td class="num">${fmt(total)}</td><td></td></tr>
    </tbody></table>`;
}

/* ── Admin figures ── */
async function buildAdmin(nums) {
  const now = new Date();
  const months = [];
  for (let y = RECORDS_START.y, m = RECORDS_START.m; y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth()); ) {
    months.push({ y, m, from: new Date(y, m, 1).toISOString(), to: new Date(y, m + 1, 1).toISOString() });
    if (++m > 11) { m = 0; y++; }
  }
  const monthCount = (ev, mo) => count(sb.from('events').select('id', { count: 'exact', head: true })
    .eq('event', ev).gte('ts', mo.from).lt('ts', mo.to));

  const [views, quizzes, downloads, quizRoles, portal, pairs, subscribers, members, judgeReqs] = await Promise.all([
    Promise.all(months.map(mo => monthCount('page_view', mo))),
    Promise.all(months.map(mo => monthCount('quiz_complete', mo))),
    sb.from('resource_downloads').select('resource').limit(5000),
    sb.from('events').select('role:data->>role').eq('event', 'quiz_complete').limit(5000),
    sb.from('portal_requests').select('type, status').limit(5000),
    sb.from('mentorships').select('status, total_hours, session_count').limit(5000),
    count(sb.from('email_subscribers').select('id', { count: 'exact', head: true })),
    count(sb.from('user_roles').select('user_id', { count: 'exact', head: true }).neq('role', 'inactive')),
    count(sb.from('judge_requests').select('id', { count: 'exact', head: true })),
  ]);
  for (const r of [downloads, quizRoles, portal, pairs]) if (r.error) throw r.error;

  // Downloads by resource
  const dl = {};
  downloads.data.forEach(r => { const k = r.resource || 'Other'; dl[k] = (dl[k] || 0) + 1; });
  const dlRows = Object.entries(dl).sort((a, b) => b[1] - a[1]);
  const dlTotal = downloads.data.length;

  // Who took the "Where do I start?" quiz
  const roles = {};
  quizRoles.data.forEach(r => { if (r.role) roles[r.role] = (roles[r.role] || 0) + 1; });

  // Sign-up requests by type
  const types = {};
  portal.data.forEach(r => { types[r.type] = (types[r.type] || 0) + 1; });
  const mentorVolunteers = portal.data.filter(r => r.type === 'mentor').length;

  const active = pairs.data.filter(p => p.status === 'active').length;
  setKPI('kpiDownloads', dlTotal);
  setKPI('kpiViews', views.reduce((a, b) => a + b, 0), 'Since March 2026');
  setKPI('kpiMentorVolunteers', mentorVolunteers);
  setKPI('kpiPairs', pairs.data.length, active ? `${active} meeting now` : pairs.data.length ? 'Being set up' : '');

  const labels = months.map((mo, i) => MONTHS[mo.m] + (i === 0 || mo.m === 0 ? ' ' + String(mo.y).slice(2) : ''));
  buildCharts({ labels, views, quizzes, roles, types });
  buildDownloadBars(dlRows.slice(0, 6));
  buildMentorshipSummary(pairs.data);

  const jr = document.getElementById('judgeRequestsLine');
  if (jr) { jr.hidden = false; jr.textContent = judgeReqs
    ? `${fmt(judgeReqs)} judge requests sent through the site.`
    : 'No teacher has sent a judge request through the site yet.'; }

  buildGoalsTable({ ...nums, downloads: dlTotal, pairs: pairs.data.length, members, subscribers });
}

function chartAsList(id, rows) {
  const wrap = document.getElementById(id)?.closest('.chart-wrap');
  if (!wrap) return;
  wrap.classList.add('chart-list');
  wrap.innerHTML = '<ul>' + rows.map(([label, val]) =>
    `<li><span>${esc(label)}</span><strong>${esc(fmt(val))}</strong></li>`).join('') + '</ul>';
}

function buildCharts(d) {
  const roleEntries = Object.entries(d.roles).sort((a, b) => b[1] - a[1]);
  const typeEntries = Object.entries(d.types).sort((a, b) => b[1] - a[1]);
  const typeLabel = t => ({ student_mentor_request: 'Students asking for a mentor', mentor: 'Mentors', teacher: 'Teachers', ambassador: 'Ambassadors' }[t] || cap(t));

  if (!window.Chart) {
    chartAsList('activityChart', d.labels.map((l, i) => [l, `${fmt(d.views[i])} page views · ${fmt(d.quizzes[i])} quizzes`]));
    chartAsList('rolesChart', roleEntries.map(([k, v]) => [cap(k), v]));
    chartAsList('portalChart', typeEntries.map(([k, v]) => [typeLabel(k), v]));
    return;
  }
  const legend = { position: 'bottom', labels: { boxWidth: 10, padding: 12 } };

  const act = document.getElementById('activityChart')?.getContext('2d');
  if (act) new Chart(act, { type: 'bar', data: { labels: d.labels, datasets: [
    { label: 'Page views', data: d.views, backgroundColor: GREEN + '55', borderColor: GREEN, borderWidth: 1.5, yAxisID: 'y' },
    { type: 'line', label: 'Quiz completions (right scale)', data: d.quizzes, borderColor: '#1c3a1c', backgroundColor: '#1c3a1c', borderWidth: 2, pointRadius: 3, tension: 0.25, yAxisID: 'y1' },
  ] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend },
    scales: { x: { grid: { display: false } },
              y: { beginAtZero: true, grid: { color: 'rgba(0,0,0,0.04)' } },
              y1: { beginAtZero: true, position: 'right', grid: { display: false }, ticks: { precision: 0 } } } } });

  const palette = ['#357a38', '#4a9e4e', '#6ab86e', '#9dca8a', '#c0dd97', '#1c3a1c'];
  const donut = (id, entries, label) => {
    const ctx = document.getElementById(id)?.getContext('2d');
    if (ctx) new Chart(ctx, { type: 'doughnut', data: { labels: entries.map(([k]) => label(k)),
      datasets: [{ data: entries.map(([, v]) => v), backgroundColor: palette, borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '60%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, padding: 10 } } } } });
  };
  donut('rolesChart', roleEntries, cap);
  donut('portalChart', typeEntries, typeLabel);
}

function buildDownloadBars(rows) {
  const el = document.getElementById('downloadBars');
  if (!el) return;
  if (!rows.length) { el.innerHTML = '<p class="card-empty">No downloads recorded yet.</p>'; return; }
  const max = rows[0][1];
  el.innerHTML = rows.map(([name, n]) => `
    <div class="bar-row">
      <div class="bar-label">${esc(name)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round(n / max * 100)}%"></div></div>
      <div class="bar-val">${fmt(n)}</div>
    </div>`).join('');
}

function buildMentorshipSummary(pairs) {
  const el = document.getElementById('mentorshipSummary');
  if (!el) return;
  const by = s => pairs.filter(p => p.status === s).length;
  const hours = pairs.reduce((s, p) => s + Number(p.total_hours || 0), 0);
  const sessions = pairs.reduce((s, p) => s + (p.session_count || 0), 0);
  el.innerHTML = `
    <div class="stat-row">
      <div class="stat-box"><div class="stat-n">${fmt(pairs.length)}</div><div class="stat-l">Pairs</div></div>
      <div class="stat-box"><div class="stat-n">${fmt(by('active'))}</div><div class="stat-l">Meeting now</div></div>
      <div class="stat-box"><div class="stat-n">${fmt(by('pending'))}</div><div class="stat-l">Being set up</div></div>
    </div>
    <p class="card-line">${sessions
      ? `${fmt(sessions)} sessions logged, ${fmt(Math.round(hours * 10) / 10)} hours in all.`
      : 'No sessions have been logged yet.'}</p>
    <a href="/mentorlog.html" class="btn btn-outline btn-sm">View Mentor Log →</a>`;
}

function buildGoalsTable(now) {
  const el = document.getElementById('goalsTable');
  if (!el) return;
  const rows = GOALS.filter(g => typeof now[g.key] === 'number');
  el.innerHTML = `<table class="table-simple">
    <thead><tr><th>Goal</th><th class="num">Now</th><th class="num">Target</th><th>Progress</th></tr></thead>
    <tbody>${rows.map(g => {
      const pct = Math.min(100, Math.round(now[g.key] / g.target * 100));
      return `<tr>
        <td>${esc(g.metric)}</td>
        <td class="num now">${fmt(now[g.key])}</td>
        <td class="num muted">${fmt(g.target)}</td>
        <td><div class="goal-bar"><div class="goal-track"><div class="goal-fill" style="width:${pct}%"></div></div><span>${pct}%</span></div></td>
      </tr>`; }).join('')}
    </tbody></table>`;
}

async function buildReport() {
  const asOf = document.getElementById('reportAsOf');
  if (asOf) asOf.textContent = 'Figures as of ' + new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  const nums = buildPublic();
  Object.assign(nums, await buildJudges());

  if (await isAdmin()) {
    try { await buildAdmin(nums); return; }
    catch (e) { console.warn('Impact report:', e); }
  }
  // Not an admin, or the admin figures could not load: show only what is public.
  document.querySelectorAll('[data-admin]').forEach(n => { n.hidden = true; });
  document.getElementById('kpiGrid')?.classList.add('kpi-public');
  const note = document.getElementById('adminNote');
  if (note) note.hidden = false;
}

document.addEventListener('DOMContentLoaded', buildReport);
