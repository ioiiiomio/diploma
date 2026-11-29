import { useTranslation } from 'react-i18next'
import type { ResultData } from './lib'
import { SummaryCard } from './SummaryCard'
import { StatsStrip } from './StatsStrip'
import './results.css'

/** Compare mode (`mode = both`): filtered and baseline summaries side by side, then the stats strip. */
export function CompareBlock({ result }: { result: ResultData }) {
  const { t } = useTranslation()
  return (
    <div className="res-compare">
      <div className="res-compare__intro">
        <h2>{t('results.compare.title')}</h2>
        <p className="muted">{t('results.compare.subtitle')}</p>
      </div>
      <div className="res-compare__cards">
        <SummaryCard
          testId="summary-filtered"
          title={t('results.summary.filteredTitle')}
          hint={t('results.summary.filteredHint')}
          text={result.summaries.filtered}
        />
        <SummaryCard
          testId="summary-baseline"
          title={t('results.summary.baselineTitle')}
          hint={t('results.summary.baselineHint')}
          text={result.summaries.baseline}
        />
      </div>
      <StatsStrip stats={result.stats} mode="both" />
    </div>
  )
}
