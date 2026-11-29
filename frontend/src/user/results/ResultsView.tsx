import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, SlidersHorizontal } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorMessage } from '../../api/errors'
import { api, type Schemas } from '../../api/http'
import { CompareBlock } from './CompareBlock'
import { ExportButtons } from './ExportButtons'
import { activeSegmentIdx, type ResultData, type Segment } from './lib'
import type { PlayerHandle } from './AudioPlayer'
import { SummaryCard } from './SummaryCard'
import { StatsStrip } from './StatsStrip'
import Transcript from './Transcript'
import { useAudioUrl } from './useAudioUrl'
import './results.css'

const AudioPlayer = lazy(() => import('./AudioPlayer'))

/** The page header (title, status, duration, language, mode, Delete) is rendered by the job page; this row only
 *  carries what is specific to the result: the importance threshold and, in compare mode, the export buttons. */
function Header({ mode, threshold, actions }: { mode: string; threshold?: number; actions?: React.ReactNode }) {
  const { t } = useTranslation()
  const showThreshold = mode !== 'baseline' && threshold !== undefined
  if (!showThreshold && !actions) return null
  return (
    <header className="res-head">
      {showThreshold ? (
        <ul className="res-meta">
          <li className="badge">
            <SlidersHorizontal size={13} aria-hidden /> {t('results.threshold', { n: threshold })}
          </li>
        </ul>
      ) : (
        <span />
      )}
      {actions}
    </header>
  )
}

function LoadingSkeleton() {
  return (
    <div className="res-loading" aria-busy="true" data-testid="results-loading">
      <div className="card">
        <div className="skeleton" style={{ height: 22, width: '28%', marginBottom: 18 }} />
        <div className="skeleton" style={{ height: 16, width: '96%', marginBottom: 10 }} />
        <div className="skeleton" style={{ height: 16, width: '90%', marginBottom: 10 }} />
        <div className="skeleton" style={{ height: 16, width: '64%' }} />
      </div>
      <div className="card">
        <div className="skeleton" style={{ height: 22, width: '20%', marginBottom: 18 }} />
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="skeleton" style={{ height: 44, marginBottom: 10 }} />
        ))}
      </div>
    </div>
  )
}

/**
 * Results screen for a finished job: summary (or compare block), transcript with importance filters,
 * audio playback by timestamp, export. Rendered inside the app shell by the job page when `status === 'done'`.
 */
export default function ResultsView({ job }: { job: Schemas['JobOut'] }) {
  const { t } = useTranslation()
  const query = useQuery({
    queryKey: ['job-result', job.id],
    queryFn: () => api<ResultData>(`/api/jobs/${job.id}/result`),
    staleTime: Infinity, // a finished result never changes
    retry: false,
  })
  const result = query.data
  const audio = useAudioUrl(job.id)
  const playerRef = useRef<PlayerHandle>(null)
  const segmentsRef = useRef<Segment[]>([])
  const [activeIdx, setActiveIdx] = useState<number | null>(null)

  useEffect(() => {
    segmentsRef.current = result?.segments ?? []
  }, [result])

  const onTime = useCallback((sec: number) => setActiveIdx(activeSegmentIdx(segmentsRef.current, sec)), [])
  const onSeek = useCallback((sec: number) => playerRef.current?.seek(sec, { play: true }), [])

  const mode = result?.mode ?? job.mode
  const title = result?.title ?? job.title
  const exportButtons = <ExportButtons jobId={job.id} title={title} />

  return (
    <div className="res">
      <Header
        mode={mode}
        threshold={result?.threshold ?? job.threshold}
        actions={mode === 'both' && result ? <div className="res-head__actions">{exportButtons}</div> : undefined}
      />

      {query.isPending && <LoadingSkeleton />}

      {query.isError && (
        <div className="card res-error" role="alert">
          <AlertTriangle size={22} aria-hidden />
          <div>
            <h3>{t('results.loadError')}</h3>
            <p className="muted">{errorMessage(t, query.error)}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => void query.refetch()} disabled={query.isFetching}>
            {t('common.retry')}
          </button>
        </div>
      )}

      {result && (
        <>
          {mode === 'both' ? (
            <CompareBlock result={result} />
          ) : (
            <>
              <SummaryCard
                testId={mode === 'filtered' ? 'summary-filtered' : 'summary-baseline'}
                title={t('results.summary.title')}
                hint={mode === 'filtered' ? t('results.summary.filteredHint') : t('results.summary.baselineHint')}
                text={mode === 'filtered' ? result.summaries.filtered : result.summaries.baseline}
                actions={exportButtons}
              />
              {mode === 'filtered' && <StatsStrip stats={result.stats} mode="filtered" />}
            </>
          )}

          <Transcript
            segments={result.segments}
            mode={mode}
            durationSec={result.duration_sec}
            activeIdx={activeIdx}
            canSeek={audio.isSuccess}
            onSeek={onSeek}
          />
          {audio.isError && <p className="muted res-audio-note">{t('results.player.unavailable')}</p>}
        </>
      )}

      {result && audio.isSuccess && audio.url && (
        <div className="res-dock">
          <Suspense fallback={null}>
            <AudioPlayer
              ref={playerRef}
              url={audio.url}
              fallbackDuration={result.duration_sec}
              onTime={onTime}
              isFresh={audio.isFresh}
              refreshUrl={audio.refresh}
            />
          </Suspense>
        </div>
      )}
    </div>
  )
}
