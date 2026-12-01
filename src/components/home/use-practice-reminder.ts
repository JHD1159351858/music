'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

const idleTime = 5 * 60_000

export function watchIdle(delay: number, onIdle: () => void, onActivity?: () => void) {
  const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']
  let timer: number | undefined
  let lastActivity = 0

  function activity() {
    onActivity?.()
    lastActivity = Date.now()
    if (document.hidden) {
      window.clearTimeout(timer)
      timer = undefined
    } else if (timer === undefined) {
      timer = window.setTimeout(check, delay)
    }
  }

  function check() {
    timer = undefined
    if (document.hidden) return
    const remaining = delay - (Date.now() - lastActivity)
    if (remaining > 0) timer = window.setTimeout(check, remaining)
    else onIdle()
  }

  activity()
  for (const event of events) window.addEventListener(event, activity, { passive: true, capture: true })
  document.addEventListener('visibilitychange', activity)
  return () => {
    window.clearTimeout(timer)
    for (const event of events) window.removeEventListener(event, activity, true)
    document.removeEventListener('visibilitychange', activity)
  }
}

export function usePracticeReminder(userId: string, path: string, selectingScore: boolean) {
  const router = useRouter()
  const shownVisit = useRef(false)
  useEffect(() => {
    if (selectingScore || path.startsWith('/practice/session/') || shownVisit.current) return
    const marker = 'zhiyin-practiced:' + userId
    const reminder = 'zhiyin-reminded:' + userId
    let request: AbortController | undefined
    const today = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
    function alreadyDone() {
      try { return sessionStorage.getItem(marker) === today() || sessionStorage.getItem(reminder) === '1' }
      catch { return false }
    }
    async function check() {
      if (document.hidden || shownVisit.current || alreadyDone()) return
      const controller = new AbortController()
      request = controller
      try {
        const response = await fetch('/api/practice?latest_date=1', { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) return
        const result: { practice_date: string | null } = await response.json()
        if (controller.signal.aborted || result.practice_date === today() || alreadyDone()) return
        shownVisit.current = true
        stopWatching()
        try { sessionStorage.setItem(reminder, '1') } catch { /* Visits still work without browser storage. */ }
        toast('什么时候开始练琴呢主人', { description: '知音助教', action: { label: '去练琴', onClick: () => router.push('/practice') } })
      } catch { /* An unavailable history cannot confirm that practice is due. */ }
    }
    if (alreadyDone()) return
    const stopWatching = watchIdle(idleTime, () => void check(), () => request?.abort())
    return () => {
      stopWatching()
      request?.abort()
    }
  }, [userId, path, router, selectingScore])
}
