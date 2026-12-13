"use client";
/*
 * Voice, with the browser's own speech recognition and speech synthesis (free, on the device).
 * TODO(production speech-to-text): browsers differ a lot (Firefox has no recognition; Chrome sends
 * audio to Google). For consistent accuracy in English, French and Moroccan Arabic, stream the
 * microphone to Amazon Transcribe (streaming API, e.g. through a signed WebSocket from a server
 * route). See README "Voice".
 */

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: (e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function SR(): (new () => Rec) | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}
export const hasRecognition = () => !!SR();
export const hasSynthesis = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function recognizer(lang: string): Rec | null {
  const C = SR();
  if (!C) return null;
  const r = new C();
  r.lang = lang;
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  return r;
}

// ---------------------------------------------------------------- reading aloud

let unlocked = false;
/**
 * Call inside a tap handler (Send, Mic). Mobile Safari and Chrome only allow speech that a user
 * gesture started, and the answer arrives later, after the network call: an empty utterance spoken
 * during the tap unlocks speech for the page.
 */
export function unlockSpeech() {
  if (!hasSynthesis() || unlocked) return;
  const u = new SpeechSynthesisUtterance("");
  u.volume = 0;
  speechSynthesis.speak(u);
  unlocked = true;
}

let voices: SpeechSynthesisVoice[] = [];
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  voices = speechSynthesis.getVoices();
  if (voices.length) return Promise.resolve(voices);
  // Chrome fills the list later and announces it with voiceschanged.
  return new Promise((done) => {
    const ready = () => {
      voices = speechSynthesis.getVoices();
      done(voices);
    };
    speechSynthesis.addEventListener("voiceschanged", ready, { once: true });
    setTimeout(ready, 1500);
  });
}

/** A voice for the language: exact match (ar-MA), then the same language (any ar), local voices first. */
function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const base = lang.split("-")[0].toLowerCase();
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  const rank = (v: SpeechSynthesisVoice) => (v.localService ? 0 : 1) + (v.default ? 0 : 0.5);
  const exact = voices.filter((v) => norm(v) === lang.toLowerCase()).sort((a, b) => rank(a) - rank(b));
  const same = voices.filter((v) => norm(v).split("-")[0] === base).sort((a, b) => rank(a) - rank(b));
  return exact[0] || same[0];
}

/** Sentences, with long ones cut at commas: Chrome stops a single utterance after about 15 seconds. */
function chunks(text: string): string[] {
  const out: string[] = [];
  for (const s of text.replace(/·/g, ",").replace(/\s+/g, " ").split(/(?<=[.!?؟…])\s+/)) {
    if (s.length <= 180) {
      if (s.trim()) out.push(s.trim());
      continue;
    }
    let cur = "";
    for (const part of s.split(/(?<=[,;،:])\s+/)) {
      if ((cur + " " + part).length > 180 && cur) {
        out.push(cur.trim());
        cur = part;
      } else cur += " " + part;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out;
}

let turn = 0;
/** Reads the text aloud, sentence by sentence, in the given language. A new call or stopSpeaking() interrupts it. */
export async function speak(text: string, lang: string) {
  if (!hasSynthesis()) return;
  const mine = ++turn;
  speechSynthesis.cancel();
  await loadVoices();
  if (mine !== turn) return;
  const voice = pickVoice(lang);
  for (const part of chunks(text)) {
    const u = new SpeechSynthesisUtterance(part);
    u.lang = voice?.lang || lang;
    if (voice) u.voice = voice;
    u.rate = 1;
    speechSynthesis.speak(u); // queued: each sentence starts when the previous one ends
  }
}

export function stopSpeaking() {
  turn++;
  if (hasSynthesis()) speechSynthesis.cancel();
}
