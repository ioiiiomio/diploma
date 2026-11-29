import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, ChevronDown, Layers, Play, ShieldCheck, ShieldX, Activity } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { adminError, fetchUser, fetchUserActivity, keys, patchUser } from '../adminApi'
import { ActivityIcon } from '../components/ActivityIcon'
import { Avatar } from '../components/Avatar'
import { JobStatusBadge, LangBadge, ModeBadge, PlanBadge, SubStatusBadge, UserStatusBadge } from '../components/Badges'
import { ChangePlanModal } from '../components/ChangePlanModal'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EmptyState, ErrorState } from '../components/States'
import { ACTIVITY_TYPES, describeActivity, extendExpiryValue, fmtDate, fmtDateTime, fmtDuration, fmtNum } from '../utils'

export default function UserDetailPage() {
  const { id = '' } = useParams()
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const [type, setType] = useState('')
  const [modal, setModal] = useState<'change' | 'extend' | null>(null)
  const [confirm, setConfirm] = useState<'block' | 'role' | null>(null)

  const detail = useQuery({ queryKey: ['admin', 'user', id], queryFn: () => fetchUser(id) })
  const activity = useInfiniteQuery({
    queryKey: ['admin', 'activity', id, type],
    queryFn: ({ pageParam }) => fetchUserActivity(id, { type: type || undefined, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
  })

  const patch = useMutation({
    mutationFn: (body: Parameters<typeof patchUser>[1]) => patchUser(id, body),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all })
      setConfirm(null)
    },
  })

  const back = (
    <nav className="adm-crumbs" aria-label="Breadcrumb">
      <Link to="/admin/users" className="adm-icon-btn" aria-label="Back to users"><ArrowLeft size={18} aria-hidden /></Link>
      <Link to="/admin/users">Users</Link><span aria-hidden>/</span><span aria-current="page">User detail</span>
    </nav>
  )

  if (detail.isPending) {
    return (
      <>
        {back}
        <div className="adm-card"><span className="skeleton" style={{ height: 80 }} /></div>
        <div className="adm-detail-grid">
          <div className="adm-stack"><div className="adm-card"><span className="skeleton" style={{ height: 150 }} /></div><div className="adm-card"><span className="skeleton" style={{ height: 150 }} /></div></div>
          <div className="adm-stack"><div className="adm-card"><span className="skeleton" style={{ height: 300 }} /></div></div>
        </div>
      </>
    )
  }
  if (detail.isError) {
    return (
      <>
        {back}
        <div className="adm-card"><ErrorState message={adminError(detail.error)} onRetry={() => void detail.refetch()} /></div>
      </>
    )
  }

  const u = detail.data
  const isSelf = me?.id === u.id
  const pct = Math.min((u.minutes_used / Math.max(u.plan.monthly_minutes, 1)) * 100, 100)
  const events = activity.data?.pages.flatMap((p) => p.items) ?? []
  const nextRole = u.role === 'admin' ? 'user' : 'admin'
  const blocked = u.status === 'blocked'

  return (
    <>
      {back}

      <section className="adm-card adm-profile" aria-label="Profile">
        <Avatar name={u.name} email={u.email} size={72} />
        <div className="adm-profile-id">
          <h1>{u.name}</h1>
          <span className="muted">{u.email}</span>
        </div>
        <dl className="adm-meta">
          <div><dt>Role</dt><dd style={{ textTransform: 'capitalize' }}>{u.role}</dd></div>
          <div><dt>Status</dt><dd><UserStatusBadge status={u.status} /></dd></div>
          <div><dt>Signup date</dt><dd>{fmtDate(u.created_at)}</dd></div>
          <div><dt>Last login</dt><dd>{fmtDateTime(u.last_login_at)}</dd></div>
        </dl>
      </section>

      <div className="adm-detail-grid">
        <div className="adm-stack">
          <section className="adm-card" aria-labelledby="cp">
            <div className="adm-card-head"><span className="adm-card-icon" aria-hidden><Layers size={20} /></span><h2 id="cp">Current plan</h2></div>
            <div className="adm-plan-box">
              <div className="adm-plan-main">
                <PlanBadge plan={u.plan} />
                <p>{fmtNum(u.minutes_used)} / {fmtNum(u.plan.monthly_minutes)} min used this month</p>
                <div className="adm-usage-row">
                  <div className={`adm-bar-track adm-bar-track--wide${pct >= 90 ? ' is-high' : ''}`} role="progressbar" aria-label="Monthly usage"
                    aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
                  <span className="muted">{Math.round(pct)}%</span>
                </div>
              </div>
              <div className="adm-plan-side">
                <div><span className="muted">Expires</span><strong>{u.plan_expires_at ? fmtDate(u.plan_expires_at) : 'No expiry'}</strong></div>
                <div className="adm-plan-btns">
                  <button type="button" className="btn btn-sm" onClick={() => setModal('change')}>Change plan</button>
                  <button type="button" className="btn btn-sm btn-lime" onClick={() => setModal('extend')}>Extend</button>
                </div>
              </div>
            </div>
          </section>

          <section className="adm-card" aria-labelledby="sh">
            <div className="adm-card-head"><span className="adm-card-icon" aria-hidden><Layers size={20} /></span><h2 id="sh">Subscription history</h2></div>
            <div className="table-wrap adm-flat">
              <table className="table">
                <thead><tr><th scope="col">Plan</th><th scope="col">Start date</th><th scope="col">End date</th><th scope="col">Assigned by</th><th scope="col">Status</th></tr></thead>
                <tbody>
                  {u.subscriptions.map((s) => (
                    <tr key={s.id}>
                      <td><PlanBadge plan={s.plan} /></td>
                      <td>{fmtDate(s.started_at)}</td>
                      <td>{s.expires_at ? fmtDate(s.expires_at) : '—'}</td>
                      <td title={s.note ?? undefined}>{s.assigned_by_email ?? 'system'}</td>
                      <td><SubStatusBadge sub={s} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="adm-card" aria-labelledby="rj">
            <div className="adm-card-head"><span className="adm-card-icon" aria-hidden><Play size={20} /></span><h2 id="rj">Recent jobs</h2></div>
            {u.recent_jobs.length === 0 ? (
              <EmptyState icon={<Play size={22} />} title="No jobs yet" />
            ) : (
              <div className="table-wrap adm-flat">
                <table className="table">
                  <thead><tr><th scope="col">Title</th><th scope="col">Language</th><th scope="col">Duration</th><th scope="col">Mode</th><th scope="col">Status</th><th scope="col">Date</th></tr></thead>
                  <tbody>
                    {u.recent_jobs.map((j) => (
                      <tr key={j.id}>
                        <td className="adm-job-title">
                          <Link to={`/jobs/${j.id}`}><strong>{j.title}</strong></Link>
                          {j.status === 'failed' && j.error && <small className="adm-job-error">Error: {j.error}</small>}
                        </td>
                        <td><LangBadge lang={j.lang} /></td>
                        <td>{fmtDuration(j.duration_sec)}</td>
                        <td><ModeBadge mode={j.mode} /></td>
                        <td><JobStatusBadge job={j} /></td>
                        <td className="muted">{fmtDateTime(j.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="adm-stack">
          <section className="adm-card" aria-labelledby="at">
            <div className="adm-card-head">
              <span className="adm-card-icon" aria-hidden><Activity size={20} /></span>
              <h2 id="at">Activity timeline</h2>
              <div className="spacer" />
              <label className="adm-filter adm-filter-compact">
                <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter activity by type">
                  <option value="">All activities</option>
                  {ACTIVITY_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                </select>
              </label>
            </div>
            {activity.isPending ? (
              <span className="skeleton" style={{ height: 220 }} />
            ) : activity.isError ? (
              <ErrorState message={adminError(activity.error)} onRetry={() => void activity.refetch()} />
            ) : events.length === 0 ? (
              <EmptyState icon={<Activity size={22} />} title="No activity" text={type ? 'No events of this type.' : undefined} />
            ) : (
              <>
                <ul className="adm-timeline">
                  {events.map((e) => {
                    const d = describeActivity(e)
                    return (
                      <li key={e.id}>
                        <ActivityIcon kind={d.kind} />
                        <div className="adm-activity-main">
                          <strong>{d.title}</strong>
                          {d.detail && <span className="muted adm-ellipsis">{d.detail}</span>}
                        </div>
                        <time className="faint" dateTime={e.created_at}>{fmtDateTime(e.created_at)}</time>
                      </li>
                    )
                  })}
                </ul>
                {activity.hasNextPage && (
                  <div style={{ textAlign: 'center', marginTop: 12 }}>
                    <button type="button" className="btn btn-sm" onClick={() => void activity.fetchNextPage()} disabled={activity.isFetchingNextPage}>
                      {activity.isFetchingNextPage ? 'Loading…' : <>Show more<ChevronDown size={16} aria-hidden /></>}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="adm-card adm-danger" aria-labelledby="dz">
            <div className="adm-card-head"><span className="adm-card-icon adm-tone-red" aria-hidden><ShieldX size={20} /></span><h2 id="dz">Danger zone</h2></div>
            <div className="adm-danger-row">
              <p className="muted">{blocked ? 'This user is blocked and cannot log in or use the service.' : 'Block the user to prevent login and further usage of the service.'}</p>
              <button
                type="button" className={`btn ${blocked ? '' : 'btn-danger'}`} onClick={() => setConfirm('block')}
                disabled={isSelf && !blocked} title={isSelf ? 'You cannot block your own account' : undefined}
              >
                {blocked ? <ShieldCheck size={18} aria-hidden /> : <Ban size={18} aria-hidden />}
                {blocked ? 'Unblock user' : 'Block user'}
              </button>
            </div>
            <div className="adm-danger-row">
              <p className="muted">Role: <strong style={{ textTransform: 'capitalize' }}>{u.role}</strong>. Admins can see every user and manage plans.</p>
              <button type="button" className="btn" onClick={() => setConfirm('role')} disabled={isSelf} title={isSelf ? 'You cannot change your own role' : undefined}>
                {u.role === 'admin' ? 'Make regular user' : 'Make admin'}
              </button>
            </div>
          </section>
        </div>
      </div>

      {modal && (
        <ChangePlanModal
          user={{ id: u.id, name: u.name, email: u.email }}
          title={modal === 'extend' ? 'Extend plan' : 'Change plan'}
          initialPlan={u.plan.code}
          initialExpiry={modal === 'extend' ? extendExpiryValue(u.plan_expires_at) : undefined}
          onClose={() => setModal(null)}
        />
      )}
      {confirm === 'block' && (
        <ConfirmDialog
          title={blocked ? 'Unblock user?' : 'Block user?'}
          message={blocked ? `${u.name} will be able to log in again.` : `${u.name} will be unable to log in or use the service until unblocked.`}
          confirmLabel={blocked ? 'Unblock' : 'Block user'} danger={!blocked} busy={patch.isPending}
          error={patch.isError ? adminError(patch.error) : null}
          onConfirm={() => patch.mutate({ status: blocked ? 'active' : 'blocked' })}
          onClose={() => { patch.reset(); setConfirm(null) }}
        />
      )}
      {confirm === 'role' && (
        <ConfirmDialog
          title={`Make ${nextRole === 'admin' ? 'an admin' : 'a regular user'}?`}
          message={nextRole === 'admin' ? `${u.name} will get access to the admin panel.` : `${u.name} will lose access to the admin panel.`}
          confirmLabel="Confirm" busy={patch.isPending} error={patch.isError ? adminError(patch.error) : null}
          onConfirm={() => patch.mutate({ role: nextRole })}
          onClose={() => { patch.reset(); setConfirm(null) }}
        />
      )}
    </>
  )
}
