// FairGame - send-approval
//
// Sends the "you're approved" welcome email through Resend the moment an
// admin approves someone in the admin portal, so nothing has to be opened
// and sent by hand. Admin only: the caller's own session must belong to a
// FairGame admin, and the recipient is always read from the database row
// being approved, never taken from the request.
//
// Body: { kind: 'judge', id } for a judge, or { kind: 'request', id } for a
// portal_requests row (teacher, ambassador, mentor, student mentor request).
//
// From judges@ / team@fairgameinitiative.org, replies to the FairGame
// Outlook inbox. Deploy: supabase functions deploy send-approval

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE       = 'https://fairgameinitiative.org';
const PORTAL_URL = SITE + '/login.html';
const REPLY_TO   = 'fairgameinitiative@outlook.com';
const FROM_JUDGE = Deno.env.get('JUDGE_FROM_EMAIL')  ?? 'FairGame Initiative <judges@fairgameinitiative.org>';
const FROM_TEAM  = Deno.env.get('INVITE_FROM_EMAIL') ?? 'FairGame Initiative <team@fairgameinitiative.org>';
const SIGNOFF    = 'Kyla Fallis\nFairGame Initiative\n' + REPLY_TO;
const UUID_RE    = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function firstName(name: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'there';
  if (/^(mr|mrs|ms|miss|mx|dr|prof|professor)\.?$/i.test(parts[0])) {
    return parts.length === 1 ? 'there' : parts[0] + ' ' + parts[parts.length - 1];
  }
  return parts[0];
}

type Contact = { contact_name: string; title: string | null; fair_name: string; email: string | null } | null;

function stateParagraph(stateName: string | null, c: Contact): string {
  if (c) {
    const who = c.title ? `${c.contact_name}, ${c.title} of the ${c.fair_name}` : `${c.contact_name} at the ${c.fair_name}`;
    return `Your state contact: ${who}` + (c.email ? ` (${c.email})` : '') + '. ' +
      `You are welcome to reach out to them directly about judging in ${stateName ?? 'your state'}, ` +
      'or simply stay in the FairGame judge database and we will let you know when a fair near you needs judges.';
  }
  return `We do not have a fair contact for ${stateName ?? 'your state'} on file yet. ` +
    'You are in the FairGame judge database, and we will connect you when a fair near you needs judges.';
}

// Same copy as approvalEmailFor() in portal-admin.js - keep them in step.
function emailFor(type: string, name: string | null, extra: { code?: string | null; statePara?: string } = {}) {
  const hi = 'Hi ' + firstName(name) + ',\n\n';
  switch (type) {
    case 'judge':
      return {
        subject: 'You are approved as a FairGame judge',
        body: hi +
          'Your judge application is approved - thank you for volunteering. Sign in at\n' + PORTAL_URL + '\n' +
          'with this email address and the password you chose when you applied. If it does not come to mind, use "Email me a sign-in code" on that page instead.\n\n' +
          'In the Judge Portal you can keep your profile and travel distance up to date, and accept or decline requests from fairs near you.\n\n' +
          'Before your first fair, please sign in and review these under Resources in your Judge Portal:\n' +
          '  - Judge Welcome Guide\n' +
          '  - Judge Code of Conduct\n' +
          '  - Judging Rubric\n' +
          '  - Judge FAQ\n\n' +
          (extra.statePara ? extra.statePara + '\n\n' : '') +
          'Know someone who would make a good judge? Send them your own link - everyone who applies through it is credited to you:\n' +
          (extra.code ? SITE + '/volunteer.html?ref=' + encodeURIComponent(extra.code) + '#judge'
                      : SITE + '/volunteer.html (your personal link is on your portal profile page)') + '\n\n' +
          SIGNOFF,
      };
    case 'teacher':
      return {
        subject: 'Your FairGame Teacher Portal access is approved',
        body: hi +
          'Your teacher account is approved. You can sign in now at\n' + PORTAL_URL + '\n\n' +
          'Inside the Teacher Portal you will find the student worksheet pack, the four grading rubrics, the grade-band timelines, the standards alignment map, and the judge request form. All of it is ready to use as it is.\n\n' +
          'If your email address is not confirmed yet, click the link in the confirmation message from FairGame first, then sign in.\n\n' +
          'Send me your fair date and a rough student count and I will help you work backward from the OAS registration deadline.\n\n' +
          'Glad to have you in this.\n\n' + SIGNOFF,
      };
    case 'ambassador':
      return {
        subject: 'Your FairGame Ambassador Portal access is approved',
        body: hi +
          'Your Student Ambassador account is approved. Sign in at\n' + PORTAL_URL + '\n\n' +
          'The Ambassador Portal has the club launch kit, the pitch deck for your principal, and your hour log. Start with the launch kit - it walks through your first three meetings.\n\n' +
          'Tell me which school you are starting at and I will connect you with a mentor.\n\n' + SIGNOFF,
      };
    case 'mentor':
      return {
        subject: 'Your FairGame mentor application is approved',
        body: hi +
          'Great news - your FairGame mentor application has been approved.\n\n' +
          'Here is what happens next. Being approved means you are cleared to be matched; it does not connect you to a student yet. When we find a student whose project fits your background, we will introduce you by email and open a mentoring channel for the two of you inside the FairGame portal.\n\n' +
          'Two things to know before that first message:\n' +
          '  - All mentoring conversation happens inside the portal, never over personal email, phone, or social media. This protects you as much as it protects the student.\n' +
          '  - Every message is visible to FairGame staff and to the student’s teacher. Nothing you send is private, and nothing you receive is either.\n\n' +
          'Sign in any time at\n' + PORTAL_URL + '\n\n' +
          'Thank you for giving back. We are so glad to have you.\n\n' + SIGNOFF,
      };
    case 'student_mentor_request':
      return {
        subject: 'FairGame: your mentor request has been reviewed',
        body: hi +
          "We've reviewed your mentor request and are matching you with a mentor whose background fits your project. " +
          "You'll hear from us directly with an introduction shortly.\n\n" +
          'In the meantime, feel free to keep working - the Research Guide has tips on experimental design and building your display board:\n' +
          SITE + '/researchguide.html\n\n' + SIGNOFF,
      };
    default:
      return {
        subject: 'Your FairGame portal access is approved',
        body: hi + 'Your FairGame account is approved. You can sign in at\n' + PORTAL_URL + '\n\n' + SIGNOFF,
      };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')    return json({ error: 'POST only' }, 405);

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return json({ sent: false, reason: 'RESEND_API_KEY is not set' }, 500);

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ sent: false, reason: 'Sign in first.' }, 401);
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: isAdmin } = await asUser.rpc('fg_is_admin');
  if (isAdmin !== true) return json({ sent: false, reason: 'Admins only.' }, 403);

  let kind = '', id = '';
  try { const b = await req.json(); kind = String(b.kind ?? ''); id = String(b.id ?? ''); } catch { /* fall through */ }
  if (!UUID_RE.test(id) || !['judge', 'request'].includes(kind)) return json({ sent: false, reason: 'bad request' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  let to = '', m: { subject: string; body: string }, from = FROM_TEAM;
  if (kind === 'judge') {
    const { data: j, error } = await sb.from('judges')
      .select('id, name, email, code, state_code, country, status').eq('id', id).maybeSingle();
    if (error || !j) return json({ sent: false, reason: error?.message ?? 'judge not found' }, 404);
    if (j.status !== 'active') return json({ sent: false, reason: 'judge is not active' }, 409);
    let statePara: string | undefined;
    if (j.state_code && (j.country ?? 'US') === 'US') {
      const [{ data: st }, { data: c }] = await Promise.all([
        sb.from('us_states').select('name').eq('code', j.state_code).maybeSingle(),
        sb.from('state_fair_contacts').select('contact_name, title, fair_name, email')
          .eq('state_code', j.state_code).eq('active', true).maybeSingle(),
      ]);
      statePara = stateParagraph(st?.name ?? null, c ?? null);
    }
    to = j.email ?? '';
    m = emailFor('judge', j.name, { code: j.code, statePara });
    from = FROM_JUDGE;
  } else {
    const { data: r, error } = await sb.from('portal_requests')
      .select('id, name, email, type, status').eq('id', id).maybeSingle();
    if (error || !r) return json({ sent: false, reason: error?.message ?? 'request not found' }, 404);
    if (r.status !== 'active') return json({ sent: false, reason: 'request is not approved' }, 409);
    to = r.email ?? '';
    m = emailFor(r.type, r.name);
  }
  if (!to.includes('@')) return json({ sent: false, reason: 'no email on file' }, 422);

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], reply_to: REPLY_TO, subject: m.subject, text: m.body }),
  });
  if (!res.ok) return json({ sent: false, reason: 'resend ' + res.status + ' ' + (await res.text()).slice(0, 200) }, 502);

  if (kind === 'judge') await sb.from('judges').update({ last_emailed_at: new Date().toISOString() }).eq('id', id);
  return json({ sent: true, to });
});
