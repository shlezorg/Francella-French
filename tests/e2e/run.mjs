// End-to-end walkthrough in real Chrome, on a phone and a desktop viewport.
// Prereqs: `npx supabase start`, `npm run demo:seed`, `npm run dev` (port 5173).
//   npm run test:e2e            (CHROME_PATH=/path/to/chrome if not /usr/bin/google-chrome)
// Screenshots land in tests/e2e/screenshots/ (git-ignored).
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';
import { loadEnv } from '../../scripts/env.mjs';

const env = loadEnv();
const BASE = env.E2E_BASE || 'http://127.0.0.1:5173/Francella-French/';
const MAILPIT = env.MAILPIT_URL || 'http://127.0.0.1:54324';
const PASSWORD = env.DEMO_PASSWORD || 'francella-demo';
const SHOTS = 'tests/e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const results = [];
const step = async (name, fn) => {
  const t = Date.now();
  try { await fn(); results.push(`ok   ${name} (${Date.now() - t} ms)`); }
  catch (err) {
    results.push(`FAIL ${name}: ${err.message.split('\n')[0]}`);
    let n = 0;
    for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${SHOTS}/failure-${n++}.png`, fullPage: true }).catch(() => {});
    throw err;
  }
};

async function ctx(kind) {
  const c = await browser.newContext(kind === 'phone' ? { ...devices['Pixel 7'] } : { viewport: { width: 1366, height: 900 } });
  const page = await c.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|status of 4\d\d/.test(m.text())) page.errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  return page;
}

async function playFor(page, seconds) {
  await page.waitForSelector('video');
  await page.evaluate(async (s) => {
    const v = document.querySelector('video');
    v.muted = true;
    await v.play();
    await new Promise((r) => setTimeout(r, s * 1000));
    v.pause();
  }, seconds);
  return page.evaluate(() => document.querySelector('video').currentTime);
}

async function signIn(page, email, password = PASSWORD) {
  await page.goto(`${BASE}app/#/login`);
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('button[type=submit]');
}

const email = `student.${Date.now()}@francella.test`;
let lessonTwoUrl;

try {
  for (const kind of ['phone', 'desktop']) {
    const page = await ctx(kind);
    await step(`[${kind}] free lesson plays without sign-in, with captions and transcript`, async () => {
      await page.goto(BASE);
      await page.locator('#free-lesson-player').scrollIntoViewIfNeeded(); // player loads lazily near the viewport
      await page.waitForSelector('#free-lesson-player video');
      const t = await playFor(page, 2.5);
      assert.ok(t > 1.5, `video advanced only to ${t}`);
      const tracks = await page.evaluate(() => document.querySelector('#free-lesson-player video').textTracks.length);
      assert.equal(tracks, 1, 'French captions track attached');
      assert.ok(await page.locator('.transcript li').count() >= 5, 'transcript lines');
      await page.screenshot({ path: `${SHOTS}/${kind}-home.png`, fullPage: false });
    });
    await step(`[${kind}] catalogue filters`, async () => {
      await page.goto(`${BASE}courses/`);
      await page.click('[data-group="exam"]');
      assert.equal(await page.locator('.course-card').count(), 3);
      await page.click('[data-group="general"]');
      assert.equal(await page.locator('.course-card').count(), 2);
      await page.click('[data-group="all"]');
      assert.equal(await page.locator('.course-card').count(), 6);
      await page.screenshot({ path: `${SHOTS}/${kind}-catalogue.png`, fullPage: true });
    });
    await step(`[${kind}] every course page has audience, topics, next action and a playable sample`, async () => {
      for (const slug of ['grade-1-9', 'ol', 'al', 'a1', 'a2', 'igcse']) {
        await page.goto(`${BASE}courses/${slug}/`);
        await page.locator('#free-lesson-player').scrollIntoViewIfNeeded();
        await page.waitForSelector('#free-lesson-player video');
        assert.ok(await page.locator('.topic-list li').count() >= 5);
        assert.ok(await page.locator(`a[href$="app/#/enrol/${slug}"]`).count() >= 1);
        const t = await playFor(page, 1.2);
        assert.ok(t > 0.5, `${slug} sample did not play`);
      }
      await page.screenshot({ path: `${SHOTS}/${kind}-course-igcse.png`, fullPage: true });
    });
    assert.deepEqual(page.errors, [], `console errors: ${page.errors.join(' | ')}`);
    await page.context().close();
  }

  // ---- The core flow: request -> approve -> learn -> quiz -> resume ----
  const student = await ctx('phone');
  await step('[phone] new student signs up from a course page and requests a place', async () => {
    await student.goto(`${BASE}courses/a1/`);
    await student.click('aside a[href$="app/#/enrol/a1"]');
    await student.waitForSelector('#email');
    await student.click('a[href="#/signup"]');
    await student.fill('#name', 'Nimali Test');
    await student.fill('#email', email);
    await student.fill('#password', 'bonjour-2026');
    await student.click('button[type=submit]');
    await student.waitForSelector('textarea#note');
    await student.fill('#note', 'Grade 9, weekday evenings please.');
    await student.click('button[type=submit]');
    await student.waitForSelector('text=Waiting for Lochana');
    await student.screenshot({ path: `${SHOTS}/phone-pending.png`, fullPage: true });
  });

  const teacher = await ctx('desktop');
  await step('[desktop] Lochana approves the request', async () => {
    await signIn(teacher, 'teacher.demo@francella.test');
    await teacher.waitForURL(/teacher\//);
    const row = teacher.locator('li', { hasText: 'Nimali Test' });
    await row.waitFor();
    await teacher.screenshot({ path: `${SHOTS}/desktop-teacher-today.png`, fullPage: true });
    await row.locator('[data-approve]').click();
    await teacher.waitForSelector('text=Approved');
  });

  await step('[phone] student watches a lesson, saves a word, takes the quiz and the dictation', async () => {
    await student.goto(`${BASE}app/#/`);
    await student.reload();
    await student.waitForSelector('text=Start here');
    await student.click('.continue a');
    await student.waitForSelector('[data-player] video');
    await playFor(student, 2);
    await student.click('text=Mark lesson complete');
    await student.waitForSelector('text=Lesson complete');
    await student.click('.lesson-nav a.btn:not(.btn-ghost)');
    await student.waitForSelector('h1:has-text("Introducing yourself")');
    await student.waitForSelector('[data-quiz] form');
    lessonTwoUrl = student.url();
    const t = await playFor(student, 4);
    assert.ok(t > 3);
    await student.waitForTimeout(500);
    await student.locator('[data-save]').first().click();
    await student.waitForSelector('text=saved to Le Carnet');
    // Quiz: correct answers for the A1 introductions sample
    const answers = ["J'ai quatorze ans", 'à', 'Enchantée'];
    const qs = student.locator('.quiz-q');
    for (let i = 0; i < 3; i += 1) await qs.nth(i).locator(`input[value="${answers[i]}"]`).check();
    await qs.nth(3).locator('input').fill('Comment tu t’appelles ?');
    await qs.nth(4).locator('input[value="I speak a little French"]').check();
    await student.click('text=Check my answers');
    await student.waitForSelector('.score');
    assert.equal(await student.locator('[data-summary] .score').innerText(), '5/5');
    assert.ok(await student.locator('.result.ok').count() === 5, 'explanations shown');
    await student.fill('[data-dictation] textarea', 'Bonjour, je m’appelle Paul. J’ai douze ans et j’habite à Kandy. Et toi ?');
    await student.click('text=Check my dictation');
    await student.waitForSelector('[data-out] .score');
    assert.match(await student.locator('[data-out] .score').innerText(), /^(1[0-9])\/1[0-9]$/);
    await student.screenshot({ path: `${SHOTS}/phone-lesson-quiz.png`, fullPage: true });
  });

  await step('[phone] student returns later and resumes where they stopped', async () => {
    await student.goto(`${BASE}index.html`);
    await student.goto(`${BASE}app/`);
    await student.waitForSelector('text=Continue learning');
    assert.match(await student.locator('.continue').innerText(), /stopped at 0:0[3-5]/);
    await student.screenshot({ path: `${SHOTS}/phone-dashboard.png`, fullPage: true });
    await student.click('.continue a');
    await student.waitForSelector('.resume-note:not([hidden])');
    const pos = await student.evaluate(() => document.querySelector('video').currentTime);
    assert.ok(pos > 3, `resumed at ${pos}`);
  });

  await step('[phone] Le Carnet shows the saved word and flashcards work', async () => {
    await student.goto(`${BASE}app/#/carnet`);
    await student.waitForSelector('.carnet-item');
    await student.click('text=Review flashcards');
    await student.click('.flash-face');
    await student.click('[data-grade="1"]');
    await student.waitForSelector('text=Bravo');
    await student.screenshot({ path: `${SHOTS}/phone-carnet.png`, fullPage: true });
  });

  await step('[desktop] teacher creates a lesson, replaces its video, checks the student view, publishes', async () => {
    await teacher.goto(`${BASE}teacher/#/course/a1`);
    await teacher.locator('[data-addlesson]').first().click();
    await teacher.waitForSelector('[data-details]');
    await teacher.fill('#t', 'Les nombres de 0 à 10');
    await teacher.click('[data-details] button[type=submit]');
    await teacher.waitForSelector('text=Saved');
    await teacher.setInputFiles('#vid', 'demo/media/a1-greetings/lesson.mp4');
    await teacher.click('[data-upload="video"] button');
    await teacher.waitForSelector('text=Video replaced');
    await teacher.waitForSelector('#media-h ~ video');
    const first = await teacher.locator('#media-h ~ p.small').innerText();
    await teacher.setInputFiles('#vid', 'tests/fixtures/replacement.mp4');
    await teacher.click('[data-upload="video"] button');
    await teacher.waitForFunction((f) => document.querySelector('#media-h ~ p.small')?.innerText !== f, first);
    const lessonUrl = teacher.url();
    const lessonId = lessonUrl.split('/').pop();
    const preview = await teacher.context().newPage();
    await preview.goto(`${BASE}app/#/lesson/${lessonId}`);
    await preview.waitForSelector('text=Teacher preview');
    assert.ok(await preview.locator('text=Unpublished').count() >= 1);
    const t = await playFor(preview, 1.5);
    assert.ok(t > 0.5, 'replacement video plays in student view');
    await preview.close();
    await teacher.click('[data-publish]');
    await teacher.waitForSelector('text=Live: enrolled students can open this lesson.');
    await teacher.screenshot({ path: `${SHOTS}/desktop-teacher-lesson.png`, fullPage: true });
    await student.goto(`${BASE}app/#/course/a1`);
    await student.waitForSelector('text=Les nombres de 0 à 10');
  });

  await step('[desktop] teacher posts a class in Sri Lanka time and gives feedback', async () => {
    await teacher.goto(`${BASE}teacher/#/schedule`);
    await teacher.selectOption('#c', { label: 'A1 Beginner French' });
    await teacher.fill('#ti', 'Live class: numbers');
    const d = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    await teacher.fill('#d', d);
    await teacher.fill('#tm', '17:00');
    await teacher.fill('#j', 'https://example.com/class');
    await teacher.click('[data-session] button[type=submit]');
    await teacher.waitForSelector('text=Saved for');
    await teacher.waitForSelector('text=5:00 pm');
    await teacher.goto(`${BASE}teacher/#/work`);
    const card = teacher.locator('article', { hasText: 'Nimali Test' }).first();
    await card.locator('textarea').fill('Très bien ! Watch the apostrophe in j’habite.');
    await card.locator('button').click();
    await teacher.waitForSelector('text=Feedback sent');
    await student.goto(`${BASE}app/#/`);
    await student.reload();
    await student.waitForSelector('text=Live class: numbers');
    assert.match(await student.locator('#classes-title ~ ul').innerText(), /5:00 pm/);
    await student.waitForSelector('text=Très bien');
  });

  await step('[desktop] another student cannot open the lesson or see the classes', async () => {
    const other = await ctx('desktop');
    await signIn(other, 'ravi.demo@francella.test');
    await other.waitForSelector('text=My courses');
    await other.goto(lessonTwoUrl.replace(/^.*#/, `${BASE}app/#`));
    await other.waitForSelector('text=isn’t available');
    await other.goto(`${BASE}app/#/course/a1`);
    await other.waitForSelector('text=opens once Lochana confirms');
    await other.goto(`${BASE}app/#/`);
    await other.waitForSelector('text=No classes scheduled');
    await other.goto(`${BASE}teacher/`);
    await other.waitForURL(/\/app\//);
    await other.context().close();
  });

  await step('[phone] password recovery by email', async () => {
    const p = await ctx('phone');
    await p.goto(`${BASE}app/#/forgot`);
    await p.fill('#email', email);
    await p.click('button[type=submit]');
    await p.waitForSelector('text=reset link is on its way');
    let link;
    for (let i = 0; i < 20 && !link; i += 1) {
      await p.waitForTimeout(500);
      const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json();
      if (list.messages?.length) {
        const msg = await (await fetch(`${MAILPIT}/api/v1/message/${list.messages[0].ID}`)).json();
        link = (msg.Text.match(/https?:\/\/\S+/) || [])[0];
      }
    }
    assert.ok(link, 'reset email received');
    await p.goto(link.replace(/&amp;/g, '&'));
    await p.waitForSelector('#pw');
    await p.fill('#pw', 'nouveau-mot-2026');
    await p.click('button[type=submit]');
    await p.waitForSelector('text=Password saved');
    const q = await ctx('phone');
    await signIn(q, email, 'nouveau-mot-2026');
    await q.waitForSelector('text=My courses');
  });

  await step('[desktop] keyboard: skip link and visible focus on the homepage', async () => {
    const p = await ctx('desktop');
    await p.goto(BASE);
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement.className), 'skip-link');
    await p.keyboard.press('Tab');
    const outline = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
    assert.notEqual(outline, 'none');
  });
  for (const pg of [student, teacher]) assert.deepEqual(pg.errors, [], `console errors: ${pg.errors.join(' | ')}`);
} finally {
  console.log(results.join('\n'));
  await browser.close();
}
