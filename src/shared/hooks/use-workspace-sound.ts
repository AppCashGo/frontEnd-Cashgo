import { useState } from 'react'

const preferenceKey = 'cashgo-workspace-sound'
let audioContext: AudioContext | undefined
let fallbackSoundEnabled = true

const chimes = {
  preview: { notes: [523.25, 659.25], step: 0.075, type: 'sine', volume: 0.038 },
  signIn: { notes: [392, 523.25, 659.25], step: 0.07, type: 'sine', volume: 0.042 },
  sale: { notes: [783.99, 1046.5, 1318.51], step: 0.061, type: 'triangle', volume: 0.038 },
  payment: { notes: [587.33, 880], step: 0.085, type: 'triangle', volume: 0.036 },
  purchase: { notes: [440, 587.33, 698.46], step: 0.068, type: 'sine', volume: 0.042 },
  cashClose: { notes: [659.25, 523.25, 392], step: 0.07, type: 'sine', volume: 0.045 },
  notification: { notes: [659.25, 880, 1174.66], step: 0.095, type: 'sine', volume: 0.055 },
} as const

type Chime = keyof typeof chimes

function readSoundEnabled() {
  try {
    return window.localStorage.getItem(preferenceKey) !== 'off'
  } catch {
    return fallbackSoundEnabled
  }
}

function getAudioContext() {
  try {
    const audioWindow = window as Window & { webkitAudioContext?: typeof AudioContext }
    const Audio = window.AudioContext ?? audioWindow.webkitAudioContext
    if (!Audio) return undefined

    if (!audioContext || audioContext.state === 'closed') audioContext = new Audio()
    return audioContext
  } catch {
    return undefined
  }
}

export function prepareWorkspaceSound() {
  if (!readSoundEnabled()) return
  const context = getAudioContext()
  if (context?.state === 'suspended') void context.resume().catch(() => undefined)
}

export function playWorkspaceSound(chime: Chime = 'preview') {
  if (!readSoundEnabled()) return
  const context = getAudioContext()
  if (!context) return

  try {
    const play = () => {
      if (!readSoundEnabled()) return
      const { notes, step, type, volume } = chimes[chime]
      const startTime = context.currentTime + 0.015
      for (const [index, frequency] of notes.entries()) {
        const start = startTime + index * step
        const tone = context.createOscillator()
        const gain = context.createGain()
        tone.type = type
        tone.frequency.setValueAtTime(frequency, start)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.012)
        gain.gain.exponentialRampToValueAtTime(volume * 0.42, start + 0.055)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16)
        tone.connect(gain).connect(context.destination)
        tone.start(start)
        tone.stop(start + 0.18)
      }
    }

    if (context.state === 'running') play()
    else void context.resume().then(play).catch(() => undefined)
  } catch {
    // Sound is optional when audio is unavailable.
  }
}

export function playSignInSound() {
  playWorkspaceSound('signIn')
}

export function useWorkspaceSound() {
  const [soundEnabled, setSoundEnabled] = useState(readSoundEnabled)

  function toggleSound() {
    const next = !soundEnabled
    setSoundEnabled(next)
    fallbackSoundEnabled = next
    try {
      window.localStorage.setItem(preferenceKey, next ? 'on' : 'off')
    } catch {
      // The control still works for the current page.
    }
    if (next) playWorkspaceSound()
  }

  function playSound() {
    if (soundEnabled) playWorkspaceSound()
  }

  return { soundEnabled, toggleSound, playSound }
}
