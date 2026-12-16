/* ================================================================
   FairGame - portal-shared.js
   Auth (email/password + Google OAuth), session, nav, file utils.
   Load FIRST on every portal page via <script src="/portal-shared.js">
   ================================================================ */

'use strict';

/* Text that other people typed (names, schools, notes, messages) is
   escaped before it goes into a page, so it shows as text and can never
   run as code in someone else's session. fgJsArg is for the rare value
   that has to sit inside an onclick="..." attribute. */
function fgEsc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fgJsArg(v) { return fgEsc(JSON.stringify(String(v == null ? '' : v))); }
window.fgEsc = fgEsc;
window.fgJsArg = fgJsArg;
/* Short name used by every portal script. Do not redefine it elsewhere:
   page scripts call this one. */
function esc(v) { return fgEsc(v); }

const SB_URL = 'https://buzcxrbjutexiofetgvn.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1emN4cmJqdXRleGlvZmV0Z3ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM3Nzc1NTEsImV4cCI6MjA4OTM1MzU1MX0.ifMup4fCcfHaf7Q4TYfi1X1V-J8tQpu2JwaqvjBcsBQ';

let sb = null;
let currentUser = null;
let currentRole = null;

try {
  if (window.supabase && SB_URL !== 'YOUR_SUPABASE_URL') {
    sb = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
    });
  }
} catch (e) { console.warn('[Portal] Supabase not configured - running in dev mode.'); }

const ROLE_ROUTES = {
  teacher:    '/portal-teacher',
  ambassador: '/portal-ambassador',
  student:    '/portal-student',
  judge:      '/portal-judge',
  mentor:     '/portal-mentor',
  admin:      '/portal-admin',
  state_director:       '/portal-state',
  regional_coordinator: '/portal-state',
};
async function doSignOut() {
  if (sb) await sb.auth.signOut();
  window.location.reload();
}

/* Switch identities without ending sessions on other devices. The login
   page's switch mode deliberately skips its normal existing-session redirect. */
async function portalSwitchAccount() {
  try {
    if (sb) {
      const { error } = await sb.auth.signOut({ scope: 'local' });
      if (error) throw error;
    }
  } catch (error) {
    console.warn('[Portal] Local sign-out before account switch failed:', error);
  }
  window.location.assign('/login?switch=1');
}
window.portalSwitchAccount = portalSwitchAccount;

/* ── Role lookup ─────────────────────────────────────────────────
   user_roles is the only source of truth for access control. It can
   only be written by an admin session or the service key, unlike
   user_metadata, which a signed-in user can rewrite on themselves from
   the browser. user_metadata still holds the display name only. */
const SELF_PROVISION_ROLES = ['student', 'ambassador', 'teacher'];

async function getRole(userId) {
  if (!sb || !userId) return null;
  const { data, error } = await sb.from('user_roles').select('role').eq('user_id', userId).maybeSingle();
  if (error) { console.warn('[Portal] getRole failed:', error.message); return null; }
  return data?.role || null;
}
window.getRole = getRole;

/* Claims a user_roles row for the three roles the signup form lets a
   person pick without review. Writes once - the underlying function
   does nothing on conflict - so it can never change a role that is
   already on file. */
async function claimRole(role) {
  if (!sb || !SELF_PROVISION_ROLES.includes(role)) return null;
  const { data, error } = await sb.rpc('fg_self_provision_role', { p_role: role });
  if (error) { console.warn('[Portal] claimRole failed:', error.message); return null; }
  return data;
}
window.claimRole = claimRole;

/* Mentors cannot self-provision the way a student can - the role is
   granted only when an admin has already approved a mentor application
   on this exact email. The approval is the human decision; this just
   delivers its effect on first sign-in, so an approved mentor is not
   stuck at the login page waiting for someone to run a query by hand. */
async function claimMentorRole() {
  if (!sb) return null;
  const { data, error } = await sb.rpc('fg_claim_mentor_role');
  if (error) { console.warn('[Portal] claimMentorRole failed:', error.message); return null; }
  return data;
}
window.claimMentorRole = claimMentorRole;

/* Admin is granted ahead of the account existing - an existing admin
   records the grant against an email address, and this turns it into a
   user_roles row on that person's first sign-in. Unlike the two claims
   below it is tried before the existing role is read, because the signup
   form has no admin option: a new admin may well have picked teacher or
   student on their way in, and the grant has to outrank that. The grant
   is spent when it is claimed, so this cannot re-promote someone who was
   deliberately removed later. */
async function claimAdminRole() {
  if (!sb) return null;
  const { data, error } = await sb.rpc('fg_claim_admin_role');
  if (error) { console.warn('[Portal] claimAdminRole failed:', error.message); return null; }
  return data;
}
window.claimAdminRole = claimAdminRole;

/* The judge counterpart. Same shape as claimMentorRole - the admin's
   Activate click on the judges row is the approval, and this only
   delivers its effect. Before migration 12 nothing granted 'judge' at
   all, so every judge was bounced to the login page no matter how well
   their sign-in link worked. */
async function claimJudgeRole() {
  if (!sb) return null;
  const { data, error } = await sb.rpc('fg_claim_judge_role');
  if (error) { console.warn('[Portal] claimJudgeRole failed:', error.message); return null; }
  return data;
}
window.claimJudgeRole = claimJudgeRole;

/* Distinguishes a judge waiting on activation from someone who never
   applied. Both have no role, and without this both get redirected to
   the login page, which is indistinguishable from the sign-in failing. */
async function judgeStatus() {
  if (!sb) return null;
  const { data, error } = await sb.rpc('fg_judge_status');
  if (error) { console.warn('[Portal] fg_judge_status failed:', error.message); return null; }
  return data;
}
window.judgeStatus = judgeStatus;

/* ── Sign-in link failures ───────────────────────────────────────
   Supabase reports a dead email link in the URL fragment and does not
   raise it through getSession(), so without reading it here the page
   just finds no session and redirects to the login form - which tells
   the person nothing and sends them back to request another link. */
function readAuthHashError() {
  const raw = (window.location.hash || '').replace(/^#/, '');
  if (!raw || raw.indexOf('error') === -1) return null;
  const p = new URLSearchParams(raw);
  const code = p.get('error_code') || p.get('error');
  if (!code) return null;
  return {
    code,
    description: (p.get('error_description') || '').replace(/\+/g, ' ')
  };
}
window.readAuthHashError = readAuthHashError;

/* ── Invitations (migration 18) ─────────────────────────────────
   accept-invite.html stashes the link's secret here before sending the
   person off to sign in. Whatever page they come back to - the router,
   the login page, a portal - sends them back to finish accepting, so a
   sign-in redirect that lands somewhere else does not lose the invite. */
const FG_INVITE_KEY = 'fg_pending_invite';
function fgPendingInvite() {
  try {
    const raw = localStorage.getItem(FG_INVITE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    // Only for a day - long enough to sign up, short enough not to haunt.
    if (!v?.token || Date.now() - (v.at || 0) > 86400000) { localStorage.removeItem(FG_INVITE_KEY); return null; }
    return v.token;
  } catch (_) { return null; }
}
/* Sends the person back to the accept page once per sign-in round trip.
   The accept page clears the flag each time it starts one, so someone who
   gives up halfway is not bounced away from their own portal all day. */
function fgResumeInvite() {
  const t = fgPendingInvite();
  if (!t || /\/accept-invite(\.html)?$/.test(location.pathname)) return false;
  try {
    const v = JSON.parse(localStorage.getItem(FG_INVITE_KEY));
    if (v.resumed) return false;
    localStorage.setItem(FG_INVITE_KEY, JSON.stringify({ ...v, resumed: true }));
  } catch (_) { return false; }
  location.replace('/accept-invite?token=' + encodeURIComponent(t));
  return true;
}
window.fgPendingInvite = fgPendingInvite;
window.fgResumeInvite = fgResumeInvite;

/* Creates an invitation and returns { link, email, expires_at, emailed,
   email_error }. Goes through the create-invite Edge Function, which
   emails the link; if that function is not deployed yet, creates the
   invitation directly and returns the link to send by hand. Either way
   the database decides whether this person may invite that one. */
async function fgCreateInvite(p) {
  if (!sb) throw new Error('Not connected.');
  const body = { role: p.role, email: p.email, full_name: p.full_name || '',
                 state: p.state || null, region_id: p.region_id || null,
                 send_email: p.send_email !== false };
  let notDeployed = false;
  try {
    const { data, error } = await sb.functions.invoke('create-invite', { body });
    if (!error && data?.link) return data;
    if (error) {
      const res = error.context;
      if (res && typeof res.status === 'number' && res.status !== 404) {
        let msg = error.message;
        try { msg = (await res.json()).error || msg; } catch (_) {}
        throw new Error(msg);
      }
      notDeployed = true;
    }
  } catch (e) {
    if (!/Failed to send a request|Failed to fetch|NetworkError|not found/i.test(e.message || '')) throw e;
    notDeployed = true;
  }
  if (!notDeployed) throw new Error('Could not create the invitation.');
  const { data: inv, error } = await sb.rpc('fg_create_invite', {
    p_role: body.role, p_email: body.email, p_full_name: body.full_name,
    p_state: body.state, p_region_id: body.region_id,
  });
  if (error) throw new Error(error.message);
  return {
    ...inv,
    link: location.origin + '/accept-invite?token=' + encodeURIComponent(inv.token),
    emailed: false,
    email_error: body.send_email ? 'The invite email service is not set up yet.' : null,
  };
}
window.fgCreateInvite = fgCreateInvite;

/* ── Auth guard ──────────────────────────────────────────────────
   expectedRole is one role, or a list of roles that share a page. */
function requireAuth(expectedRole, onReady) {
  const expected = Array.isArray(expectedRole) ? expectedRole : [expectedRole];
  // Admin pages never offer preview mode: typing ?demo=true on the admin
  // address showed the whole dashboard layout to anyone who tried it.
  const adminPage = expected.includes('admin');
  const isDemo = !adminPage && new URLSearchParams(window.location.search).get('demo') === 'true';
  // No client and no preview asked for means the sign-in library failed to
  // load (a network block, or its checksum no longer matched). Falling into
  // preview mode then would show a portal to someone nobody signed in.
  if (!sb && !isDemo) { _showLoadFailed(); return; }
  // Preview mode must not keep a live client. Every loader checks `if (sb)`
  // before choosing real data over sample data, so leaving it set made
  // ?demo=true a way past the sign-in check that still queried the real
  // tables as an anonymous visitor.
  if (isDemo) sb = null;
  if (!sb || isDemo) {
    currentUser = { id: 'demo', email: 'demo@fairgame.dev', user_metadata: { role: expected[0], name: 'Preview Mode' } };
    currentRole = expected[0];
    document.body.classList.add('ready');
    _populateNav();
    // Show a banner so it's clear this is a preview
    if (isDemo) {
      const banner = document.createElement('div');
      banner.style.cssText = 'position:fixed;bottom:0;left:0;right:0;background:#1a3a1a;color:rgba(255,255,255,0.8);text-align:center;padding:10px 16px;font-size:0.82rem;z-index:9999;border-top:1px solid rgba(255,255,255,0.1);';
      banner.textContent = 'Preview mode - data shown is sample only. Not connected to live database.';
      document.body.appendChild(banner);
    }
    if (typeof onReady === 'function') onReady(currentUser);
    return;
  }
  sb.auth.getSession().then(async ({ data: { session }, error }) => {
    if (error || !session?.user) {
      // A dead sign-in link lands here with the reason in the fragment.
      // Redirecting would throw that reason away and leave the person
      // staring at a password form they have no password for.
      const linkErr = readAuthHashError();
      if (linkErr) {
        window.fgTrack?.('login-link-failed', { code: linkErr.code, page: window.location.pathname });
        _showLinkExpired(linkErr);
        return;
      }
      window.location.replace('/login');
      return;
    }
    // Signed in partway through accepting an invitation - finish that first.
    if (fgResumeInvite()) return;
    // Refresh token so a fresh session is on hand before we look up the role
    const { data: refreshed } = await sb.auth.refreshSession();
    const user = refreshed?.session?.user || session.user;
    // An admin grant recorded against this address is claimed before the
    // existing role is read, the same order login.html and the router
    // use. Without it, an admin arriving here first was routed by the
    // teacher or student role the signup form had given them.
    let role = await claimAdminRole();
    // Role comes from user_roles, never from user_metadata. A brand new
    // self-serve signup has no row there yet, so try to claim one from
    // whatever they picked on the signup form before giving up.
    if (!role) role = await getRole(user.id);
    if (!role) {
      const claimed = user.user_metadata?.role;
      if (claimed && SELF_PROVISION_ROLES.includes(claimed)) role = await claimRole(claimed);
    }
    // Approved mentor with no role yet - the application was reviewed
    // before they ever created an account.
    if (!role) role = await claimMentorRole();
    // Activated judge arriving for the first time. Nothing granted this
    // role before migration 12, which is why working sign-in links still
    // ended at the login page.
    if (!role) role = await claimJudgeRole();
    if (!role) {
      // An application on file but not yet activated is a waiting judge,
      // not a failed sign-in. Bouncing them to /login.html is what made
      // this look like a broken link for weeks.
      const jStatus = await judgeStatus();
      if (jStatus && jStatus !== 'active') { _showJudgePending(user.email, jStatus); return; }
      // Same for a mentor application nobody has approved yet. Sent to
      // the login page, they were offered the student/teacher chooser -
      // and picking one gave them a role that then blocked the mentor
      // role for good once they were approved.
      const mStatus = await myRequestStatus('mentor', user.email);
      if (['pending', 'interest'].includes(mStatus.status)) { _showPortalPending(user.email, 'mentor'); return; }
      window.location.replace('/login');
      return;
    }
    // A role with no portal of its own (inactive, parent, fair_manager).
    // Redirecting to /login.html sent it straight back here through the
    // login page's own routing - an endless reload.
    if (!ROLE_ROUTES[role]) { _showNoPortal(user.email, role); return; }
    // Deactivating a judge in the admin closes their portal. The role
    // stays in user_roles, so the judges row is what decides.
    if (role === 'judge') {
      const jStatus = await judgeStatus();
      if (jStatus && jStatus !== 'active') { _showJudgePending(user.email, jStatus); return; }
    }
    // Admins confirm a code from an authenticator app on every new sign-in.
    if (role === 'admin' && !(await _requireAdminMfa(user))) return;
    if (role === 'admin' || expected.includes(role)) {
      // Teacher and Ambassador accounts require admin approval before portal access
      if (role === 'teacher' || role === 'ambassador') {
        const req = await myRequestStatus(role, user.email);
        if (req.known) {
          if (req.status === 'rejected') { _showPortalRejected(user.email); return; }
          if (req.status !== 'active')   { _showPortalPending(user.email, role); return; }
        }
      }
      currentUser = user; currentRole = role;
      document.body.classList.add('ready');
      _populateNav();
      if (typeof onReady === 'function') onReady(user);
    } else {
      window.location.replace(ROLE_ROUTES[role] || '/login');
    }
  });
}

/* Whether the signed-in person's own request of one type has been
   decided. migration 16's fg_my_request_status answers it whatever the
   table's policies are and whatever case the address was typed in;
   before that has run, the row is read directly, case-insensitively.
   known:false means neither worked, and the caller lets them through
   rather than locking out someone who may well be approved. */
async function myRequestStatus(type, email) {
  if (!sb) return { status: null, known: false };
  const { data, error } = await sb.rpc('fg_my_request_status', { p_type: type });
  if (!error) return { status: data || null, known: true };
  const pattern = String(email || '').replace(/[\\%_]/g, c => '\\' + c);
  const { data: rows, error: readErr } = await sb.from('portal_requests')
    .select('status').ilike('email', pattern).eq('type', type)
    .order('created_at', { ascending: false }).limit(5);
  if (readErr) return { status: null, known: false };
  const statuses = (rows || []).map(r => r.status);
  return {
    status: statuses.includes('active') ? 'active' : statuses.includes('rejected') ? 'rejected' : statuses[0] || null,
    known: true,
  };
}
window.myRequestStatus = myRequestStatus;

function _showNoPortal(email, role) {
  document.body.style.opacity = '1';
  const inactive = role === 'inactive';
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #357a38;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;">${inactive ? 'Account Paused' : 'No Portal for This Account Yet'}</div>
        <p style="font-size:.84rem;color:#6b756b;margin-bottom:20px;">Signed in as <strong>${email}</strong></p>
        <div style="background:#fff8e1;border:1.5px solid #f59e0b;border-radius:4px;padding:14px 16px;font-size:.84rem;color:#78350f;line-height:1.6;margin-bottom:20px;">
          ${inactive
            ? 'This account has been paused, so the portal is closed.'
            : 'Your sign-in worked, but this kind of account does not have a portal page yet.'}
          Email <a href="mailto:fairgameinitiative@outlook.com?subject=Portal%20access" style="color:#78350f;">fairgameinitiative@outlook.com</a> and we will sort it out.
        </div>
        <button onclick="portalLogout()" style="width:100%;padding:10px;background:none;border:1.5px solid #c8cec8;border-radius:3px;font-size:.82rem;color:#6b756b;cursor:pointer;">Sign out</button>
      </div>
    </div>`;
}

function _showPortalPending(email, role) {
  document.body.style.opacity = '1';
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #357a38;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;">Account Under Review</div>
        <p style="font-size:.84rem;color:#6b756b;margin-bottom:20px;">Signed in as <strong>${email}</strong></p>
        <div style="background:#fff8e1;border:1.5px solid #f59e0b;border-radius:4px;padding:14px 16px;font-size:.84rem;color:#78350f;line-height:1.6;margin-bottom:20px;">
          <strong style="display:block;margin-bottom:4px;">Your ${role} account is pending approval.</strong>
          We review all ${role} accounts personally. You'll receive an email at <strong>${email}</strong> once approved - typically within 1–3 business days.
        </div>
        <button onclick="portalLogout()" style="width:100%;padding:10px;background:none;border:1.5px solid #c8cec8;border-radius:3px;font-size:.82rem;color:#6b756b;cursor:pointer;">Sign out</button>
      </div>
    </div>`;
}

function _showPortalRejected(email) {
  document.body.style.opacity = '1';
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #dc2626;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;">Account Not Approved</div>
        <p style="font-size:.84rem;color:#6b756b;margin-bottom:20px;">Signed in as <strong>${email}</strong></p>
        <div style="background:#fef2f2;border:1.5px solid #dc2626;border-radius:4px;padding:14px 16px;font-size:.84rem;color:#7f1d1d;line-height:1.6;margin-bottom:20px;">
          Your account request was not approved. If you believe this is an error, please <a href="/#contact" style="color:#7f1d1d;">contact us</a>.
        </div>
        <button onclick="portalLogout()" style="width:100%;padding:10px;background:none;border:1.5px solid #c8cec8;border-radius:3px;font-size:.82rem;color:#6b756b;cursor:pointer;">Sign out</button>
      </div>
    </div>`;
}

/* An activated judge gets in on their own; this is for the interval
   between applying and an admin pressing Activate. */
function _showJudgePending(email, status) {
  document.body.style.opacity = '1';
  const inactive = status === 'inactive';
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #357a38;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;">${inactive ? 'Judge Account Paused' : 'Application Under Review'}</div>
        <p style="font-size:.84rem;color:#6b756b;margin-bottom:20px;">Signed in as <strong>${email}</strong></p>
        <div style="background:#fff8e1;border:1.5px solid #f59e0b;border-radius:4px;padding:14px 16px;font-size:.84rem;color:#78350f;line-height:1.6;margin-bottom:20px;">
          ${inactive
            ? `Your judge account is currently set to inactive, so the portal is closed. Email <a href="mailto:fairgameinitiative@outlook.com?subject=Judge%20account" style="color:#78350f;">fairgameinitiative@outlook.com</a> to have it reopened.`
            : `<strong style="display:block;margin-bottom:4px;">Your judge application is being reviewed.</strong>
               We check every judge personally before opening the portal, because judges see student work and school contact details. You'll get an email at <strong>${email}</strong> once you're approved - typically within 1&ndash;3 business days.`}
        </div>
        <p style="font-size:.78rem;color:#6b756b;line-height:1.6;margin-bottom:18px;">Your sign-in worked - there is nothing wrong with your link, and you do not need to request another one.</p>
        <button onclick="portalLogout()" style="width:100%;padding:10px;background:none;border:1.5px solid #c8cec8;border-radius:3px;font-size:.82rem;color:#6b756b;cursor:pointer;">Sign out</button>
      </div>
    </div>`;
}

/* Shown when the fragment carries an auth error instead of a token. The
   resend button is the point of the screen - the old behaviour dropped
   people on a password form, and a judge or a magic-link user has no
   password to type into it. */
function _showLinkExpired(err) {
  document.body.style.opacity = '1';
  const expired = /expired|invalid/i.test(err.code + ' ' + err.description);
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #357a38;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;">${expired ? 'This sign-in link has expired' : 'We could not sign you in'}</div>
        <div style="background:#fef2f2;border:1.5px solid #dc2626;border-radius:4px;padding:14px 16px;font-size:.84rem;color:#7f1d1d;line-height:1.6;margin:16px 0 20px;">
          ${expired
            ? `Sign-in links work once and only for a short while. If your school or workplace filters email, its security scanner may also have opened the link before you did, which uses it up.`
            : `The sign-in attempt was rejected: ${err.description || err.code}`}
        </div>
        <p style="font-size:.84rem;color:#6b756b;line-height:1.6;margin-bottom:18px;">Sign in with your email address and a code instead - codes are typed in, so nothing can use one up before you do.</p>
        <a href="/login?code=1" style="display:block;text-align:center;width:100%;padding:11px;background:#357a38;color:#fff;text-decoration:none;border-radius:3px;font-size:.86rem;font-weight:600;">Email me a sign-in code &rarr;</a>
      </div>
    </div>`;
}

function _showLoadFailed() {
  document.body.style.opacity = '1';
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #dc2626;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;">The portal could not load</div>
        <p style="font-size:.86rem;color:#6b756b;line-height:1.6;margin-bottom:20px;">Part of the page did not download. Check your connection and reload. If it keeps happening, email <a href="mailto:fairgameinitiative@outlook.com?subject=Portal%20not%20loading" style="color:#357a38;">fairgameinitiative@outlook.com</a>.</p>
        <button onclick="location.reload()" style="width:100%;padding:11px;background:#357a38;color:#fff;border:none;border-radius:3px;font-size:.86rem;font-weight:600;cursor:pointer;">Reload</button>
      </div>
    </div>`;
}

/* Two-step sign-in for admins. Resolves true once the session is at the
   second level (aal2); otherwise it shows the enrol or code screen and
   reloads the page after a correct code. The database applies the same
   rule, so this screen is the way in, not the lock. */
async function _requireAdminMfa(user) {
  let aal;
  try {
    const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) throw error;
    aal = data;
  } catch (e) {
    _mfaScreen(user, { mode: 'error', message: 'We could not check two-step sign-in. Reload the page to try again.' });
    return false;
  }
  if (aal.currentLevel === 'aal2') return true;
  const { data: f } = await sb.auth.mfa.listFactors();
  const verified = (f?.totp || []).find(x => x.status === 'verified');
  if (verified) { _mfaScreen(user, { mode: 'verify', factorId: verified.id }); return false; }
  // Clear half-finished set-ups so a new one can start cleanly.
  for (const x of (f?.all || [])) {
    if (x.factor_type === 'totp' && x.status !== 'verified') {
      try { await sb.auth.mfa.unenroll({ factorId: x.id }); } catch (_) {}
    }
  }
  const { data: en, error: enErr } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'FairGame admin ' + new Date().toISOString().slice(0, 10) });
  if (enErr || !en) {
    _mfaScreen(user, { mode: 'error', message: 'We could not start two-step set-up: ' + (enErr?.message || 'unknown error') });
    return false;
  }
  _mfaScreen(user, { mode: 'enroll', factorId: en.id, qr: en.totp?.qr_code, secret: en.totp?.secret });
  return false;
}

function _mfaScreen(user, s) {
  document.body.style.opacity = '1';
  document.body.innerHTML = `
    <div style="font-family:'DM Sans',system-ui,sans-serif;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f1faf2;padding:24px;">
      <div style="max-width:440px;width:100%;background:#fff;padding:36px 40px;border-top:3px solid #357a38;box-shadow:0 4px 20px rgba(0,0,0,.1);">
        <div id="mfaTitle" style="font-size:1.3rem;font-family:'Playfair Display',serif;font-weight:600;color:#1a1e1a;margin-bottom:8px;"></div>
        <p style="font-size:.84rem;color:#6b756b;margin-bottom:16px;">Signed in as <strong id="mfaEmail"></strong></p>
        <p id="mfaIntro" style="font-size:.86rem;color:#3d453d;line-height:1.6;margin-bottom:16px;"></p>
        <div id="mfaQrWrap" style="display:none;text-align:center;margin-bottom:12px;">
          <img id="mfaQr" alt="QR code for your authenticator app" style="width:180px;height:180px;">
          <p style="font-size:.76rem;color:#6b756b;margin-top:8px;">Can't scan it? Type this key into the app instead:<br><code id="mfaSecret" style="font-size:.8rem;word-break:break-all;"></code></p>
        </div>
        <form id="mfaForm" style="display:none;">
          <input id="mfaCode" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="6-digit code" required
            style="width:100%;padding:11px;font-size:1.1rem;letter-spacing:.3em;text-align:center;border:1.5px solid #c8cec8;border-radius:3px;margin-bottom:10px;">
          <button type="submit" id="mfaBtn" style="width:100%;padding:11px;background:#357a38;color:#fff;border:none;border-radius:3px;font-size:.86rem;font-weight:600;cursor:pointer;">Confirm</button>
        </form>
        <p id="mfaMsg" style="font-size:.82rem;color:#b91c1c;min-height:1.2em;margin:10px 0;"></p>
        <button onclick="portalLogout()" style="width:100%;padding:10px;background:none;border:1.5px solid #c8cec8;border-radius:3px;font-size:.82rem;color:#6b756b;cursor:pointer;">Sign out</button>
      </div>
    </div>`;
  const $ = id => document.getElementById(id);
  $('mfaEmail').textContent = user.email || '';
  if (s.mode === 'error') {
    $('mfaTitle').textContent = 'Two-step sign-in';
    $('mfaMsg').textContent = s.message;
    return;
  }
  if (s.mode === 'enroll') {
    $('mfaTitle').textContent = 'Set up two-step sign-in';
    $('mfaIntro').textContent = 'Admin accounts need a second step. Scan this code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password or similar), then type the 6-digit code it shows.';
    if (s.qr) { $('mfaQr').src = s.qr; $('mfaQrWrap').style.display = 'block'; }
    $('mfaSecret').textContent = s.secret || '';
  } else {
    $('mfaTitle').textContent = 'Enter your sign-in code';
    $('mfaIntro').textContent = 'Open your authenticator app and type the 6-digit code for FairGame.';
  }
  $('mfaForm').style.display = 'block';
  $('mfaCode').focus();
  $('mfaForm').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const code = $('mfaCode').value.replace(/\D/g, '');
    if (code.length !== 6) { $('mfaMsg').textContent = 'The code is 6 digits.'; return; }
    $('mfaBtn').disabled = true; $('mfaMsg').textContent = '';
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: s.factorId, code });
    if (error) {
      $('mfaBtn').disabled = false;
      $('mfaMsg').textContent = /invalid|expired/i.test(error.message) ? 'That code did not match. Wait for the next one and try again.' : error.message;
      $('mfaCode').select();
      return;
    }
    window.fgTrack?.(s.mode === 'enroll' ? 'admin-mfa-enrolled' : 'admin-mfa-verified', {});
    location.reload();
  });
}

function _populateNav() {
  const nameEl  = document.getElementById('navUserName');
  const emailEl = document.getElementById('navUserEmail');
  if (!currentUser) return;
  const name = currentUser.user_metadata?.name || currentUser.email?.split('@')[0] || 'User';
  if (nameEl)  nameEl.textContent  = name;
  if (emailEl) emailEl.textContent = currentUser.email || '';
}

async function portalLogout() {
  if (sb) await sb.auth.signOut();
  window.location.replace('/login');
}
window.portalLogout = portalLogout;

/* ── Load-state helpers ────────────────────────────
   A spinner is a promise that something is coming. Every path out of a
   fetch has to keep that promise ─ rows, "nothing yet", or a stated
   error ─ so nothing is left spinning forever. fgLoad() is the only
   thing that should ever paint a spinner: it owns the whole lifecycle. */

const FG_EMPTY_TEXT = 'Nothing here yet.';
const FG_LOAD_TIMEOUT_MS = 12000;

/* Wraps whatever the caller renders so a <tbody> gets a full-width row
   and a plain container gets a plain div. */
function _fgWrap(el, inner) {
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'tbody') {
    const cols = el.closest('table')?.querySelectorAll('thead th').length || 1;
    return `<tr><td colspan="${cols}">${inner}</td></tr>`;
  }
  if (tag === 'select') return inner;
  return inner;
}

function fgSpinner(el) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  el.innerHTML = _fgWrap(el, '<div class="spinner-wrap"><div class="spinner"></div></div>');
}
window.fgSpinner = fgSpinner;

function fgEmpty(el, text) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  el.innerHTML = _fgWrap(el, `<div class="empty-state"><p>${text || FG_EMPTY_TEXT}</p></div>`);
}
window.fgEmpty = fgEmpty;

function fgError(el, retryFn) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  const id = 'fgr' + Math.random().toString(36).slice(2, 8);
  el.innerHTML = _fgWrap(el, `<div class="empty-state"><p>We couldn’t load this just now. <button id="${id}" class="btn-xs" type="button">Try again</button></p></div>`);
  const btn = document.getElementById(id);
  if (btn && typeof retryFn === 'function') btn.addEventListener('click', retryFn);
}
window.fgError = fgError;

/* Rejects a hung request instead of letting it spin. Supabase queries are
   thenable but not real promises, so Promise.race needs the resolve(). */
function _fgTimeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

/* The single entry point for "fetch something and put it on screen".
     elId    ─ container to own for the whole cycle
     fetchFn ─ async () => rows (array) or any value
     renderFn─ (rows) => void, only called when there is something to show
     opts    ─ { empty: 'custom text', timeout: ms }
   Empty result → empty text. Thrown/rejected → error + Try again.
   Either way the spinner is gone. */
async function fgLoad(elId, fetchFn, renderFn, opts = {}) {
  const el = typeof elId === 'string' ? document.getElementById(elId) : elId;
  if (!el) return;
  const retry = () => fgLoad(elId, fetchFn, renderFn, opts);
  // Only the first load paints a spinner. A refresh - after a button
  // press, or on coming back to the tab from the mail app - keeps the
  // current rows on screen until the new ones arrive. Swapping a long
  // table for a 48px spinner collapsed the page and threw the reader
  // back to the top every time they approved someone.
  const refreshing = el.dataset.fgLoaded === '1';
  const scrollY = window.scrollY;
  if (!refreshing) fgSpinner(el);
  try {
    const rows = await Promise.race([
      Promise.resolve(fetchFn()),
      _fgTimeout(opts.timeout || FG_LOAD_TIMEOUT_MS),
    ]);
    const isEmpty = rows == null || (Array.isArray(rows) && rows.length === 0);
    if (isEmpty) fgEmpty(el, opts.empty);
    else         renderFn(rows);
    el.dataset.fgLoaded = '1';
    if (refreshing && Math.abs(window.scrollY - scrollY) > 1) window.scrollTo(0, scrollY);
  } catch (err) {
    console.warn('[Portal] fgLoad failed for', elId, err?.message || err);
    fgError(el, retry);
  }
}
window.fgLoad = fgLoad;

/* Unwraps a Supabase result. Throws on a real error so fgLoad can show
   the retry path, but treats "table does not exist" as simply empty ─
   an unbuilt feature should read as "nothing yet", not as a failure. */
function fgRows(res) {
  if (res?.error) {
    const code = res.error.code || '';
    const msg  = res.error.message || '';
    if (code === '42P01' || code === 'PGRST205' || /does not exist|schema cache/i.test(msg)) return [];
    throw new Error(msg || 'query failed');
  }
  return res?.data || [];
}
window.fgRows = fgRows;

/* ── Section switcher ────────────────────────────
   Loaders stay registered and re-run every time their section is opened,
   so a section is never showing data from an hour ago. _inFlight stops a
   double-click from firing the same fetch twice. */
const _loaders  = {};
const _inFlight = {};

function showSection(id, linkEl) {
  document.querySelectorAll('.portal-section').forEach(s => s.classList.remove('active'));
  const target = document.getElementById('sec-' + id);
  if (target) target.classList.add('active');
  document.querySelectorAll('.pnav-link[data-section]').forEach(l => l.classList.remove('active'));
  const navLink = linkEl || document.querySelector(`.pnav-link[data-section="${id}"]`);
  if (navLink) navLink.classList.add('active');
  const titleEl = document.getElementById('topbarTitle');
  if (titleEl && navLink) titleEl.textContent = navLink.dataset.label || navLink.textContent.trim();
  document.querySelectorAll('.pnav-link[aria-current]').forEach(l => l.removeAttribute('aria-current'));
  if (navLink) navLink.setAttribute('aria-current', 'page');
  closeMobileNav();
  document.body.dataset.section = id;   // lets a page hide a top-bar button that repeats one on the page
  document.querySelector('.portal-main')?.scrollTo(0, 0);
  runSectionLoader(id);
}
window.showSection = showSection;

// Sidebar links carry #section addresses, so the browser's Back button and a
// page refresh return to the same section. Only names that match a sidebar
// link are used; anything else in the address (such as a sign-in link) is left alone.
function sectionFromHash() {
  const id = (location.hash || '').slice(1);
  if (!/^[a-z0-9_-]+$/i.test(id)) return null;
  return document.querySelector(`.pnav-link[data-section="${id}"]`) ? id : null;
}
window.addEventListener('hashchange', () => {
  const id = sectionFromHash();
  if (id && !document.getElementById('sec-' + id)?.classList.contains('active')) showSection(id);
});
document.addEventListener('DOMContentLoaded', () => {
  const id = sectionFromHash();
  if (id && id !== 'home') setTimeout(() => showSection(id), 0);
});

async function runSectionLoader(id) {
  const fn = _loaders[id];
  if (!fn || _inFlight[id]) return;
  _inFlight[id] = true;
  try { await fn(); }
  catch (e) { console.warn('[Portal] section loader failed:', id, e?.message || e); }
  finally { _inFlight[id] = false; }
}
window.runSectionLoader = runSectionLoader;

function onSectionLoad(id, fn) {
  _loaders[id] = fn;
  // If this section is already the visible one, load it now rather than
  // waiting for a nav click that may never come.
  if (document.getElementById('sec-' + id)?.classList.contains('active')) runSectionLoader(id);
}
window.onSectionLoad = onSectionLoad;

/* Re-runs the visible section when the tab regains focus, so a portal
   left open in a background tab is not showing stale rows. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const active = document.querySelector('.portal-section.active');
  if (active?.id?.startsWith('sec-')) runSectionLoader(active.id.slice(4));
});

/* ── Mobile nav ──────────────────────────────────────────────── */
function openMobileNav()  { document.querySelector('.pnav')?.classList.add('open'); document.querySelector('.pnav-overlay')?.classList.add('open'); }
function closeMobileNav() { document.querySelector('.pnav')?.classList.remove('open'); document.querySelector('.pnav-overlay')?.classList.remove('open'); }
window.openMobileNav  = openMobileNav;
window.closeMobileNav = closeMobileNav;

/* ── Modal helpers ───────────────────────────────────────────── */
function openModal(id)  { document.getElementById(id)?.classList.add('open'); }
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }
window.openModal  = openModal;
window.closeModal = closeModal;

/* ── Message strip ───────────────────────────────────────────── */
function showMsg(elId, text, type = 'ok') {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.className = 'msg-strip show ' + type;
  if (type === 'ok') setTimeout(() => { el.textContent = ''; el.className = 'msg-strip'; }, 4000);
}
window.showMsg = showMsg;

/* ── Toast ───────────────────────────────────────────────────
   A message pinned to the corner of the screen, for results of an
   action taken halfway down a long list. html is trusted markup -
   escape anything user-submitted before passing it in. */
function fgToast(html, type = 'ok', ms = 6000) {
  let stack = document.querySelector('.fg-toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'fg-toast-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }
  const t = document.createElement('div');
  t.className = 'fg-toast' + (type === 'err' ? ' err' : '');
  t.innerHTML = `<div>${html}</div><button type="button" aria-label="Dismiss">&times;</button>`;
  t.querySelector('button').addEventListener('click', () => t.remove());
  stack.appendChild(t);
  // Errors stay until dismissed; they usually need acting on.
  if (type !== 'err' && ms) setTimeout(() => t.remove(), ms);
  return t;
}
window.fgToast = fgToast;

/* ── File helpers ────────────────────────────────────────────── */
async function getSignedUrl(bucket, path, expiresIn = 3600) {
  if (!sb) return null;
  const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, expiresIn);
  return error ? null : data.signedUrl;
}
async function uploadPortalFile(bucket, path, file) {
  if (!sb) return { error: 'Supabase not configured' };
  return sb.storage.from(bucket).upload(path, file, { upsert: true, contentType: file.type });
}
window.getSignedUrl     = getSignedUrl;
window.uploadPortalFile = uploadPortalFile;

/* ── Analytics ───────────────────────────────────────────────── */
async function portalLog(event, data = {}) {
  if (!sb || !currentUser) return;
  try { await sb.from('events').insert([{ event, data: { ...data, user_id: currentUser.id, role: currentRole }, page: window.location.pathname, ts: new Date().toISOString() }]); }
  catch (_) {}
}
window.portalLog = portalLog;

/* ── Judge code generator ────────────────────────────────────── */
function generateJudgeCode(expertise = [], county = '') {
  const P = { Biology:'BI', Chemistry:'CH', Physics:'PH', Environmental:'EN', Computer:'CS', Medicine:'ME' };
  const D = { allen:'1', cuyahoga:'2', franklin:'4', hamilton:'3', lucas:'1', montgomery:'5', stark:'6', summit:'7' };
  const first = expertise[0] || '';
  const prefix = Object.entries(P).find(([k]) => first.includes(k))?.[1] || 'GN';
  const cl = county.toLowerCase();
  const dist = Object.entries(D).find(([k]) => cl.includes(k))?.[1] || '9';
  const fips = String(Math.floor(Math.random() * 90) + 10);
  const rnd  = Math.random().toString(36).slice(2, 4).toUpperCase();
  return `${prefix}-${dist}${fips}-${rnd}`;
}
window.generateJudgeCode = generateJudgeCode;
// ── Status labels ─────────────────────────────────────────────
// One look for each status across every portal. Four tones:
// wait (amber: someone still has to act), ok (green: done or live),
// off (gray: ended), info (outline: a plain tag).
const FG_STATUS = {
  pending: ['wait', 'Pending'], interest: ['wait', 'Interested'], unverified: ['wait', 'Needs review'],
  lead: ['wait', 'Not verified'], requested: ['wait', 'Requested'], in_review: ['wait', 'In review'],
  open: ['wait', 'Waiting'], uploaded: ['wait', 'Uploaded'], new: ['wait', 'New'], stale: ['wait', 'Out of date'],
  needs_research: ['wait', 'Needs research'], todo: ['wait', 'To do'], doing: ['wait', 'In progress'],
  accepted: ['ok', 'Accepted'], active: ['ok', 'Active'], verified: ['ok', 'Verified'], approved: ['ok', 'Approved'],
  cleared: ['ok', 'Cleared'], completed: ['ok', 'Completed'], done: ['ok', 'Done'], published: ['ok', 'Published'],
  waived: ['ok', 'Waived'], confirmed: ['ok', 'Confirmed'],
  declined: ['off', 'Declined'], rejected: ['off', 'Not approved'], inactive: ['off', 'Inactive'], expired: ['off', 'Expired'],
  revoked: ['off', 'Withdrawn'], retired: ['off', 'Retired'], closed: ['off', 'Closed'], dismissed: ['off', 'Dismissed'],
  superseded: ['off', 'Replaced'], paused: ['off', 'Paused'], skipped: ['off', 'Skipped'],
  planning: ['info', 'Planning']
};
function fgStatusWord(status) {
  const k = String(status ?? '').trim().toLowerCase();
  if (FG_STATUS[k]) return FG_STATUS[k][1];
  return k ? k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : '–';
}
function fgChip(status, label) {
  const k = String(status ?? '').trim().toLowerCase();
  const tone = (FG_STATUS[k] || ['info'])[0];
  const text = String(label || fgStatusWord(k)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return `<span class="chip chip-${tone}">${text}</span>`;
}
window.fgStatusWord = fgStatusWord;
window.fgChip = fgChip;

// ── Tables on phones ──────────────────────────────────────────
// Each cell is tagged with its column heading, so on narrow screens
// portal.css can show every row as a small card with labels instead of a
// table that hides columns off the right edge.
function fgLabelTables(root) {
  (root || document).querySelectorAll('table.data-table').forEach(t => {
    const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
    if (!heads.length) return;
    t.classList.add('fg-cards');
    t.querySelectorAll('tbody tr').forEach(tr => {
      let i = 0;
      [...tr.children].forEach(td => {
        const span = +td.getAttribute('colspan') || 1;
        if (span === 1 && heads[i] && !td.hasAttribute('data-label')) td.setAttribute('data-label', heads[i]);
        i += span;
      });
    });
  });
}
window.fgLabelTables = fgLabelTables;
(function () {
  let queued = false;
  const run = () => { queued = false; fgLabelTables(); };
  const start = () => {
    fgLabelTables();
    new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } })
      .observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
