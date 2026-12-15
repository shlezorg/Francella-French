// OPT-IN demo dataset. Never run against production.
//
//   npm run demo:seed      creates demo accounts, a sample module with a
//                          playable clip in every track, the full A1 sample
//                          module, classes, an announcement and carnet words
//   npm run demo:remove    deletes everything marked as demo
//
// Guards: refuses when APP_ENV=production, and refuses any non-local
// SUPABASE_URL unless ALLOW_DEMO_SEED=true (for a separate staging project).
// Every demo row is flagged is_demo so it can be removed cleanly.
import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from './env.mjs';

const env = loadEnv();
const url = env.SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
const remove = process.argv.includes('--remove');

if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env (see .env.example).');
  process.exit(1);
}
const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
if (env.APP_ENV === 'production') {
  console.error('Refusing: APP_ENV=production. Demo data must never reach the live site.');
  process.exit(1);
}
if (!isLocal && env.ALLOW_DEMO_SEED !== 'true' && !remove) {
  console.error(`Refusing to seed ${url}: not a local project. Set ALLOW_DEMO_SEED=true only for a staging project.`);
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const content = JSON.parse(readFileSync('demo/content.json', 'utf8'));
const PASSWORD = env.DEMO_PASSWORD || 'francella-demo';

export const DEMO_USERS = [
  { email: 'teacher.demo@francella.test', name: 'Lochana (demo teacher)', role: 'teacher' },
  { email: 'amaya.demo@francella.test', name: 'Amaya Perera (demo)', role: 'student' },
  { email: 'ravi.demo@francella.test', name: 'Ravi Silva (demo)', role: 'student' },
];

async function removeDemo() {
  const lessons = must(await sb.from('lessons').select('id').eq('is_demo', true));
  for (const l of lessons) {
    const files = must(await sb.storage.from('course-media').list(`lessons/${l.id}`));
    if (files.length) must(await sb.storage.from('course-media').remove(files.map((f) => `lessons/${l.id}/${f.name}`)));
  }
  must(await sb.from('modules').delete().eq('is_demo', true));
  must(await sb.from('class_sessions').delete().eq('is_demo', true));
  must(await sb.from('announcements').delete().eq('is_demo', true));
  const demoProfiles = must(await sb.from('profiles').select('id').eq('is_demo', true));
  for (const p of demoProfiles) {
    const files = must(await sb.storage.from('submissions').list(p.id));
    if (files.length) await sb.storage.from('submissions').remove(files.map((f) => `${p.id}/${f.name}`));
    must(await sb.auth.admin.deleteUser(p.id));
  }
  console.log(`Removed demo data: ${lessons.length} lessons, ${demoProfiles.length} accounts.`);
}

async function upload(lessonId, file, name, type) {
  if (!existsSync(file)) return null;
  const path = `lessons/${lessonId}/${name}`;
  must(await sb.storage.from('course-media').upload(path, readFileSync(file), { contentType: type, upsert: true }));
  return path;
}

async function seed() {
  await removeDemo();
  const users = {};
  for (const u of DEMO_USERS) {
    const { user } = must(await sb.auth.admin.createUser({
      email: u.email, password: PASSWORD, email_confirm: true,
      user_metadata: { full_name: u.name }, app_metadata: { is_demo: true },
    }));
    if (u.role === 'teacher') must(await sb.from('profiles').update({ role: 'teacher' }).eq('id', user.id));
    users[u.role === 'teacher' ? 'teacher' : u.email.split('.')[0]] = user.id;
  }

  const courses = must(await sb.from('courses').select('id, slug'));
  const lessonIds = {};
  for (const [slug, track] of Object.entries(content.tracks)) {
    const course = courses.find((c) => c.slug === slug);
    if (!course) continue;
    // Demo modules go first so the sample is easy to find; Lochana's own modules follow.
    const mod = must(await sb.from('modules').insert({
      course_id: course.id, title: track.module.title, summary: track.module.summary, position: -1, is_published: true, is_demo: true,
    }).select('id').single());
    for (const [i, l] of track.lessons.entries()) {
      const media = `demo/media/${l.key}`;
      const durations = existsSync('demo/media/durations.json') ? JSON.parse(readFileSync('demo/media/durations.json', 'utf8')) : {};
      const row = must(await sb.from('lessons').insert({
        module_id: mod.id, course_id: course.id, title: l.title, summary: l.summary, position: i,
        transcript: l.lines.map((x) => x.fr).join('\n'), duration_sec: durations[l.key] || null,
        is_preview: Boolean(l.preview), is_published: true, is_demo: true,
        media_credit: 'Sample media: original slides and synthesised French voice (espeak-ng + MBROLA), made for Françella. Replace with your own recording.',
      }).select('id').single());
      lessonIds[l.key] = row.id;
      const patch = {
        video_path: await upload(row.id, `${media}/lesson.mp4`, 'video-sample.mp4', 'video/mp4'),
        captions_path: await upload(row.id, `${media}/captions.fr.vtt`, 'captions-sample.vtt', 'text/vtt'),
      };
      if (l.worksheet) {
        patch.worksheet_path = await upload(row.id, `${media}/worksheet.pdf`, 'worksheet-sample.pdf', 'application/pdf');
        patch.worksheet_name = 'Je me présente (sample worksheet).pdf';
      }
      must(await sb.from('lessons').update(patch).eq('id', row.id));
      if (l.vocab?.length) must(await sb.from('lesson_vocab').insert(l.vocab.map((v, p) => ({ lesson_id: row.id, position: p, ...v }))));
      if (l.quiz?.length) {
        const quiz = must(await sb.from('quizzes').insert({ lesson_id: row.id, title: 'Quick check', pass_mark: 60 }).select('id').single());
        for (const [p, q] of l.quiz.entries()) {
          const qq = must(await sb.from('quiz_questions').insert({ quiz_id: quiz.id, position: p, prompt: q.prompt, kind: q.kind || 'choice', options: q.options || [] }).select('id').single());
          must(await sb.from('quiz_keys').insert({ question_id: qq.id, correct: q.correct, explanation: q.explanation }));
        }
      }
      if (l.dictation) {
        const audio = await upload(row.id, `${media}/dictation.mp3`, 'dictation-sample.mp3', 'audio/mpeg');
        const d = must(await sb.from('dictations').insert({ lesson_id: row.id, audio_path: audio, instructions: 'Listen to the whole text, then the slow version, then check. Write exactly what you hear, with accents.' }).select('id').single());
        must(await sb.from('dictation_keys').insert({ dictation_id: d.id, text: l.dictation.text }));
      }
    }
  }

  const a1 = courses.find((c) => c.slug === 'a1').id;
  const ol = courses.find((c) => c.slug === 'ol').id;
  must(await sb.from('enrolments').insert([
    { course_id: a1, student_id: users.amaya, status: 'active', decided_at: new Date().toISOString(), note: 'Demo enrolment' },
    { course_id: ol, student_id: users.amaya, status: 'pending', note: 'Demo: Grade 10, would like weekend classes.' },
  ]));
  must(await sb.from('lesson_progress').insert([
    { student_id: users.amaya, lesson_id: lessonIds['a1-greetings'], position_sec: 0, completed_at: new Date(Date.now() - 864e5).toISOString(), updated_at: new Date(Date.now() - 864e5).toISOString() },
    { student_id: users.amaya, lesson_id: lessonIds['a1-introductions'], position_sec: 9.5, updated_at: new Date().toISOString() },
  ]));
  must(await sb.from('carnet_entries').insert([
    { student_id: users.amaya, french: 'bonjour', english: 'hello, good morning', example_fr: 'Bonjour, madame ! Vous allez bien ?', example_en: 'Good morning, madam! Are you well?', lesson_id: lessonIds['a1-greetings'] },
    { student_id: users.amaya, french: 'à bientôt', english: 'see you soon', example_fr: 'Merci pour le cours, à bientôt !', example_en: 'Thanks for the lesson, see you soon!', lesson_id: lessonIds['a1-greetings'] },
    { student_id: users.amaya, french: 'enchantée', english: 'nice to meet you (said by a woman)', example_fr: 'Enchantée, je m’appelle Amaya.', example_en: 'Nice to meet you, my name is Amaya.' },
    { student_id: users.amaya, french: 'la rentrée', english: 'back-to-school day', example_fr: 'La rentrée est lundi prochain.', example_en: 'School starts again next Monday.' },
    { student_id: users.amaya, french: 'avoir faim', english: 'to be hungry', example_fr: 'Après l’école, j’ai toujours faim.', example_en: 'After school, I am always hungry.' },
  ]));
  const at = (days, hh, mm) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + days); d.setUTCHours(hh - 5, mm - 30, 0, 0); return d.toISOString(); };
  must(await sb.from('class_sessions').insert([
    { course_id: a1, title: 'Live class: greetings role-play (demo)', starts_at: at(2, 16, 30), duration_min: 60, join_url: 'https://example.com/francella-demo-class', notes: 'Demo class. Bring your worksheet.', is_demo: true },
    { course_id: a1, title: 'Live class: introductions (demo)', starts_at: at(9, 16, 30), duration_min: 60, join_url: 'https://example.com/francella-demo-class', notes: 'Demo class.', is_demo: true },
  ]));
  must(await sb.from('announcements').insert({ course_id: a1, title: 'Bienvenue ! (demo)', body: 'This is a sample announcement. Watch lesson 2 before Thursday’s class and try the dictation.', is_demo: true }));

  console.log('Demo data ready.');
  console.log(`  Teacher: ${DEMO_USERS[0].email}  Students: ${DEMO_USERS[1].email}, ${DEMO_USERS[2].email}`);
  console.log(`  Password for all demo accounts: ${env.DEMO_PASSWORD ? '(DEMO_PASSWORD from .env)' : PASSWORD}`);
}

try {
  if (remove) await removeDemo(); else await seed();
} catch (err) {
  console.error('Demo seed failed:', err.message);
  process.exit(1);
}
