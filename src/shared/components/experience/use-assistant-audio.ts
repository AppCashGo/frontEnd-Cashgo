import { useCallback, useEffect, useRef, useState } from 'react'
import { getApiErrorMessage } from '@/shared/services/api-client'
import { transcribeAssistantAudio } from './assistant-api'

export const assistantRecordingSeconds = 20
const maxAudioBytes = 1024 * 1024
const recordingFormats = [
  { mime: 'audio/webm', extension: 'webm' },
  { mime: 'audio/mp4', extension: 'mp4' },
  { mime: 'audio/ogg', extension: 'ogg' },
]

type AudioStatus = 'idle' | 'requesting' | 'recording' | 'transcribing'
type Recording = {
  controller: AbortController
  stream?: MediaStream
  recorder?: MediaRecorder
  timer?: number
}

function releaseMicrophone(recording: Recording) {
  window.clearTimeout(recording.timer)
  recording.stream?.getTracks().forEach((track) => track.stop())
}

export function useAssistantAudio(enabled: boolean, onTranscript: (text: string) => void) {
  const current = useRef<Recording | null>(null)
  const [status, setStatus] = useState<AudioStatus>('idle')
  const [error, setError] = useState('')

  const discard = useCallback(() => {
    const recording = current.current
    if (!recording) return
    current.current = null
    recording.controller.abort()
    if (recording.recorder?.state === 'recording') recording.recorder.stop()
    releaseMicrophone(recording)
  }, [])

  useEffect(() => discard, [discard])
  useEffect(() => {
    if (enabled) return
    discard()
    setError('')
    setStatus('idle')
  }, [discard, enabled])

  function cancel() {
    discard()
    setError('')
    setStatus('idle')
  }

  function stop() {
    const recorder = current.current?.recorder
    if (recorder?.state === 'recording') recorder.stop()
  }

  async function start() {
    if (!enabled || current.current) return
    setError('')
    const format = typeof MediaRecorder === 'undefined' ? undefined
      : recordingFormats.find(({ mime }) => MediaRecorder.isTypeSupported(mime))
    if (!format || !navigator.mediaDevices?.getUserMedia) {
      setError('El micrófono no está disponible en este navegador. Puedes escribir tu pregunta.')
      return
    }
    const { mime, extension } = format

    const recording: Recording = { controller: new AbortController() }
    current.current = recording
    setStatus('requesting')
    try {
      recording.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } })
      if (current.current !== recording) {
        releaseMicrophone(recording)
        return
      }
      const recorder = new MediaRecorder(recording.stream, { mimeType: mime, audioBitsPerSecond: 32_000 })
      recording.recorder = recorder
      const chunks: Blob[] = []

      recorder.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recorder.onerror = () => {
        if (current.current !== recording) return
        cancel()
        setError('El micrófono se interrumpió. Intenta grabar de nuevo.')
      }
      const finish = async () => {
        releaseMicrophone(recording)
        if (current.current !== recording) return
        const audio = new Blob(chunks, { type: mime })
        if (!audio.size || audio.size > maxAudioBytes) {
          cancel()
          setError('No pudimos usar la grabación. Intenta con un audio de máximo 1 MB.')
          return
        }
        setStatus('transcribing')
        try {
          const { text } = await transcribeAssistantAudio(audio, extension, recording.controller.signal)
          if (current.current === recording) onTranscript(text)
        } catch (err) {
          if (current.current === recording) setError(getApiErrorMessage(err, 'No se pudo transcribir el audio.'))
        } finally {
          if (current.current === recording) {
            current.current = null
            setStatus('idle')
          }
        }
      }

      recorder.onstop = () => { void finish() }
      recorder.start()
      setStatus('recording')
      recording.timer = window.setTimeout(stop, assistantRecordingSeconds * 1000)
    } catch (err) {
      if (current.current !== recording) return
      cancel()
      setError(err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'Permite el acceso al micrófono en el navegador para grabar.'
        : 'No se pudo abrir el micrófono. Puedes escribir tu pregunta.')
    }
  }

  return { status, error, start, stop, cancel }
}
