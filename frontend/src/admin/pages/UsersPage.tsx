import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, Crown, Eye, Search, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { adminError, fetchPlans, fetchUsers, keys, PAGE_SIZE, patchUser, type UserRow } from '../adminApi'
import { AddUserModal } from '../components/AddUserModal'
import { Avatar } from '../components/Avatar'
import { PlanBadge, UserStatusBadge } from '../components/Badges'
import { ChangePlanModal } from '../components/ChangePlanModal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Pagination } from '../components/Pagination'
import { RowMenu } from '../components/RowMenu'
import { EmptyState, ErrorState, TableSkeleton } from '../components/States'
import { useParam, usePage, useSearchInput } from '../hooks'
import { fmtDate, fmtNum, lastActive } from '../utils'

export default function UsersPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [searchInput, setSearchInput] = useSearchInput('q')
  const [q] = useParam('q')
  const [plan, setPlan] = useParam('plan')
  const [status, setStatus] = useParam('status')
  const [page, setPage] = usePage()
  const [planUser, setPlanUser] = useState<UserRow | null>(null)
  const [blockUser, setBlockUser] = useState<UserRow | null>(null)
  const [adding, setAdding] = useState(false)

  const plans = useQuery({ queryKey: keys.plans, queryFn: fetchPlans, staleTime: 5 * 60_000 })
  const params = { q: q || undefined, plan: plan || undefined, status: status || undefined, page }
  const users = useQuery({
    queryKey: ['admin', 'users', params],
    queryFn: () => fetchUsers(params),
    placeholderData: keepPreviousData,
  })

  const toggleBlock = useMutation({
    mutationFn: (u: UserRow) => patchUser(u.id, { status: u.status === 'blocked' ? 'active' : 'blocked' }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all })
      setBlockUser(null)
    },
  })

  const data = users.data
  const filtered = !!(q || plan || status)

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Users {data && <span className="adm-count">{fmtNum(data.total)}</span>}</h1>
          <p className="muted">Manage user accounts, plans and activity.</p>
        </div>
      </div>

      <div className="adm-filters">
        <div className="adm-filter-search">
          <Search size={18} aria-hidden />
          <input
            type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name or email…" aria-label="Search users by name or email"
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
            <option value="blocked">Blocked</option>
          </select>
        </label>
        <div className="spacer" />
        <button type="button" className="btn btn-lime" onClick={() => setAdding(true)}>
          <UserPlus size={18} aria-hidden />Add user
        </button>
      </div>

      {users.isError ? (
        <div className="adm-card"><ErrorState message={adminError(users.error)} onRetry={() => void users.refetch()} /></div>
      ) : users.isPending ? (
        <div className="adm-card"><TableSkeleton rows={8} cols={7} /></div>
      ) : data && data.items.length === 0 ? (
        <div className="adm-card">
          <EmptyState
            icon={<Users size={22} />} title="No users found"
            text={filtered ? 'Try changing the filters or the search.' : 'Users appear here after they sign up.'}
          />
        </div>
      ) : data ? (
        <>
          <div className={`table-wrap${users.isPlaceholderData ? ' adm-stale' : ''}`}>
            <table className="table adm-table">
              <thead>
                <tr>
                  <th scope="col">User</th><th scope="col">Plan</th><th scope="col">Status</th>
                  <th scope="col">Minutes (this month)</th><th scope="col">Jobs</th><th scope="col">Last active</th>
                  <th scope="col">Signup date</th><th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => {
                  const pct = Math.min((u.minutes_used / Math.max(u.plan.monthly_minutes, 1)) * 100, 100)
                  return (
                    <tr key={u.id} className="adm-row-link" onClick={() => navigate(`/admin/users/${u.id}`)}>
                      <td>
                        <Link to={`/admin/users/${u.id}`} className="adm-person" onClick={(e) => e.stopPropagation()}>
                          <Avatar name={u.name} email={u.email} />
                          <span>
                            <strong>{u.name}{u.role === 'admin' && <span className="adm-role-tag">admin</span>}</strong>
                            <small className="muted">{u.email}</small>
                          </span>
                        </Link>
                      </td>
                      <td><PlanBadge plan={u.plan} /></td>
                      <td><UserStatusBadge status={u.status} /></td>
                      <td>
                        <div className="adm-usage">
                          <span>{fmtNum(u.minutes_used)} / {fmtNum(u.plan.monthly_minutes)} min</span>
                          <div className={`adm-bar-track${pct >= 90 ? ' is-high' : ''}`} role="progressbar" aria-label="Monthly usage"
                            aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                            <span style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </td>
                      <td>{fmtNum(u.jobs_count)}</td>
                      <td className="muted" title={u.last_active_at ?? undefined}>{lastActive(u.last_active_at)}</td>
                      <td className="muted">{fmtDate(u.created_at)}</td>
                      <td>
                        <RowMenu
                          label={`Actions for ${u.name}`}
                          items={[
                            { label: 'View', icon: <Eye size={16} />, onSelect: () => navigate(`/admin/users/${u.id}`) },
                            { label: 'Change plan', icon: <Crown size={16} />, onSelect: () => setPlanUser(u) },
                            u.status === 'blocked'
                              ? { label: 'Unblock', icon: <ShieldCheck size={16} />, onSelect: () => setBlockUser(u) }
                              : { label: 'Block', icon: <Ban size={16} />, danger: true, onSelect: () => setBlockUser(u) },
                          ]}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pages={data.pages} total={data.total} size={PAGE_SIZE} noun="users" onChange={setPage} />
        </>
      ) : null}

      {adding && <AddUserModal onClose={() => setAdding(false)} onCreated={(id) => navigate(`/admin/users/${id}`)} />}
      {planUser && (
        <ChangePlanModal user={planUser} initialPlan={planUser.plan.code} onClose={() => setPlanUser(null)} />
      )}
      {blockUser && (
        <ConfirmDialog
          title={blockUser.status === 'blocked' ? 'Unblock user?' : 'Block user?'}
          message={
            blockUser.status === 'blocked'
              ? `${blockUser.name} will be able to log in and use the service again.`
              : `${blockUser.name} will be unable to log in or use the service until unblocked.`
          }
          confirmLabel={blockUser.status === 'blocked' ? 'Unblock' : 'Block user'}
          danger={blockUser.status !== 'blocked'}
          busy={toggleBlock.isPending}
          error={toggleBlock.isError ? adminError(toggleBlock.error) : null}
          onConfirm={() => toggleBlock.mutate(blockUser)}
          onClose={() => { toggleBlock.reset(); setBlockUser(null) }}
        />
      )}
    </>
  )
}
