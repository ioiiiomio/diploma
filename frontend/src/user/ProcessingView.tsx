import { CheckCircle2, Circle, MinusCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Job } from './jobsApi'
import { STEPS, stepStates, type StepKey } from './steps'

export default function ProcessingView({ job }: { job: Job }) {
  const { t } = useTranslation()
  const states = stepStates(job)
  const percent = Math.min(100, Math.max(0, job.progress))
  const stageLabel = job.status === 'queued' ? t('processing.queued') : t(`processing.steps.${job.status as StepKey}`)

  return (
    <div className="card processing">
      <ol className="steps" aria-label={t('processing.progress')}>
        {STEPS.map((key) => {
          const s = states[key]
          return (
            <li key={key} className={`step step-${s}`} aria-current={s === 'active' ? 'step' : undefined}>
              <span className="step-icon">
                {s === 'done' && <CheckCircle2 size={22} aria-hidden />}
                {s === 'active' && <span className="spinner" aria-hidden />}
                {s === 'pending' && <Circle size={22} aria-hidden />}
                {s === 'skipped' && <MinusCircle size={22} aria-hidden />}
              </span>
              <span className="step-label">{t(`processing.steps.${key}`)}</span>
              <span className="step-state">{t(`processing.state.${s}`)}</span>
            </li>
          )
        })}
      </ol>

      <div aria-live="polite">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8, fontWeight: 600 }}>
          <span>{stageLabel}</span>
          <span>{percent}%</span>
        </div>
        <div className="progress progress-lg" role="progressbar" aria-label={t('processing.progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{ width: `${percent}%` }} />
        </div>
      </div>
      <p className="muted" style={{ fontSize: 14 }}>{t('processing.hint')}</p>
    </div>
  )
}
