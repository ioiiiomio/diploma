import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { CalendarClock, Crown, Eye, Layers, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adminError, fetchPlans, fetchSubscriptions, keys, PAGE_SIZE, type Subscription } from '../adminApi'
import { Avatar } from '../components/Avatar'
import { PlanBadge, SubStatusBadge } from '../components/Badges'
import { ChangePlanModal } from '../components/ChangePlanModal'
import { Pagination } from '../components/Pagination'
import { RowMenu } from '../components/RowMenu'
import { EmptyState, ErrorState, TableSkeleton } from '../components/States'
import { useParam, usePage, useSearchInput } from '../hooks'
import { fmtDate } from '../utils'

export default function SubscriptionsPage() {
  const navigate = useNavigate()
  const [searchInput, setSearchInput] = useSearchInput('q')
  const [q] = useParam('q')
  const [plan, setPlan] = useParam('plan')
  const [status, setStatus] = useParam('status')
  const [expiring, setExpiring] = useParam('expiring')
  const [page, setPage] = usePage()
  const [target, setTarget] = useState<Subscription | null>(null)

  const plans = useQuery({ queryKey: keys.plans, queryFn: fetchPlans, staleTime: 5 * 60_000 })
  const expiringDays = expiring ? parseInt(expiring, 10) || 7 : undefined
  const params = { q: q || undefined, plan: plan || undefined, status: status || undefined, expiring_within_days: expiringDays, page }
  const subs = useQuery({
    queryKey: ['admin', 'subscriptions', params],
    queryFn: () => fetchSubscriptions(params),
    placeholderData: keepPreviousData,
  })
  const data = subs.data

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Subscriptions</h1>
          <p className="muted">Manage user plans and subscription status.</p>
        </div>
      </div>

      <div className="adm-filters">
        <div className="adm-filter-search">
          <Search size={18} aria-hidden />
          <input
            type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or email…" aria-label="Search subscriptions by user"
          />
        </div>
        <label className="adm-filter">
          <span>Plan:</span>
          <select value={plan} onChange={(e) => setPlan(e.target.value)} aria-label="Filter by plan">
            <option value="">All</option>
            {plans.data?.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
        </label>
        <label className="adm-filter">
          <span>Status:</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </label>
        <button
          type="button" className={`adm-chip${expiringDays ? ' is-on' : ''}`} aria-pressed={!!expiringDays}
          onClick={() => setExpiring(expiringDays ? '' : '7')}
        >
          <CalendarClock size={18} aria-hidden />Expiring in 7 days
        </button>
      </div>

      {subs.isError ? (
        <div className="adm-card"><ErrorState message={adminError(subs.error)} onRetry={() => void subs.refetch()} /></div>
      ) : subs.isPending ? (
        <div className="adm-card"><TableSkeleton rows={7} cols={6} /></div>
      ) : data && data.items.length === 0 ? (
        <div className="adm-card">
          <EmptyState icon={<Layers size={22} />} title="No subscriptions found" text="Try changing filters or remove them entirely." />
        </div>
      ) : data ? (
        <>
          <div className={`table-wrap${subs.isPlaceholderData ? ' adm-stale' : ''}`}>
            <table className="table adm-table">
              <thead>
                <tr>
                  <th scope="col">User</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Started</th>
                  <th scope="col">Expires</th><th scope="col">Assigned by</th><th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link to={`/admin/users/${s.user_id}`} className="adm-person">
                        <Avatar name={s.user_name} email={s.user_email} />
                        <span><strong>{s.user_name}</strong><small className="muted">{s.user_email}</small></span>
                      </Link>
                    </td>
                    <td><PlanBadge plan={s.plan} /></td>
                    <td><SubStatusBadge sub={s} /></td>
                    <td>{fmtDate(s.started_at)}</td>
                    <td>{fmtDate(s.expires_at)}</td>
                    <td>{s.assigned_by_email ?? '—'}</td>
                    <td>
                      <RowMenu
                        label={`Actions for ${s.user_name ?? s.user_email}`}
                        items={[
                          { label: 'View user', icon: <Eye size={16} />, onSelect: () => navigate(`/admin/users/${s.user_id}`) },
                          { label: 'Change plan', icon: <Crown size={16} />, onSelect: () => setTarget(s) },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} size={PAGE_SIZE} noun="subscriptions" onChange={setPage} />
        </>
      ) : null}

      {target && (
        <ChangePlanModal
          user={{ id: target.user_id, name: target.user_name ?? '', email: target.user_email ?? '' }}
          initialPlan={target.plan.code} onClose={() => setTarget(null)}
        />
      )}
    </>
  )
}
