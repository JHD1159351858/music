'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Music2, Pause, Play, X } from 'lucide-react'

// The performances in the Open Goldberg Variations release are CC0.
const pieces = [
  { title: '哥德堡变奏曲 · 咏叹调', file: 'goldberg-aria', source: 'Goldberg_Variations_01_Aria.ogg' },
  { title: '哥德堡变奏曲 · 第一变奏', file: 'goldberg-variation-1', source: 'Goldberg_Variations_02_Variatio_1_a_1_Clav.ogg' },
]
const day = 86_400_000
const MusicContext = createContext<{ piece: typeof pieces[number] | null; playing: boolean; failed: boolean; toggle: () => void } | null>(null)

export function MusicProvider({ children }: { children: ReactNode }) {
  const path = usePathname()
  const audio = useRef<HTMLAudioElement>(null)
  const [index, setIndex] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const [showPlayer, setShowPlayer] = useState(false)
  const autoPlay = useRef(true)

  useEffect(() => {
    if (path !== '/') return
    let timer: ReturnType<typeof setTimeout>
    function updatePiece() {
      const now = Date.now() + 8 * 3_600_000
      setIndex(Math.floor(now / day) % pieces.length)
      timer = setTimeout(updatePiece, day - now % day + 50)
    }
    updatePiece()
    return () => clearTimeout(timer)
  }, [path])

  useEffect(() => {
    const player = audio.current
    if (!player || index === null) return
    player.volume = .27
    if (autoPlay.current) void player.play().catch(() => {})
  }, [index])

  const pause = useCallback(() => {
    autoPlay.current = false
    audio.current?.pause()
  }, [])
  useEffect(() => {
    function duck(event: Event) {
      if (audio.current) audio.current.volume = (event as CustomEvent<boolean>).detail ? .07 : .27
    }
    window.addEventListener('zhiyin:practice-start', pause)
    window.addEventListener('zhiyin:assistant-speaking', duck)
    return () => {
      window.removeEventListener('zhiyin:practice-start', pause)
      window.removeEventListener('zhiyin:assistant-speaking', duck)
    }
  }, [pause])

  function toggle() {
    const player = audio.current
    if (!player) return
    if (!player.paused) { pause(); return }
    setFailed(false)
    autoPlay.current = true
    void player.play().catch(() => setFailed(true))
  }
  const piece = index === null ? null : pieces[index]
  return <MusicContext.Provider value={{ piece, playing, failed, toggle }}>
    {children}
    {piece && <audio ref={audio} src={'/home/music/' + piece.file + '.mp3'} preload="none" loop
      onPlaying={() => { setPlaying(true); setShowPlayer(true) }} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />}
    {path !== '/' && !path.startsWith('/practice/session/') && showPlayer && piece && <div className="fixed bottom-16 left-4 z-40 flex items-center rounded-full border border-primary/40 bg-card px-2 text-sm text-primary shadow">
      <button type="button" className="flex items-center gap-2 p-2" onClick={toggle} aria-label={playing ? '暂停背景音乐' : '继续播放背景音乐'}>{playing ? <Pause size={16}/> : <Play size={16}/>}背景音乐</button>
      <button type="button" className="p-2" aria-label="关闭背景音乐" onClick={() => { pause(); setShowPlayer(false) }}><X size={15}/></button>
    </div>}
  </MusicContext.Provider>
}

export function DailyMusic() {
  const state = useContext(MusicContext)
  if (!state?.piece) return null
  const { piece, playing, failed, toggle } = state
  const caption = '本日推荐 · 巴赫《' + piece.title + '》 · 钢琴 Kimiko Ishizaka'
  return <div className="journey-music" aria-label={caption}>
    <a href={'https://commons.wikimedia.org/wiki/File:' + piece.source} target="_blank" rel="noreferrer" title="演奏者与录音来源（CC0）" aria-label="查看演奏者与录音来源"><Music2 className="size-4 shrink-0" /></a>
    <span className="journey-music-window" title={caption}><span className="journey-music-track" data-playing={playing}><span>{caption}</span><span aria-hidden="true">{caption}</span></span></span>
    <button className="rounded-full p-2 hover:bg-primary/10" type="button" aria-label={playing ? '暂停首页音乐' : '播放首页音乐'} onClick={toggle}>{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
    {failed && <span role="status" className="text-xs">点击重试</span>}
  </div>
}
