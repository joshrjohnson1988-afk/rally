import { useEffect, useRef, useState } from 'react'
import { transcribeAudio } from '../capture/client.ts'
import { browserSpeechAvailable, MIC_COPY, recordingMime, setSpeakEnabled, speakEnabled, VOICE_AUDIO_STUB, VOICE_MAX_MS, VOICE_START, VOICE_STUB } from '../capture/voice.ts'
import { Icon } from './Icon.tsx'

interface SpeechRec {
  lang: string
  continuous: boolean
  start: () => void
  stop: () => void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: () => void
  onend: () => void
}

export function VoiceButton({ onText, testId = 'voice-mic', gate, startSignal = 0, autoStart = true, showCost = true }: { onText: (text: string, costUsd?: number) => void; testId?: string; gate?: () => boolean; startSignal?: number; autoStart?: boolean; showCost?: boolean }) {
  const [phase, setPhase] = useState<'idle' | 'recording' | 'working'>('idle')
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const [speak, setSpeak] = useState(speakEnabled)
  const [cost, setCost] = useState<number | null>(null)
  const stopRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!autoStart || sessionStorage.getItem(VOICE_START) !== '1') return
    sessionStorage.removeItem(VOICE_START)
    void start().catch((caught: Error) => setError(caught.message))
  }, [startSignal, autoStart])
  useEffect(() => {
    if (phase !== 'recording') return
    const started = Date.now()
    const timer = window.setInterval(() => {
      const elapsed = Math.min(60, Math.floor((Date.now() - started) / 1000))
      setSeconds(elapsed)
      if (elapsed >= 60) stopRef.current?.()
    }, 250)
    return () => window.clearInterval(timer)
  }, [phase])

  async function start() {
    setError('')
    if (gate && !gate()) return
    const stub = sessionStorage.getItem(VOICE_STUB)
    if (stub) {
      sessionStorage.removeItem(VOICE_STUB)
      onText(stub)
      return
    }
    if (sessionStorage.getItem(VOICE_AUDIO_STUB) === '1') {
      setPhase('working')
      try {
        const heard = await transcribeAudio('QQ==', 'audio/mp4')
        if (heard.usage?.estimatedUsd != null) setCost(heard.usage.estimatedUsd)
        onText(heard.text, heard.usage?.estimatedUsd)
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Transcription failed.')
      } finally {
        setPhase('idle')
      }
      return
    }
    if (browserSpeechAvailable()) {
      await hearInBrowser()
      return
    }
    await recordClip()
  }

  async function hearInBrowser() {
    const Host = (window as Window & { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
      ?? (window as Window & { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition
    if (!Host) {
      await recordClip()
      return
    }
    setPhase('recording')
    setSeconds(0)
    const transcript = await new Promise<string>((resolve, reject) => {
      const rec = new Host()
      rec.lang = 'en-US'
      rec.continuous = false
      let heard = ''
      const limit = window.setTimeout(() => rec.stop(), VOICE_MAX_MS)
      stopRef.current = () => rec.stop()
      rec.onresult = (event) => {
        heard = [...Array(event.results.length)].map((_, index) => event.results[index]?.[0]?.transcript ?? '').join(' ').trim()
      }
      rec.onerror = () => { window.clearTimeout(limit); reject(new Error('Voice capture failed. Type it instead.')) }
      rec.onend = () => { window.clearTimeout(limit); resolve(heard) }
      rec.start()
    }).finally(() => { stopRef.current = null; setPhase('idle') })
    if (!transcript.trim()) throw new Error('No speech was heard.')
    onText(transcript.trim())
  }

  async function recordClip() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setError('The microphone did not open. Allow the microphone for Rally, or type the note.')
      return
    }
    const mime = recordingMime()
    const rec = new MediaRecorder(stream, { mimeType: mime })
    const chunks: Blob[] = []
    rec.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
    setPhase('recording')
    setSeconds(0)
    const blob = await new Promise<Blob>((resolve) => {
      const limit = window.setTimeout(() => rec.stop(), VOICE_MAX_MS)
      stopRef.current = () => rec.stop()
      rec.onstop = () => { window.clearTimeout(limit); resolve(new Blob(chunks, { type: mime })) }
      rec.start()
    })
    stopRef.current = null
    stream.getTracks().forEach((track) => track.stop())
    chunks.length = 0
    setPhase('working')
    try {
      const base64 = await blobToBase64(blob)
      const heard = await transcribeAudio(base64, mime.split(';')[0] || 'audio/mp4')
      if (heard.usage?.estimatedUsd != null) setCost(heard.usage.estimatedUsd)
      onText(heard.text, heard.usage?.estimatedUsd)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Transcription failed.')
    } finally {
      setPhase('idle')
    }
  }

  const label = phase === 'recording' ? `Stop · 0:${String(seconds).padStart(2, '0')}` : phase === 'working' ? 'Transcribing' : 'Voice'
  return (
    <div className="voice-box">
      <button type="button" className="btn btn-soft" data-testid={testId} onClick={() => { if (phase === 'recording') stopRef.current?.(); else void start().catch((caught: Error) => setError(caught.message)) }}>
        <Icon name="voice" size={16} /> {label}
      </button>
      {phase === 'recording' ? <p className="voice-live" data-testid="voice-recording" role="status">Recording. Tap to stop. Stops at 60 seconds.</p> : null}
      <p className="fine">{MIC_COPY}</p>
      <label className="check">
        <input type="checkbox" checked={speak} onChange={(event) => { setSpeak(event.target.checked); setSpeakEnabled(event.target.checked) }} />
        Speak questions aloud
      </label>
      {showCost && cost != null ? <p className="muted" data-testid="voice-cost">This transcription cost ${cost < 0.01 ? cost.toFixed(4) : cost.toFixed(2)}.</p> : null}
      {error ? <p className="error">{error}</p> : null}
    </div>
  )
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const value = String(reader.result ?? '')
      resolve(value.slice(value.indexOf(',') + 1))
    }
    reader.onerror = () => reject(new Error('The recording could not be read.'))
    reader.readAsDataURL(blob)
  })
}
