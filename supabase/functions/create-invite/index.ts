// FairGame - create-invite
//
// Creates an invitation, emails the link, and hands the link back to the
// person who made it - once. Three kinds of request:
//
//   { role: 'state_director' | 'regional_coordinator', email, ... }
//       A state director or regional fair director (migration 18).
//   { school_id }
//       A school's fair contact or a student club leader, from a school
//       pinned on the state portal's map (migration 21). Grade rules for
//       the school's county (NEOSEF: 7th grade and up) go in the email.
//   { action: 'guardian_permission' }
//       A student club leader under 18 asking for their parent's
//       permission link to be emailed. Sent only to the guardian address
//       on the student's own pending permission.
//
// Who may invite whom is decided in the database, not here: every call
// runs as the signed-in caller, with their own token, so the same rules
// apply whether the invitation comes through this function or not.
//
// The database keeps only a SHA-256 fingerprint of the secret in the link.
// The link in this response, and in the email, are the only copies.
//
// If RESEND_API_KEY is not set the invitation is still created and the
// link returned with emailed:false, so the inviter can send it themselves.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = Deno.env.get('SITE_URL') ?? 'https://fairgameinitiative.org';
const FROM = Deno.env.get('INVITE_FROM_EMAIL') ?? 'FairGame Initiative <team@fairgameinitiative.org>';
const REPLY_TO = 'fairgameinitiative@outlook.com';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const STATE_NAMES: Record<string, string> = {
  AL:'Alabama', AK:'Alaska', AZ:'Arizona', AR:'Arkansas', CA:'California', CO:'Colorado', CT:'Connecticut',
  DE:'Delaware', DC:'District of Columbia', FL:'Florida', GA:'Georgia', HI:'Hawaii', ID:'Idaho', IL:'Illinois',
  IN:'Indiana', IA:'Iowa', KS:'Kansas', KY:'Kentucky', LA:'Louisiana', ME:'Maine', MD:'Maryland',
  MA:'Massachusetts', MI:'Michigan', MN:'Minnesota', MS:'Mississippi', MO:'Missouri', MT:'Montana',
  NE:'Nebraska', NV:'Nevada', NH:'New Hampshire', NJ:'New Jersey', NM:'New Mexico', NY:'New York',
  NC:'North Carolina', ND:'North Dakota', OH:'Ohio', OK:'Oklahoma', OR:'Oregon', PA:'Pennsylvania',
  RI:'Rhode Island', SC:'South Carolina', SD:'South Dakota', TN:'Tennessee', TX:'Texas', UT:'Utah',
  VT:'Vermont', VA:'Virginia', WA:'Washington', WV:'West Virginia', WI:'Wisconsin', WY:'Wyoming',
  PR:'Puerto Rico', GU:'Guam', VI:'U.S. Virgin Islands', AS:'American Samoa', MP:'Northern Mariana Islands',
};

type Notice = { short_name?: string; fair_name?: string; message?: string; url?: string };

async function sendMail(to: string, subject: string, text: string): Promise<{ ok: boolean; error: string | null }> {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return { ok: false, error: 'Email is not set up (RESEND_API_KEY is missing). Send the link yourself.' };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject, text }),
  });
  return res.ok ? { ok: true, error: null } : { ok: false, error: `Email failed (Resend ${res.status}). Send the link yourself.` };
}

function noticeLines(notices: Notice[] | null | undefined): string[] {
  if (!notices || !notices.length) return [];
  return [
    'IMPORTANT - GRADE RULE FOR YOUR AREA',
    ...notices.flatMap(n => [n.message ?? '', n.url ? `More: ${n.url}` : '']).filter(Boolean),
    '',
  ];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')    return json({ error: 'POST only' }, 405);

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in first.' }, 401);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: 'Bad request.' }, 400); }

  // Acts as the caller. Every permission check happens inside the database.
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });
  const { data: { user } } = await sb.auth.getUser();
  const inviter = (user?.user_metadata?.name as string | undefined)?.trim() || 'The FairGame team';
  const sendWanted = body.send_email !== false;

  // ── A parent's permission link ────────────────────────────────────
  if (body.action === 'guardian_permission') {
    const { data: c, error } = await sb.rpc('fg_my_club_consent');
    if (error) return json({ error: error.message }, 400);
    if (!c?.token) return json({ error: 'There is no permission request waiting for a parent.' }, 400);
    if (c.signed_at) return json({ emailed: false, already_signed: true });
    const link = `${SITE}/guardian-permission?token=${encodeURIComponent(c.token)}`;
    const student = (c.student_name ?? 'Your child').trim();
    const text = [
      `Hello ${(c.guardian_name ?? '').trim() || 'there'},`,
      '',
      `${student} has been invited to lead a student science fair club${c.school_name ? ` at ${c.school_name}` : ''} with FairGame Initiative, a nonprofit that helps students take part in science fairs.`,
      '',
      'Because they are under 18, their club leader account stays closed until a parent or guardian gives permission. The form takes about two minutes and says exactly what the account can and cannot do:',
      link,
      '',
      'You can withdraw permission at any time from the same link.',
      'If you did not expect this email, you can ignore it and nothing will happen.',
      '',
      'FairGame Initiative',
      REPLY_TO,
    ].join('\n');
    const r = await sendMail(c.guardian_email, `Permission needed: ${student} leading a FairGame science fair club`, text);
    return json({ emailed: r.ok, email_error: r.error });
  }

  // ── A school or student club, from the map ────────────────────────
  if (body.school_id) {
    const { data: inv, error } = await sb.rpc('fg_invite_school', { p_school_id: String(body.school_id) });
    if (error) return json({ error: error.message }, 400);
    const link = `${SITE}/accept-invite?token=${encodeURIComponent(inv.token)}`;
    const stateName = STATE_NAMES[inv.state_code] ?? inv.state_code;
    const expires = new Date(inv.expires_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const first = (inv.full_name ?? '').trim().split(/\s+/)[0] || 'there';
    const club = inv.kind === 'student_club';
    let emailed = false, emailError: string | null = null;
    if (sendWanted) {
      const text = [
        `Hi ${first},`,
        '',
        club
          ? `${inviter} has invited you to lead a FairGame student science fair club at ${inv.school_name}${inv.region_name ? ` (${inv.region_name}, ${stateName})` : `, ${stateName}`}.`
          : `${inviter} has invited ${inv.school_name} to join FairGame${inv.region_name ? ` in the ${inv.region_name} region` : ''}, ${stateName}.`,
        '',
        ...noticeLines(inv.notices),
        club
          ? 'FairGame is a free nonprofit program. Your club leader portal gives you a step-by-step plan, ready-made resources, and a way to bring classmates into the science fair.'
          : 'FairGame is a free nonprofit program. Your portal gives you a step-by-step plan for running your school fair, volunteer judges near you, and every template you need.',
        club
          ? 'When you open the link you will be asked to confirm you are 13 or older and agree to the terms. If you are under 18, a parent or guardian will be asked for permission before your account opens.'
          : '',
        '',
        'Accept the invitation here:',
        link,
        '',
        `Sign in or create your account with this email address (${inv.email}) - the link only works for it.`,
        `The link works once and expires on ${expires}. If it expires, reply to this email for a new one.`,
        '',
        'FairGame Initiative',
        REPLY_TO,
      ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
      const subject = club
        ? `Your invitation: lead a science fair club at ${inv.school_name}`
        : `Your invitation: ${inv.school_name} on FairGame`;
      const r = await sendMail(inv.email, subject, text);
      emailed = r.ok; emailError = r.error;
      if (emailed) await sb.rpc('fg_mark_invite_emailed', { p_id: inv.id });
    }
    return json({ ...inv, token: undefined, link, emailed, email_error: emailError });
  }

  // ── State director or regional fair director ──────────────────────
  const role     = String(body.role ?? '');
  const email    = String(body.email ?? '').trim();
  const fullName = String(body.full_name ?? '').trim();
  const state    = body.state ? String(body.state).toUpperCase() : null;
  const regionId = body.region_id ? String(body.region_id) : null;

  const { data: inv, error } = await sb.rpc('fg_create_invite', {
    p_role: role, p_email: email, p_full_name: fullName, p_state: state, p_region_id: regionId,
  });
  if (error) return json({ error: error.message }, 400);

  const link = `${SITE}/accept-invite?token=${encodeURIComponent(inv.token)}`;
  const stateName = STATE_NAMES[inv.state_code] ?? inv.state_code;
  const expires = new Date(inv.expires_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  let emailed = false;
  let emailError: string | null = null;

  if (sendWanted) {
    const first = (inv.full_name ?? '').trim().split(/\s+/)[0] || 'there';
    const what = inv.role === 'state_director'
      ? `the FairGame state director for ${stateName}`
      : `the FairGame regional fair director for ${inv.region_name ?? 'a region'} in ${stateName}`;
    const does = inv.role === 'state_director'
      ? [
          `As state director you will see every science fair and volunteer judge FairGame has in ${stateName},`,
          'flag anything that looks wrong, group counties into regions, and invite a regional fair director for each region.',
        ]
      : [
          `As regional fair director you will see the fairs and volunteer judges in your region's counties,`,
          'pin the schools and student clubs in your region on a map, and send each one an invitation to join.',
        ];
    const text = [
      `Hi ${first},`,
      '',
      `${inviter} has invited you to be ${what}.`,
      '',
      ...does,
      '',
      'Accept the invitation here:',
      link,
      '',
      `Sign in or create your account with this email address (${inv.email}) - the link only works for it.`,
      `The link works once and expires on ${expires}. If it expires, reply to this email for a new one.`,
      '',
      'Thank you for helping students in your state find their fair.',
      '',
      'FairGame Initiative',
      REPLY_TO,
    ].join('\n');

    const r = await sendMail(inv.email, inv.role === 'state_director'
      ? `Your invitation: FairGame state director for ${stateName}`
      : `Your invitation: FairGame regional fair director, ${inv.region_name ?? stateName}`, text);
    emailed = r.ok; emailError = r.error;
    if (emailed) await sb.rpc('fg_mark_invite_emailed', { p_id: inv.id });
  }

  return json({
    id: inv.id,
    link,
    role: inv.role,
    email: inv.email,
    state_code: inv.state_code,
    region_name: inv.region_name,
    expires_at: inv.expires_at,
    emailed,
    email_error: emailError,
  });
});
