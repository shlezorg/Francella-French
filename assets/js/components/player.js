// Mobile-friendly lesson player: native <video> (plays inline on iOS), French
// captions, a clickable transcript, slower playback for listening practice,
// resume position, and a readable fallback when the media cannot play.
import { html, raw, esc, clock } from '../core/ui.js';

export function parseVtt(text) {
  const cues = [];
  const toSec = (t) => {
    const p = t.trim().split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
  };
  for (const block of String(text || '').replace(/\r/g, '').split(/\n\n+/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i === -1) continue;
    const [a, b] = lines[i].split('-->');
    cues.push({ start: toSec(a), end: toSec(b.trim().split(/\s+/)[0]), text: lines.slice(i + 1).join(' ').replace(/<[^>]+>/g, '') });
  }
  return cues;
}

/**
 * @param {HTMLElement} el container
 * @param {object} o
 *   src, captionsUrl, transcript (plain text fallback), title, startAt (sec),
 *   onProgress(posSec, durationSec), onEnded(), label (e.g. 'Sample lesson'), downloadable
 */
export async function mountPlayer(el, o = {}) {
  el.innerHTML = html`
    <figure class="player" style="margin:0">
      <div class="frame">
        <video controls playsinline preload="metadata" ${raw(o.poster ? `poster="${esc(o.poster)}"` : '')}
          aria-label="${o.title || 'Lesson video'}"></video>
        <div class="fallback" hidden>
          <div>
            <p style="font-weight:600;margin-bottom:.5rem">This video can’t play right now.</p>
            <p class="small" style="margin:0;color:var(--text-on-ink-muted)">The full transcript is below, so you can still follow the lesson.</p>
          </div>
        </div>
      </div>
      <figcaption class="bar">
        <span>${raw(o.label ? `<span class="sample-badge" style="margin-right:.5rem">${esc(o.label)}</span>` : '')}<span data-status>${o.title || ''}</span></span>
        <span class="cluster" style="gap:.4rem">
          <button class="btn btn-sm" type="button" data-speed aria-pressed="false">Slower (0.75×)</button>
          <button class="btn btn-sm" type="button" data-cc aria-pressed="true" hidden>Captions on</button>
        </span>
      </figcaption>
    </figure>
    <div class="resume-note" hidden></div>
    <details class="transcript card card-tight" ${raw(o.openTranscript ? 'open' : '')}>
      <summary style="cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center">Transcript (français)</summary>
      <div data-transcript><p class="muted">No transcript yet.</p></div>
    </details>`;

  const video = el.querySelector('video');
  const fallback = el.querySelector('.fallback');
  const tBox = el.querySelector('[data-transcript]');
  const speedBtn = el.querySelector('[data-speed]');
  const ccBtn = el.querySelector('[data-cc]');
  const resumeNote = el.querySelector('.resume-note');
  let cues = [];
  let failed = false;

  const showFallback = () => {
    failed = true;
    fallback.hidden = false;
    video.removeAttribute('controls');
    el.querySelector('details.transcript').open = true;
  };

  // Captions: fetched as text and attached through a blob URL, which avoids
  // cross-origin <track> problems with signed storage URLs.
  if (o.captionsUrl) {
    try {
      const res = await fetch(o.captionsUrl);
      if (!res.ok) throw new Error('captions');
      const vtt = await res.text();
      cues = parseVtt(vtt);
      const track = document.createElement('track');
      Object.assign(track, { kind: 'captions', srclang: 'fr', label: 'Français', default: true });
      track.src = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
      video.append(track);
      ccBtn.hidden = false;
    } catch { /* transcript text below still works */ }
  }

  if (cues.length) {
    tBox.innerHTML = `<ol lang="fr">${cues.map((c, i) => html`<li data-i="${i}"><button type="button" data-t="${c.start}"><time>${clock(c.start)}</time><span>${c.text}</span></button></li>`).join('')}</ol>`;
  } else if (o.transcript) {
    tBox.innerHTML = `<div lang="fr">${o.transcript.split(/\n+/).map((p) => html`<p>${p}</p>`).join('')}</div>`;
  }

  tBox.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b || failed) return;
    video.currentTime = Number(b.dataset.t);
    video.play().catch(() => {});
  });

  speedBtn.addEventListener('click', () => {
    const slow = video.playbackRate === 1;
    video.playbackRate = slow ? 0.75 : 1;
    speedBtn.setAttribute('aria-pressed', String(slow));
  });
  ccBtn.addEventListener('click', () => {
    const t = video.textTracks[0];
    if (!t) return;
    const on = t.mode !== 'showing';
    t.mode = on ? 'showing' : 'hidden';
    ccBtn.setAttribute('aria-pressed', String(on));
    ccBtn.textContent = on ? 'Captions on' : 'Captions off';
  });

  let lastSaved = 0;
  const save = (force = false) => {
    if (!o.onProgress || failed || !video.duration) return;
    const now = Date.now();
    if (!force && now - lastSaved < 10000) return;
    lastSaved = now;
    o.onProgress(video.currentTime, video.duration);
  };

  let current = -1;
  video.addEventListener('timeupdate', () => {
    save();
    if (!cues.length) return;
    const i = cues.findIndex((c) => video.currentTime >= c.start && video.currentTime < c.end);
    if (i !== current) {
      tBox.querySelector(`li[data-i="${current}"]`)?.removeAttribute('aria-current');
      if (i >= 0) tBox.querySelector(`li[data-i="${i}"]`)?.setAttribute('aria-current', 'true');
      current = i;
    }
  });
  video.addEventListener('pause', () => save(true));
  video.addEventListener('ended', () => { save(true); o.onEnded?.(); });
  const onHide = () => save(true);
  window.addEventListener('pagehide', onHide);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && onHide());

  video.addEventListener('loadedmetadata', () => {
    const start = Number(o.startAt || 0);
    if (start > 3 && start < video.duration - 3) {
      video.currentTime = start;
      resumeNote.hidden = false;
      resumeNote.className = 'resume-note notice notice-info';
      resumeNote.style.marginTop = '0.75rem';
      resumeNote.innerHTML = html`<span>Picking up where you left off, at <strong class="num">${clock(start)}</strong>.</span> <button class="btn btn-quiet btn-sm" type="button">Start from the beginning</button>`;
      resumeNote.querySelector('button').addEventListener('click', () => { video.currentTime = 0; resumeNote.hidden = true; });
    }
  }, { once: true });
  video.addEventListener('error', showFallback);

  if (o.src) {
    video.src = o.src;
  } else {
    showFallback();
  }
  return { video, destroy: () => window.removeEventListener('pagehide', onHide) };
}
