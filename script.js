/* ============================================================
   FairGame Initiative - site.js
   All interactivity for every page on fairgameinitiative.org
   ============================================================ */

'use strict';

/* ─────────────────────────────────────────────────────────────
   SUPABASE
   Replace SB_URL and SB_KEY with your project credentials.
   Dashboard → Settings → API
   ───────────────────────────────────────────────────────────── */
const SB_URL = 'https://buzcxrbjutexiofetgvn.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emN4cmJqdXRleGlvZmV0Z3ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3Nzc1NTEsImV4cCI6MjA4OTM1MzU1MX0.ifMup4fCcfHaf7Q4TYfi1X1V-J8tQpu2JwaqvjBcsBQ';

let sb = null;
try {
  if (window.supabase && SB_URL !== 'YOUR_SUPABASE_URL') {
    sb = window.supabase.createClient(SB_URL, SB_KEY);
  }
} catch (e) {
  console.warn('[FairGame] Supabase not initialised:', e.message);
}


/* ─────────────────────────────────────────────────────────────
   ANALYTICS HELPERS
   ───────────────────────────────────────────────────────────── */
async function logEvent(event, data = {}) {
  if (!sb) return;
  try {
    await sb.from('events').insert([{
      event,
      data,
      page: window.location.pathname,
      ts: new Date().toISOString()
    }]);
  } catch (e) { /* non-blocking */ }
}

async function trackDownload(resource, userType) {
  if (!sb) return;
  try {
    await sb.from('resource_downloads').insert([{
      resource,
      user_type: userType || 'guest',
      page: window.location.pathname,
      ts: new Date().toISOString()
    }]);
  } catch (e) { /* non-blocking */ }
}

// Expose globally so inline onclick handlers can call them
window.logEvent   = logEvent;
window.trackDL    = trackDownload;


/* ─────────────────────────────────────────────────────────────
   NAV - transparent over hero, solid green on scroll
   ───────────────────────────────────────────────────────────── */

/* ─────────────────────────────────────────────────────────────
   NAV AUTH STATE - update user icon based on session
   ───────────────────────────────────────────────────────────── */
function updateNavAuthState() {
  const btn = document.getElementById('navUserBtn');
  if (!btn) return;
  if (!sb) return;
  sb.auth.getSession().then(({ data: { session } }) => {
    if (session?.user) {
      btn.classList.add('logged-in');
      btn.setAttribute('title', session.user.email);
      /* The router resolves the portal from user_roles, which is the only
         thing that decides a role. Choosing it here from user_metadata sent
         people to the wrong portal whenever the two disagreed - metadata
         keeps whatever the signup form wrote, so an account promoted later
         still pointed at the portal it first signed up for. */
      btn.href = '/portal-router';
      const label = btn.querySelector('.nav-user-label');
      if (label) label.textContent = 'My portal';
    }
  });
}

function initNav() {
  const nav = document.querySelector('nav');
  if (!nav) return;

  // Scroll behaviour: add/remove .scrolled
  function updateNav() {
    nav.classList.toggle('scrolled', window.scrollY > 60);
  }
  window.addEventListener('scroll', updateNav, { passive: true });
  updateNav(); // run once on load in case page is already scrolled

  // Skip link: the first Tab stop on every public page, so keyboard and
  // screen reader users can jump past the menu.
  if (!document.querySelector('.skip-link')) {
    let target = document.querySelector('main');
    if (!target) {
      target = nav.nextElementSibling;
      while (target && /^(SCRIPT|STYLE|TEMPLATE)$/.test(target.tagName)) target = target.nextElementSibling;
    }
    if (target) {
      if (!target.id) target.id = 'main-content';
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      const skip = document.createElement('a');
      skip.className = 'skip-link';
      skip.href = '#' + target.id;
      skip.textContent = 'Skip to content';
      document.body.insertBefore(skip, document.body.firstChild);
    }
  }

  // Mark the page you are on, and the menu it sits under.
  const here = (location.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '') || '/');
  nav.querySelectorAll('.nav-links a[href^="/"]:not(.nav-cta)').forEach(a => {
    const path = a.getAttribute('href').split('#')[0].replace(/\.html$/, '');
    if (path === here && path !== '/login') {
      a.setAttribute('aria-current', 'page');
      a.closest('.dropdown')?.classList.add('is-current');
    }
  });

  // Resources / Get Involved: open on click or keyboard as well as hover,
  // and say whether they are open.
  const tops = [...nav.querySelectorAll('.nav-links .dropdown > a')];
  const closeDropdowns = except => tops.forEach(t => {
    if (t === except) return;
    t.parentElement.classList.remove('open');
    t.setAttribute('aria-expanded', 'false');
  });
  tops.forEach(t => {
    t.setAttribute('role', 'button');
    t.setAttribute('aria-expanded', 'false');
    t.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (navLinks && navLinks.classList.contains('mobile-open')) return; // headings in the phone menu
      const open = !t.parentElement.classList.contains('open');
      closeDropdowns(t);
      t.parentElement.classList.toggle('open', open);
      t.setAttribute('aria-expanded', String(open));
    });
  });

  // Phone menu
  const hamburger = nav.querySelector('.nav-hamburger');
  const navLinks  = nav.querySelector('.nav-links');
  if (hamburger && navLinks) {
    if (!navLinks.id) navLinks.id = 'siteMenu';
    hamburger.setAttribute('type', 'button');
    hamburger.setAttribute('aria-controls', navLinks.id);
    const setOpen = open => {
      navLinks.classList.toggle('mobile-open', open);
      hamburger.setAttribute('aria-expanded', String(open));
      hamburger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      hamburger.textContent = open ? '\u2715' : '\u2630';
      document.body.classList.toggle('menu-open', open);
    };
    setOpen(false);
    hamburger.addEventListener('click', () => setOpen(!navLinks.classList.contains('mobile-open')));

    // Close the phone menu when a page link is chosen
    navLinks.querySelectorAll('a').forEach(a => {
      if (a.parentElement.classList.contains('dropdown')) return;
      a.addEventListener('click', () => setOpen(false));
    });

    // Close on outside click
    document.addEventListener('click', e => {
      if (!nav.contains(e.target)) {
        if (navLinks.classList.contains('mobile-open')) setOpen(false);
        closeDropdowns();
      }
    });

    // Escape closes whichever menu is open and returns focus to its button
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (navLinks.classList.contains('mobile-open')) { setOpen(false); hamburger.focus(); return; }
      const open = tops.find(t => t.parentElement.classList.contains('open') || t.parentElement.contains(document.activeElement));
      if (open) { closeDropdowns(); open.focus(); open.parentElement.classList.add('esc'); }
    });
    nav.addEventListener('focusout', e => {
      tops.forEach(t => { if (!t.parentElement.contains(e.relatedTarget)) t.parentElement.classList.remove('esc'); });
    });
  }
}


/* ─────────────────────────────────────────────────────────────
   SCROLL REVEAL
   Elements with class .reveal become visible when they enter
   the viewport. JS adds .vis which triggers the CSS transition.
   ───────────────────────────────────────────────────────────── */
function initScrollReveal() {
  const items = document.querySelectorAll('.reveal');
  if (!items.length) return;

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('vis');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.08 });

  items.forEach(el => observer.observe(el));
}


/* ─────────────────────────────────────────────────────────────
   COUNT-UP ANIMATION
   Elements with class .cu and data-t="<number>" count up from
   zero when they scroll into view.
   ───────────────────────────────────────────────────────────── */
function countUp(el, target, durationMs = 1200) {
  const start = performance.now();
  function tick(now) {
    // rAF's timestamp can be a little earlier than performance.now() above,
    // which made the first frame negative; clamp to 0..1.
    const progress = Math.max(0, Math.min((now - start) / durationMs, 1));
    const eased    = 1 - Math.pow(1 - progress, 3); // ease-out cubic
    el.textContent = Math.round(eased * target);
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function initCountUp() {
  const triggers = document.querySelectorAll('.cu');
  if (!triggers.length) return;

  const container = document.querySelector('.hero-stats') || triggers[0].parentElement;
  let animated = false;

  function startAnimation() {
    if (animated) return;
    animated = true;
    triggers.forEach(el => countUp(el, parseInt(el.dataset.t, 10)));
  }

  function attachObserver() {
    const observer = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting) { startAnimation(); observer.disconnect(); }
    }, { threshold: 0.3 });
    observer.observe(container);
  }

  // Fetch live values from Supabase stats table, then attach the observer.
  // Fall back immediately if Supabase isn't available or takes too long.
  try {
    const _sbUrl = 'https://buzcxrbjutexiofetgvn.supabase.co';
    const _sbKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emN4cmJqdXRleGlvZmV0Z3ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3Nzc1NTEsImV4cCI6MjA4OTM1MzU1MX0.ifMup4fCcfHaf7Q4TYfi1X1V-J8tQpu2JwaqvjBcsBQ';
    if (window.supabase) {
      const _sb = window.supabase.createClient(_sbUrl, _sbKey);
      const timeout = setTimeout(attachObserver, 1500); // fallback if fetch is slow
      _sb.from('stats').select('key,value').then(({ data }) => {
        clearTimeout(timeout);
        if (data?.length) {
          const map = {};
          data.forEach(r => { map[r.key] = r.value; });
          triggers.forEach(el => {
            const key = el.dataset.key;
            if (key && map[key] !== undefined) el.dataset.t = String(map[key]);
          });
        }
        attachObserver();
      }).catch(() => attachObserver());
    } else { attachObserver(); }
  } catch(_) { attachObserver(); }
}


/* ─────────────────────────────────────────────────────────────
   HERO MINI QUIZ  (/ only)
   Quick role picker on the hero card that pre-selects the main
   quiz's step-1 option and scrolls to it.
   ───────────────────────────────────────────────────────────── */
let heroRole = null;

function heroQuizPick(el, role) {
  heroRole = role;
  el.closest('.hero-quiz-opts')
    .querySelectorAll('.hero-quiz-opt')
    .forEach(o => o.classList.remove('active'));
  el.classList.add('active');

  const ctaEl  = document.getElementById('heroQuizCTA');
  const linkEl = document.getElementById('heroQuizLink');
  if (ctaEl)  ctaEl.style.display = 'block';
  if (linkEl) linkEl.href = '#quiz';

  // Pre-load step 1 selection in the full quiz below
  qRole = role;
  // Visually select the matching button in the full quiz step 1
  document.querySelectorAll('#qs1 .quiz-opt').forEach(btn => {
    btn.classList.toggle('sel', btn.getAttribute('onclick')?.includes(`'${role}'`));
  });
  enable('qNext1');

  logEvent('hero_quiz_pick', { role });
}

window.heroQuizPick = heroQuizPick;


/* ─────────────────────────────────────────────────────────────
   MAIN QUIZ  (/ only)
   Two-step role × need quiz that surfaces personalised resources.
   ───────────────────────────────────────────────────────────── */

/* ── Quiz data ─────────────────────────────────────────────── */
const QD = {
  student: {
    q: 'What do you need most right now?',
    opts: [
      { l: 'Help choosing a project topic',           k: 'topic'      },
      { l: 'Designing my experiment',                 k: 'experiment' },
      { l: 'Building my display board',               k: 'display'    },
      { l: 'Competition info: ISEF, state, local',   k: 'compete'    },
      { l: 'A mentor to guide me',                    k: 'mentor'     },
    ],
    results: {
      topic: {
        role: 'Student: Project Planning',
        title: "Let's find your project idea",
        links: [
          { t: 'Research Guide: Choosing a Topic',  d: 'Step-by-step topic selection framework',      h: '/researchguide'          },
          { t: 'Winning Project Examples',           d: 'What ISEF winners actually researched',       h: '/researchguide#topic' },
          { t: 'Get a Mentor Match',                 d: "We'll connect you with a STEM professional",  h: '/mentor-request'         },
        ],
        cta: [
          { t: 'Start Research Guide →', h: '/researchguide' },
          { t: 'Get Mentor →',           h: '/mentor-request', o: true },
        ]
      },
      experiment: {
        role: 'Student: Experimental Design',
        title: 'Build a solid experiment',
        links: [
          { t: 'Experimental Design Guide',    d: 'Hypothesis, variables, controls explained',   h: '/researchguide#design' },
          { t: 'Data Collection Templates',    d: 'Printable lab notebooks & data sheets',       h: '/researchguide#data'   },
        ],
        cta: [{ t: 'Open Research Guide →', h: '/researchguide' }]
      },
      display: {
        role: 'Student: Presentation',
        title: 'Create a winning display',
        links: [
          { t: 'Display Board Template', d: 'Downloadable layout with all required sections', h: '/researchguide#display'  },
          { t: 'Presentation Tips',      d: 'What judges actually look for',                  h: '/researchguide#present'  },
        ],
        cta: [{ t: 'Get Display Templates →', h: '/researchguide' }]
      },
      compete: {
        role: 'Student: Competitions',
        title: 'Navigate the competition path',
        links: [
          { t: 'Ohio Competition Pathway', d: 'School → District → State → ISEF',         h: '/stateresources'          },
          { t: 'Key Deadlines 2025–26',    d: 'Registration dates & requirements',         h: '/stateresources#ohio'     },
          { t: 'National Competition List',d: 'ISEF, Broadcom, and more',                  h: '/stateresources#national' },
        ],
        cta: [
          { t: 'Browse State Resources →', h: '/stateresources' },
          { t: 'Start Here →',             h: '/starthere', o: true },
        ]
      },
      mentor: {
        role: 'Student: Mentorship',
        title: 'Get matched with a mentor',
        links: [
          { t: 'Request a Mentor',          d: "Tell us your topic, we'll match you to a mentor",    h: '/mentor-request' },
          { t: 'STEM Professional Network', d: 'Scientists & engineers who can help',        h: '/volunteer'  },
        ],
        cta: [{ t: 'Apply for Mentorship →', h: '/mentor-request' }]
      },
    }
  },

  teacher: {
    q: 'Where are you in the process?',
    opts: [
      { l: 'Starting a science fair from scratch', k: 'setup'      },
      { l: 'Improving an existing fair',           k: 'improve'    },
      { l: 'Recruiting judges',                    k: 'judges'     },
      { l: 'Finding funding & grants',             k: 'funding'    },
    ],
    results: {
      setup: {
        role: 'Teacher: Fair Setup',
        title: "Start your school's science fair",
        links: [
          { t: 'Complete Science Fair Setup Guide',   d: 'Month-by-month planning timeline',        h: '/setupguide'       },
          { t: 'Administrator Proposal Template',     d: 'Make the case to your principal',         h: '/templates'               },
          { t: '12-Month Planning Checklist',         d: 'Printable step-by-step timeline',         h: '/templates'               },
        ],
        cta: [
          { t: 'Full Setup Guide →',       h: '/setupguide' },
          { t: 'Access Teacher Portal →',  h: '/login', o: true },
        ]
      },
      improve: {
        role: 'Teacher: Fair Improvement',
        title: 'Level up your fair',
        links: [
          { t: 'Best Practices from Top Schools', d: 'What high-participation fairs do differently', h: '/setupguide'      },
          { t: 'Affiliate Registration Guide',      d: 'Connect to district & state competitions',    h: '/stateresources'  },
        ],
        cta: [{ t: 'Teacher Resources →', h: '/teachers-professionals' }]
      },
      judges: {
        role: 'Teacher: Judge Recruitment',
        title: 'Build your judge roster',
        links: [
          { t: 'Judge Recruitment Email Template', d: 'Tested cold email that gets responses',    h: '/templates'                      },
          { t: 'Judge Training Materials',         d: 'OAS-approved orientation packet',         h: '/templates'                      },
          { t: 'Where to Find Judges',             d: 'Universities, industry partners, alumni', h: '/setupguide#judges'       },
        ],
        cta: [
          { t: 'Get Judge Templates →',    h: '/templates'           },
          { t: 'Post a Judge Request →',   h: '/volunteer', o: true },
        ]
      },
      funding: {
        role: 'Teacher: Funding',
        title: 'Find money for your fair',
        links: [
          { t: 'Ohio Science Fair Grant List',    d: 'Ohio-specific & national opportunities',          h: '/setupguide#funding' },
          { t: 'Sponsorship Outreach Letter',     d: 'Tested template for local businesses',            h: '/templates'                 },
          { t: 'Budget Template',                 d: 'Full cost breakdown for a $500–$5K fair',         h: '/templates'                 },
        ],
        cta: [{ t: 'Open Teacher Portal →', h: '/login' }]
      },
    }
  },

  admin: {
    q: "What's your biggest concern?",
    opts: [
      { l: 'Cost and budget requirements',               k: 'cost'   },
      { l: 'Time commitment from teachers',              k: 'time'   },
      { l: 'Academic impact and standards alignment',    k: 'impact' },
      { l: 'Where to start / pilot program options',     k: 'start'  },
    ],
    results: {
      cost: {
        role: 'Administrator: Budget',
        title: 'The numbers behind science fairs',
        links: [
          { t: 'Science Fair Cost Breakdown', d: 'Real numbers: $300–$5K by scale',       h: '/setupguide#cost'    },
          { t: 'Funding Sources Guide',       d: 'Grants, sponsors, PTA, in-kind',        h: '/setupguide#funding' },
        ],
        cta: [{ t: 'Full Setup Guide →', h: '/setupguide' }]
      },
      time: {
        role: 'Administrator: Planning',
        title: 'Realistic time investment',
        links: [
          { t: '12-Month Timeline',        d: 'Teacher hours by phase (avg 5 hrs/month)',      h: '/setupguide'            },
          { t: 'Committee Structure Guide',d: 'Distribute the load across multiple teachers',  h: '/setupguide#committee'  },
        ],
        cta: [{ t: 'Contact Us →', h: 'mailto:fairgameinitiative@outlook.com' }]
      },
      impact: {
        role: 'Administrator: Outcomes',
        title: 'Academic impact evidence',
        links: [
          { t: 'Research on Science Fair Benefits', d: 'College prep, critical thinking, STEM identity', h: '/setupguide'          },
          { t: 'Student Success Stories',           d: 'Outcomes from FairGame-supported schools',      h: '/successstories'      },
        ],
        cta: [{ t: 'Read Success Stories →', h: '/successstories' }]
      },
      start: {
        role: 'Administrator: Getting Started',
        title: 'Pilot program options',
        links: [
          { t: 'One-Grade Pilot Guide',    d: 'Start with 8th grade, expand from there',  h: '/setupguide'                          },
          { t: 'Schedule a Consultation', d: '30-min free call with our team', h: 'mailto:fairgameinitiative@outlook.com' },
        ],
        cta: [{ t: 'Schedule Consultation →', h: 'mailto:fairgameinitiative@outlook.com' }]
      },
    }
  },

  judge: {
    q: 'How would you like to contribute?',
    opts: [
      { l: 'Judge at a local or district fair',    k: 'judge'  },
      { l: 'Mentor a student long-term',           k: 'mentor' },
      { l: 'Guest speak or give facility tours',   k: 'speak'  },
    ],
    results: {
      judge: {
        role: 'STEM Professional: Judging',
        title: 'Sign up to judge',
        links: [
          { t: 'Judge Application Form', d: 'Register your expertise & availability', h: '/volunteer' },
          { t: 'What to Expect',         d: '3–5 hour commitment, rubric provided',   h: '/volunteer' },
        ],
        cta: [{ t: 'Sign Up to Judge →', h: '/volunteer' }]
      },
      mentor: {
        role: 'STEM Professional: Mentorship',
        title: 'Become a student mentor',
        links: [
          { t: 'Mentor Program Overview',   d: 'What the commitment looks like',         h: '/volunteer' },
          { t: 'Mentor Training Materials', d: 'How to guide without doing the work',    h: '/volunteer' },
        ],
        cta: [{ t: 'Apply to Mentor →', h: '/volunteer' }]
      },
      speak: {
        role: 'STEM Professional: Outreach',
        title: 'Share your expertise',
        links: [
          { t: 'Speaking Request Form', d: 'Tell us your topic and availability', h: 'mailto:fairgameinitiative@outlook.com' },
        ],
        cta: [{ t: 'Get in Touch →', h: 'mailto:fairgameinitiative@outlook.com' }]
      },
    }
  },

  company: {
    q: 'How would your organization like to engage?',
    opts: [
      { l: 'Sponsor a school or program',          k: 'sponsor'    },
      { l: 'Provide employee volunteers / judges', k: 'volunteers' },
      { l: 'Formal partnership / MOU',             k: 'partner'    },
    ],
    results: {
      sponsor: {
        role: 'Corporate: Sponsorship',
        title: 'Sponsor a school program',
        links: [
          { t: 'Sponsorship Tiers Overview', d: 'What your contribution funds',               h: 'mailto:fairgameinitiative@outlook.com' },
          { t: 'Adopt a School',             d: "Name-sponsor a specific school's fair",      h: 'mailto:fairgameinitiative@outlook.com' },
        ],
        cta: [{ t: 'Contact Us →', h: 'mailto:fairgameinitiative@outlook.com' }]
      },
      volunteers: {
        role: 'Corporate: Volunteers',
        title: 'Employee volunteer program',
        links: [
          { t: 'Corporate Judge Program', d: 'Counts toward employee volunteer hours', h: '/volunteer' },
          { t: 'Mentorship Program',      d: 'Employees mentor students 1-on-1',       h: '/volunteer' },
        ],
        cta: [{ t: 'Explore Volunteer Program →', h: '/volunteer' }]
      },
      partner: {
        role: 'Corporate: Partnership',
        title: 'Formal organizational partnership',
        links: [
          { t: 'Partnership Overview Deck', d: 'Full overview of FairGame and our impact', h: 'mailto:fairgameinitiative@outlook.com' },
        ],
        cta: [{ t: 'Reach Out →', h: 'mailto:fairgameinitiative@outlook.com' }]
      },
    }
  }
};

/* ── Quiz state ────────────────────────────────────────────── */
let qRole = null;
let qNeed = null;

function enable(id) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.removeAttribute('disabled');
  btn.style.opacity = '1';
}
function disable(id) {
  const btn = document.getElementById(id);
  if (!btn) return;
  btn.setAttribute('disabled', '');
  btn.style.opacity = '0.4';
}

function qPick(el, val) {
  el.closest('.quiz-opts').querySelectorAll('.quiz-opt').forEach(o => { o.classList.remove('sel'); o.setAttribute('aria-pressed', 'false'); });
  el.classList.add('sel');
  el.setAttribute('aria-pressed', 'true');
  if (el.closest('#qs1')) { qRole = val; enable('qNext1'); }
  else                    { qNeed = val; enable('qNext2'); }
}

function qStep2() {
  if (!qRole) return;
  const d = QD[qRole];
  const q2el = document.getElementById('qs2Q');
  const optsEl = document.getElementById('qs2Opts');
  if (!q2el || !optsEl) return;

  q2el.textContent = d.q;
  optsEl.innerHTML = d.opts.map(o =>
    `<button class="quiz-opt" onclick="qPick(this,'${o.k}')">${o.l}</button>`
  ).join('');

  qNeed = null;
  disable('qNext2');
  document.getElementById('qs1').classList.remove('active');
  document.getElementById('qs2').classList.add('active');
  document.getElementById('qProgress').style.width = '50%';
  logEvent('quiz_step2', { role: qRole });
}

function qBack() {
  document.getElementById('qs2').classList.remove('active');
  document.getElementById('qs1').classList.add('active');
  document.getElementById('qProgress').style.width = '0%';
}

function qResult() {
  if (!qRole || !qNeed) return;
  const res = QD[qRole].results[qNeed];
  if (!res) return;

  document.getElementById('rRole').textContent  = res.role;
  document.getElementById('rTitle').textContent = res.title;

  document.getElementById('rLinks').innerHTML = res.links.map(l =>
    `<a href="${l.h}" class="result-link" onclick="trackDL('${l.t}','${qRole}')">
      <div><strong>${l.t}</strong><span>${l.d}</span></div>
      <span class="result-link-arrow">&rarr;</span>
    </a>`
  ).join('');

  document.getElementById('rCTA').innerHTML = res.cta.map(c =>
    `<a href="${c.h}" class="btn ${c.o ? 'btn-outline' : 'btn-primary'}">${c.t}</a>`
  ).join('');

  document.getElementById('qs2').classList.remove('active');
  document.getElementById('qResult').classList.add('active');
  document.getElementById('qProgress').style.width = '100%';
  logEvent('quiz_complete', { role: qRole, need: qNeed });
}

function qReset() {
  qRole = null;
  qNeed = null;
  document.getElementById('qResult').classList.remove('active');
  document.getElementById('qs1').classList.add('active');
  document.getElementById('qProgress').style.width = '0%';
  document.querySelectorAll('.quiz-opt').forEach(o => o.classList.remove('sel'));
  disable('qNext1');
}

// Expose quiz functions globally for inline onclick attributes
Object.assign(window, { qPick, qStep2, qBack, qResult, qReset, enable, disable });

function initQuiz() {
  if (!document.getElementById('qs1')) return;
  disable('qNext1');
  disable('qNext2');
}


/* ─────────────────────────────────────────────────────────────
   EMAIL SUBSCRIBE  (quiz result panel)
   ───────────────────────────────────────────────────────────── */
async function doSubscribe() {
  const emailEl = document.getElementById('subEmail');
  const msgEl   = document.getElementById('subMsg');
  if (!emailEl || !msgEl) return;

  const email = emailEl.value.trim();
  if (!email || !email.includes('@')) {
    msgEl.textContent = 'Please enter a valid email address.';
    msgEl.className   = 'msg-err';
    return;
  }

  msgEl.textContent = 'Subscribing...';
  msgEl.className   = '';

  if (sb) {
    const { error } = await sb.from('email_subscribers').insert([{
      email,
      role:   qRole,
      source: 'quiz'
    }]);
    // code 23505 = duplicate - still treat as success
    if (error && error.code !== '23505') {
      msgEl.textContent = 'Something went wrong. Please try again.';
      msgEl.className   = 'msg-err';
      return;
    }
  }

  msgEl.textContent = 'Subscribed! Check your inbox for a welcome message.';
  msgEl.className   = 'msg-ok';
  emailEl.value     = '';
  logEvent('email_subscribe', { role: qRole, source: 'quiz' });
}

window.doSubscribe = doSubscribe;


/* ─────────────────────────────────────────────────────────────
   REQUIRED FIELDS
   Names the empty fields in the message instead of "fill out every
   field" and outlines them. The person stays where they are, next to
   the message, rather than being scrolled away from it.
   ───────────────────────────────────────────────────────────── */
function fgFieldName(el) {
  if (el.dataset.name) return el.dataset.name;
  const lab = document.querySelector('label[for="' + el.id + '"]');
  let t = lab ? lab.textContent : (el.getAttribute('aria-label') || el.placeholder || el.id);
  return t.replace(/\(optional[^)]*\)/i, '').replace(/[*:]/g, '').replace(/\s+/g, ' ').trim();
}
// Lower-cases ordinary words for the middle of a sentence and keeps words
// such as LinkedIn and STEM as written.
function fgInSentence(t) {
  return t.split(' ').map(w => /[A-Z]/.test(w.slice(1)) ? w : w.toLowerCase()).join(' ');
}
function fgListNames(names) {
  names = names.map(fgInSentence);
  if (names.length < 2) return names[0] || '';
  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}
/* Returns a sentence such as "Please fill in Full name and School." or
   '' when nothing is missing. */
function fgMissing(ids) {
  const els = ids.map(id => document.getElementById(id)).filter(Boolean);
  els.forEach(el => el.removeAttribute('aria-invalid'));
  const empty = els.filter(el => !String(el.value || '').trim());
  if (!empty.length) return '';
  empty.forEach(el => el.setAttribute('aria-invalid', 'true'));
  return 'Please fill in ' + fgListNames(empty.map(fgFieldName)) + '.';
}
window.fgMissing = fgMissing;
/* The inputs are not inside a <form>, so type="email" checks nothing.
   Returns a message (and marks the field) when the address does not look
   like an email, or '' when it does. */
const FG_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FG_NOT_SAVED = 'We could not send this. Please email fairgameinitiative@outlook.com.';
function fgBadEmail(id) {
  const el = document.getElementById(id);
  if (!el || FG_EMAIL_RE.test(String(el.value || '').trim())) return '';
  el.setAttribute('aria-invalid', 'true');
  return 'Please check your email address. It should look like name@example.com.';
}
window.fgBadEmail = fgBadEmail;
// A field stops showing as missing as soon as the person types in it.
['input', 'change'].forEach(ev => document.addEventListener(ev, e => {
  if (e.target && e.target.getAttribute && e.target.getAttribute('aria-invalid') === 'true'
      && String(e.target.value || '').trim()) e.target.removeAttribute('aria-invalid');
}));
// Messages under forms are read out by screen readers when they change.
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.form-msg, .portal-msg, #contactFormMsg').forEach(m => {
    if (!m.hasAttribute('role')) m.setAttribute('role', 'status');
  });
});

/* ─────────────────────────────────────────────────────────────
   PORTAL FORMS  (/ - teacher & ambassador sign-up)
   ───────────────────────────────────────────────────────────── */
async function regTeacher() {
  const name   = (document.getElementById('tName')   || {}).value?.trim();
  const email  = (document.getElementById('tEmail')  || {}).value?.trim();
  const school = (document.getElementById('tSchool') || {}).value?.trim();
  const msgEl  = document.getElementById('tMsg');
  if (!msgEl) return;

  if (!name || !email || !school) {
    msgEl.textContent = 'Please fill out all fields.';
    msgEl.className   = 'portal-msg msg-err';
    return;
  }

  msgEl.textContent = 'Submitting...';
  msgEl.className   = 'portal-msg';

  if (sb) {
    const { error } = await sb.from('portal_requests').insert([{
      name, email, school, type: 'teacher'
    }]);
    if (error) {
      msgEl.textContent = 'Error - please email fairgameinitiative@outlook.com';
      msgEl.className   = 'portal-msg msg-err';
      return;
    }
  }

  msgEl.textContent = "Request received! We'll send your access link within 24 hours.";
  msgEl.className   = 'portal-msg msg-ok';
  logEvent('portal_request', { type: 'teacher' });
}

async function regAmbassador() {
  const name   = (document.getElementById('aName')   || {}).value?.trim();
  const email  = (document.getElementById('aEmail')  || {}).value?.trim();
  const school = (document.getElementById('aSchool') || {}).value?.trim();
  const msgEl  = document.getElementById('aMsg');
  if (!msgEl) return;

  if (!name || !email || !school) {
    msgEl.textContent = 'Please fill out all fields.';
    msgEl.className   = 'portal-msg msg-err';
    return;
  }

  msgEl.textContent = 'Submitting...';
  msgEl.className   = 'portal-msg';

  if (sb) {
    const { error } = await sb.from('portal_requests').insert([{
      name, email, school, type: 'ambassador'
    }]);
    if (error) {
      msgEl.textContent = 'Error - please email fairgameinitiative@outlook.com';
      msgEl.className   = 'portal-msg msg-err';
      return;
    }
  }

  msgEl.textContent = "Application received! We'll be in touch within 48 hours.";
  msgEl.className   = 'portal-msg msg-ok';
  logEvent('portal_request', { type: 'ambassador' });
}

/* magicLink() lived here and was exported to window, but nothing on the
   site ever called it. Teachers and ambassadors sign in with an email
   address and a password; the only remaining one-time-link path is the
   judge portal invite below, which judges need because they never set a
   password. Keeping a second, unreachable sign-in route around only made
   it harder to reason about how anyone actually gets in. */

Object.assign(window, { regTeacher, regAmbassador });


/* ─────────────────────────────────────────────────────────────
   VOLUNTEER PAGE - judge & mentor application forms
   Fill in these three values after setting up EmailJS
   (see instructions at bottom of this file / README)
   ───────────────────────────────────────────────────────────── */
const VOL_EJS_SERVICE  = 'YOUR_SERVICE_ID';   // e.g. 'service_abc123'
const VOL_EJS_TEMPLATE = 'YOUR_TEMPLATE_ID';  // e.g. 'template_xyz456'
const VOL_EJS_KEY      = 'YOUR_PUBLIC_KEY';   // Account > API Keys on emailjs.com

function getExpertise() {
  const map = {
    je1: 'Biology / Life Sciences',
    je2: 'Chemistry / Biochemistry',
    je3: 'Physics / Engineering',
    je4: 'Environmental Science',
    je5: 'Computer Science / Math',
    je6: 'Medicine / Health Sciences',
  };
  return Object.entries(map)
    .filter(([id]) => document.getElementById(id)?.checked)
    .map(([, label]) => label);
}

function handleJTravelOther(sel) {
  const other = document.getElementById('jTravelOther');
  if (other) other.style.display = sel.value === 'other' ? 'block' : 'none';
}
window.handleJTravelOther = handleJTravelOther;

/* The location picker on the judge form. Mounted once on load; read
   back by submitJudge(). */
let judgeLocation = null;
function initJudgeLocation() {
  const el = document.getElementById('jLocation');
  if (el && window.FG_GEO) judgeLocation = FG_GEO.mountPicker(el, { prefix: 'j' });
}

/* ── Referral and source tags ─────────────────────────────────
   volunteer.html?ref=BI-42-K7QX credits the judge whose link it was;
   ?src=TX-ACS tags which outreach channel the visit came from. Both are
   kept for the session, so browsing another page before applying does
   not lose them. */
const REF_RE = /^[A-Z]{2}-\d{2,3}-[A-Z0-9]{2,6}$/;
const SRC_RE = /^[\w.-]{1,40}$/;

function readSignupTags() {
  const params = new URLSearchParams(window.location.search);
  const tags = {};
  try { Object.assign(tags, JSON.parse(sessionStorage.getItem('fgSignupTags') || '{}')); } catch (_) {}
  const ref = (params.get('ref') || '').trim().toUpperCase();
  const src = (params.get('src') || params.get('utm_source') || '').trim();
  if (REF_RE.test(ref)) tags.ref = ref;
  if (SRC_RE.test(src)) tags.src = src;
  try { sessionStorage.setItem('fgSignupTags', JSON.stringify(tags)); } catch (_) {}
  return tags;
}

function initJudgeReferral() {
  const note = document.getElementById('jRefNote');
  if (!note) return;
  const { ref } = readSignupTags();
  if (!ref) return;
  note.textContent = 'You were invited by a FairGame judge - thank you for joining them.';
  note.style.display = 'block';
}

function judgeShareUrl(code) {
  return 'https://fairgameinitiative.org/volunteer.html?ref=' + encodeURIComponent(code) + '#judge';
}

async function copyJudgeLink(btn) {
  const input = btn.parentElement.querySelector('input');
  try { await navigator.clipboard.writeText(input.value); }
  catch (_) { input.select(); document.execCommand('copy'); }
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
}
window.copyJudgeLink = copyJudgeLink;

/* Writes a row, dropping any column the database does not have yet and
   trying again. The form ships ahead of migrations 14 and 15; an
   application must never be lost because a column is missing. */
async function insertJudgeRow(row) {
  const r = { ...row };
  for (let i = 0; i < 20; i++) {
    const { error } = await sb.from('judges').insert([r]);
    if (!error) return { error: null };
    const m = (error.message || '').match(/'(\w+)' column|column "?(?:\w+\.)?(\w+)"? (?:of relation \S+ )?does not exist/);
    const col = m && (m[1] || m[2]);
    if (!col || !(col in r)) return { error };
    console.warn('[Judge] column missing, saving without it:', col);
    delete r[col];
  }
  return { error: { message: 'too many missing columns' } };
}

const LEVEL_TO_PREFERRED = {
  'School fair':   ['school'],
  'District fair': ['district', 'regional'],
  'State fair':    ['state'],
  'Any level':     ['school', 'district', 'regional', 'state'],
};

async function submitJudge() {
  const val = id => document.getElementById(id)?.value.trim() || '';
  const name      = val('jName');
  const email     = val('jEmail');
  const org       = val('jOrg');
  const travelSel = val('jTravel');
  const travelNum = val('jTravelOther');
  const travel_range = travelSel === 'other' ? (travelNum || 'other') : travelSel;
  const travel_miles = travelSel === 'statewide' ? 9999
    : travelSel === 'other' ? (parseInt(travelNum) || 50)
    : (parseInt(travelSel) || 10);
  const level     = val('jLevel');
  const notes     = val('jNotes');
  const heard     = val('jHeard');
  const linkedRaw = val('jLinkedIn');
  const workEmail = val('jWorkEmail');
  const pw        = document.getElementById('jPw')?.value || '';
  const pwConfirm = document.getElementById('jPwConfirm')?.value || '';
  const expertise = getExpertise();
  const grades    = ['jg1','jg2','jg3'].filter(id => document.getElementById(id)?.checked).map(id => document.getElementById(id).value);
  const months    = [...document.querySelectorAll('#jMonths input:checked')].map(i => i.value);
  const virtual   = !!document.getElementById('jVirtual')?.checked;
  const conduct   = !!document.getElementById('jConduct')?.checked;
  const msgEl     = document.getElementById('judgeMsg');
  const submitBtn = document.getElementById('jSubmit');
  if (!msgEl) return;

  const fail = text => {
    msgEl.textContent = text; msgEl.className = 'form-msg error';
    if (submitBtn) submitBtn.disabled = false;
  };

  // Half-filled judge records cannot be matched to a fair, and chasing
  // the rest by email never worked. City, ZIP and everything marked
  // optional are the exceptions.
  if (!name || !email || !org || !travelSel || !level) {
    return fail(fgMissing(['jName', 'jEmail', 'jOrg', 'jTravel', 'jLevel']));
  }
  const badJudgeEmail = fgBadEmail('jEmail');
  if (badJudgeEmail) return fail(badJudgeEmail);
  if (!judgeLocation) return fail('The location list did not load - please refresh the page.');
  const loc = await judgeLocation.read();
  if (!loc.ok) return fail(loc.error);
  if (travelSel === 'other' && !travelNum) {
    return fail('Please enter how many miles you are willing to travel.');
  }
  if (!expertise.length) return fail('Please select at least one area of expertise.');
  if (!grades.length)    return fail('Please choose at least one grade level you would like to judge.');
  const linkedin = linkedRaw ? normalizeLinkedIn(linkedRaw) : null;
  if (linkedRaw && !linkedin) return fail('That does not look like a LinkedIn profile address - fix it or leave it blank.');
  if (workEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail)) return fail('Please check the work email, or leave it blank.');
  if (pw.length < 8)     return fail('Please choose a password of at least 8 characters.');
  if (pw !== pwConfirm)  return fail('Those two passwords do not match.');
  if (!conduct)          return fail('Please read and agree to the Judge Code of Conduct.');

  // A second click while the first is still saving was one way the same
  // person ended up in the table twice.
  if (submitBtn) submitBtn.disabled = true;
  msgEl.textContent = 'Submitting…';
  msgEl.className   = 'form-msg';
  msgEl.style.display = 'block';

  const alreadyApplied = () => {
    msgEl.innerHTML = 'You have already applied with <strong>' + email.replace(/</g, '&lt;') + '</strong>, so there is nothing more to do here. '
      + 'If you have been approved, <a href="/login">sign in</a>. To change your application, sign in and edit your profile, '
      + 'or email <a href="mailto:fairgameinitiative@outlook.com">fairgameinitiative@outlook.com</a>.';
    msgEl.className = 'form-msg error';
    if (submitBtn) submitBtn.disabled = false;
  };

  const P = { Biology:'BI', Chemistry:'CH', Physics:'PH', Environmental:'EN', Computer:'CS', Medicine:'ME' };
  const first  = expertise[0] || '';
  const prefix = Object.entries(P).find(([k]) => first.includes(k))?.[1] || 'GN';
  const fips   = String(Math.floor(Math.random() * 90) + 10);
  // Four characters, not two: the code is now also a referral link, and
  // two left too few combinations to stay unique across thousands.
  const rnd    = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X');
  const code   = `${prefix}-${fips}-${rnd}`;
  const tags   = readSignupTags();
  let confirmationSent = false;

  // Without the database library nothing below would be saved.
  if (!sb) return fail(FG_NOT_SAVED);

  if (sb) {
    const { data: exists, error: dupErr } = await sb.rpc('fg_judge_email_exists', { p_email: email });
    if (dupErr) console.warn('[Judge] duplicate check unavailable:', dupErr.message);
    if (exists === true) return alreadyApplied();

    const now = new Date().toISOString();
    const row = {
      name,
      email,
      code,
      org:               org || '',
      city:              loc.value.city,
      state_code:        loc.value.state_code,
      postal_code:       loc.value.postal_code,
      latitude:          loc.value.latitude,
      longitude:         loc.value.longitude,
      geocode_source:    loc.value.geocode_source,
      geocoded_at:       loc.value.latitude != null ? now : null,
      country:           loc.value.country,
      region:            loc.value.region,
      travel_range,
      travel_miles,
      expertise,
      available_level:   level || 'Any level',
      preferred_levels:  LEVEL_TO_PREFERRED[level] || [],
      preferred_grade_bands: grades,
      available_months:  months,
      virtual_ok:        virtual,
      linkedin,
      work_email:        workEmail || null,
      heard_about:       heard || null,
      signup_source:     tags.src || null,
      referred_by:       tags.ref || null,
      conduct_agreed_at: now,
      notes:             notes || '',
      status:            'unverified',
      created_at:        now
    };
    const { error: judgeErr } = await insertJudgeRow(row);

    if (judgeErr) {
      // The unique index from migration 15 catches what the check above
      // could not, e.g. two tabs submitted at once.
      if (judgeErr.code === '23505' || /duplicate key/i.test(judgeErr.message || '')) return alreadyApplied();
      return fail('Error saving your application - please email fairgameinitiative@outlook.com');
    }

    /* Create the account with the password they just chose. This used to
       send a one-time magic link instead, which left the judge with no
       password and no second way in once the link was spent - and for a
       filtered inbox the scanner often spent it first. A password is the
       durable credential; the 6-digit code on the login page is the
       fallback. Failure here is reported, because a judge who cannot sign
       in has no way of discovering that themselves. */
    const { error: authErr } = await sb.auth.signUp({
      email,
      password: pw,
      options: {
        data: { name, role: 'judge' },
        emailRedirectTo: window.location.origin + '/login.html'
      }
    });

    // "We got your application", from supabase/functions/judge-confirmation.
    // Until that function is deployed this fails quietly and the message
    // on screen is the only confirmation - so it only mentions the email
    // when one was actually sent.
    confirmationSent = await Promise.race([
      sb.functions.invoke('judge-confirmation', { body: { email } }).then(r => r?.data?.sent === true).catch(() => false),
      new Promise(r => setTimeout(() => r(false), 8000)),
    ]);

    if (authErr && !/already registered|already exists/i.test(authErr.message || '')) {
      msgEl.innerHTML = 'Your application was saved, but we could not create your portal account: '
        + authErr.message
        + '<br>Please email fairgameinitiative@outlook.com and we will set it up by hand.';
      msgEl.className = 'form-msg error';
      if (submitBtn) submitBtn.disabled = false;
      return;
    }
  }

  // Notify admin via EmailJS (fire-and-forget)
  if (VOL_EJS_SERVICE !== 'YOUR_SERVICE_ID' && typeof emailjs !== 'undefined') {
    emailjs.send(VOL_EJS_SERVICE, VOL_EJS_TEMPLATE, {
      form_type:  'Judge Application',
      from_name:  name,
      from_email: email,
      details:    `Org: ${org || 'N/A'} | Location: ${FG_GEO.label(loc.value)}${loc.value.postal_code ? ' ' + loc.value.postal_code : ''} | Travel: ${travel_range} | Level: ${level || 'Any'} | Grades: ${grades.join(', ')} | Virtual: ${virtual ? 'yes' : 'no'} | Months: ${months.join(', ') || 'not given'} | Expertise: ${expertise.join(', ') || 'None selected'} | Heard: ${heard || 'N/A'} | Ref: ${tags.ref || '-'} | Src: ${tags.src || '-'} | Notes: ${notes || 'N/A'} | Code: ${code}`
    }, VOL_EJS_KEY).catch(() => {});
  }

  ['jName','jEmail','jOrg','jNotes','jTravelOther','jPw','jPwConfirm','jLinkedIn','jWorkEmail','jHeard','jLevel','jTravel'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  ['je1','je2','je3','je4','je5','je6','jg1','jg2','jg3','jVirtual','jConduct'].forEach(id => { const el = document.getElementById(id); if (el) el.checked = false; });
  document.querySelectorAll('#jMonths input').forEach(i => { i.checked = false; });
  const trvOther = document.getElementById('jTravelOther'); if (trvOther) trvOther.style.display = 'none';
  judgeLocation.clear();
  if (submitBtn) submitBtn.disabled = false;

  /* No longer "check your email for a link" - the portal opens when an
     admin approves the application, and the judge signs in with the
     password they just set. Promising immediate access was what sent
     people back to the login page again and again. */
  msgEl.innerHTML = `<strong>Application received!</strong> Your judge code is <strong>${code}</strong>.${confirmationSent ? ' A confirmation is on its way to your inbox.' : ''}<br><br>`
    + `We review every judge application personally, because judges see student work and school contact details. `
    + `You will get an email once you are approved - typically 1&ndash;3 business days. `
    + `After that, sign in at <a href="/login">the portal</a> with this email address and the password you just chose.<br><br>`
    + `<strong>Know someone who would make a good judge?</strong> Share your link - everyone who applies through it is credited to you:`
    + `<div class="ref-share"><input type="text" readonly value="${judgeShareUrl(code)}" onclick="this.select()" aria-label="Your referral link"/>`
    + `<button type="button" class="btn btn-primary" style="padding:8px 14px;font-size:.8rem;" onclick="copyJudgeLink(this)">Copy</button></div>`;
  msgEl.className   = 'form-msg success';
  logEvent('judge_application', { level, expertise, code, state: loc.value.state_code, country: loc.value.country, virtual, ref: tags.ref || null, src: tags.src || null });
}

/* Mentors are matched with minors, so an application has to point at a
   profile the review can actually open. Accepts a pasted address with or
   without the scheme, and country subdomains like uk.linkedin.com.
   Returns null when it is not a LinkedIn address at all. */
function normalizeLinkedIn(raw) {
  const host = (raw || '').trim().replace(/\/+$/, '').replace(/^https?:\/\//i, '');
  if (!/^([a-z0-9-]+\.)?linkedin\.com\/\S+$/i.test(host)) return null;
  return 'https://' + (/^[a-z0-9-]+\.linkedin\.com/i.test(host) ? host : 'www.' + host);
}

async function submitMentor() {
  const name   = document.getElementById('mName')?.value.trim();
  const email  = document.getElementById('mEmail')?.value.trim();
  const role   = document.getElementById('mRole')?.value.trim();
  const field  = document.getElementById('mField')?.value.trim();
  const hours  = document.getElementById('mHours')?.value;
  const format = document.getElementById('mFormat')?.value;
  const bio    = document.getElementById('mBio')?.value.trim();
  const liRaw  = document.getElementById('mLinkedIn')?.value.trim();
  const msgEl  = document.getElementById('mentorMsg');
  if (!msgEl) return;

  if (!name || !email || !role || !field || !hours || !format || !bio) {
    msgEl.textContent = fgMissing(['mName', 'mEmail', 'mRole', 'mField', 'mHours', 'mFormat', 'mBio']);
    msgEl.className   = 'form-msg error';
    return;
  }

  if (!liRaw) {
    msgEl.textContent = 'Please include your LinkedIn profile - we review it before matching you with a student.';
    msgEl.className   = 'form-msg error';
    return;
  }
  const linkedin = normalizeLinkedIn(liRaw);
  if (!linkedin) {
    msgEl.textContent = 'That does not look like a LinkedIn profile address. It should look like https://www.linkedin.com/in/yourname';
    msgEl.className   = 'form-msg error';
    return;
  }

  msgEl.textContent = 'Submitting…';
  msgEl.className   = 'form-msg';
  msgEl.style.display = 'block';

  if (sb) {
    const { error } = await sb.from('portal_requests').insert([{
      name, email,
      school: role || '',
      type:   'mentor',
      status: 'pending',
      data:   { field, hours, format, bio, linkedin, source: 'volunteer_form' }
    }]);
    if (error) {
      msgEl.textContent = 'Error submitting - please email fairgameinitiative@outlook.com';
      msgEl.className   = 'form-msg error';
      return;
    }
  }

  // Notify admin via EmailJS (fire-and-forget)
  if (VOL_EJS_SERVICE !== 'YOUR_SERVICE_ID' && typeof emailjs !== 'undefined') {
    emailjs.send(VOL_EJS_SERVICE, VOL_EJS_TEMPLATE, {
      form_type:  'Mentor / FairGame Family Application',
      from_name:  name,
      from_email: email,
      details:    `Role/Title: ${role || 'N/A'} | STEM Field: ${field} | LinkedIn: ${linkedin} | Hours/month: ${hours || 'N/A'} | Format: ${format || 'N/A'} | Bio: ${bio}`
    }, VOL_EJS_KEY).catch(() => {});
  }

  ['mName','mEmail','mRole','mField','mLinkedIn','mBio'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  const mh = document.getElementById('mHours'); if (mh) mh.value = '';
  const mf = document.getElementById('mFormat'); if (mf) mf.value = '';

  msgEl.textContent = "Application received! Because mentors work with students, we personally review every application - typically within 3–5 business days. If approved, we'll email you, and you'll be matched to a student whose project fits your background.";
  msgEl.className   = 'form-msg success';
  logEvent('mentor_application', { field, hours });
}

function getStudentTopics() {
  const map = {
    st1: 'Biology / Life Sciences',
    st2: 'Chemistry / Biochemistry',
    st3: 'Physics / Engineering',
    st4: 'Environmental Science',
    st5: 'Computer Science / Math',
    st6: 'Medicine / Health Sciences',
  };
  return Object.entries(map)
    .filter(([id]) => document.getElementById(id)?.checked)
    .map(([, label]) => label);
}

async function submitStudentMentorRequest() {
  const name    = document.getElementById('srName')?.value.trim();
  const email   = document.getElementById('srEmail')?.value.trim();
  const school  = document.getElementById('srSchool')?.value.trim();
  const grade   = document.getElementById('srGrade')?.value;
  const state   = document.getElementById('srState')?.value.trim();
  const format  = document.getElementById('srFormat')?.value;
  const title   = document.getElementById('srTitle')?.value.trim();
  const desc    = document.getElementById('srDesc')?.value.trim();
  const help    = document.getElementById('srHelp')?.value;
  const topics  = getStudentTopics();
  const msgEl   = document.getElementById('srMsg');
  if (!msgEl) return;

  if (!name || !email || !school || !grade || !state || !format || !title || !desc || !help) {
    msgEl.textContent = fgMissing(['srName', 'srEmail', 'srSchool', 'srGrade', 'srState', 'srFormat', 'srTitle', 'srDesc', 'srHelp']);
    msgEl.className   = 'form-msg error';
    return;
  }
  const badSrEmail = fgBadEmail('srEmail');
  if (badSrEmail) {
    msgEl.textContent = badSrEmail;
    msgEl.className   = 'form-msg error';
    return;
  }
  if (!topics.length) {
    msgEl.textContent = 'Please select at least one topic of interest.';
    msgEl.className   = 'form-msg error';
    return;
  }

  msgEl.textContent = 'Submitting…';
  msgEl.className   = 'form-msg';
  msgEl.style.display = 'block';

  if (!sb) {
    msgEl.textContent = FG_NOT_SAVED;
    msgEl.className   = 'form-msg error';
    return;
  }
  if (sb) {
    const { error } = await sb.from('portal_requests').insert([{
      name, email,
      school: school || '',
      type:   'student_mentor_request',
      status: 'pending',
      data:   { grade, state, format, title, desc, help, topics, source: 'mentor_request_form' }
    }]);
    if (error) {
      msgEl.textContent = 'Error submitting - please email fairgameinitiative@outlook.com';
      msgEl.className   = 'form-msg error';
      return;
    }
  }

  // Notify admin via EmailJS (fire-and-forget)
  if (VOL_EJS_SERVICE !== 'YOUR_SERVICE_ID' && typeof emailjs !== 'undefined') {
    emailjs.send(VOL_EJS_SERVICE, VOL_EJS_TEMPLATE, {
      form_type:  'Student Mentor Request',
      from_name:  name,
      from_email: email,
      details:    `School: ${school} | Grade: ${grade} | Location: ${state} | Format: ${format || 'N/A'} | Topics: ${topics.join(', ')} | Project: ${title || '(not set)'} | Help needed: ${help || 'N/A'} | Description: ${desc}`
    }, VOL_EJS_KEY).catch(() => {});
  }

  ['srName','srEmail','srSchool','srState','srTitle','srDesc'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  ['st1','st2','st3','st4','st5','st6'].forEach(id => { const el = document.getElementById(id); if (el) el.checked = false; });
  ['srGrade','srFormat','srHelp'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });

  // While the page carries the #mrPaused notice, do not promise a turnaround.
  msgEl.textContent = document.getElementById('mrPaused')
    ? "Request received! Matching is paused for the moment while we update the program. We'll match you with a mentor whose background fits your topic once it is up and running again."
    : "Request received! We'll match you with a mentor whose background fits your topic and reach out within 3–5 business days.";
  msgEl.className   = 'form-msg success';
  logEvent('student_mentor_request', { topics, grade });
}

Object.assign(window, { getExpertise, submitJudge, submitMentor, getStudentTopics, submitStudentMentorRequest });


/* ─────────────────────────────────────────────────────────────
   DONATE PAGE - amount selector & frequency toggle
   ───────────────────────────────────────────────────────────── */
function initDonate() {
  const customInput = document.getElementById('customAmt');
  const btnAmtEl    = document.getElementById('btnAmt');
  if (!customInput) return;

  customInput.addEventListener('input', () => {
    if (btnAmtEl) btnAmtEl.textContent = customInput.value || '0';
  });
}

function setAmt(btn, val) {
  document.querySelectorAll('.amt-btn').forEach(b => {
    if (['$25','$50','$100','$250','$500','Other'].includes(b.textContent.trim())) {
      b.classList.remove('active');
    }
  });
  btn.classList.add('active');
  const customInput = document.getElementById('customAmt');
  const btnAmtEl    = document.getElementById('btnAmt');
  if (val !== 'other' && customInput) {
    customInput.value = val;
    if (btnAmtEl) btnAmtEl.textContent = val;
  }
}

function setFreq(freq, btn) {
  document.querySelectorAll('#freqOnce, #freqMonthly').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function goToDonate() {
  const amt = document.getElementById('customAmt')?.value || '50';
  // TODO: replace with live Stripe/PayPal link when configured
  alert(
    `Donation processing coming soon!\n\n` +
    `Intended amount: $${amt}\n\n` +
    `For now, please email fairgameinitiative@outlook.com or use our ` +
    `PayPal link (to be added here).`
  );
}

Object.assign(window, { setAmt, setFreq, goToDonate });


/* ─────────────────────────────────────────────────────────────
   SETUP GUIDE PAGE - FAQ accordion & active TOC highlight
   ───────────────────────────────────────────────────────────── */
function initFAQ() {
  document.querySelectorAll('.faq-q').forEach(q => {
    q.addEventListener('click', () => {
      const item = q.closest('.faq-item');
      // Optionally close other open items
      // document.querySelectorAll('.faq-item.open').forEach(i => { if (i !== item) i.classList.remove('open'); });
      item.classList.toggle('open');
    });
  });
}

function initTOC() {
  const sections = document.querySelectorAll('[id]');
  const links    = document.querySelectorAll('.toc-list a');
  if (!links.length) return;

  window.addEventListener('scroll', () => {
    let current = '';
    sections.forEach(section => {
      if (window.scrollY >= section.offsetTop - 130) current = section.id;
    });
    links.forEach(a => {
      a.classList.toggle('active', a.getAttribute('href') === '#' + current);
    });
  }, { passive: true });
}


/* ─────────────────────────────────────────────────────────────
   TEACHERS PAGE - tab switcher
   ───────────────────────────────────────────────────────────── */
function showTab(id, btn) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const panel = document.getElementById('tab-' + id);
  if (panel) panel.classList.add('active');
  btn.classList.add('active');
}

window.showTab = showTab;


/* ─────────────────────────────────────────────────────────────
   SMOOTH ANCHOR SCROLLING
   Overrides default jump-to-anchor behaviour site-wide, accounts
   for the fixed nav height.
   ───────────────────────────────────────────────────────────── */
function initSmoothScroll() {
  const NAV_H = 68;
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', e => {
      const hash   = link.getAttribute('href');
      if (hash === '#') return;
      const target = document.querySelector(hash);
      if (!target) return;
      e.preventDefault();
      const top = target.getBoundingClientRect().top + window.scrollY - NAV_H - 16;
      window.scrollTo({ top, behavior: 'smooth' });
      // Update URL without jumping
      history.pushState(null, '', hash);
    });
  });
}


/* ─────────────────────────────────────────────────────────────
   PORTAL DOWNLOAD BUTTONS
   Buttons with class .dl-btn.locked redirect to the portal section
   rather than doing nothing. Every resource is free, so the guide pages
   now link straight to the file (or /templates); any locked button left
   over goes to /templates, not to sign-in.
   ───────────────────────────────────────────────────────────── */
function initLockedDownloads() {
  document.querySelectorAll('.dl-btn.locked, .dl-card-btn.locked').forEach(btn => {
    btn.addEventListener('click', () => {
      const portalEl = document.getElementById('portal');
      const portalPage = '/templates';
      if (portalEl) {
        // On pages that have the portal section inline
        const top = portalEl.getBoundingClientRect().top + window.scrollY - 84;
        window.scrollTo({ top, behavior: 'smooth' });
      } else {
        // On inner pages, go to homepage portal
        window.location.href = portalPage;
      }
    });
  });
}


/* ─────────────────────────────────────────────────────────────
   PAGE-SPECIFIC BOOT
   Each init function checks for the relevant DOM elements before
   doing anything, so this file is safe to load on every page.
   ───────────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  initNav();
  updateNavAuthState();
  initScrollReveal();
  initCountUp();
  initQuiz();
  initFAQ();
  initTOC();
  initDonate();
  initSmoothScroll();
  initLockedDownloads();
  initJudgeLocation();
  initJudgeReferral();

  // Log page view
  logEvent('page_view', { page: window.location.pathname });
});


/* ─────────────────────────────────────────────────────────────
   FAIR REGISTRATION  (fairregister.html)
   Teachers register their fair - writes to 'fairs' table
   ───────────────────────────────────────────────────────────── */
async function submitFair() {
  const school   = document.getElementById('fSchool')?.value.trim();
  const teacher  = document.getElementById('fTeacher')?.value.trim();
  const email    = document.getElementById('fEmail')?.value.trim();
  const city     = document.getElementById('fCity')?.value.trim();
  const county   = document.getElementById('fCounty')?.value.trim();
  const date     = document.getElementById('fDate')?.value;
  const students = parseInt(document.getElementById('fStudents')?.value || '0');
  const program  = document.getElementById('fProgram')?.value;
  const msgEl    = document.getElementById('fairMsg');
  if (!msgEl) return;

  if (!school || !teacher || !email) {
    msgEl.textContent = 'School name, teacher name, and email are required.';
    msgEl.style.color = '#c0392b'; return;
  }
  msgEl.textContent = 'Registering your fair...'; msgEl.style.color = 'var(--gray-500)';

  if (sb) {
    const { data: fair, error } = await sb.from('fairs').insert([{
      school_name: school, teacher_name: teacher, teacher_email: email,
      city, county, fair_date: date, student_count: students,
      program_type: program, status: 'planning'
    }]).select().single();

    if (error) { msgEl.textContent = 'Error - please try again or email us.'; msgEl.style.color = '#c0392b'; return; }

    // Auto-match: find judges in same county
    if (fair && county) {
      const { data: nearbyJudges } = await sb.from('judges')
        .select('*')
        .eq('status', 'active')
        .ilike('city', `%${county}%`);

      if (nearbyJudges?.length) {
        msgEl.textContent = `Fair registered! Found ${nearbyJudges.length} potential judge${nearbyJudges.length > 1 ? 's' : ''} in your area. Check the judge map to send requests.`;
        msgEl.style.color = 'var(--green-600)';
      } else {
        msgEl.textContent = 'Fair registered! Visit the judge map to browse and request judges in your district.';
        msgEl.style.color = 'var(--green-600)';
      }
    } else {
      msgEl.textContent = 'Fair registered successfully!';
      msgEl.style.color = 'var(--green-600)';
    }
  } else {
    msgEl.textContent = 'Fair registered! (Supabase not connected - add credentials to script.js)';
    msgEl.style.color = 'var(--green-600)';
  }

  logEvent('fair_registered', { school, program, county });
}

window.submitFair = submitFair;


/* ─────────────────────────────────────────────────────────────
   JUDGE ACCEPT / DECLINE  (linked from email)
   When a judge receives a match request email, they click a
   link that goes to ?request=<id>&action=accept|decline
   ───────────────────────────────────────────────────────────── */
async function handleJudgeResponse() {
  const params  = new URLSearchParams(window.location.search);
  const reqId   = params.get('request');
  const action  = params.get('action');
  const banner  = document.getElementById('judgeResponseBanner');
  if (!reqId || !action || !banner) return;

  banner.style.display = 'block';

  if (!sb) {
    banner.textContent = action === 'accept'
      ? 'Thank you for accepting! The teacher will be in touch shortly.'
      : 'Response recorded. Thank you for letting us know.';
    return;
  }

  const status = action === 'accept' ? 'accepted' : 'declined';
  const { error } = await sb.from('judge_requests')
    .update({ status, responded_at: new Date().toISOString() })
    .eq('id', reqId);

  if (error) { banner.textContent = 'Error updating response. Please email fairgameinitiative@outlook.com'; return; }

  banner.textContent = action === 'accept'
    ? 'You\'re confirmed as a judge! The teacher will contact you with details.'
    : 'No problem - your response has been recorded. Thank you for considering it.';
  banner.style.background = action === 'accept' ? 'var(--green-50)' : 'var(--gray-50)';
  banner.style.borderColor = action === 'accept' ? 'var(--green-500)' : 'var(--gray-300)';
}

window.handleJudgeResponse = handleJudgeResponse;


/* ─────────────────────────────────────────────────────────────
   CONTACT / INTEREST FORMS  (/ contact section)
   ───────────────────────────────────────────────────────────── */
function switchContactTab(btn, type) {
  document.querySelectorAll('.contact-tab').forEach(b => {
    b.style.color = 'var(--gray-500)';
    b.style.borderBottomColor = 'transparent';
    b.classList.remove('active');
  });
  btn.style.color = 'var(--green-700)';
  btn.style.borderBottomColor = 'var(--green-600)';
  btn.classList.add('active');
  document.getElementById('contactSchool').style.display  = type === 'school'  ? 'block' : 'none';
  document.getElementById('contactStudent').style.display = type === 'student' ? 'block' : 'none';
}
window.switchContactTab = switchContactTab;

async function submitContactForm(type) {
  const msgEl = document.getElementById('contactFormMsg');
  let name, email, school, message;
  if (type === 'school') {
    name    = document.getElementById('csName')?.value.trim();
    email   = document.getElementById('csEmail')?.value.trim();
    school  = document.getElementById('csSchool')?.value.trim();
    message = document.getElementById('csMsg')?.value.trim();
  } else {
    name    = document.getElementById('ctName')?.value.trim();
    email   = document.getElementById('ctEmail')?.value.trim();
    school  = document.getElementById('ctSchool')?.value.trim();
    message = document.getElementById('ctMsg')?.value.trim();
  }
  // School is required on both tabs - too many enquiries arrived with no
  // school on them, which leaves nothing to follow up on.
  if (!name || !email || !school || !message) {
    const p = type === 'school' ? 'cs' : 'ct';
    msgEl.textContent = fgMissing([p + 'Name', p + 'Email', p + 'School', p + 'Msg']);
    msgEl.style.color = '#c0392b';
    return;
  }
  const badContactEmail = fgBadEmail(type === 'school' ? 'csEmail' : 'ctEmail');
  if (badContactEmail) { msgEl.textContent = badContactEmail; msgEl.style.color = '#c0392b'; return; }
  msgEl.textContent = 'Sending...'; msgEl.style.color = 'var(--gray-500)';

  if (!sb) { msgEl.textContent = FG_NOT_SAVED; msgEl.style.color = '#c0392b'; return; }
  if (sb) {
    const { error } = await sb.from('portal_requests').insert([{
      name, email, school: school || '', type: type === 'school' ? 'teacher' : 'student',
      status: 'interest', data: { message, source: 'contact_form' }
    }]);
    if (error) { msgEl.textContent = 'Something went wrong - email us at fairgameinitiative@outlook.com'; msgEl.style.color = '#c0392b'; return; }
  }

  // Send email notification via EmailJS
  // To activate: sign up at emailjs.com, create a service + template, paste IDs below.
  // Template variables available: {{from_name}}, {{from_email}}, {{school}}, {{contact_type}}, {{message}}
  const EMAILJS_SERVICE  = 'YOUR_SERVICE_ID';   // e.g. 'service_abc123'
  const EMAILJS_TEMPLATE = 'YOUR_TEMPLATE_ID';  // e.g. 'template_xyz456'
  const EMAILJS_KEY      = 'YOUR_PUBLIC_KEY';   // found under Account > API Keys
  if (EMAILJS_SERVICE !== 'YOUR_SERVICE_ID' && typeof emailjs !== 'undefined') {
    emailjs.send(EMAILJS_SERVICE, EMAILJS_TEMPLATE, {
      from_name:    name,
      from_email:   email,
      school:       school || '(not provided)',
      contact_type: type === 'school' ? 'School / Teacher' : 'Student',
      message:      message || '(no message)'
    }, EMAILJS_KEY).catch(() => {}); // fire-and-forget; don't block on email failure
  }

  msgEl.textContent = "Got it! We'll be in touch within 48 hours.";
  msgEl.style.color = 'var(--green-600)';
  logEvent('contact_form', { type, school });
}
window.submitContactForm = submitContactForm;

/* === / === */
(function() {
  const SB_URL = 'https://buzcxrbjutexiofetgvn.supabase.co';
  const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emN4cmJqdXRleGlvZmV0Z3ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3Nzc1NTEsImV4cCI6MjA4OTM1MzU1MX0.ifMup4fCcfHaf7Q4TYfi1X1V-J8tQpu2JwaqvjBcsBQ';
  try {
    const sb = window.supabase
      ? window.supabase.createClient(SB_URL, SB_KEY)
      : null;
    if (sb) {
      sb.auth.getSession().then(({ data: { session } }) => {
        const btn = document.getElementById('navUserBtn');
        if (session?.user && btn) {
          // Same reason as the nav button above: user_roles decides this,
          // and only the router reads it.
          btn.href = '/portal-router';
          btn.title = 'Go to my portal';
          btn.classList.add('logged-in');
          const label = btn.querySelector('.nav-user-label');
          if (label) label.textContent = 'My portal';
        }
      });
    }
  } catch(e) {}
})();
