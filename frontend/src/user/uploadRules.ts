/** Client-side upload checks (the server enforces the same rules and is authoritative). */
export const MAX_UPLOAD_MB = 500
export const MAX_AUDIO_MINUTES = 120
export const ALLOWED_EXT = ['mp3', 'wav', 'm4a', 'ogg', 'flac'] as const
export const ACCEPT = '.mp3,.wav,.m4a,.ogg,.flac,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/ogg,audio/flac'

export interface RuleViolation {
  code: 'unsupported_format' | 'file_too_large' | 'audio_too_long'
  details?: Record<string, unknown>
}

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i < 0 ? '' : name.slice(i + 1).toLowerCase()
}

export function checkFile(file: File): RuleViolation | null {
  if (!(ALLOWED_EXT as readonly string[]).includes(extensionOf(file.name))) return { code: 'unsupported_format' }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return { code: 'file_too_large', details: { max_mb: MAX_UPLOAD_MB } }
  return null
}

export function checkDuration(seconds: number | null): RuleViolation | null {
  if (seconds != null && seconds > MAX_AUDIO_MINUTES * 60) return { code: 'audio_too_long', details: { max_minutes: MAX_AUDIO_MINUTES } }
  return null
}

export function stem(name: string): string {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}
