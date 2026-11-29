import { Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyButton } from './parts'
import './results.css'

interface Props {
  title: string
  hint?: string
  text: string | null | undefined
  /** extra controls next to Copy (e.g. the export buttons) */
  actions?: ReactNode
  testId?: string
}

/** A summary card (sparkle icon + title) with a Copy button. Newlines in the summary are preserved. */
export function SummaryCard({ title, hint, text, actions, testId }: Props) {
  const { t } = useTranslation()
  return (
    <section className="card res-summary" data-testid={testId} aria-label={title}>
      <header className="res-summary__head">
        <span className="res-summary__icon" aria-hidden="true"><Sparkles size={20} /></span>
        <div className="res-summary__titles">
          <h2>{title}</h2>
          {hint && <p className="muted">{hint}</p>}
        </div>
        <div className="res-summary__actions">
          <CopyButton text={text ?? ''} />
          {actions}
        </div>
      </header>
      {text ? <div className="res-summary__text">{text}</div> : <p className="muted">{t('results.summary.empty')}</p>}
    </section>
  )
}
