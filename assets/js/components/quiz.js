// Short lesson quiz. Answers are scored on the server (submit_quiz), which
// also saves the attempt and returns an explanation for every question.
import { html, raw, esc, toast, formatDate } from '../core/ui.js';
import { must } from '../core/supa.js';

export async function mountQuiz(el, sb, lessonId, { preview = false } = {}) {
  const quiz = must(await sb.from('quizzes')
    .select('id, title, pass_mark, quiz_questions(id, prompt, kind, options, position)')
    .eq('lesson_id', lessonId).maybeSingle());
  if (!quiz || !quiz.quiz_questions?.length) { el.hidden = true; return; }
  const questions = quiz.quiz_questions.sort((a, b) => a.position - b.position);
  const attempts = preview ? [] : must(await sb.from('quiz_attempts').select('score, total, created_at')
    .eq('quiz_id', quiz.id).order('created_at', { ascending: false }).limit(5));

  const history = () => attempts.length ? html`<p class="small muted" data-history>Your attempts: ${attempts.map((a) => `${a.score}/${a.total} (${formatDate(a.created_at)})`).join(' · ')}</p>` : '';

  const render = () => {
    el.innerHTML = html`
      <h2>${quiz.title}</h2>
      <p class="muted">${questions.length} questions · you’ll see an explanation for each answer.</p>
      ${raw(history())}
      <form novalidate>
        ${raw(questions.map((q, i) => html`
          <div class="quiz-q" data-q="${q.id}">
            <fieldset>
              <legend><span class="muted num">${i + 1}.</span> ${q.prompt}</legend>
              ${raw(q.kind === 'text'
                ? html`<input class="input" name="${q.id}" lang="fr" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Your answer">`
                : q.options.map((o) => html`<label class="option"><input type="radio" name="${q.id}" value="${o}"><span lang="fr">${o}</span></label>`).join(''))}
            </fieldset>
            <div data-result></div>
          </div>`).join(''))}
        <div class="cluster" style="margin-top:var(--s-4)">
          <button class="btn btn-accent" type="submit">Check my answers</button>
          <span data-summary role="status" aria-live="polite"></span>
        </div>
      </form>`;

    const form = el.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const answers = {};
      for (const q of questions) {
        const fd = new FormData(form);
        answers[q.id] = String(fd.get(q.id) || '');
      }
      const missing = questions.find((q) => !answers[q.id].trim());
      if (missing) {
        el.querySelector('[data-summary]').innerHTML = '<span class="form-error">Answer every question first.</span>';
        form.querySelector(`[name="${missing.id}"]`)?.focus();
        return;
      }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        if (preview) { toast('Teacher preview: quiz attempts are not saved.'); btn.disabled = false; return; }
        const res = must(await sb.rpc('submit_quiz', { p_quiz_id: quiz.id, p_answers: answers }));
        attempts.unshift({ score: res.score, total: res.total, created_at: new Date().toISOString() });
        for (const r of res.results) {
          const box = form.querySelector(`[data-q="${r.question_id}"] [data-result]`);
          box.innerHTML = html`<div class="result ${r.correct ? 'ok' : 'no'}">
            <strong>${r.correct ? 'Correct.' : `Not quite. Answer: `}</strong>${raw(r.correct ? '' : `<span lang="fr">${esc(r.answer)}</span>`)}
            ${raw(r.explanation ? html`<br>${r.explanation}` : '')}</div>`;
        }
        const pct = Math.round((res.score / res.total) * 100);
        el.querySelector('[data-summary]').innerHTML = html`<span class="score num">${res.score}/${res.total}</span> <span class="${pct >= quiz.pass_mark ? 'tag tag-green' : 'tag tag-amber'}">${pct >= quiz.pass_mark ? 'Well done' : 'Review and try again'}</span>`;
        btn.textContent = 'Try again';
        btn.disabled = false;
        btn.type = 'button';
        btn.onclick = () => render();
        el.querySelector('[data-history]')?.remove();
      } catch (err) {
        toast(err.message, { error: true });
        btn.disabled = false;
      }
    });
  };
  render();
}
