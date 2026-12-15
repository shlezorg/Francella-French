// Backend access-control tests. These talk to a real Supabase (local by
// default) with the same public anon key the browser uses, signed in as
// different people, and check that row level security and storage policies
// hold. Needs: `npx supabase start`, `npm run demo:seed`.
//   npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from '../scripts/env.mjs';

const env = loadEnv();
const PASSWORD = env.DEMO_PASSWORD || 'francella-demo';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, opts);
const anon = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, opts);

async function as(email) {
  const c = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`${email}: ${error.message}`);
  return c;
}

let teacher, amaya, ravi, ids;
before(async () => {
  [teacher, amaya, ravi] = await Promise.all(['teacher.demo@francella.test', 'amaya.demo@francella.test', 'ravi.demo@francella.test'].map(as));
  const lessons = (await admin.from('lessons').select('id, title, video_path, is_preview, courses(slug)').eq('is_demo', true)).data;
  const a1 = lessons.filter((l) => l.courses.slug === 'a1');
  ids = {
    preview: a1.find((l) => l.is_preview),
    locked: a1.find((l) => !l.is_preview),
    amaya: (await admin.from('profiles').select('id').eq('full_name', 'Amaya Perera (demo)').single()).data.id,
    ravi: (await admin.from('profiles').select('id').eq('full_name', 'Ravi Silva (demo)').single()).data.id,
    a1: (await admin.from('courses').select('id').eq('slug', 'a1').single()).data.id,
  };
  ids.quiz = (await admin.from('quizzes').select('id').eq('lesson_id', ids.locked.id).single()).data.id;
});
after(async () => {
  await admin.from('enrolments').delete().eq('student_id', ids.ravi);
});

test('visitors see the catalogue and the free preview only', async () => {
  const { data: courses } = await anon.from('courses').select('slug');
  assert.equal(courses.length, 6);
  const { data: lessons } = await anon.from('lessons').select('id, is_preview');
  assert.ok(lessons.length >= 6, 'one preview per track');
  assert.ok(lessons.every((l) => l.is_preview), 'anon sees preview lessons only');
  const ok = await anon.storage.from('course-media').createSignedUrl(ids.preview.video_path, 60);
  assert.ok(ok.data?.signedUrl, 'preview video playable without sign-in');
  const res = await fetch(ok.data.signedUrl, { headers: { Range: 'bytes=0-99' } });
  assert.ok([200, 206].includes(res.status), 'preview video streams with range requests');
  const blocked = await anon.storage.from('course-media').createSignedUrl(ids.locked.video_path, 60);
  assert.ok(!blocked.data?.signedUrl, 'locked video is not signable by a visitor');
  const keys = await anon.from('quiz_keys').select('*');
  assert.equal(keys.data?.length ?? 0, 0);
});

test('a student without an approved place cannot reach course content', async () => {
  const { data } = await ravi.from('lessons').select('id').eq('id', ids.locked.id);
  assert.equal(data.length, 0);
  const url = await ravi.storage.from('course-media').createSignedUrl(ids.locked.video_path, 60);
  assert.ok(!url.data?.signedUrl);
  const quiz = await ravi.rpc('submit_quiz', { p_quiz_id: ids.quiz, p_answers: {} });
  assert.ok(quiz.error, 'cannot submit a quiz for a locked lesson');
  const progress = await ravi.from('lesson_progress').insert({ student_id: ids.ravi, lesson_id: ids.locked.id });
  assert.ok(progress.error, 'cannot write progress for a locked lesson');
});

test('a student cannot approve their own enrolment or become the teacher', async () => {
  const active = await ravi.from('enrolments').insert({ course_id: ids.a1, student_id: ids.ravi, status: 'active' });
  assert.ok(active.error, 'cannot self-enrol as active');
  const pending = await ravi.from('enrolments').insert({ course_id: ids.a1, student_id: ids.ravi }).select('id').single();
  assert.ifError(pending.error);
  const upd = await ravi.from('enrolments').update({ status: 'active' }).eq('id', pending.data.id).select();
  assert.equal(upd.data?.length ?? 0, 0, 'update silently matches nothing');
  const role = await ravi.from('profiles').update({ role: 'teacher' }).eq('id', ids.ravi);
  assert.ok(role.error, 'role column is not writable');
  const roster = await ravi.rpc('teacher_roster');
  assert.ok(roster.error);
  const forOther = await ravi.from('enrolments').insert({ course_id: ids.a1, student_id: ids.amaya });
  assert.ok(forOther.error, 'cannot request on behalf of someone else');
});

test('students cannot see each other’s progress, notebook or work', async () => {
  for (const table of ['lesson_progress', 'carnet_entries', 'quiz_attempts', 'submissions', 'enrolments']) {
    const { data } = await ravi.from(table).select('*').eq('student_id', ids.amaya);
    assert.equal(data.length, 0, `${table} leaked`);
  }
  const profiles = await ravi.from('profiles').select('id');
  assert.deepEqual(profiles.data.map((p) => p.id), [ids.ravi]);
});

test('an enrolled student can learn: lesson, media, quiz scored server-side', async () => {
  const { data } = await amaya.from('lessons').select('id').eq('id', ids.locked.id);
  assert.equal(data.length, 1);
  const url = await amaya.storage.from('course-media').createSignedUrl(ids.locked.video_path, 60);
  assert.ok(url.data?.signedUrl);
  const keys = await amaya.from('quiz_keys').select('*');
  assert.equal(keys.data.length, 0, 'answer keys stay hidden');
  const qs = (await amaya.from('quiz_questions').select('id, options, kind').eq('quiz_id', ids.quiz).order('position')).data;
  const answers = Object.fromEntries(qs.map((q) => [q.id, q.options[0] || 'x']));
  const res = await amaya.rpc('submit_quiz', { p_quiz_id: ids.quiz, p_answers: answers });
  assert.ifError(res.error);
  assert.equal(res.data.total, qs.length);
  assert.ok(res.data.results.every((r) => typeof r.explanation === 'string'));
  const direct = await amaya.from('quiz_attempts').insert({ quiz_id: ids.quiz, student_id: ids.amaya, score: 99, total: 1 });
  assert.ok(direct.error, 'attempts can only be written by the scoring function');
});

test('unpublished lessons stay hidden from students until the teacher publishes', async () => {
  const mod = (await teacher.from('lessons').select('module_id').eq('id', ids.locked.id).single()).data.module_id;
  const draft = await teacher.from('lessons').insert({ module_id: mod, course_id: ids.a1, title: 'Draft (test)', position: 99 }).select('id').single();
  assert.ifError(draft.error);
  try {
    assert.equal((await amaya.from('lessons').select('id').eq('id', draft.data.id)).data.length, 0);
    await teacher.from('lessons').update({ is_published: true }).eq('id', draft.data.id);
    assert.equal((await amaya.from('lessons').select('id').eq('id', draft.data.id)).data.length, 1);
  } finally {
    await teacher.from('lessons').delete().eq('id', draft.data.id);
  }
});

test('teacher can see the roster and everyone’s progress', async () => {
  const roster = await teacher.rpc('teacher_roster');
  assert.ifError(roster.error);
  assert.ok(roster.data.some((r) => r.email === 'amaya.demo@francella.test'));
  const { data } = await teacher.from('lesson_progress').select('student_id').eq('student_id', ids.amaya);
  assert.ok(data.length >= 1);
});

test('students cannot upload course media', async () => {
  const up = await amaya.storage.from('course-media').upload(`lessons/${ids.locked.id}/evil.mp4`, new Blob(['x'], { type: 'video/mp4' }));
  assert.ok(up.error);
});
