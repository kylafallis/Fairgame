// FairGame - judge-request-notify
//
// Emails a judge when a teacher sends a match request from the public
// judge map or the teacher portal. The map no longer has judges'
// addresses (migration 16), so this looks the judge up itself. It only
// acts on a request made in the last 15 minutes that has not been
// notified yet, so it cannot be used to mail anyone else or to send the
// same request twice.
//
// The teacher's address goes in Reply-To, so the judge can answer them
// directly. The teacher also gets a short copy saying the request went
// out. That copy carries no text the visitor typed, so the open request
// form cannot be used to send someone else a message.
//
// Anyone can add a judge_requests row, so sends are capped: 3 a day per
// judge, 5 a day per teacher address and 40 a day in all (Resend's free
// plan allows 100 a day across every FairGame email). A capped request
// still waits in the judge's portal.
//
// Reminders: the weekly schedule calls this with the x-cron-secret header
// (CRON_SECRET) and { "reminders": true }. Each pending request that was
// emailed at least 5 days ago, has a fair date still ahead and has not
// been reminded gets one reminder.
//
// Deploy: supabase functions deploy judge-request-notify --no-verify-jwt
// Needs: RESEND_API_KEY. Optional: JUDGE_FROM_EMAIL, CRON_SECRET.

import { createClient } from 'npm:@supabase/supabase-js@2';

const SITE      = 'https://fairgameinitiative.org';
const FROM      = Deno.env.get('JUDGE_FROM_EMAIL') ?? 'FairGame Initiative <judges@fairgameinitiative.org>';
const TEAM_MAIL = 'fairgameinitiative@outlook.com';
const WINDOW_MS = 15 * 60 * 1000;
const DAY_MS    = 24 * 60 * 60 * 1000;
const UUID_RE   = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CAP_JUDGE   = 3;
const CAP_TEACHER = 5;
const CAP_TOTAL   = 40;
const REMIND_AFTER_DAYS = 5;
const REMIND_BATCH      = 30;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

// One line, no control characters, at most n characters: for subjects
// and other places a visitor's text lands.
const oneLine = (s: unknown, n = 80) =>
  String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);

function firstName(name: string | null): string {
  return (name ?? '').trim().split(/\s+/)[0] || 'there';
}

function niceDate(d: string | null): string {
  if (!d) return 'date to be set';
  const t = Date.parse(d + 'T12:00:00Z');
  if (Number.isNaN(t)) return d;
  return new Date(t).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sendMail(key: string, msg: Record<string, unknown>): Promise<boolean> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, ...msg }),
  });
  if (!res.ok) console.error('resend', res.status, await res.text().catch(() => ''));
  return res.ok;
}

// deno-lint-ignore no-explicit-any
type SB = any;

async function countSince(sb: SB, col: string | null, val: string | null): Promise<number> {
  let q = sb.from('judge_requests').select('id', { count: 'exact', head: true })
    .gte('notified_at', new Date(Date.now() - DAY_MS).toISOString());
  if (col) q = q.eq(col, val);
  const { count } = await q;
  return count ?? 0;
}

async function notify(sb: SB, key: string, id: string): Promise<Response> {
  const { data: r, error } = await sb.from('judge_requests')
    .select('id, judge_id, teacher_name, teacher_email, school, fair_date, message, created_at, notified_at')
    .eq('id', id).maybeSingle();
  if (error) return json({ sent: false, reason: error.message }, 500);
  if (!r || r.notified_at || Date.parse(r.created_at) < Date.now() - WINDOW_MS) {
    return json({ sent: false, reason: 'nothing to send' });
  }

  const { data: j } = await sb.from('judges').select('name, email, status').eq('id', r.judge_id).maybeSingle();
  if (!j?.email || j.status !== 'active') return json({ sent: false, reason: 'judge not available' });

  const teacherEmail = String(r.teacher_email ?? '').trim().toLowerCase();
  if ((await countSince(sb, 'judge_id', r.judge_id)) >= CAP_JUDGE ||
      (teacherEmail && (await countSince(sb, 'teacher_email', r.teacher_email)) >= CAP_TEACHER) ||
      (await countSince(sb, null, null)) >= CAP_TOTAL) {
    return json({ sent: false, reason: 'limit' });
  }

  // Claim the row before sending, so two calls at once cannot both send.
  const now = new Date().toISOString();
  const { data: claimed } = await sb.from('judge_requests')
    .update({ notified_at: now, judge_email: j.email })
    .eq('id', r.id).is('notified_at', null).select('id');
  if (!claimed?.length) return json({ sent: false, reason: 'nothing to send' });

  const replyTo = EMAIL_RE.test(teacherEmail) ? teacherEmail : undefined;
  const teacher = oneLine(r.teacher_name, 80) || 'A teacher';
  const school  = oneLine(r.school, 120) || 'their school';
  const when    = niceDate(r.fair_date);
  const text = [
    `Hi ${firstName(j.name)},`,
    '',
    `${teacher} is coordinating the science fair at ${school} and would like you to judge.`,
    '',
    `Fair date: ${when}`,
    r.message ? `\nTheir note:\n${String(r.message).slice(0, 2000)}\n` : '',
    replyTo
      ? `Reply to this email to answer ${teacher} directly.`
      : 'This request did not include a reply address. Please answer in your portal.',
    'If you have a FairGame judge account, you can also accept or decline in your portal, and we will let the teacher know:',
    `${SITE}/login.html`,
    '',
    'Thank you for judging with FairGame.',
    '',
    'FairGame Initiative',
    TEAM_MAIL,
  ].join('\n');

  const ok = await sendMail(key, {
    to: [j.email],
    ...(replyTo ? { reply_to: replyTo } : {}),
    subject: `Judge request: ${oneLine(r.school, 60) || 'science fair'}, ${r.fair_date ?? 'date to be set'}`,
    text,
  });
  if (!ok) {
    // Let a retry within the window try again.
    await sb.from('judge_requests').update({ notified_at: null }).eq('id', r.id);
    return json({ sent: false, reason: 'email failed' }, 502);
  }

  // The teacher's copy: fixed wording plus the judge's first name and the
  // date, nothing the visitor typed.
  let teacherCopy = false;
  if (replyTo) {
    teacherCopy = await sendMail(key, {
      to: [replyTo],
      reply_to: TEAM_MAIL,
      subject: `Your judge request went to ${firstName(j.name)}`,
      text: [
        'Hello,',
        '',
        `Your request to judge your science fair (${when}) went to ${firstName(j.name)} just now.`,
        '',
        'They will reply to you at this address. If they answer in their FairGame portal instead, we will email you their answer.',
        '',
        `Need more judges? Find others near you: ${SITE}/judgemap.html`,
        '',
        'If you did not send this request, you can ignore this email.',
        '',
        'FairGame Initiative',
        TEAM_MAIL,
      ].join('\n'),
    });
    if (teacherCopy) {
      await sb.from('judge_requests').update({ teacher_notified_at: new Date().toISOString() }).eq('id', r.id);
    }
  }

  return json({ sent: true, teacher_copy: teacherCopy });
}

async function remind(sb: SB, key: string): Promise<Response> {
  const cutoff = new Date(Date.now() - REMIND_AFTER_DAYS * DAY_MS).toISOString();
  const today  = new Date().toISOString().slice(0, 10);
  const { data: rows, error } = await sb.from('judge_requests')
    .select('id, judge_id, teacher_name, school, fair_date')
    .eq('status', 'pending')
    .not('notified_at', 'is', null)
    .is('reminder_sent_at', null)
    .lte('notified_at', cutoff)
    .or(`fair_date.is.null,fair_date.gte.${today}`)
    .order('notified_at')
    .limit(REMIND_BATCH);
  if (error) return json({ reminded: 0, reason: error.message }, 500);

  let reminded = 0;
  for (const r of rows ?? []) {
    const { data: j } = await sb.from('judges').select('name, email, status').eq('id', r.judge_id).maybeSingle();
    // Mark it either way, so a judge who left is not retried every week.
    await sb.from('judge_requests').update({ reminder_sent_at: new Date().toISOString() }).eq('id', r.id);
    if (!j?.email || j.status !== 'active') continue;

    const ok = await sendMail(key, {
      to: [j.email],
      reply_to: TEAM_MAIL,
      subject: `Reminder: judge request for ${oneLine(r.school, 60) || 'a science fair'}`,
      text: [
        `Hi ${firstName(j.name)},`,
        '',
        `A few days ago ${oneLine(r.teacher_name, 80) || 'a teacher'} at ${oneLine(r.school, 120) || 'a school'} asked you to judge their science fair (${niceDate(r.fair_date)}).`,
        '',
        'If you can, please let them know either way, by replying to their first email or in your FairGame portal:',
        `${SITE}/login.html`,
        '',
        'If you have already answered, thank you, and you can ignore this.',
        '',
        'FairGame Initiative',
        TEAM_MAIL,
      ].join('\n'),
    });
    if (ok) reminded++;
  }
  return json({ reminded, checked: rows?.length ?? 0 });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST')    return json({ error: 'POST only' }, 405);

  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) return json({ sent: false, reason: 'RESEND_API_KEY is not set' }, 500);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* fall through */ }

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  if (body.reminders === true) {
    if (!sameSecret(req.headers.get('x-cron-secret') ?? '', Deno.env.get('CRON_SECRET') ?? '')) {
      return json({ error: 'forbidden' }, 403);
    }
    return remind(sb, key);
  }

  const id = String(body.id ?? '');
  if (!UUID_RE.test(id)) return json({ sent: false, reason: 'bad id' }, 400);
  return notify(sb, key, id);
});
