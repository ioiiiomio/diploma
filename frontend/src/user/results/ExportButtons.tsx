import { Download, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../api/errors'
import { downloadFile } from '../../api/http'
import './results.css'

const FORMATS = ['txt', 'md', 'docx', 'json'] as const
type Format = (typeof FORMATS)[number]

/** Summary + transcript download in TXT / MD / DOCX (and the raw JSON). Shows an inline error when a download fails. */
export function ExportButtons({ jobId, title }: { jobId: string; title: string }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState<Format | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(fmt: Format) {
    setBusy(fmt)
    setError(null)
    try {
      await downloadFile(`/api/jobs/${jobId}/export?format=${fmt}`, `${title || 'summyai'}.${fmt}`)
    } catch (e) {
      setError(`${t('results.export.failed')}: ${errorMessage(t, e)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="res-export">
      <div className="res-export__row" role="group" aria-label={t('results.export.label')}>
        <span className="res-export__label" aria-hidden="true">{t('results.export.label')}</span>
        {FORMATS.map((fmt) => (
          <button
            key={fmt}
            type="button"
            className="btn btn-sm"
            onClick={() => void run(fmt)}
            disabled={busy !== null}
            aria-label={t('results.export.as', { format: fmt.toUpperCase() })}
          >
            {busy === fmt ? <Loader2 size={15} className="res-spin" aria-hidden /> : <Download size={15} aria-hidden />}
            {fmt.toUpperCase()}
          </button>
        ))}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  )
}
