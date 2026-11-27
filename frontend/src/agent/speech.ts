/** Web Speech helpers: ru-RU dictation and read-aloud. Both degrade silently when unsupported. */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecognition = any

export function speechRecognitionSupported(): boolean {
  const w = window as unknown as Record<string, unknown>
  return typeof window !== 'undefined' && !!(w.SpeechRecognition || w.webkitSpeechRecognition)
}

export function startDictation(
  lang: string,
  onText: (text: string, final: boolean) => void,
  onEnd: () => void,
): () => void {
  const w = window as unknown as Record<string, new () => AnyRecognition>
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Ctor) {
    onEnd()
    return () => {}
  }
  const rec: AnyRecognition = new Ctor()
  rec.lang = lang
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 1
  rec.onresult = (e: AnyRecognition) => {
    let text = ''
    let final = false
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript
      if (e.results[i].isFinal) final = true
    }
    onText(text, final)
  }
  rec.onerror = () => onEnd()
  rec.onend = () => onEnd()
  try {
    rec.start()
  } catch {
    onEnd()
  }
  return () => {
    try {
      rec.stop()
    } catch {
      /* already stopped */
    }
  }
}

export function speak(text: string, lang = 'ru-RU', onEnd?: () => void): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
    onEnd?.()
    return () => {}
  }
  const synth = window.speechSynthesis
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang
  u.rate = 0.98
  const voice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith(lang.slice(0, 2)))
  if (voice) u.voice = voice
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  synth.speak(u)
  return () => synth.cancel()
}

export const speechSynthesisSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window
