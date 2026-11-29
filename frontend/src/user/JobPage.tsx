import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileX, RotateCcw, Trash2, WifiOff, XCircle } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { errorMessage } from '../api/errors'
import { ApiError } from '../api/http'
import { useAuth } from '../auth/AuthContext'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { formatDuration } from '../ui/format'
import { StatusBadge } from '../ui/StatusBadge'
import { JOBS_KEY, deleteJob, fetchJob, isActive, jobKey, retryJob } from './jobsApi'
import ProcessingView from './ProcessingView'
import './user.css'

// The real Results screen is built separately (src/user/results); loaded only for finished jobs.
const ResultsView = lazy(() => import('./results/ResultsView'))

function ResultsSkeleton() {
  return (
    <div className="card" style={{ display: 'grid', gap: 14 }} aria-busy="true">
      <div className="skeleton" style={{ height: 24, width: '40%' }} />
      <div className="skeleton" style={{ height: 90 }} />
      <div className="skeleton" style={{ height: 220 }} />
    </div>
  )
}

export default function JobPage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const { refresh } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [confirmDelete, setConfirmDelete] = useState(false)

  const query = useQuery({
    queryKey: jobKey(id),
    queryFn: () => fetchJob(id),
    refetchInterval: (q) => (q.state.data && isActive(q.state.data.status) ? 2500 : false), // stops on done/failed
    retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
  })
  const job = query.data
  const status = job?.status

  // keep the sidebar list and the usage numbers fresh when the job moves to another state
  useEffect(() => {
    if (!status) return
    void qc.invalidateQueries({ queryKey: JOBS_KEY })
    if (status === 'done' || status === 'failed') void refresh()
  }, [status, qc, refresh])

  const retry = useMutation({
    mutationFn: () => retryJob(id),
    onSuccess: (fresh) => qc.setQueryData(jobKey(id), fresh), // polling resumes because the job is active again
  })
  const remove = useMutation({
    mutationFn: () => deleteJob(id),
    onSuccess: () => {
      navigate('/history')
      void qc.invalidateQueries({ queryKey: JOBS_KEY })
      qc.removeQueries({ queryKey: jobKey(id) })
      void refresh()
    },
  })

  if (query.isLoading) {
    return (
      <div className="job" aria-busy="true">
        <div className="skeleton" style={{ height: 34, width: '45%' }} />
        <div className="skeleton" style={{ height: 260, borderRadius: 24 }} />
      </div>
    )
  }

  if (!job) {
    const notFound = query.error instanceof ApiError && (query.error.code === 'job_not_found' || query.error.status === 404)
    return (
      <div className="card empty job-state" role="alert">
        {notFound ? <FileX size={42} color="var(--indigo)" aria-hidden /> : <WifiOff size={42} color="var(--indigo)" aria-hidden />}
        <h2>{notFound ? t('processing.notFoundTitle') : t('processing.loadError')}</h2>
        <p>{notFound ? t('processing.notFoundText') : errorMessage(t, query.error)}</p>
        {notFound ? (
          <Link to="/" className="btn btn-primary">{t('processing.goHome')}</Link>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => void query.refetch()}>{t('common.retry')}</button>
        )}
      </div>
    )
  }

  return (
    <div className="job">
      <header className="job-header">
        <div className="job-title-wrap">
          <h1 className="job-title">{job.title}</h1>
          <div className="job-meta">
            <StatusBadge status={job.status} />
            <span className="muted">{formatDuration(job.duration_sec)}</span>
            <span className="badge">{job.lang.toUpperCase()}</span>
            <span className="badge badge-info">{t(`mode.${job.mode}`)}</span>
          </div>
        </div>
        <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmDelete(true)}>
          <Trash2 size={16} aria-hidden />{t('processing.delete')}
        </button>
      </header>

      {query.isError && (
        <div className="alert alert-info" role="status"><WifiOff size={16} aria-hidden style={{ verticalAlign: -3, marginRight: 6 }} />{t('processing.connectionLost')}</div>
      )}

      {isActive(job.status) && <ProcessingView job={job} />}

      {job.status === 'failed' && (
        <div className="card job-failed" role="alert">
          <XCircle size={36} color="var(--danger)" aria-hidden />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{t('processing.failedTitle')}</h2>
            {job.error && <p className="job-error-text">{job.error}</p>}
            {retry.isError && <div className="alert alert-danger" style={{ marginTop: 12 }}>{errorMessage(t, retry.error)}</div>}
          </div>
          <button type="button" className="btn btn-primary" onClick={() => retry.mutate()} disabled={retry.isPending}>
            {retry.isPending ? <span className="spinner spinner-sm spinner-light" aria-hidden /> : <RotateCcw size={16} aria-hidden />}
            {retry.isPending ? t('processing.retrying') : t('processing.retry')}
          </button>
        </div>
      )}

      {job.status === 'done' && (
        <Suspense fallback={<ResultsSkeleton />}>
          <ResultsView job={job} />
        </Suspense>
      )}

      <ConfirmDialog
        open={confirmDelete} title={t('processing.deleteTitle')} confirmLabel={t('processing.delete')} danger busy={remove.isPending}
        error={remove.isError ? errorMessage(t, remove.error) : null}
        onConfirm={() => remove.mutate()} onCancel={() => { setConfirmDelete(false); remove.reset() }}
      >
        {t('processing.deleteText')}
      </ConfirmDialog>
    </div>
  )
}
