import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileAudio, Search, SearchX, Trash2, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { errorMessage } from '../api/errors'
import { api, qs } from '../api/http'
import { useAuth } from '../auth/AuthContext'
import { ConfirmDialog } from '../ui/ConfirmDialog'
import { formatDateTime, formatDuration } from '../ui/format'
import { Pagination } from '../ui/Pagination'
import { StatusBadge } from '../ui/StatusBadge'
import { JOBS_KEY, deleteJob, isActive, type Job, type JobPage } from './jobsApi'
import './user.css'

const PAGE_SIZE = 10
const STATUSES = ['queued', 'transcribing', 'scoring', 'summarizing', 'done', 'failed'] as const
const LANGS = ['en', 'ru', 'kk'] as const

export default function HistoryPage() {
  const { t, i18n } = useTranslation()
  const { refresh } = useAuth()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page')) || 1)
  const status = params.get('status') ?? ''
  const lang = params.get('lang') ?? ''
  const q = params.get('q') ?? ''
  const [search, setSearch] = useState(q)
  const [toDelete, setToDelete] = useState<Job | null>(null)

  const update = (patch: Record<string, string | number>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      for (const [k, v] of Object.entries(patch)) {
        if (v === '' || v === 1 && k === 'page') next.delete(k)
        else next.set(k, String(v))
      }
      return next
    }, { replace: true })

  // debounce the title search (resets to page 1)
  useEffect(() => {
    if (search === q) return
    const h = setTimeout(() => {
      setParams((prev) => {
        const next = new URLSearchParams(prev)
        if (search.trim()) next.set('q', search.trim())
        else next.delete('q')
        next.delete('page')
        return next
      }, { replace: true })
    }, 300)
    return () => clearTimeout(h)
  }, [search, q, setParams])

  const list = useQuery({
    queryKey: [...JOBS_KEY, 'list', { page, status, lang, q }],
    queryFn: () => api<JobPage>(`/api/jobs${qs({ page, size: PAGE_SIZE, status, lang, q })}`),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => (query.state.data?.items.some((j) => isActive(j.status)) ? 5000 : false),
  })

  const remove = useMutation({
    mutationFn: (job: Job) => deleteJob(job.id),
    onSuccess: () => {
      const wasLastOnPage = list.data?.items.length === 1 && page > 1
      setToDelete(null)
      void qc.invalidateQueries({ queryKey: JOBS_KEY })
      void refresh()
      if (wasLastOnPage) update({ page: page - 1 })
    },
  })

  const filtered = !!(status || lang || q)
  const data = list.data
  const clear = () => {
    setSearch('')
    setParams({}, { replace: true })
  }

  return (
    <div className="history">
      <div>
        <h1>{t('history.title')}</h1>
        <p className="muted" style={{ marginTop: 6 }}>{t('history.subtitle')}</p>
      </div>

      <div className="history-filters">
        <div className="icon-input history-search">
          <span className="icon-input-icon" aria-hidden><Search size={18} /></span>
          <input
            className="input icon-input-field" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder={t('history.searchPlaceholder')} aria-label={t('history.searchLabel')}
          />
        </div>
        <label className="history-select">
          <span className="sr-only">{t('history.status')}</span>
          <select className="select" value={status} onChange={(e) => update({ status: e.target.value, page: 1 })} aria-label={t('history.status')}>
            <option value="">{t('history.allStatuses')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
          </select>
        </label>
        <label className="history-select">
          <span className="sr-only">{t('history.language')}</span>
          <select className="select" value={lang} onChange={(e) => update({ lang: e.target.value, page: 1 })} aria-label={t('history.language')}>
            <option value="">{t('history.allLanguages')}</option>
            {LANGS.map((l) => <option key={l} value={l}>{t(`lang.${l}`)}</option>)}
          </select>
        </label>
      </div>

      {list.isLoading && (
        <div className="card" style={{ display: 'grid', gap: 12 }} aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 44 }} />)}
        </div>
      )}

      {list.isError && !data && (
        <div className="card empty" role="alert">
          <WifiOff size={40} color="var(--indigo)" aria-hidden />
          <h2>{t('history.loadError')}</h2>
          <p>{errorMessage(t, list.error)}</p>
          <button type="button" className="btn btn-primary" onClick={() => void list.refetch()}>{t('common.retry')}</button>
        </div>
      )}

      {data && data.items.length === 0 && (
        <div className="card empty">
          {filtered ? <SearchX size={40} color="var(--indigo)" aria-hidden /> : <FileAudio size={40} color="var(--indigo)" aria-hidden />}
          <h2>{filtered ? t('history.noResults') : t('history.emptyTitle')}</h2>
          {!filtered && <p>{t('history.emptyText')}</p>}
          {filtered
            ? <button type="button" className="btn" onClick={clear}>{t('history.clear')}</button>
            : <Link to="/" className="btn btn-primary">{t('history.emptyCta')}</Link>}
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="table-wrap" style={{ opacity: list.isPlaceholderData ? 0.6 : 1 }}>
            <table className="table history-table">
              <thead>
                <tr>
                  <th>{t('history.col.title')}</th>
                  <th>{t('history.col.language')}</th>
                  <th>{t('history.col.duration')}</th>
                  <th>{t('history.col.mode')}</th>
                  <th>{t('history.col.status')}</th>
                  <th>{t('history.col.date')}</th>
                  <th><span className="sr-only">{t('history.col.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((j) => (
                  <tr
                    key={j.id} className="history-row"
                    onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) navigate(`/jobs/${j.id}`) }}
                  >
                    <td className="history-title"><Link to={`/jobs/${j.id}`}>{j.title}</Link></td>
                    <td><span className="badge">{j.lang.toUpperCase()}</span></td>
                    <td className="nowrap">{formatDuration(j.duration_sec)}</td>
                    <td><span className="badge badge-info">{t(`mode.${j.mode}`)}</span></td>
                    <td><StatusBadge status={j.status} /></td>
                    <td className="nowrap muted">{formatDateTime(j.created_at, i18n.language)}</td>
                    <td className="history-actions">
                      <button type="button" className="btn btn-sm btn-icon btn-ghost" onClick={() => setToDelete(j)} aria-label={`${t('common.delete')}: ${j.title}`}>
                        <Trash2 size={17} aria-hidden />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} size={data.size} onPage={(p) => update({ page: p })} />
        </>
      )}

      <ConfirmDialog
        open={!!toDelete} title={t('history.deleteTitle', { title: toDelete?.title ?? '' })} confirmLabel={t('common.delete')} danger
        busy={remove.isPending} error={remove.isError ? errorMessage(t, remove.error) : null}
        onConfirm={() => toDelete && remove.mutate(toDelete)} onCancel={() => { setToDelete(null); remove.reset() }}
      >
        {t('history.deleteText')}
      </ConfirmDialog>
    </div>
  )
}
