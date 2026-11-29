import { ApiError, type Schemas } from '../api/http'

/**
 * POST /api/jobs as multipart with a real upload-progress callback (fetch can't report upload progress).
 * Rejects with ApiError ({code,message,details}); aborting rejects with a DOMException 'AbortError'.
 */
export function uploadJob(
  form: FormData,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<Schemas['JobCreated']> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/jobs')
    xhr.withCredentials = true
    xhr.responseType = 'text'
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total)
    }
    xhr.onload = () => {
      let body: Record<string, unknown> | null = null
      try {
        body = JSON.parse(xhr.responseText)
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body && typeof body.job_id === 'string') {
        resolve(body as unknown as Schemas['JobCreated'])
      } else if (body && typeof body.code === 'string') {
        reject(new ApiError(xhr.status, body.code, String(body.message ?? body.code), (body.details as Record<string, unknown>) ?? undefined))
      } else {
        reject(new ApiError(xhr.status, 'http_error', xhr.statusText || `HTTP ${xhr.status}`))
      }
    }
    xhr.onerror = () => reject(new ApiError(0, 'network_error', 'Network error'))
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', () => xhr.abort())
    xhr.send(form)
  })
}
