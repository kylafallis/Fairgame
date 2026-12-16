/* ================================================================
   FairGame - outreach-templates.js
   Pre-drafted emails for the Outreach tab of the state portal.

   TEMPLATES[audience][topic] = { subject, body, needs? }
     audience: judges | schools | clubs | directors | everyone
     topic:    recruit | fair | update | reminder | thanks | other

   Written in FairGame's voice: plain, warm, specific, short sentences,
   and no em dashes or en dashes anywhere (fill() strips any that sneak
   in through a fair name or a personal note).

   Placeholders, filled by fill():
     {first_name}   left as is; each person's name is filled in when the
                    dashboard sends it ("there" when copied)
     {area} {state} {fair_name} {fair_date} {fair_place} {reg_deadline}
     {fair_link} {judge_link} {join_link} {sender_name} {sender_title}
     {note}         the director's own line; its line disappears when
                    empty, unless the template needs one ({note!})
   Anything the director has not given becomes [like this], and the
   page will not send until those are filled in.
   ================================================================ */

(function () {
'use strict';

const SIGN = '\n\nThank you,\n{sender_name}\n{sender_title}\nFairGame Initiative';
const SIGN_PLAIN = '\n\n{sender_name}\n{sender_title}\nFairGame Initiative';

const T = {
  judges: {
    recruit: {
      subject: 'Would you judge a science fair in {area}?',
      body:
`Hi {first_name},

I'm {sender_name}, the {sender_title} for {area}. I'm looking for volunteer judges for this season's student science fairs, and I would love to have you.

{note}

Judging is usually one morning. You talk with students about their projects, score them with a rubric the fair gives you, and leave a few sentences of feedback. You don't need a science degree or any preparation beyond reading the rubric, and every fair walks you through it on the day.

It takes about five minutes to sign up:
{judge_link}

If you know someone who would be good at this, a coworker, a retired teacher, a neighbor who works in a lab, please pass the link along.

For a lot of these students, you will be the first scientist, engineer or professional who has ever asked them about their own work. That conversation stays with them long after the score does.` + SIGN,
    },
    fair: {
      subject: '{fair_name} needs judges on {fair_date}',
      body:
`Hi {first_name},

You're on the FairGame judge list for {area}, so I wanted you to hear about this one first.

{fair_name}
{fair_date}
{fair_place}
Details: {fair_link}

{note}

Judging usually takes a single morning. You talk with students about their work, score it with the fair's rubric, and write a few sentences of feedback for each one. The fair trains you on site.

If you can make it, sign up here:
{judge_link}

If you can't, no reply is needed. I'll let you know when the next fair near you comes up.` + SIGN,
    },
    update: {
      subject: 'A quick update for {area} judges',
      body:
`Hi {first_name},

A quick update for everyone on the FairGame judge list in {area}.

{note!Write your update here.}

As always, if your availability or contact details change, reply to this email and I'll make sure your record is right.` + SIGN,
    },
    reminder: {
      subject: 'Reminder: judging at {fair_name} on {fair_date}',
      body:
`Hi {first_name},

This is a friendly reminder that you're judging at {fair_name} on {fair_date}.

Where: {fair_place}
Fair details: {fair_link}

{note}

A few things that help on the day:
- Arrive 20 to 30 minutes early for check-in and the judge briefing
- Bring a pen and your phone or a watch
- Read the rubric beforehand if the fair sent one

Students are often nervous, and a little encouragement goes a long way. Ask them what surprised them. That question opens almost everyone up.

If something has come up and you can't make it, please reply as soon as you can so the fair can plan around it.` + SIGN,
    },
    thanks: {
      subject: 'Thank you for judging',
      body:
`Hi {first_name},

Thank you for judging at {fair_name}.

{note}

I know a morning is a lot to give. The students you talked with will remember that someone took their work seriously, asked real questions, and wrote them feedback. For many of them, that was a first.

If you'd judge again next season, you don't need to do anything. You're already on the list, and I'll be in touch when dates are set. And if you know someone who would be good at this, here is the link to share:
{judge_link}` + SIGN,
    },
    other: {
      subject: 'A note from your {area} science fair team',
      body:
`Hi {first_name},

{note!Write your message here.}` + SIGN,
    },
  },

  schools: {
    recruit: {
      subject: 'Free science fair support for {area} schools',
      body:
`Hi {first_name},

I'm {sender_name}, the {sender_title} for {area}. I work with FairGame Initiative, a nonprofit that helps schools start and run science fairs, especially schools that have never had one or want to send students to a regional fair for the first time.

{note}

Everything is free:
- A step-by-step plan built around your fair date
- Volunteer judges near you, matched by subject
- Every template you need, from the kickoff lesson to the certificates
- Help from me with dates, rules and getting students to the next level

Most schools get stuck at the same two places: finding judges, and knowing the deadlines for the fair above them. We built tools for both.

You can create a teacher account here:
{join_link}

I'm also glad to talk it through by phone if that's easier. Just reply and let me know a good time.` + SIGN,
    },
    fair: {
      subject: '{fair_name}: date and registration',
      body:
`Hi {first_name},

Here are the details for {fair_name} so you can plan your school fair around it.

Fair date: {fair_date}
Where: {fair_place}
Registration closes: {reg_deadline}
Details and rules: {fair_link}

{note}

If your school fair happens before the regional deadline, your top projects can move straight on. Working backwards from that deadline is the easiest way to set your own date.

Your FairGame portal has a planning timeline and every template you need. If you have questions about rules or which students are eligible, reply and I'll help.` + SIGN,
    },
    update: {
      subject: 'An update for {area} schools',
      body:
`Hi {first_name},

A quick update for schools in {area}.

{note!Write your update here.}

If anything here affects your plans and you'd like help, reply to this email.` + SIGN,
    },
    reminder: {
      subject: 'Reminder: {fair_name} registration closes {reg_deadline}',
      body:
`Hi {first_name},

A friendly reminder that registration for {fair_name} closes on {reg_deadline}. The fair itself is on {fair_date}.

{note}

Before the deadline, it helps to:
- Confirm which students are moving on from your school fair
- Collect any forms for projects with people, animals or chemicals
- Double-check grade limits for the regional fair

Details and rules: {fair_link}

If you're stuck on anything, reply and I'll help you sort it out.` + SIGN,
    },
    thanks: {
      subject: 'Thank you for bringing your students',
      body:
`Hi {first_name},

Thank you for everything you did to get your students to {fair_name}.

{note}

Running a science fair on top of teaching is a lot of extra work, and it matters. Your students practiced asking real questions, testing ideas and explaining their work to adults they had never met. That sticks.

When you're ready to plan next year, your FairGame portal will have a fresh timeline waiting. If there's anything that would make it easier, I'd really like to hear it. Just reply.` + SIGN,
    },
    other: {
      subject: 'A note for {area} schools',
      body:
`Hi {first_name},

{note!Write your message here.}` + SIGN,
    },
  },

  clubs: {
    recruit: {
      subject: 'Want to lead a science fair club at your school?',
      body:
`Hi {first_name},

I'm {sender_name}, the {sender_title} for {area}. I'm looking for students who want to start or lead a science fair club at their school.

{note}

A club leader gets classmates excited about science fair projects, helps them find ideas, and works with a teacher to run meetings or even a whole school fair. FairGame gives you a free club leader account with a step-by-step plan, meeting ideas, and every worksheet and template you need.

You need to be 13 or older. If you're under 18, a parent or guardian will be asked to give permission before your account opens.

If you're interested, reply to this email and I'll send you your invitation. Leading a club is also a great thing to have done when you apply to college.` + SIGN,
    },
    fair: {
      subject: '{fair_name} is on {fair_date}',
      body:
`Hi {first_name},

I wanted your club to have the details for {fair_name}.

Fair date: {fair_date}
Where: {fair_place}
Registration closes: {reg_deadline}
Details: {fair_link}

{note}

A good next step is to share these dates at your next meeting and help everyone work backwards from them. The plan in your FairGame portal already has a timeline you can use.

Ask your teacher sponsor how your school signs students up, and reply to me if you have any questions.` + SIGN,
    },
    update: {
      subject: 'An update for {area} science clubs',
      body:
`Hi {first_name},

A quick update for student club leaders in {area}.

{note!Write your update here.}

If you have questions, reply to this email or ask your teacher sponsor.` + SIGN,
    },
    reminder: {
      subject: 'Reminder: {fair_name} is coming up',
      body:
`Hi {first_name},

Just a reminder that {fair_name} is on {fair_date}, and registration closes on {reg_deadline}.

{note}

This is a good week to:
- Check in with each member about where their project is
- Hold a practice day where members explain their projects to each other
- Make sure any needed forms are signed

Details: {fair_link}

You're doing a great job leading your club. Reply if there's anything I can help with.` + SIGN,
    },
    thanks: {
      subject: 'Thank you for leading your club',
      body:
`Hi {first_name},

Thank you for leading your science fair club this season.

{note}

Getting classmates to show up, try something new and finish a project is real leadership. Write down what you did while it's fresh: how many members, what events you ran, what changed. It makes a strong story later, for scholarships and college applications.

I hope you'll keep the club going next year.` + SIGN,
    },
    other: {
      subject: 'A note for {area} club leaders',
      body:
`Hi {first_name},

{note!Write your message here.}` + SIGN,
    },
  },

  directors: {
    recruit: {
      subject: 'Would you be a regional fair director for {area}?',
      body:
`Hi {first_name},

I'm {sender_name}, the {sender_title}. I'm looking for someone to be FairGame's regional fair director for {area}, and I thought of you.

{note}

A regional fair director looks after the science fairs, volunteer judges and schools in one part of the state. In practice that means checking fair dates, pinning the schools in your region on a map and sending each one an invitation, and helping fairs find the judges they need. FairGame handles the website, the emails and the templates.

It's a volunteer role and you set your own pace. If you're open to it, reply and I'll send you an invitation link.` + SIGN,
    },
    fair: {
      subject: 'Please check the fair dates in your region',
      body:
`Hi {first_name},

Fair season is getting close, so I'm asking every regional fair director to check the fairs in their region on FairGame.

{note}

In your portal, open Fairs and for each one:
- Make sure the date, venue and registration deadline are right
- Add the fair's website and judge sign-up link if you have them
- Press "Save and mark verified" so its page goes public

Fairs that aren't verified stay off the public site, so families can't find them. If a fair has closed, use Remove fair.

Thank you for keeping this up to date. It's what makes the whole thing work.` + SIGN,
    },
    update: {
      subject: 'An update for regional fair directors',
      body:
`Hi {first_name},

A quick update for all of our regional fair directors.

{note!Write your update here.}

Reply with any questions.` + SIGN,
    },
    reminder: {
      subject: 'This month in your region',
      body:
`Hi {first_name},

A quick reminder of the things that help most this month.

{note}

- Check "Things to check" on your Overview and clear what you can
- Pin any schools or clubs you've heard about and send their invitations
- Share your judge sign-up link with local colleges, companies and retirees

If anything is stuck, reply and we'll work it out together.` + SIGN,
    },
    thanks: {
      subject: 'Thank you for this season',
      body:
`Hi {first_name},

Thank you for everything you did as regional fair director this season.

{note}

Every school you invited, every fair you checked and every judge you found meant more students got to stand next to their work and explain it. That is the whole point, and you made it happen in your region.

I'd love to hear what would make next season easier. Just reply.` + SIGN,
    },
    other: {
      subject: 'A note for regional fair directors',
      body:
`Hi {first_name},

{note!Write your message here.}` + SIGN,
    },
  },

  everyone: {
    recruit: {
      subject: 'Help us find science fair judges in {area}',
      body:
`Hi {first_name},

We need more volunteer judges for this season's science fairs in {area}, and the best judges almost always come from people who already care about the fair.

{note}

If you know someone who works in science, health, engineering, tech or teaching, or anyone curious who likes talking with students, please send them this link. It takes about five minutes:
{judge_link}

Judging is usually one morning, and no preparation is needed beyond reading the rubric.

Thank you for helping students get the feedback they deserve.` + SIGN_PLAIN,
    },
    fair: {
      subject: '{fair_name} is on {fair_date}',
      body:
`Hi {first_name},

Mark your calendar: {fair_name} is on {fair_date}.

Where: {fair_place}
Registration closes: {reg_deadline}
Details: {fair_link}

{note}

If you'd like to judge, sign up here: {judge_link}

See you there.` + SIGN,
    },
    update: {
      subject: 'An update from {area}',
      body:
`Hi {first_name},

A quick update for everyone working on science fairs in {area}.

{note!Write your update here.}

Reply with any questions.` + SIGN,
    },
    reminder: {
      subject: 'Reminder: {fair_name} on {fair_date}',
      body:
`Hi {first_name},

A quick reminder that {fair_name} is on {fair_date}.

Where: {fair_place}
Details: {fair_link}

{note}

Thank you for being part of it.` + SIGN,
    },
    thanks: {
      subject: 'Thank you from {area}',
      body:
`Hi {first_name},

Thank you for being part of science fair season in {area}.

{note}

Judges, teachers, club leaders and families all made this happen. Because of you, more students got to ask their own questions, test their own ideas and explain their work to people who listened.

I'm already looking forward to next year.` + SIGN,
    },
    other: {
      subject: 'A note from {area}',
      body:
`Hi {first_name},

{note!Write your message here.}` + SIGN,
    },
  },
};

const AUDIENCES = [
  ['judges', 'Judges'],
  ['schools', 'Teachers & schools'],
  ['clubs', 'Student club leaders'],
  ['directors', 'Regional fair directors'],
  ['everyone', 'Everyone'],
];
const TOPICS = [
  ['recruit', 'Recruiting'],
  ['fair', 'Fair date & registration'],
  ['update', 'Update'],
  ['reminder', 'Reminder'],
  ['thanks', 'Thank you'],
  ['other', 'Other'],
];
const TOPIC_HINTS = {
  recruit: 'Asking new people to join. Works for copying to anyone, not just people already on your list.',
  fair: 'Announce a fair. Pick the fair below and its date, place and deadline fill in.',
  update: 'News or a change. Write the update in "Your own line" below.',
  reminder: 'A nudge before a date or deadline.',
  thanks: 'After the fair.',
  other: 'A blank email with the greeting and sign-off ready. Write the message in "Your own line".',
};

/* No em or en dashes, whatever comes in. A dash between numbers becomes
   a hyphen; anywhere else, a comma. */
function undash(s) {
  return String(s || '').replace(/(\d)\s*[–—]\s*(\d)/g, '$1-$2').replace(/\s*[—–]\s*/g, ', ');
}

/* values: { area, state, fair_name, fair_date, fair_place, reg_deadline,
   fair_link, judge_link, join_link, sender_name, sender_title, note } */
function fill(audience, topic, values) {
  const t = (T[audience] || {})[topic];
  if (!t) return { subject: '', body: '' };
  const v = values || {};
  const sub = (str) => str
    .replace(/^[ \t]*\{note(?:!([^}]*))?\}[ \t]*$/gm, (m, fallback) => {
      const n = undash((v.note || '').trim());
      if (n) return n;
      return fallback ? '[' + fallback + ']' : '\u0000';
    })
    .replace(/\{(\w+)\}/g, (m, k) => {
      if (k === 'first_name') return m;
      const val = undash(String(v[k] ?? '').trim());
      return val || '[' + k.replace(/_/g, ' ') + ']';
    })
    // Drop the emptied note line and the blank line after it.
    .replace(/\u0000\n?\n?/g, '');
  return { subject: sub(t.subject), body: sub(t.body) };
}

window.FG_OUTREACH = { TEMPLATES: T, AUDIENCES, TOPICS, TOPIC_HINTS, fill, undash };
})();
