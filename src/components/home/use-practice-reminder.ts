'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

const idleTime = 5 * 60_000

export function usePracticeReminder(userId: string, path: string) {
  const router = useRouter()
  const shownVisit = useRef(false)
  useEffect(() => {
    if (path.startsWith('/practice/session/') || shownVisit.current) return
    const marker = 'zhiyin-practiced:' + userId
    const reminder = 'zhiyin-reminded:' + userId
    let timer: ReturnType<typeof setTimeout>
    let request: AbortController | undefined
    let lastActivity = 0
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
        try { sessionStorage.setItem(reminder, '1') } catch { /* Visits still work without browser storage. */ }
        toast('什么时候开始练琴呢主人', { description: '知音助教', action: { label: '去练琴', onClick: () => router.push('/practice') } })
      } catch { /* An unavailable history cannot confirm that practice is due. */ }
    }
    function activity(event?: Event) {
      request?.abort()
      // Coalesce high-frequency movement while preserving the full idle interval.
      const now = Date.now()
      if (event?.type === 'pointermove' && now - lastActivity < 700) { lastActivity = now; return }
      lastActivity = now
      clearTimeout(timer)
      if (!document.hidden && !shownVisit.current) timer = setTimeout(whenIdle, idleTime)
    }
    function whenIdle() {
      const remaining = idleTime - (Date.now() - lastActivity)
      if (remaining > 0) timer = setTimeout(whenIdle, remaining)
      else void check()
    }
    if (alreadyDone()) return
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']
    activity()
    for (const event of events) window.addEventListener(event, activity, { passive: true, capture: true })
    document.addEventListener('visibilitychange', activity)
    return () => {
      clearTimeout(timer)
      request?.abort()
      for (const event of events) window.removeEventListener(event, activity, true)
      document.removeEventListener('visibilitychange', activity)
    }
  }, [userId, path, router])
}
