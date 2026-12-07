'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { BarChart3, BookOpen, ClipboardList, FileMusic, House, LogOut, Map, MessagesSquare, Compass, Music2, UserRound } from 'lucide-react'
import { useUser } from '@/lib/user-context'
import { UserProfile } from '@/components/auth/user-profile'
import { PianoTransition } from './piano-transition'
import { playModuleNote } from './module-note'
import { NoteBurst } from './note-burst'
import { cn } from '@/lib/utils'

const navigation = [
  { href: '/', label: '知音首页', icon: House },
  { href: '/practice', label: '琴谱与练习', icon: BookOpen },
  { href: '/analysis', label: '乐谱分析', icon: FileMusic },
  { href: '/tasks', label: '练习任务与评阅', icon: ClipboardList },
  { href: '/community', label: '练琴社区', icon: MessagesSquare },
  { href: '/map', label: '音乐史地图', icon: Map },
  { href: '/stats', label: '练琴数据', icon: BarChart3 },
]

export function StudentShell({ children, onNavigate }: { children: React.ReactNode; onNavigate?: (href: string) => void }) {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useUser()
  const [error, setError] = useState('')
  const [backgrounds, setBackgrounds] = useState<Record<string, 'ready' | 'failed'>>({})
  const modulePath = `/${pathname.split('/')[1]}`
  const background = navigation.some(item => item.href !== '/' && item.href === modulePath) ? `/backgrounds/piano${modulePath}.png` : null
  const backgroundState = background ? backgrounds[background] : 'ready'
  const [menuOpen, setMenuOpen] = useState(false)
  const [previewKey, setPreviewKey] = useState<number | null>(null)
  const [dockEdge, setDockEdge] = useState<'left' | 'right' | 'top' | 'bottom' | null>('left')
  const dock = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; centerX: number; centerY: number; moved: boolean } | null>(null)
  function startDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || !dock.current) return
    const box = (dockEdge ? event.currentTarget : dock.current).getBoundingClientRect()
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, centerX: box.left + box.width / 2, centerY: box.top + box.height / 2, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId || !dock.current) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.moved && Math.hypot(dx, dy) < 6) return
    if (!start.moved && dockEdge) {
      setDockEdge(null)
      setMenuOpen(false)
    }
    start.moved = true
    dock.current.style.setProperty('--orbit-x', `${start.centerX + dx}px`)
    dock.current.style.setProperty('--orbit-y', `${start.centerY + dy}px`)
  }
  function finishDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    if (!start.moved) {
      setMenuOpen(open => !open)
      return
    }
    const edges = [
      ['left', event.clientX], ['right', document.documentElement.clientWidth - event.clientX],
      ['top', event.clientY], ['bottom', window.innerHeight - event.clientY],
    ] as const
    const [edge, distance] = edges.reduce((nearest, candidate) => candidate[1] < nearest[1] ? candidate : nearest)
    if (distance <= 32) {
      setDockEdge(edge)
      setMenuOpen(false)
    }
  }
  const isMap = pathname === '/map'
  useEffect(() => {
    if (!background || backgroundState) return
    let active = true
    const image = new window.Image()
    image.fetchPriority = 'high'
    image.src = background
    const finish = (state: 'ready' | 'failed') => {
      if (active) setBackgrounds(current => ({ ...current, [background]: state }))
    }
    void image.decode().then(() => finish('ready'), () => finish('failed'))
    return () => { active = false }
  }, [background, backgroundState])
  async function leave() {
    try { await logout(); router.replace('/') }
    catch (failure: unknown) { setError(failure instanceof Error ? failure.message : '退出登录失败，请重试。') }
  }
  function login() {
    if (onNavigate) onNavigate(pathname)
    else router.push(`/?login=1&next=${encodeURIComponent(pathname + window.location.search)}`)
  }
  return <div className={cn('concert-student', isMap && 'concert-student-map')}>
    <div ref={dock} className="concert-orbit" data-open={menuOpen} data-edge={dockEdge ?? undefined}
      onPointerEnter={event => { if (dockEdge && event.pointerType === 'mouse' && !drag.current) setMenuOpen(true) }}
      onPointerLeave={event => { if (dockEdge && event.pointerType === 'mouse' && !drag.current) setMenuOpen(false) }}
      onKeyDown={event => {
        if (event.key === 'Escape' && menuOpen) { setMenuOpen(false); menuButton.current?.focus() }
      }}>
      <button type="button" ref={menuButton} className="concert-orbit-toggle" aria-label="课堂导航菜单" aria-controls="classroom-navigation" aria-expanded={menuOpen} title={dockEdge ? '移入或点击展开，按住拖动导航' : '点击展开或收起，按住拖动导航'}
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishDrag}
        onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) drag.current = null }}
        onClick={event => { if (event.detail === 0) setMenuOpen(open => !open) }}>
        {menuOpen ? <span className="concert-orbit-keys" aria-hidden="true">{navigation.map((item, index) =>
          <i key={item.href} style={{ '--key-step': index } as CSSProperties} data-pressed={previewKey === index || undefined} />
        )}</span> : <Compass aria-hidden="true" />}<span>{menuOpen ? '课堂导航' : '导航'}</span>
      </button>
      <nav id="classroom-navigation" aria-label="课堂导航" hidden={!menuOpen} className="concert-orbit-links">{navigation.map((item, index) => {
        const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
        const angle = 2 * Math.PI * index / navigation.length
        const position = { left: (50 + 34 * Math.sin(angle)).toFixed(3) + '%', top: (47 - 34 * Math.cos(angle)).toFixed(3) + '%', '--key-step': index } as CSSProperties
        return <Link key={item.href} href={item.href} style={position} aria-current={active ? 'page' : undefined}
          onPointerEnter={() => setPreviewKey(index)} onPointerLeave={() => setPreviewKey(null)}
          onFocus={() => setPreviewKey(index)} onBlur={() => setPreviewKey(null)} onClick={event => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
          void playModuleNote(index)
          if (onNavigate) { event.preventDefault(); onNavigate(item.href) }
        }}><span className="concert-orbit-icon"><item.icon aria-hidden="true" /><NoteBurst /></span><span className="concert-orbit-label">{item.label}</span></Link>
      })}</nav>
    </div>
    <header className="concert-mobile-header"><Link href="/" className="flex items-center gap-2 font-serif text-lg"><Music2 className="size-5 text-primary" />知音</Link><div className="flex items-center gap-1">{user ? <><UserProfile user={user}><button aria-label="我的资料" className="grid size-11 place-items-center text-muted-foreground"><UserRound className="size-5" /></button></UserProfile><button aria-label="退出登录" onClick={() => void leave()} className="grid size-11 place-items-center text-muted-foreground"><LogOut className="size-5" /></button></> : <button onClick={login} className="min-h-11 text-sm text-primary">登录课堂</button>}</div>{error && <p role="alert" className="basis-full text-xs text-destructive">{error}</p>}</header>
    <main className="concert-main" data-module={pathname.split('/')[1]} data-background={backgroundState} aria-busy={!backgroundState}>
      {backgroundState && <PianoTransition key={modulePath} />}
      <div key={modulePath} className="concert-content" data-chapter={backgroundState && pathname === modulePath ? '' : undefined}>{backgroundState ? children : <div role="status" className="grid min-h-[50dvh] place-items-center text-sm text-muted-foreground">正在准备页面…</div>}</div>
    </main>
  </div>
}
