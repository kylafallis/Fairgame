// FairGame - judge-request-reply
//
// A judge accepts or declines a match request in their portal, and the
// teacher hears about it by email, with the judge as Reply-To so the two
// can sort out the details. Before this, Accept opened the judge's own
// mail app and Decline told the teacher nothing.
//
// Signed-in judges only. The caller must be the judge the request was
// sent to (their sign-in email matches judges.email, the same test the
// judge_requests_judge_answer policy uses). The teacher's address is read
// from the row, never taken from the request. Only a pending request can
// be answered, so one request sends at most one answer.
//
// Body: { id, status: 'accepted' | 'declined', note? }
// Deploy: supabase functions deploy judge-request-reply
// Needs: RESEND_API_KEY. Optional: JUDGE_FROM_EMAIL.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE      = 'https://fairgameinitiative.org';
const FROM      = Deno.env.get('JUDGE_FROM_EMAIL') ?? 'FairGame Initiative <judges@fairgameinitiative.org>';
const TEAM_MAIL = 'fairgameinitiative@outlook.com';
const UUID_RE   = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const oneLine = (s: unknown, n = 80) =>
  String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || 'there';

function niceDate(d: string | null): string {
  if (!d) return 'date to be set';
  const t = Date.parse(d + 'T12:00:00Z');
  if (Number.isNaN(t)) return d;
  return new Date(t).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')    return json({ error: 'POST only' }, 405);

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return json({ ok: false, reason: 'RESEND_API_KEY is not set' }, 500);

  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const sb  = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: who } = await sb.auth.getUser(jwt);
  const email = who?.user?.email?.trim().toLowerCase();
  if (!email) return json({ ok: false, reason: 'sign in first' }, 401);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* fall through */ }
  const id     = String(body.id ?? '');
  const status = String(body.status ?? '');
  const note   = String(body.note ?? '').trim().slice(0, 1000);
  if (!UUID_RE.test(id) || !['accepted', 'declined'].includes(status)) {
    return json({ ok: false, reason: 'bad request' }, 400);
  }

  const { data: r } = await sb.from('judge_requests')
    .select('id, judge_id, teacher_name, teacher_email, school, fair_date, status')
    .eq('id', id).maybeSingle();
  if (!r) return json({ ok: false, reason: 'not found' }, 404);

  const { data: j } = await sb.from('judges').select('id, name, email').eq('id', r.judge_id).maybeSingle();
  if (!j?.email || j.email.trim().toLowerCase() !== email) return json({ ok: false, reason: 'not your request' }, 403);
  if (r.status !== 'pending') return json({ ok: false, reason: 'already answered', status: r.status });

  // Answer only a request that is still pending, so a double click cannot
  // send the teacher two emails.
  const { data: done } = await sb.from('judge_requests')
    .update({ status, responded_at: new Date().toISOString() })
    .eq('id', r.id).eq('status', 'pending').select('id');
  if (!done?.length) return json({ ok: false, reason: 'already answered' });

  const to = String(r.teacher_email ?? '').trim();
  if (!EMAIL_RE.test(to)) return json({ ok: true, emailed: false, reason: 'no teacher address' });

  const judgeName = oneLine(j.name, 80) || 'Your judge';
  const school    = oneLine(r.school, 120) || 'your school';
  const when      = niceDate(r.fair_date);
  const hi        = `Hi ${firstName(oneLine(r.teacher_name, 80))},`;
  const noteBlock = note ? ['', `Their note:`, note, ''] : [''];

  const text = status === 'accepted'
    ? [
        hi, '',
        `Good news: ${judgeName} accepted your request to judge the science fair at ${school} (${when}).`,
        ...noteBlock,
        `Reply to this email to reach ${firstName(judgeName)} directly. Please send them the time, the address, where to park and check in, and the rubric or score sheets you use.`,
        '',
        `FairGame's judging guides and score cards: ${SITE}/teachers-professionals.html`,
        '',
        'FairGame Initiative',
        TEAM_MAIL,
      ].join('\n')
    : [
        hi, '',
        `${judgeName} is not able to judge the science fair at ${school} (${when}). Thank you for asking them.`,
        ...noteBlock,
        `You can find other judges near you on the FairGame judge map: ${SITE}/judgemap.html`,
        '',
        `If you are short of judges, write to us at ${TEAM_MAIL} and we will help.`,
        '',
        'FairGame Initiative',
        TEAM_MAIL,
      ].join('\n');

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: FROM,
      to: [to],
      reply_to: status === 'accepted' ? j.email : TEAM_MAIL,
      subject: status === 'accepted'
        ? `${firstName(judgeName)} will judge your science fair`
        : `Update on your judge request for ${school}`.slice(0, 120),
      text,
    }),
  });
  if (!res.ok) {
    console.error('resend', res.status, await res.text().catch(() => ''));
    return json({ ok: true, emailed: false, reason: 'email failed' });
  }
  return json({ ok: true, emailed: true });
});
