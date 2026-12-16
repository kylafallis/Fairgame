// FairGame - judge-confirmation
//
// Sends "we got your application" to a judge right after they apply.
// The signup page calls it with the email it just wrote; this looks the
// application up itself and only sends when there is one from the last
// 15 minutes that has not been confirmed yet. So it cannot be pointed at
// an arbitrary address, and it sends at most once per application.
//
// Mail goes through Resend from the verified fairgameinitiative.org
// domain, with replies routed to the FairGame Outlook inbox.
//
// GET returns a health check (is the Resend key set, is the sending
// domain verified) without sending anything.
//
// Deploy with the name judge-confirmation - the signup page calls that
// exact name. It was once deployed under an auto-generated name
// ("quick-api"), so every call 404'd and no confirmation ever went out.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE      = 'https://fairgameinitiative.org';
const FROM      = Deno.env.get('JUDGE_FROM_EMAIL') ?? 'FairGame Initiative <judges@fairgameinitiative.org>';
const REPLY_TO  = 'fairgameinitiative@outlook.com';
const WINDOW_MS = 15 * 60 * 1000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

// The paragraph naming the judge's state fair contact.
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

function body(j: { name: string | null; code: string | null }, statePara: string): string {
  const share = j.code ? `${SITE}/volunteer.html?ref=${encodeURIComponent(j.code)}#judge` : `${SITE}/volunteer.html`;
  return [
    `Hi ${firstName(j.name)},`,
    '',
    'Thank you for applying to judge with FairGame. Your application is in.',
    '',
    'What happens next:',
    '  1. We review every judge personally, because judges see student work and school contact details. This usually takes 1 to 3 business days.',
    '  2. You will get a second email from us when you are approved.',
    `  3. Then sign in at ${SITE}/login.html with this email address and the password you chose.`,
    '',
    'You may also get a separate "confirm your email" message for your portal account. Please click it, so signing in works the first time.',
    '',
    statePara,
    '',
    j.code ? `Your judge code is ${j.code}.` : '',
    '',
    'Know someone who would make a good judge? This link is yours - anyone who applies through it is credited to you:',
    share,
    '',
    'Questions? Just reply to this email.',
    '',
    'Kyla Fallis',
    'FairGame Initiative',
    REPLY_TO,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

async function health(key: string | undefined) {
  if (!key) return json({ ready: false, reason: 'RESEND_API_KEY is not set' });
  const res = await fetch('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${key}` } });
  // A sending-only key (the recommended kind) may not list domains: Resend answers 401.
  // The key is set and can send, so report it as ready without the domain list.
  if (res.status === 401) return json({ ready: true, from: FROM, note: 'sending-only key; domain list not readable' });
  if (!res.ok) return json({ ready: false, reason: 'Resend rejected the key (' + res.status + ')' });
  const domains = ((await res.json()).data ?? []).map((d: { name: string; status: string }) => ({ name: d.name, status: d.status }));
  const fromDomain = FROM.replace(/.*@/, '').replace(/>.*/, '');
  const d = domains.find((x: { name: string }) => x.name === fromDomain);
  // Anyone can call this, so it answers yes or no and does not list the
  // other domains on the Resend account.
  return json({ ready: d?.status === 'verified', from: FROM });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const key = Deno.env.get('RESEND_API_KEY');
  if (req.method === 'GET') return health(key);
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  if (!key) return json({ sent: false, reason: 'RESEND_API_KEY is not set' }, 500);

  let email = '';
  try { email = String((await req.json()).email ?? '').trim(); } catch { /* fall through */ }
  if (!email || email.length > 320 || !email.includes('@')) return json({ sent: false, reason: 'bad email' }, 400);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const pattern = email.replace(/[\\%_]/g, (c) => '\\' + c);
  const { data: j, error } = await sb.from('judges')
    .select('id, name, email, code, state_code, country, created_at')
    .ilike('email', pattern)
    .is('confirmation_sent_at', null)
    .gte('created_at', new Date(Date.now() - WINDOW_MS).toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return json({ sent: false, reason: error.message }, 500);
  // Nothing to confirm is the normal answer for a repeat call, not a fault.
  if (!j) return json({ sent: false, reason: 'no recent application' });

  let stateName: string | null = null, contact: Contact = null;
  if (j.state_code && (j.country ?? 'US') === 'US') {
    const [{ data: st }, { data: c }] = await Promise.all([
      sb.from('us_states').select('name').eq('code', j.state_code).maybeSingle(),
      sb.from('state_fair_contacts').select('contact_name, title, fair_name, email')
        .eq('state_code', j.state_code).eq('active', true).maybeSingle(),
    ]);
    stateName = st?.name ?? null;
    contact = c ?? null;
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [j.email],
      reply_to: REPLY_TO,
      subject: 'We got your FairGame judge application',
      text: body(j, stateParagraph(stateName, contact)),
    }),
  });
  if (!res.ok) return json({ sent: false, reason: 'resend ' + res.status + ' ' + (await res.text()).slice(0, 200) }, 502);

  await sb.from('judges').update({ confirmation_sent_at: new Date().toISOString() }).eq('id', j.id);
  return json({ sent: true });
});
