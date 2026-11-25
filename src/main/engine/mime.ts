/** 音频后缀 → MIME 映射（key 统一小写、含前导点） */
const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.opus': 'audio/opus'
}

/** 图片后缀 → MIME 映射（key 统一小写、含前导点） */
const IMAGE_MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp'
}

/** 文件后缀 → MIME 映射（合并各类型表） */
const MIME_BY_EXT: Record<string, string> = {
  ...AUDIO_MIME_BY_EXT,
  ...IMAGE_MIME_BY_EXT
}

/** 提取文件后缀（含前导点、小写）；无后缀返回空串 */
function getExt(name: string): string {
  const idx = name.lastIndexOf('.')
  return idx >= 0 ? name.slice(idx).toLowerCase() : ''
}

/** 根据文件名后缀推断 MIME 类型；找不到返回 null */
export function inferMime(fileName: string): string | null {
  return MIME_BY_EXT[getExt(fileName)] ?? null
}
