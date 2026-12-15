// Dictation exercise: listen, type, get an instant word-level score from the
// server (submit_dictation), then see the original text. Lochana can add
// feedback to the saved submission from her dashboard.
import { html, raw, toast } from '../core/ui.js';
import { must, mediaUrl } from '../core/supa.js';

const ACCENTS = ['é', 'è', 'ê', 'à', 'â', 'ç', 'ù', 'û', 'ô', 'î', 'ï', 'ë', 'œ', '’'];

function diff(expected, given) {
  const norm = (w) => w.toLowerCase().replace(/[.,!?;:«»"]/g, '').replace(/’/g, "'");
  const have = new Map();
  for (const w of given.split(/\s+/).map(norm).filter(Boolean)) have.set(w, (have.get(w) || 0) + 1);
  return expected.split(/\s+/).map((w) => {
    const n = norm(w);
    if (!n) return html`<span>${w}</span>`; // punctuation on its own (French « ? »)
    const ok = (have.get(n) || 0) > 0;
    if (ok) have.set(n, have.get(n) - 1);
    return html`<span class="${ok ? 'hit' : 'miss'}">${w}</span>`;
  }).join(' ');
}

export async function mountDictation(el, sb, lessonId, { preview = false } = {}) {
  const d = must(await sb.from('dictations').select('id, instructions, audio_path').eq('lesson_id', lessonId).maybeSingle());
  if (!d) { el.hidden = true; return; }
  const audio = await mediaUrl(d.audio_path);
  el.innerHTML = html`
    <h2>Dictée</h2>
    <p class="muted">${d.instructions}</p>
    ${raw(audio ? html`<audio controls preload="none" src="${audio}" style="width:100%"></audio>` : '<p class="notice notice-warn">The dictation audio is not available yet.</p>')}
    <form>
      <div class="field" style="margin-top:var(--s-4)">
        <label for="dictee-${d.id}">Write what you hear</label>
        <textarea id="dictee-${d.id}" lang="fr" spellcheck="false" autocapitalize="sentences" autocomplete="off" required></textarea>
        <div class="accent-keys" role="group" aria-label="Insert accented letters">
          ${raw(ACCENTS.map((a) => html`<button type="button" data-ch="${a}">${a}</button>`).join(''))}
        </div>
      </div>
      <button class="btn btn-accent" type="submit">Check my dictation</button>
      <div data-out role="status" aria-live="polite" style="margin-top:var(--s-4)"></div>
    </form>`;
  const ta = el.querySelector('textarea');
  el.querySelector('.accent-keys').addEventListener('click', (e) => {
    const ch = e.target.closest('[data-ch]')?.dataset.ch;
    if (!ch) return;
    const { selectionStart: s, selectionEnd: t, value } = ta;
    ta.value = value.slice(0, s) + ch + value.slice(t);
    ta.focus();
    ta.setSelectionRange(s + ch.length, s + ch.length);
  });
  el.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!ta.value.trim()) { ta.focus(); return; }
    if (preview) { toast('Teacher preview: dictations are not saved.'); return; }
    const btn = e.target.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const r = must(await sb.rpc('submit_dictation', { p_dictation_id: d.id, p_text: ta.value }));
      el.querySelector('[data-out]').innerHTML = html`
        <div class="card card-tight">
          <p><span class="score num">${r.score}/${r.total}</span> words correct</p>
          <p class="small muted">Original text (words you missed are underlined):</p>
          <p class="diff fr" lang="fr">${raw(diff(r.expected, ta.value))}</p>
          <p class="small muted" style="margin:0">Saved. Lochana will see your dictation and may leave feedback.</p>
        </div>`;
    } catch (err) {
      toast(err.message, { error: true });
    } finally {
      btn.disabled = false;
    }
  });
}
