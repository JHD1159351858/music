'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useUser } from '@/lib/user-context'

const preferenceEvent = 'zhiyin:voice-preference'
const speechEvent = 'zhiyin:assistant-speaking'
let currentReader: (() => void) | null = null

export function useAssistantVoice(visible: boolean) {
  const { user } = useUser()
  const key = user?.role === 'student' ? 'zhiyin:assistant-voice:' + user.id : ''
  const [enabled, setEnabled] = useState(true)
  const [supported, setSupported] = useState(false)
  const ready = useRef(false)
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const stop = useCallback(() => {
    if (currentReader !== stop) return
    currentReader = null
    utterance.current = null
    window.speechSynthesis.cancel()
    window.dispatchEvent(new CustomEvent(speechEvent, { detail: false }))
  }, [])
  useEffect(() => {
    let on = true
    try { on = localStorage.getItem(key) !== 'off' } catch { /* Optional on shared devices. */ }
    const supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window
    function sync() {
      ready.current = Boolean(key && on && supported && visible)
      setEnabled(on)
      if (!ready.current) stop()
    }
    function changed(event: Event) {
      const preference = (event as CustomEvent<{ key: string; on: boolean }>).detail
      if (preference.key === key) { on = preference.on; sync() }
    }
    setSupported(supported)
    sync()
    window.addEventListener(preferenceEvent, changed)
    return () => { ready.current = false; stop(); window.removeEventListener(preferenceEvent, changed) }
  }, [key, visible, stop])

  function toggle() {
    const next = !enabled
    try { localStorage.setItem(key, next ? 'on' : 'off') } catch { /* Current page still honors the switch. */ }
    window.dispatchEvent(new CustomEvent(preferenceEvent, { detail: { key, on: next } }))
  }
  function speak(answer: string) {
    if (!ready.current || !answer.trim()) return
    currentReader?.()
    const parts = answer.replace(/https?:\/\/\S+/g, '').match(/[^。！？；\n]{1,150}[。！？；]?/gu) ?? []
    if (!parts.length) return
    currentReader = stop
    let index = 0
    function next() {
      if (currentReader !== stop || !ready.current) return
      if (index === parts.length) {
        currentReader = null
        utterance.current = null
        window.dispatchEvent(new CustomEvent(speechEvent, { detail: false }))
        return
      }
      const part = new SpeechSynthesisUtterance(parts[index++])
      utterance.current = part
      part.lang = 'zh-CN'
      part.onstart = () => { if (utterance.current === part) window.dispatchEvent(new CustomEvent(speechEvent, { detail: true })) }
      part.onend = () => { if (utterance.current === part) next() }
      part.onerror = () => { if (utterance.current === part) stop() }
      window.speechSynthesis.speak(part)
    }
    next()
  }
  return { available: Boolean(key && supported), enabled, toggle, speak }
}
