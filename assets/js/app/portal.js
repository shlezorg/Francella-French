// Student portal. Hash routes:
//   #/login #/signup #/forgot           sign in, create account, reset password
//   #/ (dashboard)                       continue learning, courses, classes, news, feedback
//   #/enrol/<slug>                       request a place on a course
//   #/course/<slug>                      ordered modules and lessons
//   #/lesson/<id>                        video, vocabulary, worksheet, dictation, quiz
//   #/carnet                             Le Carnet Françella (vocabulary notebook)
//   #/account                            name and password
import { ROOT, html, raw, esc, toast, icon, formatColombo, localHint, formatDate, clock } from '../core/ui.js';
import { must, mediaUrl } from '../core/supa.js';
import { TRACKS, trackBySlug } from '../core/tracks.js';
import { whatsappLink } from '../core/content.js';
import { startApp, go, nextAfterLogin } from './shell.js';
import { mountPlayer } from '../components/player.js';
import { mountQuiz } from '../components/quiz.js';
import { mountDictation } from '../components/dictation.js';
import { mountFlashcards, nextReview } from '../components/flashcards.js';
import { speakFrench } from '../components/speak.js';

const NAV = [
  { id: 'home', label: 'My learning', href: '#/' },
  { id: 'carnet', label: 'Le Carnet', href: '#/carnet' },
  { id: 'account', label: 'Account', href: '#/account' },
];

const wrap = (inner) => `<div class="container">${inner}</div>`;
const today = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------------------
// Shared data helpers
// ---------------------------------------------------------------------------
async function courseBySlug(sb, slug) {
  return must(await sb.from('courses').select('id, slug, title, level_label').eq('slug', slug).maybeSingle());
}

/** Visible lessons for a course, ordered by module then lesson position. RLS hides what you can't see. */
async function courseLessons(sb, courseId) {
  const rows = must(await sb.from('lessons')
    .select('id, title, summary, position, module_id, is_published, is_demo, is_preview, modules!inner(id, title, position, is_published)')
    .eq('course_id', courseId));
  return rows.sort((a, b) => a.modules.position - b.modules.position || a.position - b.position);
}

async function myProgress(sb, profile, lessonIds) {
  if (!lessonIds.length) return new Map();
  const rows = must(await sb.from('lesson_progress').select('lesson_id, position_sec, completed_at, updated_at')
    .eq('student_id', profile.id).in('lesson_id', lessonIds));
  return new Map(rows.map((r) => [r.lesson_id, r]));
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
function authCard(main, title, body) {
  main.innerHTML = wrap(html`<div class="auth-wrap"><div class="card"><h1 style="font-size:var(--fs-xl)">${title}</h1>${raw(body)}</div></div>`);
}

async function viewLogin({ sb, profile, main, refreshProfile, query }) {
  if (profile) return go(profile.role === 'teacher' ? '#/account' : '#/');
  const enrolling = (sessionStorage.getItem('francella:next') || '').includes('enrol');
  const admin = query?.get('as') === 'admin';
  authCard(main, admin ? 'Admin sign in' : 'Student login', html`
    ${raw(enrolling ? '<p class="notice notice-info">Sign in, or create an account, to request your place.</p>' : '<p class="muted">Welcome back. Pick up exactly where you stopped.</p>')}
    <form novalidate>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
      <p class="form-error" data-err role="alert"></p>
      <button class="btn btn-accent btn-block" type="submit">Sign in</button>
    </form>
    <p class="small" style="margin-top:var(--s-4)"><a href="#/forgot">Forgot your password?</a></p>
    <hr style="margin:var(--s-4) 0">
    <p class="small muted" style="margin:0">New to Françella? <a href="#/signup">Create a student account</a></p>
`);
  main.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const err = main.querySelector('[data-err]');
    err.textContent = '';
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({ email: String(f.get('email')).trim(), password: String(f.get('password')) });
    btn.disabled = false;
    if (error) { err.textContent = authMessage(error); return; }
    const p = await refreshProfile();
    if (p?.role === 'teacher') { location.href = `${ROOT}admin/`; return; }
    go(nextAfterLogin('#/'));
  });
}

// Plain-English versions of the Supabase Auth errors students actually hit.
function authMessage(error) {
  const code = error?.code || '';
  const msg = error?.message || 'Something went wrong. Please try again.';
  if (error?.status === 429 || code.startsWith('over_')) return 'Too many emails have been sent in the last hour. Please wait a little and try again.';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg)) return 'Please confirm your email first. Open the link we sent you, then sign in.';
  if (code === 'user_already_exists' || /already registered/i.test(msg)) return 'An account with this email already exists. Sign in instead, or reset your password.';
  if (code === 'invalid_credentials' || msg === 'Invalid login credentials') return 'That email and password don’t match. Try again or reset your password.';
  if (code === 'weak_password') return 'Choose a stronger password: at least 8 characters.';
  if (code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(msg)) return 'That email address doesn’t look right.';
  return msg;
}

async function viewSignup({ sb, profile, main, refreshProfile }) {
  if (profile) return go('#/');
  authCard(main, 'Create a student account', html`
    <p class="muted">One account per student. Parents can create it for their child and use it together.</p>
    <form novalidate>
      <div class="field"><label for="name">Student’s name</label><input id="name" name="name" autocomplete="name" maxlength="80" required>
        <span class="hint">First name and initial is enough.</span></div>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
        <span class="hint">At least 8 characters.</span></div>
      <p class="form-error" data-err role="alert"></p>
      <button class="btn btn-accent btn-block" type="submit">Create account</button>
      <p class="small muted" style="margin-top:var(--s-3)">We only store the student’s name, email and learning progress, to run classes. Nothing is shared.</p>
    </form>
    <p class="small muted" style="margin:0">Already have an account? <a href="#/login">Sign in</a></p>`);
  main.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const err = main.querySelector('[data-err]');
    const name = String(f.get('name')).trim();
    const password = String(f.get('password'));
    if (!name) { err.textContent = 'Please enter the student’s name.'; return; }
    if (password.length < 8) { err.textContent = 'Use at least 8 characters for the password.'; return; }
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    const { data, error } = await sb.auth.signUp({
      email: String(f.get('email')).trim(), password,
      options: { data: { full_name: name }, emailRedirectTo: new URL(`${ROOT}app/`, location.href).href },
    });
    btn.disabled = false;
    if (error) { err.textContent = authMessage(error); return; }
    // With email confirmation on, Supabase hides "already registered" and
    // returns a user with no identities instead.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      err.innerHTML = 'An account with this email already exists. <a href="#/login">Sign in</a> or <a href="#/forgot">reset your password</a>.';
      return;
    }
    if (!data.session) {
      authCard(main, 'Check your email', '<p>We sent a link to confirm your email address. Open it on this device, then sign in.</p><a class="btn btn-ghost" href="#/login">Back to sign in</a>');
      return;
    }
    await refreshProfile();
    toast('Account created. Bienvenue !');
    go(nextAfterLogin('#/'));
  });
}

async function viewForgot({ sb, main }) {
  authCard(main, 'Reset your password', html`
    <p class="muted">Enter your email and we’ll send a link to choose a new password.</p>
    <form novalidate>
      <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required></div>
      <button class="btn btn-accent btn-block" type="submit">Send reset link</button>
      <p data-out role="status" style="margin-top:var(--s-3)"></p>
    </form>
    <p class="small"><a href="#/login">Back to sign in</a></p>`);
  main.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = String(new FormData(e.target).get('email')).trim();
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: new URL(`${ROOT}app/reset.html`, location.href).href });
    // Same message either way, so the form can't be used to discover accounts.
    main.querySelector('[data-out]').innerHTML = error && error.status === 429
      ? '<span class="form-error">Too many requests. Please wait a minute and try again.</span>'
      : '<span class="notice notice-ok" style="display:block">If an account exists for that email, a reset link is on its way.</span>';
  });
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
async function viewHome({ sb, profile, main }) {
  const enrolments = must(await sb.from('enrolments')
    .select('id, status, requested_at, course_id, courses(id, slug, title, level_label)')
    .eq('student_id', profile.id).order('requested_at'));
  const active = enrolments.filter((e) => e.status === 'active');
  const pending = enrolments.filter((e) => e.status === 'pending');
  const paused = enrolments.filter((e) => e.status === 'paused' || e.status === 'declined');

  // Lessons + progress for active courses
  const perCourse = await Promise.all(active.map(async (e) => ({ e, lessons: await courseLessons(sb, e.course_id) })));
  const allLessonIds = perCourse.flatMap((c) => c.lessons.map((l) => l.id));
  const progress = await myProgress(sb, profile, allLessonIds);

  // Continue Learning: most recently touched lesson; if finished, the next one.
  let cont = null;
  const latest = [...progress.values()].sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0];
  if (latest) {
    for (const { e, lessons } of perCourse) {
      const idx = lessons.findIndex((l) => l.id === latest.lesson_id);
      if (idx === -1) continue;
      if (!latest.completed_at) cont = { lesson: lessons[idx], course: e.courses, pos: Number(latest.position_sec) };
      else if (lessons[idx + 1]) cont = { lesson: lessons[idx + 1], course: e.courses, pos: Number(progress.get(lessons[idx + 1].id)?.position_sec || 0), next: true };
    }
  }
  if (!cont && perCourse[0]?.lessons[0]) {
    const first = perCourse[0].lessons.find((l) => !progress.get(l.id)?.completed_at) || perCourse[0].lessons[0];
    cont = { lesson: first, course: perCourse[0].e.courses, pos: 0, start: true };
  }

  const [sessions, news, feedback, due] = await Promise.all([
    active.length ? sb.from('class_sessions').select('id, title, starts_at, duration_min, join_url, notes, course_id, courses(title)')
      .gte('starts_at', new Date(Date.now() - 2 * 3600e3).toISOString()).order('starts_at').limit(6).then(must) : [],
    active.length ? sb.from('announcements').select('id, title, body, created_at, courses(title)').order('created_at', { ascending: false }).limit(4).then(must) : [],
    sb.from('submissions').select('id, kind, score, total, feedback, feedback_at, created_at, lessons(id, title)')
      .eq('student_id', profile.id).not('feedback', 'is', null).order('feedback_at', { ascending: false }).limit(4).then(must),
    sb.from('carnet_entries').select('id', { count: 'exact', head: true }).lte('due_on', today()).then((r) => r.count || 0),
  ]);

  const firstName = (profile.full_name || '').split(' ')[0];
  main.innerHTML = wrap(html`
    <div class="page-head"><div><p class="eyebrow">Mon tableau de bord</p><h1>Bonjour${firstName ? `, ${firstName}` : ''} !</h1></div></div>
    <div class="dash">
      <div class="dash-col">
        ${raw(cont ? html`
          <section class="panel-ink on-ink" style="padding:var(--s-5)" aria-labelledby="cont-title">
            <div class="continue">
              <div>
                <p class="eyebrow">${cont.start ? 'Start here' : cont.next ? 'Up next' : 'Continue learning'}</p>
                <h2 id="cont-title">${cont.lesson.title}</h2>
                <p>${cont.course.title} · ${cont.lesson.modules.title}${raw(cont.pos > 3 ? ` · stopped at <span class="num">${clock(cont.pos)}</span>` : '')}</p>
              </div>
              <a class="btn btn-accent" href="#/lesson/${cont.lesson.id}">${raw(icon.play)} ${cont.pos > 3 ? 'Resume' : 'Start lesson'}</a>
            </div>
          </section>` : '')}

        <section class="card" aria-labelledby="courses-title">
          <h2 id="courses-title" style="font-size:var(--fs-xl)">My courses</h2>
          ${raw(perCourse.length ? html`<ul class="list">${raw(perCourse.map(({ e, lessons }) => {
            const done = lessons.filter((l) => progress.get(l.id)?.completed_at).length;
            const pct = lessons.length ? Math.round((done / lessons.length) * 100) : 0;
            return html`<li><div class="row"><div class="row-main"><strong>${e.courses.title}</strong>
              <span class="small muted">${done} of ${lessons.length} lessons complete</span>
              <div class="meter" style="margin-top:6px" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${e.courses.title} progress"><span style="width:${pct}%"></span></div></div>
              <a class="btn btn-ghost btn-sm" href="#/course/${e.courses.slug}">Open course</a></div></li>`;
          }).join(''))}</ul>` : '<p class="muted">You’re not enrolled in a course yet.</p>')}
          ${raw(pending.length ? html`<h3 style="font-size:var(--fs-md);font-family:var(--font-ui);margin-top:var(--s-4)">Waiting for Lochana</h3>
            <ul class="list">${raw(pending.map((e) => html`<li><div class="row"><div class="row-main"><strong>${e.courses.title}</strong><span class="small muted">Requested ${formatDate(e.requested_at)}</span></div>
              <span class="tag tag-amber">Pending</span><button class="btn btn-quiet btn-sm" type="button" data-withdraw="${e.id}">Withdraw</button></div></li>`).join(''))}</ul>
            <p class="small muted">Lochana confirms each request personally, usually within a day. For anything urgent, <a href="${whatsappLink('Hello Lochana, I have requested a place on Françella.')}" rel="noopener">message her on WhatsApp</a>.</p>` : '')}
          ${raw(paused.length ? html`<p class="small muted">${paused.map((e) => `${e.courses.title}: ${e.status === 'paused' ? 'access paused' : 'not available right now'}`).join(' · ')}. Contact Lochana if this looks wrong.</p>` : '')}
          <p style="margin:var(--s-4) 0 0"><a class="btn btn-ghost btn-sm" href="#/enrol">Request another course</a></p>
        </section>

        ${raw(feedback.length ? html`<section class="card" aria-labelledby="fb-title"><h2 id="fb-title" style="font-size:var(--fs-xl)">Feedback from Lochana</h2><ul class="list">
          ${raw(feedback.map((s) => html`<li><strong>${s.lessons?.title || 'Lesson'}</strong> <span class="tag">${s.kind}</span>${raw(s.total ? ` <span class="tag num">${s.score}/${s.total}</span>` : '')}
            <p style="margin:.35rem 0 0">${s.feedback}</p><span class="small muted">${formatDate(s.feedback_at)}</span></li>`).join(''))}</ul></section>` : '')}
      </div>

      <div class="dash-col">
        <section class="card" aria-labelledby="classes-title">
          <h2 id="classes-title" style="font-size:var(--fs-xl)">Upcoming classes</h2>
          <p class="small muted">Times in Sri Lanka time (Asia/Colombo).</p>
          ${raw(sessions.length ? html`<ul class="list">${raw(sessions.map((s) => html`<li>
            <strong>${s.title}</strong><span class="small muted">${s.courses?.title || ''}</span>
            <div class="num">${formatColombo(s.starts_at)} <span class="small muted">· ${s.duration_min} min</span></div>
            ${raw(localHint(s.starts_at) ? html`<div class="small muted">${localHint(s.starts_at)}</div>` : '')}
            ${raw(s.notes ? html`<p class="small" style="margin:.25rem 0 0">${s.notes}</p>` : '')}
            ${raw(s.join_url ? html`<a class="btn btn-accent btn-sm" style="margin-top:.5rem" href="${s.join_url}" target="_blank" rel="noopener">Join class</a>` : '')}
          </li>`).join(''))}</ul>` : '<p class="muted">No classes scheduled yet.</p>')}
        </section>

        <section class="card" aria-labelledby="carnet-title">
          <h2 id="carnet-title" style="font-size:var(--fs-xl)">Le Carnet</h2>
          <p class="muted">${due ? `${due} ${due === 1 ? 'word is' : 'words are'} ready to review.` : 'Save words from your lessons to review them here.'}</p>
          <a class="btn btn-ghost btn-sm" href="#/carnet">${due ? 'Review now' : 'Open my carnet'}</a>
        </section>

        ${raw(news.length ? html`<section class="card" aria-labelledby="news-title"><h2 id="news-title" style="font-size:var(--fs-xl)">Announcements</h2><ul class="list">
          ${raw(news.map((n) => html`<li><strong>${n.title}</strong><span class="small muted">${n.courses?.title || 'All students'} · ${formatDate(n.created_at)}</span>
            <p style="margin:.35rem 0 0;white-space:pre-line">${n.body}</p></li>`).join(''))}</ul></section>` : '')}
      </div>
    </div>`);

  main.querySelectorAll('[data-withdraw]').forEach((b) => b.addEventListener('click', async () => {
    must(await sb.from('enrolments').delete().eq('id', b.dataset.withdraw));
    toast('Request withdrawn.');
    go('#/');
  }));
}

// ---------------------------------------------------------------------------
// Enrolment request
// ---------------------------------------------------------------------------
async function viewEnrol({ sb, profile, parts, main }) {
  const slug = parts[1];
  const mine = must(await sb.from('enrolments').select('status, courses(slug)').eq('student_id', profile.id));
  const status = new Map(mine.map((m) => [m.courses.slug, m.status]));

  if (!slug || !trackBySlug(slug)) {
    main.innerHTML = wrap(html`<div class="page-head"><div><p class="eyebrow">Join a course</p><h1>Request a place</h1>
      <p class="muted">Choose a course. Lochana will confirm your place.</p></div></div>
      <ul class="list card">${raw(TRACKS.map((t) => html`<li><div class="row"><div class="row-main"><strong>${t.title}</strong><span class="small muted">${t.level}</span></div>
        ${raw(status.get(t.slug) ? html`<span class="tag">${status.get(t.slug)}</span>` : html`<a class="btn btn-ghost btn-sm" href="#/enrol/${t.slug}">Request</a>`)}</div></li>`).join(''))}</ul>`);
    return;
  }
  const track = trackBySlug(slug);
  const course = await courseBySlug(sb, slug);
  if (!course) throw new Error('This course is not open for requests right now.');
  const existing = status.get(slug);
  main.innerHTML = wrap(html`<div class="auth-wrap" style="max-width:560px"><div class="card stack">
    <p class="eyebrow">Request a place</p>
    <h1 style="font-size:var(--fs-xl)">${track.title}</h1>
    <p class="muted">${track.audience}</p>
    ${raw(existing === 'active' ? html`<p class="notice notice-ok">You’re already enrolled. <a href="#/course/${slug}">Go to the course</a></p>`
      : existing === 'pending' ? '<p class="notice notice-warn">Your request is waiting for Lochana. You’ll see the course on your dashboard as soon as she confirms.</p>'
      : existing ? '<p class="notice notice-warn">This request can’t be repeated online. Please contact Lochana on WhatsApp.</p>'
      : html`<form novalidate>
        <div class="field"><label for="note">Anything Lochana should know? <span class="muted">(optional)</span></label>
          <textarea id="note" name="note" maxlength="500" placeholder="For example: Grade 7 at school, preferred class days, or a parent’s contact name"></textarea>
          <span class="hint">Avoid sensitive details. Up to 500 characters.</span></div>
        <p class="small muted">Signed in as ${profile.full_name || profile.email}.</p>
        <button class="btn btn-accent btn-block" type="submit">Send request</button>
      </form>`)}
    <p class="small" style="margin:0"><a href="${ROOT}courses/${slug}/">Back to the course page</a></p>
  </div></div>`);
  main.querySelector('form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const note = String(new FormData(e.target).get('note') || '').trim().slice(0, 500);
    e.target.querySelector('button').disabled = true;
    try {
      must(await sb.from('enrolments').insert({ course_id: course.id, student_id: profile.id, note }));
      toast('Request sent. Lochana will confirm your place.');
      go('#/');
    } catch (err) {
      toast(err.message, { error: true });
      e.target.querySelector('button').disabled = false;
    }
  });
}

// ---------------------------------------------------------------------------
// Course outline
// ---------------------------------------------------------------------------
async function viewCourse({ sb, profile, parts, main }) {
  const course = await courseBySlug(sb, parts[1]);
  if (!course) throw new Error('Course not found.');
  const lessons = await courseLessons(sb, course.id);
  const enrol = must(await sb.from('enrolments').select('status').eq('course_id', course.id).eq('student_id', profile.id).maybeSingle());
  const isTeacher = profile.role === 'teacher';
  if (!isTeacher && enrol?.status !== 'active') {
    main.innerHTML = wrap(html`<div class="notice notice-warn"><p><strong>${course.title}</strong> opens once Lochana confirms your place.</p>
      <p>${raw(enrol ? `Your request is <strong>${esc(enrol.status)}</strong>.` : html`<a href="#/enrol/${course.slug}">Request a place</a>.`)}</p></div>`);
    return;
  }
  const progress = await myProgress(sb, profile, lessons.map((l) => l.id));
  const modules = [];
  for (const l of lessons) {
    let m = modules.find((x) => x.id === l.modules.id);
    if (!m) modules.push((m = { ...l.modules, lessons: [] }));
    m.lessons.push(l);
  }
  main.innerHTML = wrap(html`
    <p class="crumbs"><a href="#/">My learning</a> / ${course.title}</p>
    <div class="page-head"><div><h1>${course.title}</h1><p class="muted">${course.level_label}</p></div>
      <a class="btn btn-ghost btn-sm" href="${ROOT}courses/${course.slug}/">Course page</a></div>
    ${raw(modules.length ? modules.map((m, mi) => html`
      <section class="module"><h2><span class="n">Module ${mi + 1}</span> ${m.title}</h2>
      ${raw(m.lessons.map((l, li) => {
        const p = progress.get(l.id);
        const state = p?.completed_at ? 'done' : p ? 'started' : '';
        return html`<a class="lesson-link" href="#/lesson/${l.id}">
          <span class="state ${state}" aria-hidden="true">${raw(state === 'done' ? icon.check : '')}</span>
          <span><strong>${li + 1}. ${l.title}</strong>${raw(l.is_demo ? ' <span class="sample-badge">Sample</span>' : '')}<br><span class="small muted">${l.summary}</span></span>
          <span class="small muted">${state === 'done' ? 'Done' : state === 'started' ? 'In progress' : ''}</span>
          <span class="visually-hidden">${state === 'done' ? 'Completed' : state === 'started' ? 'Started' : 'Not started'}</span></a>`;
      }).join(''))}</section>`).join('') : '<p class="empty">Lessons will appear here as Lochana publishes them.</p>')}`);
}

// ---------------------------------------------------------------------------
// Lesson
// ---------------------------------------------------------------------------
async function viewLesson({ sb, profile, parts, main }) {
  const id = parts[1];
  const lesson = must(await sb.from('lessons')
    .select('id, title, summary, transcript, video_path, captions_path, worksheet_path, worksheet_name, is_published, is_demo, is_preview, media_credit, course_id, module_id, position, modules(title, position, is_published), courses(slug, title), lesson_vocab(id, french, english, example_fr, example_en, position)')
    .eq('id', id).maybeSingle());
  if (!lesson) {
    main.innerHTML = wrap('<div class="notice notice-warn"><p>This lesson isn’t available. It may be unpublished, or your place on the course isn’t confirmed yet.</p><p><a href="#/">Back to my learning</a></p></div>');
    return;
  }
  const isTeacher = profile.role === 'teacher';
  const preview = isTeacher; // teacher sees the student view without saving progress
  const [lessons, progressRow, saved] = await Promise.all([
    courseLessons(sb, lesson.course_id),
    preview ? null : sb.from('lesson_progress').select('position_sec, completed_at').eq('lesson_id', id).eq('student_id', profile.id).maybeSingle().then(must),
    preview ? [] : sb.from('carnet_entries').select('french').then(must),
  ]);
  const savedSet = new Set(saved.map((s) => s.french));
  const idx = lessons.findIndex((l) => l.id === id);
  const prev = lessons[idx - 1];
  const next = lessons[idx + 1];
  const vocab = (lesson.lesson_vocab || []).sort((a, b) => a.position - b.position);
  const [src, captionsUrl, worksheetUrl] = await Promise.all([
    mediaUrl(lesson.video_path), mediaUrl(lesson.captions_path), mediaUrl(lesson.worksheet_path),
  ]);
  let completed = Boolean(progressRow?.completed_at);
  const unpublished = !lesson.is_published || !lesson.modules?.is_published;

  main.innerHTML = html`
    ${raw(preview ? html`<div class="banner teacher"><div class="container cluster" style="justify-content:space-between">
      <span><strong>Teacher preview.</strong> This is what students see.${raw(unpublished ? ' <span class="tag tag-amber">Unpublished: students can’t see it yet</span>' : ' <span class="tag tag-green">Published</span>')} Progress is not saved.</span>
      <a class="btn btn-ghost btn-sm" href="${ROOT}admin/#/lesson/${lesson.id}">Back to editor</a></div></div>` : '')}
    <div class="container" style="padding-top:var(--s-5)">
      <p class="crumbs"><a href="#/course/${lesson.courses.slug}">${lesson.courses.title}</a> / ${lesson.modules.title}</p>
      <div class="page-head"><div>
        <h1>${lesson.title}</h1>
        <p class="muted">${lesson.summary}</p>
      </div>${raw(lesson.is_demo ? '<span class="sample-badge">Sample content</span>' : '')}</div>
      <div class="lesson-grid">
        <div>
          <div data-player></div>
          ${raw(lesson.media_credit ? html`<p class="small muted" style="margin-top:.5rem">${lesson.media_credit}</p>` : '')}
          <section class="lesson-section" data-dictation></section>
          <section class="lesson-section card" data-quiz></section>
        </div>
        <aside class="lesson-side" aria-label="Lesson tools">
          <div class="card card-tight stack">
            <div data-complete></div>
            ${raw(worksheetUrl ? html`<a class="btn btn-ghost btn-block" href="${worksheetUrl}" target="_blank" rel="noopener" download>Download worksheet${raw(lesson.worksheet_name ? ` <span class="small muted">(${esc(lesson.worksheet_name)})</span>` : '')}</a>` : '')}
            ${raw(worksheetUrl && !preview ? html`<details><summary style="cursor:pointer;min-height:44px;display:flex;align-items:center" class="small">Hand in your completed worksheet</summary>
              <form data-upload class="stack" style="margin-top:.5rem"><input class="input" type="file" name="file" accept="application/pdf,image/*" required aria-label="Worksheet photo or PDF">
              <button class="btn btn-sm" type="submit">Upload</button></form></details>` : '')}
          </div>
          ${raw(vocab.length ? html`<div class="card card-tight">
            <h2 style="font-size:var(--fs-lg)">Vocabulaire</h2>
            <p class="small muted">Tap + to save a word to Le Carnet.</p>
            <ul class="vocab-list" lang="fr">${raw(vocab.map((v) => html`<li>
              <span><span class="fr">${v.french}</span><small lang="en">${v.english}</small></span>
              <span class="cluster" style="gap:.35rem;flex-wrap:nowrap">
                <button class="btn btn-ghost btn-sm" type="button" data-say="${v.french}" aria-label="Hear ${v.french}">${raw(icon.speaker)}</button>
                ${raw(preview ? '' : html`<button class="btn btn-ghost btn-sm" type="button" data-save="${v.id}" aria-pressed="${savedSet.has(v.french)}" aria-label="${savedSet.has(v.french) ? `${v.french} is in your carnet` : `Save ${v.french} to Le Carnet`}">${raw(savedSet.has(v.french) ? icon.check : icon.plus)}</button>`)}
              </span></li>`).join(''))}</ul>
          </div>` : '')}
        </aside>
      </div>
      <nav class="lesson-nav" aria-label="Lessons">
        ${raw(prev ? html`<a class="btn btn-ghost" href="#/lesson/${prev.id}">← ${prev.title}</a>` : '<span></span>')}
        ${raw(next ? html`<a class="btn" href="#/lesson/${next.id}">${next.title} →</a>` : html`<a class="btn btn-ghost" href="#/course/${lesson.courses.slug}">Back to course</a>`)}
      </nav>
    </div>`;

  const saveProgress = async (patch) => {
    if (preview) return;
    const { error } = await sb.from('lesson_progress').upsert({ student_id: profile.id, lesson_id: id, updated_at: new Date().toISOString(), ...patch });
    if (error) console.warn('progress not saved', error.message);
  };

  const completeBox = main.querySelector('[data-complete]');
  const renderComplete = () => {
    completeBox.innerHTML = completed
      ? html`<p class="notice notice-ok" style="margin:0">${raw(icon.check.replace('<svg', '<svg width="18" height="18" style="display:inline;vertical-align:-3px"'))} Lesson complete</p>`
      : preview ? '<p class="small muted" style="margin:0">Students mark the lesson complete here.</p>'
      : '<button class="btn btn-accent btn-block" type="button">Mark lesson complete</button>';
    completeBox.querySelector('button')?.addEventListener('click', async () => {
      completed = true;
      await saveProgress({ completed_at: new Date().toISOString() });
      renderComplete();
      toast(next ? 'Bravo ! On to the next lesson when you’re ready.' : 'Bravo ! You’ve finished this course’s lessons so far.');
    });
  };
  renderComplete();

  let lastPos = Number(progressRow?.position_sec || 0);
  await mountPlayer(main.querySelector('[data-player]'), {
    src, captionsUrl, transcript: lesson.transcript, title: lesson.title, startAt: lastPos,
    label: lesson.is_demo ? 'Sample' : '',
    onProgress: (pos) => { lastPos = pos; saveProgress({ position_sec: Math.round(pos * 100) / 100 }); },
    onEnded: () => {
      if (!completed && !preview) { completed = true; saveProgress({ position_sec: 0, completed_at: new Date().toISOString() }); renderComplete(); }
    },
  });
  // Opening a lesson counts as "last lesson", even before the video starts.
  if (!preview && !progressRow) saveProgress({ position_sec: 0 });

  main.addEventListener('click', async (e) => {
    const say = e.target.closest('[data-say]');
    if (say && !(await speakFrench(say.dataset.say))) toast('This browser cannot play speech. Try Chrome or Safari.');
    const sv = e.target.closest('[data-save]');
    if (sv && sv.getAttribute('aria-pressed') !== 'true') {
      const v = vocab.find((x) => x.id === sv.dataset.save);
      const { error } = await sb.from('carnet_entries').upsert(
        { student_id: profile.id, french: v.french, english: v.english, example_fr: v.example_fr, example_en: v.example_en, lesson_id: id },
        { onConflict: 'student_id,french', ignoreDuplicates: true });
      if (error) return toast(error.message, { error: true });
      sv.setAttribute('aria-pressed', 'true');
      sv.setAttribute('aria-label', `${v.french} is in your carnet`);
      sv.innerHTML = icon.check;
      toast(`« ${v.french} » saved to Le Carnet.`);
    }
  });

  main.querySelector('[data-upload]')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = e.target.file.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast('Please upload a file under 10 MB.', { error: true });
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${profile.id}/${id}-${Date.now()}.${ext}`;
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      must(await sb.storage.from('submissions').upload(path, file, { contentType: file.type }));
      must(await sb.from('submissions').insert({ lesson_id: id, student_id: profile.id, kind: 'worksheet', file_path: path, body: file.name.slice(0, 200) }));
      toast('Worksheet handed in. Lochana will review it.');
      e.target.reset();
    } catch (err) { toast(err.message, { error: true }); } finally { btn.disabled = false; }
  });

  await Promise.all([
    mountDictation(main.querySelector('[data-dictation]'), sb, id, { preview }),
    mountQuiz(main.querySelector('[data-quiz]'), sb, id, { preview }),
  ]);
}

// ---------------------------------------------------------------------------
// Le Carnet Françella
// ---------------------------------------------------------------------------
async function viewCarnet({ sb, profile, main, query }) {
  const entries = must(await sb.from('carnet_entries').select('id, french, english, example_fr, example_en, box, due_on, created_at, lessons(title)').order('created_at', { ascending: false }));
  const due = entries.filter((e) => e.due_on <= today());
  const reviewing = query.get('review') === '1';

  if (reviewing && due.length) {
    main.innerHTML = wrap(html`<p class="crumbs"><a href="#/carnet">Le Carnet</a> / Review</p><h1>Révision</h1>
      <p class="muted">Say the word out loud, turn the card, then be honest.</p><div data-cards style="max-width:560px"></div>`);
    mountFlashcards(main.querySelector('[data-cards]'), due, {
      onGrade: async (card, knewIt) => { must(await sb.from('carnet_entries').update(nextReview(card.box, knewIt)).eq('id', card.id)); },
    });
    return;
  }

  main.innerHTML = wrap(html`
    <div class="page-head">
      <div><p class="eyebrow">Mon vocabulaire</p><h1>Le Carnet Françella</h1>
        <p class="muted">${entries.length} ${entries.length === 1 ? 'word' : 'words'} saved · ${due.length} ready to review</p></div>
      ${raw(due.length ? '<a class="btn btn-accent" href="#/carnet?review=1">Review flashcards</a>' : '')}
    </div>
    <details class="card card-tight" style="margin-bottom:var(--s-5)">
      <summary style="cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center">Add a word yourself</summary>
      <form data-add class="grid grid-2" style="margin-top:var(--s-3)">
        <div class="field"><label for="fr">French</label><input id="fr" name="french" lang="fr" required maxlength="120" autocapitalize="off"></div>
        <div class="field"><label for="en">English meaning</label><input id="en" name="english" maxlength="200"></div>
        <div class="field"><label for="exfr">Example in French <span class="muted">(optional)</span></label><input id="exfr" name="example_fr" lang="fr" maxlength="300"></div>
        <div class="field"><label for="exen">Example in English <span class="muted">(optional)</span></label><input id="exen" name="example_en" maxlength="300"></div>
        <div><button class="btn btn-accent" type="submit">Save word</button></div>
      </form>
    </details>
    ${raw(entries.length ? html`<div class="field" style="max-width:360px"><label for="q">Search your carnet</label><input id="q" type="search" autocomplete="off"></div>
      <div class="carnet-list" data-list></div>` : '<div class="empty"><p class="fr" style="font-size:var(--fs-xl)">Votre carnet est vide.</p><p>Open a lesson and tap + next to a word to save it here.</p></div>')}`);

  const list = main.querySelector('[data-list]');
  const renderList = (q = '') => {
    if (!list) return;
    const term = q.trim().toLowerCase();
    const shown = entries.filter((e) => !term || e.french.toLowerCase().includes(term) || e.english.toLowerCase().includes(term));
    list.innerHTML = shown.map((e) => html`<article class="carnet-item">
      <div><p class="fr" lang="fr">${e.french}</p><p>${e.english}</p>
        ${raw(e.example_fr ? html`<p class="ex"><span lang="fr" class="fr">${e.example_fr}</span>${raw(e.example_en ? html` · ${e.example_en}` : '')}</p>` : '')}
        <p class="small muted" style="margin-top:.35rem"><span class="box-dots" aria-label="Memory level ${e.box} of 5">${raw([1, 2, 3, 4, 5].map((n) => `<i class="${n <= e.box ? 'on' : ''}"></i>`).join(''))}</span>
        ${raw(e.lessons?.title ? html` · from ${e.lessons.title}` : '')}</p></div>
      <div class="cluster" style="flex-direction:column;align-items:flex-end;gap:.35rem">
        <button class="btn btn-ghost btn-sm" type="button" data-say="${e.french}" aria-label="Hear ${e.french}">${raw(icon.speaker)}</button>
        <button class="btn btn-quiet btn-sm" type="button" data-del="${e.id}" aria-label="Remove ${e.french}">Remove</button>
      </div></article>`).join('') || '<p class="muted">No matching words.</p>';
  };
  renderList();
  main.querySelector('#q')?.addEventListener('input', (e) => renderList(e.target.value));
  main.addEventListener('click', async (e) => {
    const say = e.target.closest('[data-say]');
    if (say && !(await speakFrench(say.dataset.say))) toast('This browser cannot play speech. Try Chrome or Safari.');
    const del = e.target.closest('[data-del]');
    if (del) {
      must(await sb.from('carnet_entries').delete().eq('id', del.dataset.del));
      const i = entries.findIndex((x) => x.id === del.dataset.del);
      entries.splice(i, 1);
      renderList(main.querySelector('#q')?.value || '');
      toast('Removed from your carnet.');
    }
  });
  main.querySelector('[data-add]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    for (const k of Object.keys(f)) f[k] = String(f[k]).trim();
    if (!f.french) return;
    const { error } = await sb.from('carnet_entries').insert({ ...f, student_id: profile.id });
    if (error) return toast(error.code === '23505' ? 'That word is already in your carnet.' : error.message, { error: true });
    toast(`« ${f.french} » saved.`);
    go('#/carnet');
  });
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------
async function viewAccount({ sb, profile, main, refreshProfile }) {
  main.innerHTML = wrap(html`<div class="auth-wrap" style="max-width:560px">
    <h1>Account</h1>
    <form class="card" data-name style="margin-bottom:var(--s-4)">
      <div class="field"><label for="name">Name shown to Lochana</label><input id="name" name="name" maxlength="80" value="${profile.full_name}"></div>
      <p class="small muted">Email: ${profile.email}</p>
      <button class="btn" type="submit">Save name</button>
    </form>
    <form class="card" data-pass>
      <div class="field"><label for="pw">New password</label><input id="pw" name="pw" type="password" minlength="8" autocomplete="new-password" required></div>
      <button class="btn" type="submit">Change password</button>
    </form>
    ${raw(profile.role === 'teacher' ? html`<p style="margin-top:var(--s-4)"><a class="btn btn-accent" href="${ROOT}admin/">Open the teacher dashboard</a></p>` : '')}
  </div>`);
  main.querySelector('[data-name]').addEventListener('submit', async (e) => {
    e.preventDefault();
    must(await sb.from('profiles').update({ full_name: String(new FormData(e.target).get('name')).trim().slice(0, 80) }).eq('id', profile.id));
    await refreshProfile();
    toast('Saved.');
  });
  main.querySelector('[data-pass]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = String(new FormData(e.target).get('pw'));
    if (pw.length < 8) return toast('Use at least 8 characters.', { error: true });
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return toast(error.message, { error: true });
    e.target.reset();
    toast('Password changed.');
  });
}

startApp({
  area: 'Student',
  header: document.getElementById('app-header'),
  main: document.getElementById('main'),
  nav: NAV,
  defaultRoute: 'home',
  publicRoutes: ['login', 'signup', 'forgot'],
  tones: { login: 'split', signup: 'split', forgot: 'split', carnet: 'red' },
  routes: {
    login: viewLogin, signup: viewSignup, forgot: viewForgot,
    home: viewHome, enrol: viewEnrol, course: viewCourse, lesson: viewLesson, carnet: viewCarnet, account: viewAccount,
  },
});
