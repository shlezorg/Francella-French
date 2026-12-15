// Free sample lesson, playable without signing in. Uses the teacher's preview
// lesson from Supabase when the backend is configured; otherwise (or if that
// fails) it falls back to the sample clip shipped in demo/media/.
import { ROOT, html, raw, icon, toast } from '../core/ui.js';
import { getClient, isConfigured, mediaUrl } from '../core/supa.js';
import { mountPlayer } from '../components/player.js';
import { speakFrench } from '../components/speak.js';

// Which sample clip each track falls back to (keys match demo/content.json).
const FALLBACK = {
  'grade-1-9': 'g19-colours', ol: 'ol-day', al: 'al-opinion',
  a1: 'a1-greetings', a2: 'a2-weekend', igcse: 'igcse-town',
};

async function fromBackend(slug) {
  const sb = await getClient();
  if (!sb) return null;
  const { data, error } = await sb.from('lessons')
    .select('id, title, summary, video_path, captions_path, transcript, is_demo, media_credit, courses!inner(slug), lesson_vocab(french, english, example_fr, example_en, position)')
    .eq('courses.slug', slug).eq('is_preview', true)
    .order('position').limit(1);
  if (error || !data?.length) return null;
  const l = data[0];
  const [src, captionsUrl] = await Promise.all([mediaUrl(l.video_path), mediaUrl(l.captions_path)]);
  if (!src) return null;
  return {
    title: l.title, summary: l.summary, src, captionsUrl, transcript: l.transcript, isSample: l.is_demo,
    vocab: (l.lesson_vocab || []).sort((a, b) => a.position - b.position),
  };
}

async function fromStatic(slug) {
  const key = FALLBACK[slug] || FALLBACK.a1;
  const base = `${ROOT}demo/media/${key}/`;
  let content;
  try {
    content = await (await fetch(`${ROOT}demo/content.json`)).json();
  } catch { content = { tracks: {} }; }
  const lesson = content.tracks?.[slug]?.lessons?.find((l) => l.key === key)
    || content.tracks?.a1?.lessons?.[0] || { title: 'Sample lesson', lines: [], vocab: [] };
  return {
    title: lesson.title, summary: lesson.summary, src: `${base}lesson.mp4`, captionsUrl: `${base}captions.fr.vtt`,
    poster: `${base}poster.jpg`, transcript: (lesson.lines || []).map((l) => l.fr).join('\n'), isSample: true,
    vocab: lesson.vocab || [],
  };
}

/** Waits until the player is close to the viewport, so the backend client and
 *  video metadata don't compete with the first paint on slow connections. */
function nearViewport(el) {
  if (!('IntersectionObserver' in window) || location.hash === `#${el.closest('section')?.id}`) return Promise.resolve();
  return new Promise((resolve) => {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); resolve(); }
    }, { rootMargin: '200px 0px' });
    io.observe(el);
  });
}

export async function mountFreeLesson(root, slug = 'a1') {
  root.innerHTML = '<div class="skeleton" style="aspect-ratio:16/9"></div>';
  await nearViewport(root);
  let lesson = null;
  if (isConfigured()) {
    try { lesson = await fromBackend(slug); } catch { lesson = null; }
  }
  lesson ||= await fromStatic(slug);

  root.innerHTML = html`
    <div class="free-grid">
      <div>
        <div data-player></div>
      </div>
      <div class="stack">
        <div>
          <p class="eyebrow">Free sample lesson</p>
          <h3>${lesson.title}</h3>
          <p class="muted">${lesson.summary || ''}</p>
          ${raw(lesson.isSample ? '<p class="small muted">This is sample content made to show how lessons work. Lochana’s own lessons replace it.</p>' : '')}
        </div>
        ${raw(lesson.vocab.length ? html`
          <div>
            <h4 style="font-size:var(--fs-md);font-family:var(--font-ui)">Words from this lesson</h4>
            <ul class="vocab-list" lang="fr">
              ${raw(lesson.vocab.slice(0, 4).map((v) => html`
                <li><span><span class="fr">${v.french}</span><small lang="en">${v.english}</small></span>
                <button class="btn btn-ghost btn-sm" type="button" data-say="${v.french}" aria-label="Hear ${v.french}">${raw(icon.speaker)}</button></li>`).join(''))}
            </ul>
            <p class="small muted" style="margin-top:.5rem">Students save words like these to <strong>Le Carnet Françella</strong> and review them as flashcards.</p>
          </div>` : '')}
      </div>
    </div>`;

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-say]');
    if (b && !(await speakFrench(b.dataset.say))) toast('This browser cannot play speech. Try Chrome or Safari.');
  });
  await mountPlayer(root.querySelector('[data-player]'), {
    src: lesson.src, captionsUrl: lesson.captionsUrl, transcript: lesson.transcript, poster: lesson.poster,
    title: lesson.title, label: lesson.isSample ? 'Sample' : '',
  });
}
