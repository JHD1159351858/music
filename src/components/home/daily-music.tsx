'use client'

import { useEffect, useRef, useState } from 'react'
import { Music2, Pause, Play } from 'lucide-react'

const pieces = [
  { title: '晨光阶梯', file: 'morning-steps' },
  { title: '窗边的灯', file: 'lanterns' },
  { title: '雨后小径', file: 'after-rain' },
]
const day = 86_400_000
const beijingOffset = 8 * 3_600_000

export function DailyMusic() {
  const audio = useRef<HTMLAudioElement>(null)
  const pausedByUser = useRef(false)
  const [index, setIndex] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function sync() {
      const now = Date.now() + beijingOffset
      setIndex(Math.floor(now / day) % pieces.length)
      timer = setTimeout(sync, day - now % day + 50)
    }
    sync()
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    const player = audio.current
    if (!player || index === null) return
    setFailed(false)
    player.volume = 0.27
    if (!pausedByUser.current) void player.play().catch(() => {})
    return () => player.pause()
  }, [index])

  function toggle() {
    const player = audio.current
    if (!player) return
    pausedByUser.current = !player.paused
    if (player.paused) {
      setFailed(false)
      void player.play().catch(() => setFailed(true))
    } else player.pause()
  }
  if (index === null) return null
  const piece = pieces[index]
  const caption = '本日推荐歌曲 · ' + piece.title + ' · 知音原创'
  return <div className="journey-music" aria-label={caption}>
    <audio ref={audio} src={'/home/music/' + piece.file + '.mp3'} loop onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
    <Music2 className="size-4 shrink-0" aria-hidden="true" />
    <span className="journey-music-window" title={caption}><span className="journey-music-track" data-playing={playing}><span>{caption}</span><span aria-hidden="true">{caption}</span></span></span>
    <button className="rounded-full p-2 hover:bg-primary/10" type="button" aria-label={playing ? '暂停首页音乐' : '播放首页音乐'} title={playing ? '暂停首页音乐' : '播放首页音乐'} onClick={toggle}>{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
    {failed && <span role="status" className="text-xs">点击重试</span>}
  </div>
}
