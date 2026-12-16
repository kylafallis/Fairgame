// FairGame - send-outreach
//
// Sends an email a state director or regional fair director wrote on the
// Outreach tab of /portal-state to the people FairGame has for their area.
//
//   POST { audience, topic, subject, body, state, region_id, test }
//
// audience is judges | schools | clubs | directors | everyone. With
// test:true it goes only to the sender.
//
// Privacy: directors never see judges' addresses (migration 18). The
// browser sends only the text; this function checks who is asking (as
// them), then looks the recipients up with the service key through
// fg_outreach_recipients, which no browser can call. Every person gets
// their own copy - nobody sees anyone else's address.
//
// Guard rails: at most 500 people per send and 10 real sends per person
// per day; anyone on email_suppressions is skipped; every email ends with
// a one-click unsubscribe link; replies go to the sender; the full text
// and recipient list are logged in outreach_sends / outreach_recipients.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE = Deno.env.get('SITE_URL') ?? 'https://fairgameinitiative.org';
const FROM = Deno.env.get('OUTREACH_FROM_EMAIL') ?? Deno.env.get('INVITE_FROM_EMAIL') ?? 'FairGame Initiative <team@fairgameinitiative.org>';
const MAX_RECIPIENTS = 500;
const MAX_SENDS_PER_DAY = 10;
const AUDIENCES = ['judges', 'schools', 'clubs', 'directors', 'everyone'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// No em or en dashes in anything we send.
const undash = (s: string) => s.replace(/(\d)\s*[–—]\s*(\d)/g, '$1-$2').replace(/\s*[—–]\s*/g, ', ');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')    return json({ error: 'POST only' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in first.' }, 401);

  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const audience = String(b.audience ?? '');
  const topic    = String(b.topic ?? '').slice(0, 40);
  const subject  = undash(String(b.subject ?? '').trim()).slice(0, 200);
  const body     = undash(String(b.body ?? '').trim());
  const state    = b.state ? String(b.state).toUpperCase().slice(0, 2) : null;
  const region   = b.region_id ? String(b.region_id) : null;
  const test     = b.test === true;

  if (!AUDIENCES.includes(audience)) return json({ error: 'Pick who the email is for.' }, 400);
  if (!subject) return json({ error: 'Add a subject line.' }, 400);
  if (body.length < 20) return json({ error: 'The email is empty.' }, 400);
  if (body.length > 12000) return json({ error: 'That email is too long. Keep it under 12,000 characters.' }, 400);
  if (/\[[^\]\n]{2,40}\]/.test(subject + body)) return json({ error: 'Fill in the parts in [square brackets] first.' }, 400);

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return json({ error: 'Email is not set up yet (RESEND_API_KEY is missing). Copy the email and send it yourself.' }, 400);

  // Who is asking, and are they allowed this audience? Checked as them.
  const asUser = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user?.email) return json({ error: 'Sign in first.' }, 401);
  const { data: counts, error: scopeErr } = await asUser.rpc('fg_outreach_counts', { p_state: state, p_region: region });
  if (scopeErr) return json({ error: scopeErr.message }, 403);
  if (audience === 'directors' && !counts?.can_email_directors) return json({ error: 'Only a state director can email regional fair directors.' }, 403);

  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const senderName = String(user.user_metadata?.name ?? '').trim() || 'FairGame';

  // Daily cap on real sends.
  if (!test) {
    const since = new Date(Date.now() - 864e5).toISOString();
    const { count } = await svc.from('outreach_sends').select('id', { count: 'exact', head: true })
      .eq('sender', user.id).eq('test', false).gte('created_at', since);
    if ((count ?? 0) >= MAX_SENDS_PER_DAY) return json({ error: `You have sent ${MAX_SENDS_PER_DAY} emails in the last 24 hours. Try again tomorrow, or ask the FairGame team.` }, 429);
  }

  let recipients: { email: string; first_name: string | null; kind: string }[];
  if (test) {
    recipients = [{ email: user.email, first_name: senderName.split(/\s+/)[0], kind: 'test' }];
  } else {
    const { data, error } = await svc.rpc('fg_outreach_recipients', { p_user: user.id, p_audience: audience, p_state: state, p_region: region });
    if (error) return json({ error: error.message }, 400);
    recipients = data ?? [];
  }
  if (!recipients.length) return json({ error: 'Nobody to send to yet for that group.' }, 400);
  if (recipients.length > MAX_RECIPIENTS) return json({ error: `That is ${recipients.length} people. Sends are limited to ${MAX_RECIPIENTS}; ask the FairGame team to send larger ones.` }, 400);

  const { data: send, error: logErr } = await svc.from('outreach_sends').insert({
    sender: user.id, state_code: counts?.state_code ?? state, region_id: counts?.region_id ?? null, audience, topic,
    subject, body, test, recipient_count: recipients.length,
  }).select('id').single();
  if (logErr) return json({ error: 'Could not log the send: ' + logErr.message }, 500);

  const { data: rows, error: recErr } = await svc.from('outreach_recipients')
    .insert(recipients.map(r => ({ send_id: send.id, email: r.email, kind: r.kind })))
    .select('id, email, token');
  if (recErr) return json({ error: 'Could not log the recipients: ' + recErr.message }, 500);
  const tokenFor = new Map((rows ?? []).map(r => [r.email, r]));

  const { data: addr } = await svc.from('fg_settings').select('value').eq('key', 'org_postal_address').maybeSingle();
  const postal = (addr?.value ?? '').trim();

  const messages = recipients.map(r => {
    const t = tokenFor.get(r.email);
    const text = body.replace(/\{first_name\}/g, r.first_name || 'there') + '\n\n' + [
      '--',
      `You are getting this because you are on FairGame Initiative's list for your area. Sent by ${senderName}. Replies go straight to them.`,
      `Stop getting these emails: ${SITE}/unsubscribe?t=${t?.token ?? ''}`,
      postal,
    ].filter(Boolean).join('\n');
    return { from: FROM, to: [r.email], reply_to: user.email, subject: subject.replace(/\{first_name\}/g, r.first_name || 'there'), text };
  });

  let sent = 0, failed = 0;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(chunk),
    });
    if (res.ok) sent += chunk.length; else failed += chunk.length;
    const ids = chunk.map(m => tokenFor.get(m.to[0])?.id).filter(Boolean);
    if (ids.length) await svc.from('outreach_recipients').update({ delivered: res.ok }).in('id', ids);
  }
  await svc.from('outreach_sends').update({ sent_count: sent, failed_count: failed }).eq('id', send.id);

  return json({ id: send.id, test, recipients: recipients.length, sent, failed,
    error: failed && !sent ? 'The email service refused the send. Copy the email and send it yourself.' : null });
});
