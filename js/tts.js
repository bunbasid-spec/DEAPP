/**
 * Sesli Telaffuz (Web Speech API) — iOS Safari & Masaüstü uyumlu
 * Öncelikli olarak doğal/gelişmiş Almanca (de-DE) ve Türkçe (tr-TR) sesleri seçer.
 */

let cachedVoices = [];
let speakingCallback = null;

function refreshVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  cachedVoices = window.speechSynthesis.getVoices() || [];
  return cachedVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.onvoiceschanged = () => {
    refreshVoices();
  };
}

export function isTtsSupported() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function onSpeakingChange(fn) {
  speakingCallback = fn;
}

export function listGermanVoices() {
  const voices = refreshVoices();
  return voices
    .filter((v) => String(v.lang || '').toLowerCase().startsWith('de'))
    .sort((a, b) => scoreGermanVoice(b) - scoreGermanVoice(a));
}

function scoreGermanVoice(voice) {
  const name = String(voice.name || '').toLowerCase();
  const lang = String(voice.lang || '').toLowerCase();
  let score = 0;
  if (lang === 'de-de') score += 30;
  if (voice.localService) score += 10;
  if (name.includes('enhanced') || name.includes('premium') || name.includes('siri') || name.includes('natural')) {
    score += 40;
  }
  if (name.includes('anna') || name.includes('helena') || name.includes('petra') || name.includes('markus') || name.includes('viktor') || name.includes('google deutsch')) {
    score += 20;
  }
  return score;
}

function pickVoice(lang, preferredVoiceUri = '') {
  const voices = refreshVoices();
  if (!voices.length) return null;

  if (preferredVoiceUri && lang.toLowerCase().startsWith('de')) {
    const chosen = voices.find((v) => v.voiceURI === preferredVoiceUri);
    if (chosen) return chosen;
  }

  const target = lang.toLowerCase();
  const exactPrefix = target.slice(0, 2);

  const matching = voices.filter((v) => String(v.lang || '').toLowerCase().startsWith(exactPrefix));
  if (!matching.length) return null;

  if (exactPrefix === 'de') {
    matching.sort((a, b) => scoreGermanVoice(b) - scoreGermanVoice(a));
    return matching[0];
  }

  const trExact = matching.find((v) => String(v.lang || '').toLowerCase() === 'tr-tr');
  return trExact || matching[0];
}

export function stopSpeaking() {
  if (!isTtsSupported()) return;
  window.speechSynthesis.cancel();
  if (speakingCallback) speakingCallback(null);
}

export function speak(text, lang = 'de-DE', rate = 1.0, preferredVoiceUri = '', token = 'default') {
  if (!isTtsSupported() || !text) return false;

  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(text));
    utter.lang = lang;
    utter.rate = Math.max(0.5, Math.min(1.5, Number(rate) || 1.0));
    utter.pitch = 1.0;

    const voice = pickVoice(lang, preferredVoiceUri);
    if (voice) utter.voice = voice;

    utter.onstart = () => {
      if (speakingCallback) speakingCallback(token);
    };
    utter.onend = () => {
      if (speakingCallback) speakingCallback(null);
    };
    utter.onerror = () => {
      if (speakingCallback) speakingCallback(null);
    };

    window.speechSynthesis.speak(utter);
    return true;
  } catch (_e) {
    if (speakingCallback) speakingCallback(null);
    return false;
  }
}
