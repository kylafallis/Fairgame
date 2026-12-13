/* FairGame plan builder.
   Turns a few answers about a person into their own timeline and reading
   list. Everything here is plain, repeatable arithmetic: the same answers
   on the same day always give the same plan, and every choice can be
   explained in a sentence ("because you're working with people").

   build(role, answers, today) -> {
     summary,   one line that describes this plan
     load,      'comfortable' | 'steady' | 'tight' (time needed vs time available)
     loadNote,  what to do about it, in plain words
     phases:    [{ key, label, start, end, status, tasks:[...], resources:[...] }]
     milestones:[{ date, label }]
     now,       the phase that covers today (or the next one)
   }

   Dates are 'YYYY-MM-DD' strings in the person's own time zone. */
(function (root) {
'use strict';

const CAT = (typeof module !== 'undefined' && module.exports) ? require('./resource-catalog.js') : root.FG_RESOURCES;

// ── Dates ─────────────────────────────────────────────────────
const DAY = 86400000;
function parse(s) { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); }
function fmt(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function add(s, n) { const d = parse(s); d.setDate(d.getDate() + Math.round(n)); return fmt(d); }
function diff(a, b) { return Math.round((parse(b) - parse(a)) / DAY); }
function todayStr() { return fmt(new Date()); }
function valid(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(parse(s)); }

// ── Shared: spread phases across a window ─────────────────────
// Each phase gets days in proportion to its effort, but never fewer than
// its minimum. If the minimums alone do not fit, every phase shrinks by
// the same share and the plan is marked tight.
function spread(phases, from, to) {
  const days = Math.max(1, diff(from, to));
  const mins = phases.reduce((s, p) => s + (p.min || 1), 0);
  const effort = phases.reduce((s, p) => s + p.effort, 0) || 1;
  let alloc;
  if (mins >= days) alloc = phases.map(p => Math.max(1, days * (p.min || 1) / mins));
  else {
    const spare = days - mins;
    alloc = phases.map(p => (p.min || 1) + spare * p.effort / effort);
  }
  let cur = from, acc = 0;
  phases.forEach((p, i) => {
    acc += alloc[i];
    const end = i === phases.length - 1 ? to : add(from, Math.round(acc));
    p.start = cur; p.end = end > cur ? end : add(cur, 1); cur = p.end;
  });
  return mins >= days;
}

// ── Shared: choose resources ──────────────────────────────────
const REASONS = {
  experiment: 'you are running an experiment', engineering: 'you are building and testing a design',
  computational: 'your project is code or data', humans: 'your project involves people',
  animals: 'your project involves animals', microbes: 'your project uses microorganisms',
  chemicals: 'your project uses chemicals', team: 'you are working as a team', state: 'you are aiming past your school fair',
  isef: 'you are aiming for the top competitions', 'first-fair': 'this is your first fair', 'short-time': 'your timeline is short',
  mentor: 'you have or want a mentor', biology: 'your field is a life science', 'team-only': 'you are working as a team',
  'need-approval': 'you still need approval', 'need-funding': 'funding is still open', 'need-sponsors': 'you want local sponsors',
  'need-judges': 'you still need judges', 'new-mentor': 'this is your first time mentoring', 'need-team': 'you are short on helpers', 'need-parents': 'you want more family support',
  'need-students': 'you are recruiting students', 'need-supplies': 'you need supplies', 'need-volunteers': 'you need volunteers',
  'start-fair': 'you are starting a fair from scratch', 'first-time': 'this is your first time judging', 'in-person': 'you are judging in person', virtual: 'you are judging online'
};
function pick(role, phase, grade, tags, n, used) {
  const scored = CAT.list.filter(r => r.roles.includes(role) && ((r.by && r.by[role]) || r.phase) === phase && !used.has(r.id)
      && !(r.skip || []).some(t => tags.has(t)) && !(r.tags.includes('team-only') && !tags.has('team'))
      && (grade == null || (Array.isArray(grade) ? r.grades[0] <= grade[1] && r.grades[1] >= grade[0] : grade >= r.grades[0] && grade <= r.grades[1])))
    .map(r => {
      const hits = r.tags.filter(t => tags.has(t));
      // Narrow grade ranges are a better fit than "everyone" ones.
      const span = r.grades[1] - r.grades[0];
      return { r, hits, score: 1 + hits.length * 2 + (span <= 2 ? 1 : 0) - (r.roles[0] === role ? 0 : 0.5) };
    })
    .sort((a, b) => b.score - a.score || a.r.t.localeCompare(b.r.t));
  return scored.slice(0, n).map(({ r, hits }) => {
    used.add(r.id);
    const span = r.grades[1] - r.grades[0];
    const why = hits.length ? 'Because ' + REASONS[hits[0]] + '.' : span <= 2 && grade != null ? 'Made for ' + (r.grades[0] === r.grades[1] ? 'grade ' + r.grades[0] : 'grades ' + r.grades[0] + ' to ' + r.grades[1]) + '.' : '';
    return { id: r.id, title: r.t, desc: r.d, href: r.h, kind: r.h.split('.').pop().toUpperCase(), why };
  });
}

function finish(plan, today) {
  plan.phases.forEach(p => {
    p.status = p.done ? 'done' : p.end <= today ? 'late' : p.start <= today ? 'now' : 'next';
  });
  plan.now = plan.phases.find(p => p.status === 'now') || plan.phases.find(p => p.status === 'late') || plan.phases.find(p => p.status === 'next') || null;
  return plan;
}

// ── Students ──────────────────────────────────────────────────
// Effort is rough hours for a high school project; younger grades scale down.
const STUDENT_STAGES = ['planning', 'research', 'experiment', 'analysis', 'display', 'registered'];
function student(a, today) {
  const grade = Math.min(12, Math.max(5, parseInt(a.grade, 10) || 8));
  const type = ['experiment', 'engineering', 'computational'].includes(a.type) ? a.type : 'experiment';
  const special = (a.special || []).filter(s => ['humans', 'animals', 'microbes', 'chemicals'].includes(s));
  const goal = ['school', 'state', 'isef'].includes(a.goal) ? a.goal : 'school';
  const team = a.team === 'team';
  const hoursWk = { low: 1.5, mid: 4, high: 7 }[a.hours] || 4;
  const scale = (grade <= 6 ? 0.6 : grade <= 8 ? 0.8 : 1) * (goal === 'isef' ? 1.3 : goal === 'state' ? 1.1 : 1);
  const bio = /biolog|medicine|health|agri|environment/i.test(a.field || '');
  const fairKnown = valid(a.fairDate) && a.fairDate > today;
  const fair = fairKnown ? a.fairDate : add(today, 84);
  const stageIdx = Math.max(0, STUDENT_STAGES.indexOf(a.stage));

  const tags = new Set([type, ...special, goal, team ? 'team' : 'solo']);
  if (goal === 'school' && a.firstFair !== 'no') tags.add('first-fair');
  if (a.mentor === 'have' || a.mentor === 'want') tags.add('mentor');
  if (bio) tags.add('biology');

  const doing = { experiment: 'Run the experiment', engineering: 'Build and test', computational: 'Write and test the code' }[type];
  const P = [
    { key: 'topic', label: 'Choose a question', effort: 3, min: 4, upto: 0, tasks: [
      'Write down three things you wonder about and pick the one you can test',
      type === 'engineering' ? 'Name the problem and who has it' : 'Turn it into one question with something you can measure',
      grade <= 6 ? 'Check your idea with your teacher or a parent' : 'Check that you can do it safely, cheaply and in time' ] },
    { key: 'research', label: 'Background research', effort: 6, min: 5, upto: 0, tasks: [
      'Read at least ' + (grade <= 6 ? 3 : goal === 'isef' ? 10 : 5) + ' sources and note what each one found',
      type === 'engineering' ? 'Look at what already exists and what it gets wrong' : 'Write a hypothesis that says what you expect and why',
      'Start your reference list now so you are not hunting for links later' ] },
  ];
  if (special.length || goal === 'isef') P.push({ key: 'approvals', label: 'Get approval before you start', effort: 2, min: special.length ? 14 : 7, upto: 1, tasks: [
      special.includes('humans') ? 'Get your plan approved by your school’s review board before you survey or test anyone, and collect consent forms' : null,
      special.includes('animals') ? 'Animal projects need a review committee’s approval before you begin. Ask your teacher which forms your fair uses' : null,
      special.includes('microbes') ? 'Microorganism work needs a qualified supervisor and approval first. Plan where you will do it' : null,
      special.includes('chemicals') ? 'Have an adult supervisor review and sign your risk assessment' : null,
      goal === 'isef' ? 'Fill in the forms your regional fair requires before any experimenting starts' : null,
      'Keep a copy of every signed form for your notebook and the fair',
    ].filter(Boolean) });
  P.push(
    { key: 'design', label: type === 'engineering' ? 'Set design criteria' : 'Plan the procedure', effort: 3, min: 3, upto: 1, tasks: [
      type === 'engineering' ? 'List what the design must do, with numbers' : 'Name your independent, dependent and controlled variables',
      type === 'computational' ? 'Pick your dataset and how you will measure accuracy' : 'Write a step-by-step procedure someone else could follow',
      'Make a materials list and check what you can borrow',
      team ? 'Agree who does what, in writing' : null ].filter(Boolean) },
    { key: 'experiment', label: doing, effort: (type === 'engineering' ? 16 : type === 'computational' ? 14 : 12) + (bio && type === 'experiment' ? 3 : 0), min: bio ? 10 : 7, upto: 2, tasks: [
      type === 'engineering' ? 'Build version one and test it against your criteria' : type === 'computational' ? 'Get a first version running end to end' : 'Run at least three trials of every condition',
      type === 'engineering' ? 'Change one thing, rebuild and test again' : 'Record everything in your notebook with the date, even what went wrong',
      'Take photos as you go for your board',
      bio && type === 'experiment' ? 'Leave extra days: living things grow at their own pace' : null ].filter(Boolean) },
    { key: 'analysis', label: 'Make sense of the data', effort: 4, min: 3, upto: 3, tasks: [
      'Average your trials and make one clear graph per question',
      grade >= 8 ? 'Check whether the difference is bigger than the normal variation' : 'Say in one sentence what the graph shows',
      'Write your conclusion: was the hypothesis supported, and what would you change?' ] },
    { key: 'writeup', label: goal === 'school' ? 'Write it up' : 'Write the paper and abstract', effort: grade <= 6 ? 3 : goal === 'isef' ? 10 : 5, min: 3, upto: 4, tasks: [
      goal === 'school' ? 'Write a short report: question, method, results, conclusion' : 'Write the research paper section by section',
      grade >= 7 ? 'Write a 250-word abstract' : null,
      'Thank everyone who helped' ].filter(Boolean) },
    { key: 'display', label: 'Build the board', effort: 5, min: 3, upto: 4, tasks: [
      'Lay it out on paper before printing anything', 'Use large titles a judge can read from two steps back',
      'Check it against your fair’s display rules' ] },
    { key: 'practice', label: 'Practice explaining it', effort: goal === 'isef' ? 5 : 3, min: 3, upto: 5, tasks: [
      'Explain your project out loud in two minutes', 'Practice answering ten likely judge questions',
      'Score yourself with the judging rubric and fix the weakest part' ] }
  );
  P.forEach(p => { p.effort *= scale; p.done = p.upto < stageIdx; });

  const todo = P.filter(p => !p.done);
  const end = add(fair, -2);
  const tight = spread(todo, today, end > today ? end : add(today, todo.length));
  const doneSpan = P.filter(p => p.done);
  doneSpan.forEach(p => { p.start = p.end = today; });

  const needed = todo.reduce((s, p) => s + p.effort, 0);
  const available = Math.max(0.5, diff(today, fair) / 7) * hoursWk;
  const ratio = needed / available;
  const load = tight || ratio > 1.15 ? 'tight' : ratio > 0.8 ? 'steady' : 'comfortable';
  if (load === 'tight') tags.add('short-time');

  const used = new Set();
  P.forEach(p => { p.resources = p.done ? [] : pick('student', p.key, grade, tags, p.key === 'approvals' ? 1 : 3, used); });

  const milestones = [{ date: fair, label: fairKnown ? 'Fair day' : 'Fair day (estimated, add your date)' }];
  const reg = add(fair, -21);
  if (reg > today) milestones.unshift({ date: reg, label: 'Registration usually closes about now. Check your fair’s page' });
  const ap = P.find(p => p.key === 'approvals' && !p.done);
  if (ap) milestones.unshift({ date: ap.end, label: 'Approval in hand before you start' });

  const weeks = Math.max(1, Math.round(diff(today, fair) / 7));
  const kind = { experiment: 'Experiment', engineering: 'Engineering', computational: 'Computational' }[type];
  const aim = { school: 'school fair', state: 'aiming for state', isef: 'aiming for ISEF' }[goal];
  const loadNote = {
    comfortable: 'You have more time than this project needs. Starting early leaves room to redo anything that goes wrong.',
    steady: 'The time you have fits the work. Keep to about ' + ({ low: '1 to 2', mid: '3 to 5', high: '6 or more' }[a.hours] || '3 to 5') + ' hours a week.',
    tight: grade <= 6 ? 'This is a lot for the time left. A project from the Experiment Menu, or one with fewer trials, would fit better.'
      : 'This is a lot for the time left. A narrower question, more hours a week or a mentor would all help.'
  }[load];

  return finish({ role: 'student', summary: [kind + ' project', 'grade ' + grade, weeks + ' week' + (weeks === 1 ? '' : 's') + ' to the fair', aim, team ? 'team' : null].filter(Boolean).join(' · '),
    load, loadNote, fairKnown, fair, phases: P, milestones }, today);
}

// ── Teachers ──────────────────────────────────────────────────
// Reads the teacher setup answers. Prep phases fill the time before the
// class starts projects; the project window depends on grade level.
function teacher(a, today) {
  const bands = [].concat(a.grade_bands || []).join(' ');
  const lowGrade = /Elementary/.test(bands) ? 5 : /Middle/.test(bands) ? 6 : /High/.test(bands) ? 9 : 6;
  const hiGrade = /High/.test(bands) ? 12 : /Middle/.test(bands) ? 8 : 6;
  const projWeeks = hiGrade >= 9 ? 12 : lowGrade >= 7 ? 10 : 8;
  const fairKnown = valid(a.fair_date) && a.fair_date > today;
  const fair = fairKnown ? a.fair_date : add(today, 7 * (projWeeks + 8));
  const no = (k, ok) => a[k] && !ok.includes(a[k]);
  const tags = new Set();
  const want = [].concat(a.biggest_challenges || []).join(' ');
  if (no('admin_buy_in', ['Yes'])) tags.add('need-approval');
  if (no('funding_status', ['Yes, fully funded'])) tags.add('need-funding');
  if (/sponsor/i.test(want) || no('sponsor_history', ['Yes, existing sponsors'])) tags.add('need-sponsors');
  if (no('judge_status', ['Yes, enough judges'])) tags.add('need-judges');
  if (/team|Yes, just me|No, need/.test(a.organizing_team || '') && a.organizing_team !== 'Yes, a team') tags.add('need-team');
  if (no('parent_support', ['Strong support']) || /parent/i.test(want)) tags.add('need-parents');
  if (no('student_interest', ['Yes, students are recruited'])) tags.add('need-students');
  if (no('supplies_status', ['Yes, sufficient'])) tags.add('need-supplies');
  if (/volunteer/i.test(want)) tags.add('need-volunteers');
  if (/scratch|Restarting/.test(a.program_stage || '')) { tags.add('start-fair'); tags.add('first-fair'); }

  const kickoff = add(fair, -7 * projWeeks);
  const prep = [
    { key: 'approve', label: 'Get approval', on: tags.has('need-approval') || tags.has('start-fair'), effort: 2, min: 5, tasks: ['Send your principal the two-page proposal', 'Pick a date and a room', 'Ask the district fair coordinator how schools register'] },
    { key: 'team', label: 'Build a small team', on: tags.has('need-team'), effort: 2, min: 5, tasks: ['Ask two colleagues to take one job each', 'Hand out the committee job descriptions'] },
    { key: 'fund', label: 'Cover the costs', on: tags.has('need-funding') || tags.has('need-sponsors'), effort: 3, min: 7, tasks: ['Fill in the budget template', 'Send the sponsorship letter to five local businesses', a.grant_interest === 'Yes' ? 'Apply for one small classroom grant' : null].filter(Boolean) },
    { key: 'recruit', label: 'Bring students and families in', on: tags.has('need-students') || tags.has('need-parents'), effort: 2, min: 5, tasks: ['Run the topic interest survey', 'Send the parent letter home', tags.has('need-parents') ? 'Hold a family science night' : null].filter(Boolean) },
  ].filter(p => p.on);
  const window1 = [
    { key: 'kickoff', label: 'Launch the project in class', effort: 2, min: 5, tasks: ['Teach the kickoff lesson', 'Collect project proposals', 'Put the safety poster up'] },
    { key: 'checkins', label: 'Check in as projects grow', effort: 6, min: 14, tasks: ['Score proposals with Rubric 1', 'Midpoint check with Rubric 2', 'Flag students who need a mentor'] },
  ];
  const judges = { key: 'judges', label: 'Line up judges', effort: 3, min: 10, tasks: ['Invite judges: about one for every five projects', 'Post a judge request on FairGame', 'Send judges the rubric two weeks ahead'] };
  const day = { key: 'fairday', label: 'Run the fair', effort: 2, min: 3, tasks: ['Print signs, table tents and name tags', 'Walk through the day-of checklist', 'Score with Rubrics 3 and 4'] };
  const after = { key: 'after', label: 'Wrap up', effort: 2, min: 7, tasks: ['Print certificates for students, judges and helpers', 'Thank sponsors', 'Send the post-event survey'] };

  let tight = false;
  if (prep.length) tight = spread(prep, today, kickoff > today ? kickoff : add(today, prep.length * 3)) || tight;
  const kStart = prep.length ? prep[prep.length - 1].end : (kickoff > today ? kickoff : today);
  tight = spread(window1, kStart, add(fair, -5)) || tight;
  if (tags.has('need-judges')) { judges.start = kStart > today ? kStart : today; judges.end = add(fair, -14) > judges.start ? add(fair, -14) : add(judges.start, 7); }
  day.start = add(fair, -5); day.end = add(fair, 1);
  after.start = add(fair, 1); after.end = add(fair, 14);
  if (kickoff < today) tight = true;

  const phases = [...prep, ...window1, ...(tags.has('need-judges') ? [judges] : []), day, after].sort((x, y) => x.start < y.start ? -1 : x.start > y.start ? 1 : 0);
  const used = new Set();
  phases.forEach(p => { p.resources = pick('teacher', p.key, [lowGrade, hiGrade], tags, p.key === 'fairday' || p.key === 'after' ? 4 : 3, used); });

  const weeks = Math.max(1, Math.round(diff(today, fair) / 7));
  const open = ['need-approval', 'need-funding', 'need-judges', 'need-students'].filter(t => tags.has(t)).length;
  return finish({ role: 'teacher',
    summary: [(tags.has('start-fair') ? 'New fair' : 'Returning fair'), (/Elementary/.test(bands) ? 'elementary' : '') || (/Middle/.test(bands) ? 'middle school' : '') || (/High/.test(bands) ? 'high school' : 'grades not set'), weeks + ' weeks to the fair', open ? open + ' open need' + (open === 1 ? '' : 's') : 'everything in place'].join(' · '),
    load: tight ? 'tight' : open >= 3 ? 'steady' : 'comfortable',
    loadNote: tight ? 'Students need about ' + projWeeks + ' weeks for projects, which means starting before the prep is done. Running prep and projects side by side, or moving the fair date, would both work.'
      : open >= 3 ? 'There is time for this, but several pieces are still open. The first two phases matter most.' : 'You are in good shape. The plan mostly keeps things on schedule.',
    fairKnown, fair, phases, milestones: [{ date: kickoff > today ? kickoff : today, label: 'Projects start in class' }, ...(tags.has('need-judges') ? [{ date: judges.end, label: 'Judges confirmed' }] : []), { date: fair, label: fairKnown ? 'Fair day' : 'Fair day (estimated, add your date)' }] }, today);
}

// ── Judges ────────────────────────────────────────────────────
function judge(a, today) {
  const fairKnown = valid(a.fairDate) && a.fairDate > today;
  const fair = fairKnown ? a.fairDate : add(today, 28);
  const first = a.firstTime !== 'no';
  const tags = new Set([first ? 'first-time' : 'returning', a.format === 'virtual' ? 'virtual' : 'in-person']);
  const P = [
    { key: 'j-prepare', label: 'Get ready', effort: 2, min: 3, tasks: [first ? 'Read the welcome guide and FAQ' : 'Skim what changed in this year’s guide', 'Read the code of conduct', 'Tell the fair which fields you know best'] },
    { key: 'j-calibrate', label: 'Learn the scoring', effort: 2, min: 3, tasks: ['Read the rubric and score one sample project', 'Pick three open questions you like to ask', first ? 'Plan to spend 10 to 15 minutes per project' : 'Note anything you would score differently from last year'] },
    { key: 'j-day', label: a.format === 'virtual' ? 'Judge online' : 'Judge in person', effort: 1, min: 1, tasks: [a.format === 'virtual' ? 'Test your camera and link the day before' : 'Print score cards or bring a charged device', 'Start each conversation with something the student did well', 'Write one specific suggestion on every card'] },
  ];
  spread(P, today, fair > today ? fair : add(today, 3));
  const used = new Set();
  P.forEach(p => { p.resources = pick('judge', p.key, null, tags, 3, used); });
  const weeks = Math.max(0, Math.round(diff(today, fair) / 7));
  return finish({ role: 'judge', summary: [first ? 'First time judging' : 'Returning judge', a.format === 'virtual' ? 'online' : 'in person', fairKnown ? weeks + ' weeks to the fair' : 'fair date not set'].join(' · '),
    load: 'comfortable', loadNote: first ? 'About two hours of reading before the day is enough.' : 'A quick refresh on the rubric is all you need.',
    fairKnown, fair, phases: P, milestones: [{ date: fair, label: fairKnown ? 'Judging day' : 'Judging day (estimated, add your date)' }] }, today);
}

// ── Student ambassadors ───────────────────────────────────────
function ambassador(a, today) {
  const fairKnown = valid(a.fairDate) && a.fairDate > today;
  const fair = fairKnown ? a.fairDate : add(today, 70);
  const tags = new Set([a.ownProject === 'yes' ? 'state' : 'school']);
  const P = [
    { key: 'a-launch', label: 'Get set up at your school', effort: 2, min: 5, tasks: ['Show your teacher sponsor the one-pager', 'Agree on a fair date and goal number of students'] },
    { key: 'a-recruit', label: 'Bring students in', effort: 4, min: 10, tasks: ['Present the pitch deck in two classes', 'Send the student-to-student email', 'Start the bring-a-friend program'] },
    { key: 'a-connect', label: 'Find mentors and judges', effort: 3, min: 7, tasks: ['Email three local researchers', 'Ask each mentor if they would also judge'] },
    { key: 'a-after', label: 'After the fair', effort: 2, min: 7, tasks: ['Thank mentors and judges', 'Write down what to keep for next year'] },
  ];
  spread(P.slice(0, 3), today, fair > today ? fair : add(today, 21));
  P[3].start = fair; P[3].end = add(fair, 14);
  const used = new Set();
  P.forEach(p => { p.resources = pick('ambassador', p.key, 10, tags, 3, used); });
  return finish({ role: 'ambassador', summary: ['Student ambassador', (a.goalStudents ? a.goalStudents + ' students goal' : null), fairKnown ? Math.round(diff(today, fair) / 7) + ' weeks to the fair' : 'fair date not set'].filter(Boolean).join(' · '),
    load: 'steady', loadNote: 'Most of the work is in the recruiting weeks. Two short class visits do more than many emails.', fairKnown, fair, phases: P,
    milestones: [{ date: fair, label: fairKnown ? 'Fair day' : 'Fair day (estimated, add your date)' }] }, today);
}

// ── Mentors ───────────────────────────────────────────────────
// A mentor's season follows their student's: get started, guide the
// project through the stages that are left, then get ready for judging.
const MENTOR_STAGE = {
  start: { label: 'Help them choose a question', tasks: ['Ask what they already wonder about and what they could measure', 'Help them narrow it to one question they can test', 'Ask whether the project needs approval before they start'] },
  research: { label: 'Guide the research and design', tasks: ['Ask which source surprised them and how they know it is reliable', 'Check the design: one change, a control and enough trials', 'Make sure approvals are signed before any data is collected'] },
  experiment: { label: 'Support the experiment', tasks: ['Ask what happened that they did not expect', 'Check that the notebook is written the day things happen', 'Help them plan the first graph'] },
  writeup: { label: 'Help with analysis and the board', tasks: ['Ask what the graph shows in one sentence', 'Watch for claims that go further than the data', 'Check that the board shows the question, method, data and conclusion'] },
};
function mentor(a, today) {
  const fairKnown = valid(a.fairDate) && a.fairDate > today;
  const fair = fairKnown ? a.fairDate : add(today, 70);
  const first = a.firstTime !== 'no';
  const stage = MENTOR_STAGE[a.stage] ? a.stage : 'research';
  const tags = new Set([first ? 'new-mentor' : 'returning', stage, stage === 'start' || stage === 'research' ? 'm-early' : 'm-late']);
  const st = MENTOR_STAGE[stage];
  const P = [
    { key: 'm-start', label: 'Get started', effort: 1, min: 5, tasks: [first ? 'Read the Mentor Guide' : 'Skim the Mentor Guide for anything new', 'Sign the Conduct Policy in your portal', 'Hold a first check-in with the agenda in the Session Planner', 'Agree on how often you will check in'] },
    { key: 'm-guide', label: st.label, effort: 6, min: 14, tasks: ['Check in every two weeks: what changed, what is stuck, one next step', ...st.tasks, 'Log each check-in in your Session Log'] },
    { key: 'm-final', label: 'Get ready for judging', effort: 2, min: 7, tasks: ['Ask them to explain the project in two minutes', 'Ask three judge-style questions', 'Remind them to bring their notebook and signed forms'] },
    { key: 'm-after', label: 'After the fair', effort: 1, min: 7, tasks: ['Ask what they learned and what they would do next', 'Send a short note of thanks', 'Log your final session'] },
  ];
  spread(P.slice(0, 3), today, fair > today ? fair : add(today, 21));
  P[3].start = fair; P[3].end = add(fair, 14);
  const used = new Set();
  P.forEach(p => { p.resources = pick('mentor', p.key, null, tags, 3, used); });
  const weeks = Math.max(0, Math.round(diff(today, fair) / 7));
  return finish({ role: 'mentor', summary: [first ? 'First time mentoring' : 'Returning mentor', fairKnown ? weeks + ' weeks to the fair' : 'fair date not set'].join(' · '),
    load: 'comfortable', loadNote: 'About 1 to 2 hours a month is enough. Short, regular check-ins help more than long ones.',
    fairKnown, fair, phases: P, milestones: [{ date: fair, label: fairKnown ? 'Your student’s fair' : 'Fair day (estimated, add the date)' }] }, today);
}

function build(role, answers, today) {
  today = valid(today) ? today : todayStr();
  answers = answers || {};
  if (role === 'teacher') return teacher(answers, today);
  if (role === 'judge') return judge(answers, today);
  if (role === 'mentor') return mentor(answers, today);
  if (role === 'ambassador') return ambassador(answers, today);
  return student(answers, today);
}

const api = { build, add, diff, fmt, parse, valid };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.FGPlan = api;
})(typeof window !== 'undefined' ? window : globalThis);
