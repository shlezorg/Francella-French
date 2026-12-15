// Flashcard review used by Le Carnet (and the homepage demo).
// Simple Leitner boxes: "Je sais" moves a card up a box (reviewed later),
// "Encore" sends it back to box 1 (reviewed today).
import { html, raw, icon, toast } from '../core/ui.js';
import { speakFrench } from './speak.js';

export const BOX_DAYS = [0, 1, 2, 4, 7, 14]; // index = box

export function nextReview(box, knewIt) {
  const newBox = knewIt ? Math.min(5, box + 1) : 1;
  const due = new Date();
  due.setDate(due.getDate() + (knewIt ? BOX_DAYS[newBox] : 0));
  return { box: newBox, due_on: due.toISOString().slice(0, 10) };
}

/**
 * @param {HTMLElement} el
 * @param {Array<{french, english, example_fr, example_en, box?}>} cards
 * @param {{ onGrade?: (card, knewIt) => Promise|void, onDone?: () => void, dark?: boolean }} opts
 */
export function mountFlashcards(el, cards, opts = {}) {
  let i = 0;
  let known = 0;
  const render = () => {
    if (i >= cards.length) {
      el.innerHTML = html`<div class="flash done" role="status"><p class="fr" style="font-size:var(--fs-xl);margin:0">Bravo !</p>
        <p>You reviewed ${cards.length} ${cards.length === 1 ? 'word' : 'words'} and knew ${known}.</p>
        <button class="btn btn-ghost btn-sm" type="button" data-restart>Review again</button></div>`;
      el.querySelector('[data-restart]').onclick = () => { i = 0; known = 0; render(); };
      opts.onDone?.();
      return;
    }
    const c = cards[i];
    el.innerHTML = html`
      <div class="flash" data-flipped="false">
        <p class="small flash-count">Card ${i + 1} of ${cards.length}</p>
        <button class="flash-face" type="button" aria-label="Show the meaning of ${c.french}">
          <span class="fr flash-word" lang="fr">${c.french}</span>
          <span class="flash-back" hidden>
            <span class="flash-meaning">${c.english}</span>
            ${raw(c.example_fr ? html`<span class="flash-example"><span lang="fr" class="fr">${c.example_fr}</span><br><span>${c.example_en || ''}</span></span>` : '')}
          </span>
          <span class="small flash-hint">Tap to turn the card</span>
        </button>
        <div class="cluster flash-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-say>${raw(icon.speaker)} Hear it</button>
          <span class="cluster" style="gap:.5rem;margin-left:auto">
            <button class="btn btn-ghost btn-sm" type="button" data-grade="0" disabled>Encore</button>
            <button class="btn btn-accent btn-sm" type="button" data-grade="1" disabled>Je sais ${raw(icon.check)}</button>
          </span>
        </div>
      </div>`;
    const flip = () => {
      el.querySelector('.flash-back').hidden = false;
      el.querySelector('.flash-hint').hidden = true;
      el.querySelector('.flash').dataset.flipped = 'true';
      el.querySelectorAll('[data-grade]').forEach((b) => { b.disabled = false; });
    };
    el.querySelector('.flash-face').onclick = flip;
    el.querySelector('[data-say]').onclick = async () => {
      if (!(await speakFrench(c.french))) toast('This browser cannot play speech. Try Chrome or Safari.');
    };
    el.querySelectorAll('[data-grade]').forEach((b) => {
      b.onclick = async () => {
        const knewIt = b.dataset.grade === '1';
        if (knewIt) known += 1;
        b.disabled = true;
        try { await opts.onGrade?.(c, knewIt); } catch (err) { toast(err.message, { error: true }); }
        i += 1;
        render();
        el.querySelector('.flash-face, [data-restart]')?.focus();
      };
    });
  };
  render();
}
