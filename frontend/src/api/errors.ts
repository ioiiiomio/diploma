import type { TFunction } from 'i18next'
import { ApiError } from './http'

/** Translate a backend error code (errors.<code> in locales/*.json); falls back to the server message. */
export function errorMessage(t: TFunction, err: unknown): string {
  if (err instanceof ApiError) {
    const d = (err.details ?? {}) as Record<string, unknown>
    return t(`errors.${err.code}`, { defaultValue: err.message || t('errors.internal_error'), ...d }) as string
  }
  return t('errors.internal_error') as string
}
