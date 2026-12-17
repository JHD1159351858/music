'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

/**
 * 浏览器 MediaRecorder 录出的 WebM 常缺 Duration 元数据，duration 读成 Infinity，
 * 进度条就拖不动。这里先 seek 到一个极大时间点逼浏览器扫描出真实长度，再回到开头；
 * 新录音已在上传前补写 Duration，这里只是兜底老文件。
 */
function repairSeekable(audio: HTMLAudioElement, onReady: () => void) {
  if (audio.duration !== Number.POSITIVE_INFINITY) {
    onReady()
    return () => {}
  }
  const settle = () => {
    if (audio.duration === Number.POSITIVE_INFINITY) return
    audio.removeEventListener('durationchange', settle)
    audio.currentTime = 0
    onReady()
  }
  audio.addEventListener('durationchange', settle)
  try { audio.currentTime = 1e101 } catch { onReady() }
  return () => audio.removeEventListener('durationchange', settle)
}

export function RecordAudioPlayer({ src, label, className }: { src: string; label?: string; className?: string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    const audio = audioRef.current
    if (!audio) return
    let cleanup = () => {}
    const handleLoaded = () => { cleanup = repairSeekable(audio, () => {}) }
    audio.addEventListener('loadedmetadata', handleLoaded)
    if (audio.readyState >= 1) handleLoaded()
    return () => {
      audio.removeEventListener('loadedmetadata', handleLoaded)
      cleanup()
    }
  }, [src])

  return (
    <div className="space-y-1">
      <audio
        ref={audioRef}
        key={src}
        controls
        preload="none"
        src={src}
        aria-label={label}
        className={cn('h-8 w-full min-w-52', className)}
        onError={() => setFailed(true)}
      />
      {failed && <p className="text-xs text-destructive">录音加载失败，文件可能已被清理，请让学生重新上传。</p>}
    </div>
  )
}
