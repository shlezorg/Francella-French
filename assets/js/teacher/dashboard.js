// Teacher dashboard for Lochana. Hash routes:
//   #/                 requests to approve, what needs attention
//   #/courses          the six courses: publish and open
//   #/course/<slug>    modules and lessons: create, reorder, publish
//   #/lesson/<id>      lesson editor: media, worksheet, vocabulary, dictation, quiz, publish
//   #/students         roster, course access, progress
//   #/student/<id>     one student's progress and work
//   #/work             submissions to review and give feedback on
//   #/schedule         class times (Asia/Colombo) and join links
//   #/news             announcements
// Every write is also enforced by row level security: a non-teacher calling
// these endpoints gets nothing.
import { ROOT, html, raw, esc, toast, formatColombo, formatDate, colomboToISO, isoToColomboParts, icon } from '../core/ui.js';
import { must, mediaUrl } from '../core/supa.js';
import { startApp, go } from '../app/shell.js';

const NAV = [
  { id: 'home', label: 'Today', href: '#/' },
  { id: 'courses', label: 'Courses & lessons', href: '#/courses' },
  { id: 'students', label: 'Students', href: '#/students' },
  { id: 'work', label: 'Work to review', href: '#/work' },
  { id: 'schedule', label: 'Class schedule', href: '#/schedule' },
  { id: 'news', label: 'Announcements', href: '#/news' },
];
const wrap = (inner) => `<div class="container">${inner}</div>`;
const STATUS_TAG = { pending: 'tag-amber', active: 'tag-green', paused: '', declined: 'tag-red' };

async function courses(sb) {
  return must(await sb.from('courses').select('id, slug, title, level_label, is_published, sort_order').order('sort_order'));
}

function safeName(name) {
  const dot = name.lastIndexOf('.');
  const ext = dot > -1 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '') : 'bin';
  return { ext, base: name.slice(0, dot > -1 ? dot : undefined).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'file' };
}

async function uploadLessonFile(sb, lessonId, file, kind) {
  const { ext } = safeName(file.name);
  const path = `lessons/${lessonId}/${kind}-${Date.now()}.${ext}`;
  const type = file.type || (ext === 'vtt' ? 'text/vtt' : ext === 'mp3' ? 'audio/mpeg' : 'application/octet-stream');
  must(await sb.storage.from('course-media').upload(path, file, { contentType: type, upsert: false }));
  return path;
}

async function removeFile(sb, path) {
  if (path) await sb.storage.from('course-media').remove([path]);
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------
async function viewHome({ sb, profile, main }) {
  const [pending, activeCount, toReview, upcoming] = await Promise.all([
    sb.from('enrolments').select('id, note, requested_at, student_id, courses(title, slug), profiles(full_name)').eq('status', 'pending').order('requested_at').then(must),
    sb.from('enrolments').select('student_id', { count: 'exact', head: true }).eq('status', 'active').then((r) => r.count || 0),
    sb.from('submissions').select('id', { count: 'exact', head: true }).is('feedback', null).then((r) => r.count || 0),
    sb.from('class_sessions').select('id, title, starts_at, courses(title)').gte('starts_at', new Date().toISOString()).order('starts_at').limit(3).then(must),
  ]);
  const roster = must(await sb.rpc('teacher_roster'));
  const emails = new Map(roster.map((r) => [r.student_id, r.email]));

  main.innerHTML = wrap(html`
    <div class="page-head"><div><p class="eyebrow">Tableau de bord</p><h1>Bonjour${profile.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''} !</h1></div>
      <a class="btn btn-ghost btn-sm" href="${ROOT}index.html" target="_blank" rel="noopener">View public site</a></div>
    <div class="stat-row" style="margin-bottom:var(--s-5)">
      <div class="stat"><b>${pending.length}</b><span>enrolment ${pending.length === 1 ? 'request' : 'requests'}</span></div>
      <div class="stat"><b>${activeCount}</b><span>active enrolments</span></div>
      <a class="stat" href="#/work" style="text-decoration:none"><b>${toReview}</b><span>pieces of work to review</span></a>
      <a class="stat" href="#/schedule" style="text-decoration:none"><b>${upcoming.length ? formatColombo(upcoming[0].starts_at, { weekday: 'short', month: undefined, day: undefined }) : '—'}</b><span>next class (Sri Lanka time)</span></a>
    </div>
    <div class="dash">
      <section class="card" aria-labelledby="req">
        <h2 id="req" style="font-size:var(--fs-xl)">Enrolment requests</h2>
        ${raw(pending.length ? html`<ul class="list">${raw(pending.map((r) => html`<li data-id="${r.id}">
          <div class="row"><div class="row-main"><strong>${r.profiles?.full_name || 'Student'}</strong>
            <span class="small muted">${emails.get(r.student_id) || ''} · ${r.courses.title} · ${formatDate(r.requested_at)}</span>
            ${raw(r.note ? html`<p class="small" style="margin:.35rem 0 0">“${r.note}”</p>` : '')}</div>
            <span class="cluster" style="gap:.4rem"><button class="btn btn-accent btn-sm" type="button" data-approve="${r.id}">Approve</button>
            <button class="btn btn-ghost btn-sm" type="button" data-decline="${r.id}">Decline</button></span></div></li>`).join(''))}</ul>`
          : '<p class="muted">No requests waiting. New requests appear here.</p>')}
      </section>
      <section class="card" aria-labelledby="flow">
        <h2 id="flow" style="font-size:var(--fs-xl)">Adding a lesson</h2>
        <ol class="topic-list">
          <li><span><strong>Create.</strong> Open a course, add a lesson, upload the video and worksheet.</span></li>
          <li><span><strong>Check.</strong> Press “Preview as student” to see exactly what students will see.</span></li>
          <li><span><strong>Publish.</strong> Switch the lesson on. Only enrolled students can open it.</span></li>
        </ol>
        <a class="btn btn-ghost btn-sm" href="#/courses">Go to courses</a>
      </section>
    </div>`);

  const decide = async (id, status) => {
    must(await sb.from('enrolments').update({ status, decided_at: new Date().toISOString() }).eq('id', id));
    toast(status === 'active' ? 'Approved. The student can now open the course.' : 'Request declined.');
    go('#/');
  };
  main.querySelectorAll('[data-approve]').forEach((b) => b.addEventListener('click', () => decide(b.dataset.approve, 'active')));
  main.querySelectorAll('[data-decline]').forEach((b) => b.addEventListener('click', () => decide(b.dataset.decline, 'declined')));
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------
async function viewCourses({ sb, main }) {
  const list = await courses(sb);
  const lessons = must(await sb.from('lessons').select('course_id, is_published'));
  const counts = new Map();
  for (const l of lessons) {
    const c = counts.get(l.course_id) || { all: 0, live: 0 };
    c.all += 1; if (l.is_published) c.live += 1;
    counts.set(l.course_id, c);
  }
  main.innerHTML = wrap(html`
    <div class="page-head"><div><h1>Courses & lessons</h1><p class="muted">Open a course to add modules and lessons.</p></div></div>
    <div class="table-wrap"><table class="data"><thead><tr><th>Course</th><th>Lessons</th><th>Catalogue</th><th></th></tr></thead><tbody>
    ${raw(list.map((c) => html`<tr><td><strong>${c.title}</strong><br><span class="small muted">${c.level_label}</span></td>
      <td class="num">${counts.get(c.id)?.live || 0} published / ${counts.get(c.id)?.all || 0}</td>
      <td><label class="check" style="padding:0;min-height:0"><input type="checkbox" data-pub="${c.id}" ${raw(c.is_published ? 'checked' : '')}> Shown</label></td>
      <td><a class="btn btn-sm" href="#/course/${c.slug}">Open</a></td></tr>`).join(''))}
    </tbody></table></div>`);
  main.querySelectorAll('[data-pub]').forEach((cb) => cb.addEventListener('change', async () => {
    must(await sb.from('courses').update({ is_published: cb.checked }).eq('id', cb.dataset.pub));
    toast(cb.checked ? 'Course shown to students.' : 'Course hidden.');
  }));
}

async function swapPositions(sb, table, a, b) {
  must(await sb.from(table).update({ position: b.position }).eq('id', a.id));
  must(await sb.from(table).update({ position: a.position }).eq('id', b.id));
}

async function viewCourse({ sb, parts, main }) {
  const course = must(await sb.from('courses').select('id, slug, title').eq('slug', parts[1]).maybeSingle());
  if (!course) throw new Error('Course not found');
  const modules = must(await sb.from('modules').select('id, title, summary, position, is_published, is_demo, lessons(id, title, position, is_published, is_preview, is_demo, video_path)').eq('course_id', course.id).order('position'));
  for (const m of modules) m.lessons.sort((a, b) => a.position - b.position);
  // Normalise positions so up/down always works, even after deletes.
  modules.forEach((m, i) => { m.position = i; m.lessons.forEach((l, j) => { l.position = j; }); });

  main.innerHTML = wrap(html`
    <p class="crumbs"><a href="#/courses">Courses</a> / ${course.title}</p>
    <div class="page-head"><div><h1>${course.title}</h1><p class="muted">Use the arrows to reorder. Students only see published modules and lessons.</p></div>
      <a class="btn btn-ghost btn-sm" href="${ROOT}courses/${course.slug}/" target="_blank" rel="noopener">Public course page</a></div>
    ${raw(modules.map((m, mi) => html`<section class="module-block" data-module="${m.id}">
      <header>
        <div><h3>Module ${mi + 1}: ${m.title} ${raw(m.is_demo ? '<span class="sample-badge">Sample</span>' : '')}</h3>
          <span class="tag ${m.is_published ? 'tag-green' : 'tag-amber'}">${m.is_published ? 'Published' : 'Draft'}</span></div>
        <span class="cluster" style="gap:.35rem">
          <span class="order-btns"><button class="btn btn-ghost btn-sm" type="button" data-mup="${mi}" aria-label="Move module up" ${raw(mi === 0 ? 'disabled' : '')}>↑</button>
          <button class="btn btn-ghost btn-sm" type="button" data-mdown="${mi}" aria-label="Move module down" ${raw(mi === modules.length - 1 ? 'disabled' : '')}>↓</button></span>
          <button class="btn btn-ghost btn-sm" type="button" data-mrename="${mi}">Rename</button>
          <button class="btn btn-sm ${m.is_published ? 'btn-ghost' : ''}" type="button" data-mpub="${mi}">${m.is_published ? 'Unpublish' : 'Publish module'}</button>
        </span>
      </header>
      <ol>${raw(m.lessons.map((l, li) => html`<li>
        <span><strong>${li + 1}. ${l.title}</strong>
          <span class="tag ${l.is_published ? 'tag-green' : 'tag-amber'}">${l.is_published ? 'Published' : 'Draft'}</span>
          ${raw(l.is_preview ? '<span class="tag tag-blue">Free preview</span>' : '')}
          ${raw(!l.video_path ? '<span class="tag">No video</span>' : '')}</span>
        <span class="cluster" style="gap:.35rem">
          <span class="order-btns"><button class="btn btn-ghost btn-sm" type="button" data-lup="${mi}:${li}" aria-label="Move lesson up" ${raw(li === 0 ? 'disabled' : '')}>↑</button>
          <button class="btn btn-ghost btn-sm" type="button" data-ldown="${mi}:${li}" aria-label="Move lesson down" ${raw(li === m.lessons.length - 1 ? 'disabled' : '')}>↓</button></span>
          <a class="btn btn-sm" href="#/lesson/${l.id}">Edit</a>
        </span></li>`).join('')) || '<li class="muted">No lessons yet.</li>'}</ol>
      <div style="padding:0 var(--s-4) var(--s-4)"><button class="btn btn-ghost btn-sm" type="button" data-addlesson="${m.id}">${raw(icon.plus)} Add lesson</button></div>
    </section>`).join(''))}
    <form class="card cluster" data-addmodule style="align-items:end">
      <div class="field" style="flex:1 1 260px;margin:0"><label for="mt">New module title</label><input id="mt" name="title" required maxlength="120" placeholder="e.g. Ma famille : my family"></div>
      <button class="btn" type="submit">${raw(icon.plus)} Add module</button>
    </form>`);

  const at = (s) => s.split(':').map(Number);
  main.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    try {
      if (t.dataset.mup) { const i = +t.dataset.mup; await swapPositions(sb, 'modules', modules[i], modules[i - 1]); }
      else if (t.dataset.mdown) { const i = +t.dataset.mdown; await swapPositions(sb, 'modules', modules[i], modules[i + 1]); }
      else if (t.dataset.lup) { const [i, j] = at(t.dataset.lup); await swapPositions(sb, 'lessons', modules[i].lessons[j], modules[i].lessons[j - 1]); }
      else if (t.dataset.ldown) { const [i, j] = at(t.dataset.ldown); await swapPositions(sb, 'lessons', modules[i].lessons[j], modules[i].lessons[j + 1]); }
      else if (t.dataset.mpub) { const m = modules[+t.dataset.mpub]; must(await sb.from('modules').update({ is_published: !m.is_published }).eq('id', m.id)); toast(m.is_published ? 'Module unpublished.' : 'Module published.'); }
      else if (t.dataset.mrename) {
        const m = modules[+t.dataset.mrename];
        const title = prompt('Module title', m.title);
        if (!title?.trim()) return;
        must(await sb.from('modules').update({ title: title.trim().slice(0, 120) }).eq('id', m.id));
      } else if (t.dataset.addlesson) {
        const m = modules.find((x) => x.id === t.dataset.addlesson);
        const row = must(await sb.from('lessons').insert({ module_id: m.id, course_id: course.id, title: 'New lesson', position: m.lessons.length }).select('id').single());
        return go(`#/lesson/${row.id}`);
      } else return;
      go(`#/course/${course.slug}`);
    } catch (err) { toast(err.message, { error: true }); }
  });
  main.querySelector('[data-addmodule]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = String(new FormData(e.target).get('title')).trim();
    must(await sb.from('modules').insert({ course_id: course.id, title, position: modules.length }));
    toast('Module added as a draft.');
    go(`#/course/${course.slug}`);
  });
}

// ---------------------------------------------------------------------------
// Lesson editor
// ---------------------------------------------------------------------------
async function viewLesson({ sb, parts, main }) {
  const id = parts[1];
  const l = must(await sb.from('lessons').select('*, modules(id, title, is_published), courses(slug, title), lesson_vocab(*), quizzes(id, title, pass_mark, quiz_questions(id, prompt, kind, options, position, quiz_keys(correct, explanation))), dictations(id, instructions, audio_path, dictation_keys(text))').eq('id', id).maybeSingle());
  if (!l) throw new Error('Lesson not found');
  const vocab = (l.lesson_vocab || []).sort((a, b) => a.position - b.position);
  const quiz = Array.isArray(l.quizzes) ? l.quizzes[0] : l.quizzes;
  const questions = (quiz?.quiz_questions || []).sort((a, b) => a.position - b.position);
  const dict = Array.isArray(l.dictations) ? l.dictations[0] : l.dictations;
  const dictKey = Array.isArray(dict?.dictation_keys) ? dict.dictation_keys[0] : dict?.dictation_keys;
  const videoUrl = await mediaUrl(l.video_path);
  const hasMedia = Boolean(l.video_path);
  const live = l.is_published && l.modules.is_published;

  main.innerHTML = wrap(html`
    <p class="crumbs"><a href="#/courses">Courses</a> / <a href="#/course/${l.courses.slug}">${l.courses.title}</a> / ${l.modules.title}</p>
    <div class="page-head"><div><h1>${l.title}</h1>
      <div class="workflow" aria-label="Lesson workflow">
        <span class="step ${hasMedia ? 'done' : 'now'}">1 · Create</span>
        <span class="step ${l.is_published ? 'done' : hasMedia ? 'now' : ''}">2 · Check student view</span>
        <span class="step ${l.is_published ? 'done' : ''}">3 · Publish</span>
      </div></div>
      <span class="cluster">
        <a class="btn btn-ghost" href="${ROOT}app/#/lesson/${l.id}" target="_blank" rel="noopener">Preview as student</a>
        <button class="btn ${l.is_published ? 'btn-ghost' : 'btn-accent'}" type="button" data-publish>${l.is_published ? 'Unpublish' : 'Publish lesson'}</button>
      </span></div>
    ${raw(l.is_published && !l.modules.is_published ? '<p class="notice notice-warn">This lesson is published but its module is still a draft, so students can’t see it yet. Publish the module from the course page.</p>' : '')}
    ${raw(live ? '<p class="notice notice-ok">Live: enrolled students can open this lesson.</p>' : '')}
    <div class="editor-grid">
      <div class="stack">
        <form class="card" data-details>
          <h2 style="font-size:var(--fs-lg)">Details</h2>
          <div class="field"><label for="t">Title</label><input id="t" name="title" value="${l.title}" required maxlength="140"></div>
          <div class="field"><label for="s">Short summary</label><textarea id="s" name="summary" maxlength="400">${l.summary}</textarea></div>
          <div class="field"><label for="tr">Transcript (shown if there are no captions)</label><textarea id="tr" name="transcript" lang="fr" style="min-height:140px">${l.transcript}</textarea></div>
          <div class="field"><label for="mc">Media credit or source (optional)</label><input id="mc" name="media_credit" value="${l.media_credit}" maxlength="200"></div>
          <label class="check"><input type="checkbox" name="is_preview" ${raw(l.is_preview ? 'checked' : '')}> <span>Free preview: anyone can watch this lesson without signing in</span></label>
          <button class="btn" type="submit">Save details</button>
        </form>

        <section class="card" aria-labelledby="vocab-h">
          <h2 id="vocab-h" style="font-size:var(--fs-lg)">Vocabulary</h2>
          <p class="small muted">Students can save these words to Le Carnet Françella.</p>
          <ul class="list" data-vocab>${raw(vocab.map((v) => html`<li><div class="row"><div class="row-main"><strong lang="fr">${v.french}</strong><span class="small muted">${v.english}${raw(v.example_fr ? html` · <span lang="fr">${v.example_fr}</span>` : '')}</span></div>
            <button class="btn btn-quiet btn-sm" type="button" data-delvocab="${v.id}">Remove</button></div></li>`).join(''))}</ul>
          <form data-addvocab class="grid grid-2" style="margin-top:var(--s-3)">
            <div class="field"><label for="vf">French</label><input id="vf" name="french" lang="fr" required></div>
            <div class="field"><label for="ve">English</label><input id="ve" name="english" required></div>
            <div class="field"><label for="vxf">Example (French)</label><input id="vxf" name="example_fr" lang="fr"></div>
            <div class="field"><label for="vxe">Example (English)</label><input id="vxe" name="example_en"></div>
            <div><button class="btn btn-sm" type="submit">${raw(icon.plus)} Add word</button></div>
          </form>
        </section>

        <section class="card" aria-labelledby="quiz-h">
          <h2 id="quiz-h" style="font-size:var(--fs-lg)">Quiz</h2>
          <p class="small muted">Multiple choice or typed answers. For typed answers, separate accepted answers with |, for example <code>à bientôt|a bientot</code>. Answers stay hidden from students until they submit.</p>
          <div data-questions>${raw(questions.map((q, i) => html`<div class="q-edit">
            <p style="margin:0 0 .35rem"><strong>${i + 1}. ${q.prompt}</strong> <span class="tag">${q.kind === 'text' ? 'Typed' : 'Choice'}</span></p>
            ${raw(q.kind === 'choice' ? html`<p class="small" style="margin:0">Options: ${q.options.join(' · ')}</p>` : '')}
            <p class="small" style="margin:0">Answer: <strong>${q.quiz_keys?.correct || '—'}</strong></p>
            ${raw(q.quiz_keys?.explanation ? html`<p class="small muted" style="margin:0">${q.quiz_keys.explanation}</p>` : '')}
            <button class="btn btn-quiet btn-sm" type="button" data-delq="${q.id}">Remove question</button></div>`).join(''))}</div>
          <form data-addq class="q-edit">
            <div class="field"><label for="qp">Question</label><input id="qp" name="prompt" required></div>
            <div class="field"><label for="qk">Type</label><select id="qk" name="kind"><option value="choice">Multiple choice</option><option value="text">Typed answer</option></select></div>
            <div class="field"><label for="qo">Options (one per line, choice only)</label><textarea id="qo" name="options" lang="fr" style="min-height:90px"></textarea></div>
            <div class="field"><label for="qc">Correct answer</label><input id="qc" name="correct" lang="fr" required><span class="hint">For choice questions, copy the correct option exactly.</span></div>
            <div class="field"><label for="qe">Explanation shown after submitting</label><input id="qe" name="explanation"></div>
            <button class="btn btn-sm" type="submit">${raw(icon.plus)} Add question</button>
          </form>
        </section>
      </div>

      <div class="stack">
        <section class="card" aria-labelledby="media-h">
          <h2 id="media-h" style="font-size:var(--fs-lg)">Video</h2>
          ${raw(videoUrl ? html`<video src="${videoUrl}" controls playsinline preload="metadata" style="width:100%;border-radius:var(--radius);background:#0d1729"></video>
            <p class="small muted" style="margin:.35rem 0 0">${l.video_path.split('/').pop()}</p>` : '<p class="notice notice-warn">No video yet.</p>')}
          <form data-upload="video" class="stack" style="margin-top:var(--s-3)">
            <label class="label" for="vid">${l.video_path ? 'Replace video' : 'Upload video'} (MP4, up to 50 MB)</label>
            <input class="input" id="vid" type="file" name="file" accept="video/mp4,video/webm" required>
            <button class="btn btn-sm" type="submit">Upload video</button>
          </form>
          <form data-upload="captions" class="stack" style="margin-top:var(--s-4)">
            <label class="label" for="cap">French captions (.vtt) ${raw(l.captions_path ? '<span class="tag tag-green">Added</span>' : '')}</label>
            <input class="input" id="cap" type="file" name="file" accept=".vtt,text/vtt" required>
            <button class="btn btn-sm" type="submit">Upload captions</button>
          </form>
        </section>
        <section class="card" aria-labelledby="ws-h">
          <h2 id="ws-h" style="font-size:var(--fs-lg)">Worksheet</h2>
          ${raw(l.worksheet_path ? html`<p class="small">Attached: <strong>${l.worksheet_name || 'worksheet.pdf'}</strong></p>` : '<p class="small muted">No worksheet attached.</p>')}
          <form data-upload="worksheet" class="stack">
            <input class="input" type="file" name="file" accept="application/pdf" required aria-label="Worksheet PDF">
            <button class="btn btn-sm" type="submit">${l.worksheet_path ? 'Replace worksheet' : 'Attach worksheet'}</button>
          </form>
        </section>
        <section class="card" aria-labelledby="dict-h">
          <h2 id="dict-h" style="font-size:var(--fs-lg)">Dictation</h2>
          <form data-dict class="stack">
            <div class="field" style="margin:0"><label for="dt">Text students should write</label><textarea id="dt" name="text" lang="fr">${dictKey?.text || ''}</textarea></div>
            <div class="field" style="margin:0"><label for="di">Instructions</label><input id="di" name="instructions" value="${dict?.instructions || 'Listen, then type exactly what you hear.'}"></div>
            <div class="field" style="margin:0"><label for="da">Audio (MP3) ${raw(dict?.audio_path ? '<span class="tag tag-green">Added</span>' : '')}</label><input class="input" id="da" type="file" name="file" accept="audio/mpeg,audio/mp4"></div>
            <button class="btn btn-sm" type="submit">Save dictation</button>
          </form>
        </section>
        <section class="card">
          <h2 style="font-size:var(--fs-lg);color:var(--red)">Delete lesson</h2>
          <p class="small muted">Removes the lesson, its files and students’ progress on it.</p>
          <button class="btn btn-ghost btn-sm" type="button" data-delete>Delete this lesson</button>
        </section>
      </div>
    </div>`);

  const reload = () => go(`#/lesson/${id}`);
  const busy = (form, on) => form.querySelectorAll('button').forEach((b) => { b.disabled = on; });

  main.querySelector('[data-publish]').addEventListener('click', async () => {
    if (!l.is_published && !l.video_path && !confirm('This lesson has no video yet. Publish anyway?')) return;
    must(await sb.from('lessons').update({ is_published: !l.is_published }).eq('id', id));
    toast(l.is_published ? 'Lesson unpublished.' : 'Lesson published.');
    reload();
  });

  main.querySelector('[data-details]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    must(await sb.from('lessons').update({
      title: String(f.get('title')).trim(), summary: String(f.get('summary')).trim(), transcript: String(f.get('transcript')),
      media_credit: String(f.get('media_credit')).trim(), is_preview: f.get('is_preview') === 'on',
    }).eq('id', id));
    toast('Saved.');
    reload();
  });

  main.querySelectorAll('[data-upload]').forEach((form) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const kind = form.dataset.upload;
    const file = form.file.files[0];
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) return toast('That file is over 50 MB. Compress it first (see the teacher guide).', { error: true });
    busy(form, true);
    toast(`Uploading ${file.name}…`);
    try {
      const path = await uploadLessonFile(sb, id, file, kind);
      const column = { video: 'video_path', captions: 'captions_path', worksheet: 'worksheet_path' }[kind];
      const patch = { [column]: path };
      if (kind === 'worksheet') patch.worksheet_name = file.name.slice(0, 120);
      must(await sb.from('lessons').update(patch).eq('id', id));
      await removeFile(sb, l[column]);
      toast(kind === 'video' ? 'Video replaced. Use “Preview as student” to check it.' : 'Uploaded.');
      reload();
    } catch (err) { toast(err.message, { error: true }); busy(form, false); }
  }));

  main.querySelector('[data-addvocab]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    must(await sb.from('lesson_vocab').insert({ lesson_id: id, position: vocab.length, ...f }));
    reload();
  });
  main.querySelectorAll('[data-delvocab]').forEach((b) => b.addEventListener('click', async () => {
    must(await sb.from('lesson_vocab').delete().eq('id', b.dataset.delvocab));
    reload();
  }));

  main.querySelector('[data-addq]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const options = f.kind === 'choice' ? f.options.split('\n').map((s) => s.trim()).filter(Boolean) : [];
    if (f.kind === 'choice' && (options.length < 2 || !options.includes(f.correct.trim()))) {
      return toast('Add at least two options, and make the correct answer match one of them exactly.', { error: true });
    }
    let quizId = quiz?.id;
    if (!quizId) quizId = must(await sb.from('quizzes').insert({ lesson_id: id }).select('id').single()).id;
    const q = must(await sb.from('quiz_questions').insert({ quiz_id: quizId, position: questions.length, prompt: f.prompt.trim(), kind: f.kind, options }).select('id').single());
    must(await sb.from('quiz_keys').insert({ question_id: q.id, correct: f.correct.trim(), explanation: f.explanation.trim() }));
    toast('Question added.');
    reload();
  });
  main.querySelectorAll('[data-delq]').forEach((b) => b.addEventListener('click', async () => {
    must(await sb.from('quiz_questions').delete().eq('id', b.dataset.delq));
    reload();
  }));

  main.querySelector('[data-dict]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const text = form.text.value.trim();
    if (!text) return toast('Add the dictation text first.', { error: true });
    busy(form, true);
    try {
      let d = dict;
      if (!d) d = must(await sb.from('dictations').insert({ lesson_id: id, instructions: form.instructions.value }).select('id, audio_path').single());
      const patch = { instructions: form.instructions.value };
      const file = form.file.files[0];
      if (file) {
        patch.audio_path = await uploadLessonFile(sb, id, file, 'dictation');
        await removeFile(sb, d.audio_path);
      }
      must(await sb.from('dictations').update(patch).eq('id', d.id));
      must(await sb.from('dictation_keys').upsert({ dictation_id: d.id, text }));
      toast('Dictation saved.');
      reload();
    } catch (err) { toast(err.message, { error: true }); busy(form, false); }
  });

  main.querySelector('[data-delete]').addEventListener('click', async () => {
    if (!confirm(`Delete “${l.title}”? This can’t be undone.`)) return;
    const files = [l.video_path, l.captions_path, l.worksheet_path, dict?.audio_path].filter(Boolean);
    must(await sb.from('lessons').delete().eq('id', id));
    if (files.length) await sb.storage.from('course-media').remove(files);
    toast('Lesson deleted.');
    go(`#/course/${l.courses.slug}`);
  });
}

// ---------------------------------------------------------------------------
// Students and progress
// ---------------------------------------------------------------------------
async function viewStudents({ sb, main }) {
  const [roster, enrolments, lessons, progress, attempts] = await Promise.all([
    sb.rpc('teacher_roster').then(must),
    sb.from('enrolments').select('id, student_id, status, course_id, courses(title)').then(must),
    sb.from('lessons').select('id, course_id').eq('is_published', true).then(must),
    sb.from('lesson_progress').select('student_id, lesson_id, completed_at, updated_at').then(must),
    sb.from('quiz_attempts').select('student_id, score, total').then(must),
  ]);
  const lessonCourse = new Map(lessons.map((l) => [l.id, l.course_id]));
  const perCourse = new Map();
  for (const l of lessons) perCourse.set(l.course_id, (perCourse.get(l.course_id) || 0) + 1);

  main.innerHTML = wrap(html`
    <div class="page-head"><div><h1>Students</h1><p class="muted">${roster.length} student ${roster.length === 1 ? 'account' : 'accounts'}. Pause access to hide a course from a student without losing their progress.</p></div></div>
    ${raw(roster.length ? html`<div class="table-wrap"><table class="data"><thead><tr><th>Student</th><th>Course access</th><th>Progress</th><th>Quizzes</th><th>Last active</th></tr></thead><tbody>
    ${raw(roster.map((s) => {
      const mine = enrolments.filter((e) => e.student_id === s.student_id);
      const prog = progress.filter((p) => p.student_id === s.student_id);
      const att = attempts.filter((a) => a.student_id === s.student_id);
      const avg = att.length ? Math.round((att.reduce((n, a) => n + a.score / a.total, 0) / att.length) * 100) : null;
      const last = prog.map((p) => p.updated_at).sort().pop();
      return html`<tr>
        <td><a href="#/student/${s.student_id}"><strong>${s.full_name || '(no name)'}</strong></a><br><span class="small muted">${s.email}</span></td>
        <td>${raw(mine.map((e) => html`<div class="cluster" style="gap:.35rem;margin-bottom:.35rem"><span>${e.courses.title}</span>
          <select class="input" style="min-height:36px;width:auto;padding:.2rem .5rem;font-size:var(--fs-xs)" data-enrol="${e.id}" aria-label="Access to ${e.courses.title} for ${s.full_name}">
            ${raw(['pending', 'active', 'paused', 'declined'].map((st) => html`<option value="${st}" ${raw(st === e.status ? 'selected' : '')}>${st}</option>`).join(''))}</select></div>`).join('') || '<span class="muted">None</span>')}</td>
        <td>${raw(mine.filter((e) => e.status === 'active').map((e) => {
          const done = prog.filter((p) => p.completed_at && lessonCourse.get(p.lesson_id) === e.course_id).length;
          return html`<div class="small num">${e.courses.title}: ${done}/${perCourse.get(e.course_id) || 0}</div>`;
        }).join('') || '—')}</td>
        <td class="num">${avg === null ? '—' : `${avg}% avg (${att.length})`}</td>
        <td class="small">${last ? formatDate(last) : '—'}</td></tr>`;
    }).join(''))}</tbody></table></div>` : '<p class="empty">No students yet. They appear here after creating an account.</p>')}`);

  main.querySelectorAll('[data-enrol]').forEach((sel) => sel.addEventListener('change', async () => {
    must(await sb.from('enrolments').update({ status: sel.value, decided_at: new Date().toISOString() }).eq('id', sel.dataset.enrol));
    toast(`Access set to ${sel.value}.`);
  }));
}

async function viewStudent({ sb, parts, main }) {
  const sid = parts[1];
  const roster = must(await sb.rpc('teacher_roster'));
  const s = roster.find((r) => r.student_id === sid);
  if (!s) throw new Error('Student not found');
  const [progress, attempts, subs, enrolments] = await Promise.all([
    sb.from('lesson_progress').select('lesson_id, position_sec, completed_at, updated_at, lessons(title, courses(title))').eq('student_id', sid).order('updated_at', { ascending: false }).then(must),
    sb.from('quiz_attempts').select('score, total, created_at, quizzes(lessons(title))').eq('student_id', sid).order('created_at', { ascending: false }).then(must),
    sb.from('submissions').select('id, kind, score, total, feedback, created_at, lessons(title)').eq('student_id', sid).order('created_at', { ascending: false }).then(must),
    sb.from('enrolments').select('status, courses(title)').eq('student_id', sid).then(must),
  ]);
  main.innerHTML = wrap(html`
    <p class="crumbs"><a href="#/students">Students</a> / ${s.full_name}</p>
    <div class="page-head"><div><h1>${s.full_name || 'Student'}</h1><p class="muted">${s.email} · joined ${formatDate(s.joined_at)}</p>
      <p>${raw(enrolments.map((e) => html`<span class="tag ${STATUS_TAG[e.status]}">${e.courses.title}: ${e.status}</span> `).join(''))}</p></div></div>
    <div class="grid grid-2">
      <section class="card"><h2 style="font-size:var(--fs-lg)">Lessons</h2>
        ${raw(progress.length ? html`<ul class="list">${raw(progress.map((p) => html`<li><strong>${p.lessons?.title}</strong><span class="small muted"> · ${p.lessons?.courses?.title}</span><br>
          <span class="small">${p.completed_at ? `Completed ${formatDate(p.completed_at)}` : `In progress, at ${Math.round(p.position_sec)}s`}</span></li>`).join(''))}</ul>` : '<p class="muted">No lessons opened yet.</p>')}</section>
      <section class="card"><h2 style="font-size:var(--fs-lg)">Quiz attempts</h2>
        ${raw(attempts.length ? html`<ul class="list">${raw(attempts.map((a) => html`<li><strong class="num">${a.score}/${a.total}</strong> · ${a.quizzes?.lessons?.title || ''} <span class="small muted">${formatDate(a.created_at)}</span></li>`).join(''))}</ul>` : '<p class="muted">No attempts yet.</p>')}</section>
      <section class="card"><h2 style="font-size:var(--fs-lg)">Work handed in</h2>
        ${raw(subs.length ? html`<ul class="list">${raw(subs.map((x) => html`<li><strong>${x.lessons?.title}</strong> <span class="tag">${x.kind}</span>${raw(x.total ? ` <span class="num">${x.score}/${x.total}</span>` : '')}
          <br><span class="small muted">${x.feedback ? 'Feedback given' : 'Awaiting feedback'} · ${formatDate(x.created_at)}</span></li>`).join(''))}</ul><a class="btn btn-sm" href="#/work">Review work</a>` : '<p class="muted">Nothing handed in yet.</p>')}</section>
    </div>`);
}

// ---------------------------------------------------------------------------
// Work to review
// ---------------------------------------------------------------------------
async function viewWork({ sb, main, query }) {
  const showAll = query.get('all') === '1';
  let q = sb.from('submissions').select('id, kind, body, file_path, score, total, feedback, created_at, student_id, profiles(full_name), lessons(title, courses(title))').order('created_at', { ascending: false }).limit(50);
  if (!showAll) q = q.is('feedback', null);
  const subs = must(await q);
  const files = await Promise.all(subs.map((s) => (s.file_path ? mediaUrl(s.file_path, 'submissions', 3600) : null)));
  main.innerHTML = wrap(html`
    <div class="page-head"><div><h1>Work to review</h1><p class="muted">Dictations and worksheets students have handed in.</p></div>
      <a class="btn btn-ghost btn-sm" href="${showAll ? '#/work' : '#/work?all=1'}">${showAll ? 'Only awaiting feedback' : 'Show all'}</a></div>
    ${raw(subs.length ? subs.map((s, i) => html`<article class="card" style="margin-bottom:var(--s-4)">
      <div class="row"><div class="row-main"><strong>${s.profiles?.full_name || 'Student'}</strong> · ${s.lessons?.title}
        <span class="small muted"> · ${s.lessons?.courses?.title} · ${formatDate(s.created_at)}</span></div>
        <span class="tag">${s.kind}</span>${raw(s.total ? html`<span class="tag num">${s.score}/${s.total} words</span>` : '')}</div>
      ${raw(s.kind === 'dictation' ? html`<p class="fr" lang="fr" style="margin-top:.5rem">${s.body}</p>` : '')}
      ${raw(files[i] ? html`<p><a class="btn btn-ghost btn-sm" href="${files[i]}" target="_blank" rel="noopener">Open ${esc(s.body || 'file')}</a></p>` : '')}
      <form data-fb="${s.id}" class="stack" style="margin-top:.5rem"><label class="label" for="fb-${s.id}">Feedback</label>
        <textarea class="input" id="fb-${s.id}" name="feedback" style="min-height:80px">${s.feedback || ''}</textarea>
        <div><button class="btn btn-sm" type="submit">Send feedback</button></div></form>
    </article>`).join('') : '<p class="empty">All caught up. Nothing is waiting for feedback.</p>')}`);
  main.querySelectorAll('[data-fb]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const feedback = f.feedback.value.trim();
    if (!feedback) return;
    must(await sb.from('submissions').update({ feedback, feedback_at: new Date().toISOString() }).eq('id', f.dataset.fb));
    toast('Feedback sent. The student sees it on their dashboard.');
    go(showAll ? '#/work?all=1' : '#/work');
  }));
}

// ---------------------------------------------------------------------------
// Schedule (Asia/Colombo)
// ---------------------------------------------------------------------------
async function viewSchedule({ sb, main, query }) {
  const list = await courses(sb);
  const sessions = must(await sb.from('class_sessions').select('id, title, starts_at, duration_min, join_url, notes, course_id, courses(title)')
    .gte('starts_at', new Date(Date.now() - 7 * 864e5).toISOString()).order('starts_at'));
  const editing = sessions.find((s) => s.id === query.get('edit'));
  const parts = editing ? isoToColomboParts(editing.starts_at) : { date: '', time: '16:00' };
  main.innerHTML = wrap(html`
    <div class="page-head"><div><h1>Class schedule</h1><p class="muted">Enter times in Sri Lanka time. Students abroad also see their own local time.</p></div></div>
    <div class="editor-grid">
      <section class="card">
        <h2 style="font-size:var(--fs-lg)">Upcoming and recent</h2>
        ${raw(sessions.length ? html`<ul class="list">${raw(sessions.map((s) => html`<li><div class="row"><div class="row-main">
          <strong>${s.title}</strong><span class="small muted">${s.courses?.title}</span>
          <span class="num">${formatColombo(s.starts_at)} · ${s.duration_min} min</span>
          ${raw(s.join_url ? html`<span class="small"><a href="${s.join_url}" target="_blank" rel="noopener">Join link</a></span>` : '<span class="small muted">No join link</span>')}</div>
          <span class="cluster" style="gap:.35rem"><a class="btn btn-ghost btn-sm" href="#/schedule?edit=${s.id}">Edit</a><button class="btn btn-quiet btn-sm" type="button" data-del="${s.id}">Delete</button></span></div></li>`).join(''))}</ul>`
          : '<p class="muted">No classes scheduled.</p>')}
      </section>
      <form class="card" data-session>
        <h2 style="font-size:var(--fs-lg)">${editing ? 'Edit class' : 'Add a class'}</h2>
        <div class="field"><label for="c">Course</label><select id="c" name="course_id" required>${raw(list.map((c) => html`<option value="${c.id}" ${raw(editing?.course_id === c.id ? 'selected' : '')}>${c.title}</option>`).join(''))}</select></div>
        <div class="field"><label for="ti">Title</label><input id="ti" name="title" required maxlength="120" value="${editing?.title || ''}" placeholder="e.g. Live class: greetings"></div>
        <div class="grid grid-2" style="gap:var(--s-3)">
          <div class="field"><label for="d">Date</label><input id="d" name="date" type="date" required value="${parts.date}"></div>
          <div class="field"><label for="tm">Time (Sri Lanka)</label><input id="tm" name="time" type="time" required value="${parts.time}"></div>
        </div>
        <div class="field"><label for="du">Length (minutes)</label><input id="du" name="duration_min" type="number" min="10" max="300" value="${editing?.duration_min || 60}"></div>
        <div class="field"><label for="j">Join link (https://…)</label><input id="j" name="join_url" type="url" pattern="https://.*" value="${editing?.join_url || ''}" placeholder="Zoom, Google Meet or Teams link"><span class="hint">Only students with access to this course can see it.</span></div>
        <div class="field"><label for="n">Notes (optional)</label><input id="n" name="notes" maxlength="300" value="${editing?.notes || ''}"></div>
        <div class="cluster"><button class="btn btn-accent" type="submit">${editing ? 'Save changes' : 'Add class'}</button>${raw(editing ? '<a class="btn btn-ghost" href="#/schedule">Cancel</a>' : '')}</div>
      </form>
    </div>`);
  main.querySelector('[data-session]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const row = {
      course_id: f.course_id, title: f.title.trim(), starts_at: colomboToISO(f.date, f.time),
      duration_min: Number(f.duration_min) || 60, join_url: f.join_url.trim() || null, notes: f.notes.trim(),
    };
    if (editing) must(await sb.from('class_sessions').update(row).eq('id', editing.id));
    else must(await sb.from('class_sessions').insert(row));
    toast(`Saved for ${formatColombo(row.starts_at)} (Sri Lanka time).`);
    go('#/schedule');
  });
  main.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('Delete this class?')) return;
    must(await sb.from('class_sessions').delete().eq('id', b.dataset.del));
    go('#/schedule');
  }));
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------
async function viewNews({ sb, main }) {
  const list = await courses(sb);
  const news = must(await sb.from('announcements').select('id, title, body, created_at, courses(title)').order('created_at', { ascending: false }).limit(30));
  main.innerHTML = wrap(html`
    <div class="page-head"><div><h1>Announcements</h1><p class="muted">Shown on students’ dashboards.</p></div></div>
    <div class="editor-grid">
      <section class="card">${raw(news.length ? html`<ul class="list">${raw(news.map((n) => html`<li><div class="row"><div class="row-main"><strong>${n.title}</strong>
        <span class="small muted">${n.courses?.title || 'All students'} · ${formatDate(n.created_at)}</span><p style="margin:.35rem 0 0;white-space:pre-line">${n.body}</p></div>
        <button class="btn btn-quiet btn-sm" type="button" data-del="${n.id}">Delete</button></div></li>`).join(''))}</ul>` : '<p class="muted">No announcements yet.</p>')}</section>
      <form class="card" data-post>
        <h2 style="font-size:var(--fs-lg)">New announcement</h2>
        <div class="field"><label for="to">Send to</label><select id="to" name="course_id"><option value="">All enrolled students</option>${raw(list.map((c) => html`<option value="${c.id}">${c.title}</option>`).join(''))}</select></div>
        <div class="field"><label for="tt">Title</label><input id="tt" name="title" required maxlength="120"></div>
        <div class="field"><label for="bd">Message</label><textarea id="bd" name="body" maxlength="2000"></textarea></div>
        <button class="btn btn-accent" type="submit">Post</button>
      </form>
    </div>`);
  main.querySelector('[data-post]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    must(await sb.from('announcements').insert({ course_id: f.course_id || null, title: f.title.trim(), body: f.body.trim() }));
    toast('Posted.');
    go('#/news');
  });
  main.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    must(await sb.from('announcements').delete().eq('id', b.dataset.del));
    go('#/news');
  }));
}

startApp({
  area: 'Teacher',
  header: document.getElementById('app-header'),
  main: document.getElementById('main'),
  nav: NAV,
  defaultRoute: 'home',
  publicRoutes: [],
  loginUrl: `${ROOT}app/#/login?as=admin`,
  tones: { lesson: 'red' },
  guard: (profile) => (profile.role === 'teacher' ? null : `${ROOT}app/`),
  routes: {
    home: viewHome, courses: viewCourses, course: viewCourse, lesson: viewLesson,
    students: viewStudents, student: viewStudent, work: viewWork, schedule: viewSchedule, news: viewNews,
  },
});
