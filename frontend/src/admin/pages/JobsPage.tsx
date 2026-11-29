import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ExternalLink, Play, Search, User } from 'lucide-react'
import { Link } from 'react-router-dom'
import { adminError, fetchJobs, PAGE_SIZE } from '../adminApi'
import { JobStatusBadge, LangBadge, ModeBadge } from '../components/Badges'
import { Pagination } from '../components/Pagination'
import { EmptyState, ErrorState, TableSkeleton } from '../components/States'
import { useParam, usePage, useSearchInput } from '../hooks'
import { fmtDateShort, fmtDuration, fmtProcessing, isInProgress } from '../utils'

const STATUSES = ['queued', 'transcribing', 'scoring', 'summarizing', 'done', 'failed']

export default function JobsPage() {
  const [searchInput, setSearchInput] = useSearchInput('q')
  const [userInput, setUserInput] = useSearchInput('user')
  const [q] = useParam('q')
  const [user] = useParam('user')
  const [status, setStatus] = useParam('status')
  const [page, setPage] = usePage()

  const params = { q: q || undefined, user: user || undefined, status: status || undefined, page }
  const jobs = useQuery({
    queryKey: ['admin', 'jobs', params],
    queryFn: () => fetchJobs(params),
    placeholderData: keepPreviousData,
    // keep the list live while something on the page is still being processed
    refetchInterval: (query) => (query.state.data?.items.some((j) => isInProgress(j.status)) ? 5000 : false),
  })
  const data = jobs.data
  const filtered = !!(q || user || status)

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Jobs</h1>
          <p className="muted">All audio processing jobs across users.</p>
        </div>
      </div>

      <div className="adm-filters">
        <div className="adm-filter-search">
          <Search size={18} aria-hidden />
          <input
            type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by title or user…" aria-label="Search jobs by title or user"
          />
        </div>
        <label className="adm-filter">
          <span>Status:</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </select>
        </label>
        <label className="adm-filter adm-filter-text">
          <User size={16} aria-hidden />
          <input
            type="search" value={userInput} onChange={(e) => setUserInput(e.target.value)}
            placeholder="User: email or name" aria-label="Filter by user email or name"
          />
        </label>
      </div>

      {jobs.isError ? (
        <div className="adm-card"><ErrorState message={adminError(jobs.error)} onRetry={() => void jobs.refetch()} /></div>
      ) : jobs.isPending ? (
        <div className="adm-card"><TableSkeleton rows={7} cols={8} /></div>
      ) : data && data.items.length === 0 ? (
        <div className="adm-card">
          <EmptyState icon={<Play size={22} />} title="No jobs found" text={filtered ? 'Try changing the filters or the search.' : 'Jobs appear here after users upload audio.'} />
        </div>
      ) : data ? (
        <>
          <div className={`table-wrap${jobs.isPlaceholderData ? ' adm-stale' : ''}`}>
            <table className="table adm-table">
              <thead>
                <tr>
                  <th scope="col"><span className="sr-only">Open</span></th><th scope="col">Title</th><th scope="col">User</th>
                  <th scope="col">Language</th><th scope="col">Duration</th><th scope="col">Mode</th><th scope="col">Status</th>
                  <th scope="col">Created</th><th scope="col">Processing time</th><th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((j) => (
                  <tr key={j.id}>
                    <td>
                      <Link to={`/jobs/${j.id}`} className="adm-round-btn" aria-label={`Open ${j.title}`}><Play size={15} aria-hidden /></Link>
                    </td>
                    <td className="adm-job-title">
                      <strong>{j.title}</strong>
                      {j.status === 'failed' && j.error && <small className="adm-job-error">Error: {j.error}</small>}
                    </td>
                    <td>
                      <Link to={`/admin/users/${j.user_id}`} className="adm-userline">
                        <strong>{j.user_name}</strong><small className="muted">{j.user_email}</small>
                      </Link>
                    </td>
                    <td><LangBadge lang={j.lang} /></td>
                    <td>{fmtDuration(j.duration_sec)}</td>
                    <td><ModeBadge mode={j.mode} /></td>
                    <td><JobStatusBadge job={j} /></td>
                    <td className="muted">{fmtDateShort(j.created_at)}</td>
                    <td>{fmtProcessing(j.started_at, j.finished_at)}</td>
                    <td>
                      {j.status === 'done' || j.status === 'failed' ? (
                        <Link to={`/jobs/${j.id}`} className="adm-link-arrow">
                          {j.status === 'done' ? 'View result' : 'View error'}<ExternalLink size={14} aria-hidden />
                        </Link>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} size={PAGE_SIZE} noun="jobs" onChange={setPage} />
        </>
      ) : null}
    </>
  )
}
