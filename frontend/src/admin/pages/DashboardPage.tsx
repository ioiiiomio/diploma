import { useQuery } from '@tanstack/react-query'
import { AudioLines, ChartColumn, CircleExclamationPoint, Layers, Play, UserCheck, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { adminError, fetchStats, keys } from '../adminApi'
import { ActivityIcon } from '../components/ActivityIcon'
import { Avatar } from '../components/Avatar'
import { PlanBadge } from '../components/Badges'
import { BarChart } from '../components/BarChart'
import { Donut } from '../components/Donut'
import { Kpi } from '../components/Kpi'
import { EmptyState, ErrorState } from '../components/States'
import { daysUntil, describeActivity, fmtDate, fmtNum, SEGMENT_COLORS, timeAgo } from '../utils'

export default function DashboardPage() {
  const q = useQuery({ queryKey: keys.stats, queryFn: fetchStats, refetchInterval: 30_000 })
  const s = q.data

  return (
    <>
      <div className="adm-page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Overview of SummyAI usage and users</p>
        </div>
      </div>

      {q.isError && <div className="adm-card"><ErrorState message={adminError(q.error)} onRetry={() => void q.refetch()} /></div>}

      {!q.isError && (
        <>
          <section className="adm-kpis" aria-label="Key figures">
            {!s ? (
              Array.from({ length: 5 }, (_, i) => <div key={i} className="adm-card"><span className="skeleton" style={{ height: 88 }} /></div>)
            ) : (
              <>
                <Kpi icon={<Users size={20} />} label="Total users" value={fmtNum(s.total_users)} note={`${fmtNum(s.active_users_30d)} active in 30 days`} />
                <Kpi icon={<UserCheck size={20} />} label="Active users (7 days)" value={fmtNum(s.active_users_7d)}
                  note={s.total_users ? `${Math.round((s.active_users_7d / s.total_users) * 100)}% of all users` : undefined} />
                <Kpi icon={<Play size={20} />} label="Jobs today" value={fmtNum(s.jobs_today)} note={`${fmtNum(s.jobs_total_30d)} in the last 30 days`} />
                <Kpi icon={<CircleExclamationPoint size={20} />} tone="red" label="Failure rate" value={`${fmtNum(s.failure_rate)}%`}
                  note={`${fmtNum(s.failed_jobs)} failed jobs in total`} />
                <Kpi icon={<AudioLines size={20} />} label="Audio minutes (this month)" value={fmtNum(s.audio_minutes_this_month)}
                  note={`${fmtNum(s.audio_minutes_processed)} min all-time`} />
              </>
            )}
          </section>

          <div className="adm-grid-2">
            <section className="adm-card" aria-labelledby="jpd">
              <div className="adm-card-head">
                <span className="adm-card-icon" aria-hidden><ChartColumn size={20} /></span>
                <div>
                  <h2 id="jpd">Jobs per day</h2>
                  <span className="muted">Last 30 days</span>
                </div>
                <div className="spacer" />
                {s && <span className="adm-card-total">Total: <strong>{fmtNum(s.jobs_total_30d)} jobs</strong></span>}
              </div>
              {s ? <BarChart data={s.jobs_per_day.map((d) => ({ date: d.date, count: d.count }))} /> : <span className="skeleton" style={{ height: 220 }} />}
            </section>

            <section className="adm-card" aria-labelledby="upp">
              <div className="adm-card-head">
                <span className="adm-card-icon" aria-hidden><Layers size={20} /></span>
                <h2 id="upp">Users per plan</h2>
              </div>
              {s ? (
                <div className="adm-plan-split">
                  <Donut
                    centerLabel="users"
                    segments={s.users_per_plan.map((p, i) => ({ label: p.name, value: p.count, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))}
                  />
                  <ul className="adm-legend">
                    {s.users_per_plan.map((p, i) => {
                      const total = s.users_per_plan.reduce((a, b) => a + b.count, 0)
                      return (
                        <li key={p.plan}>
                          <span className="adm-swatch" style={{ background: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }} aria-hidden />
                          <span>{p.name}</span>
                          <strong>{fmtNum(p.count)}</strong>
                          <span className="muted">({total ? Math.round((p.count / total) * 1000) / 10 : 0}%)</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : <span className="skeleton" style={{ height: 160 }} />}
            </section>
          </div>

          <div className="adm-grid-2 adm-grid-2--even">
            <section className="adm-card" aria-labelledby="ra">
              <div className="adm-card-head">
                <span className="adm-card-icon" aria-hidden><AudioLines size={20} /></span>
                <h2 id="ra">Recent activity</h2>
              </div>
              {!s ? <span className="skeleton" style={{ height: 200 }} /> : s.recent_activity.length === 0 ? (
                <EmptyState icon={<AudioLines size={22} />} title="No activity yet" />
              ) : (
                <ul className="adm-activity">
                  {s.recent_activity.map((e) => {
                    const d = describeActivity(e)
                    return (
                      <li key={e.id}>
                        <ActivityIcon kind={d.kind} />
                        <div className="adm-activity-main">
                          <strong>{d.title}</strong>
                          <span className="muted adm-ellipsis">
                            <Link to={`/admin/users/${e.user_id}`}>{e.user_name || e.user_email}</Link>
                            {e.user_name && e.user_email ? ` · ${e.user_email}` : ''}
                            {d.detail ? ` · ${d.detail}` : ''}
                          </span>
                        </div>
                        <time className="faint" dateTime={e.created_at} title={new Date(e.created_at).toLocaleString()}>{timeAgo(e.created_at)}</time>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section className="adm-card" aria-labelledby="exp">
              <div className="adm-card-head">
                <span className="adm-card-icon" aria-hidden><Layers size={20} /></span>
                <h2 id="exp">Subscriptions expiring in 7 days</h2>
                <div className="spacer" />
                <Link to="/admin/subscriptions?expiring=7" className="adm-link-arrow">View all →</Link>
              </div>
              {!s ? <span className="skeleton" style={{ height: 200 }} /> : s.expiring_subscriptions.length === 0 ? (
                <EmptyState icon={<Layers size={22} />} title="Nothing expires this week" />
              ) : (
                <div className="table-wrap adm-flat">
                  <table className="table">
                    <thead><tr><th scope="col">User</th><th scope="col">Plan</th><th scope="col">Expires</th><th scope="col"><span className="sr-only">Days left</span></th></tr></thead>
                    <tbody>
                      {s.expiring_subscriptions.map((x) => {
                        const left = x.expires_at ? daysUntil(x.expires_at) : 0
                        return (
                          <tr key={x.id}>
                            <td>
                              <Link to={`/admin/users/${x.user_id}`} className="adm-person">
                                <Avatar name={x.user_name} email={x.user_email} />
                                <span><strong>{x.user_name}</strong><small className="muted">{x.user_email}</small></span>
                              </Link>
                            </td>
                            <td><PlanBadge plan={x.plan} /></td>
                            <td>{fmtDate(x.expires_at)}</td>
                            <td><span className="adm-badge adm-badge-warning">{left <= 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`}</span></td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  )
}
