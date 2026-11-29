import type { components } from './schema'

export type Schemas = components['schemas']

/** The API's single error shape: { code, message, details? }. `code` is stable and translated in the UI. */
export class ApiError extends Error {
  status: number
  code: string
  details?: Record<string, unknown>
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json()
    if (body && typeof body.code === 'string') return new ApiError(res.status, body.code, body.message ?? body.code, body.details ?? undefined)
  } catch {
    /* not JSON */
  }
  return new ApiError(res.status, 'http_error', res.statusText || `HTTP ${res.status}`)
}

/** fetch wrapper: cookies included, JSON in/out, throws ApiError. Network failures become code `network_error`. */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init
  let res: Response
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...rest,
      headers: { ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    })
  } catch {
    throw new ApiError(0, 'network_error', 'Network error')
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const qs = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** Download an authenticated file (export) as a Blob and trigger the browser's save dialog. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  let res: Response
  try {
    res = await fetch(path, { credentials: 'include' })
  } catch {
    throw new ApiError(0, 'network_error', 'Network error')
  }
  if (!res.ok) throw await toError(res)
  const cd = res.headers.get('Content-Disposition') ?? ''
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd)
  const plain = /filename="?([^";]+)"?/i.exec(cd)
  const name = star ? decodeURIComponent(star[1]) : (plain?.[1] ?? fallbackName)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
