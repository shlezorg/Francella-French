// French pronunciation through the browser's built-in speech synthesis.
// Works offline on most phones; if no French voice exists we say so plainly.

let voicesReady;
function loadVoices() {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  voicesReady ||= new Promise((resolve) => {
    const have = speechSynthesis.getVoices();
    if (have.length) return resolve(have);
    speechSynthesis.addEventListener('voiceschanged', () => resolve(speechSynthesis.getVoices()), { once: true });
    setTimeout(() => resolve(speechSynthesis.getVoices()), 1500);
  });
  return voicesReady;
}

export const canSpeak = () => 'speechSynthesis' in window;

/** Speak French text. Resolves false if the device has no speech support. */
export async function speakFrench(text, { rate = 0.85 } = {}) {
  if (!canSpeak()) return false;
  const voices = await loadVoices();
  const fr = voices.find((v) => v.lang === 'fr-FR') || voices.find((v) => v.lang?.startsWith('fr'));
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'fr-FR';
  u.rate = rate;
  if (fr) u.voice = fr;
  speechSynthesis.speak(u);
  return true;
}
