import fixWebmDuration from 'fix-webm-duration'

/**
 * MediaRecorder 生成的 WebM 不写 Duration，播放器把时长读成 Infinity，进度条无法拖动。
 * 上传前补写 Duration 元数据；mp4（Safari）自带时长，失败时保留原文件不阻断保存。
 */
export async function withSeekableDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob.size || durationMs <= 0) return blob
  if (!blob.type.includes('webm')) return blob
  try {
    return await fixWebmDuration(blob, Math.round(durationMs), { logger: false })
  } catch {
    return blob
  }
}
