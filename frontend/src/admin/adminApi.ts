import { api, ApiError, qs, type Schemas } from '../api/http'

export type AdminStats = Schemas['AdminStats']
export type Plan = Schemas['PlanOut']
export type UserRow = Schemas['AdminUserRow']
export type UserDetail = Schemas['AdminUserDetail']
export type Subscription = Schemas['SubscriptionOut']
export type AdminJob = Schemas['AdminJobOut']
export type ActivityEvent = Schemas['ActivityOut']
export type UserPage = Schemas['Page_AdminUserRow_']
export type SubscriptionPage = Schemas['Page_SubscriptionOut_']
export type JobPage = Schemas['Page_AdminJobOut_']
export type ActivityPage = Schemas['Page_ActivityOut_']

export const PAGE_SIZE = 10

/** Readable message for the admin UI (English only; the server's messages are already readable). */
export function adminError(err: unknown): string {
  if (err instanceof ApiError) return err.code === 'network_error' ? 'Network error. Check your connection.' : err.message
  return 'Something went wrong.'
}

export const keys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  plans: ['admin', 'plans'] as const,
}

export const fetchStats = () => api<AdminStats>('/api/admin/stats')
export const fetchPlans = () => api<Plan[]>('/api/admin/plans')

export interface ListParams {
  page?: number
  size?: number
  q?: string
  plan?: string
  status?: string
  user?: string
  expiring_within_days?: number
}

export const fetchUsers = (p: ListParams) => api<UserPage>(`/api/admin/users${qs({ size: PAGE_SIZE, ...p })}`)
export const fetchUser = (id: string) => api<UserDetail>(`/api/admin/users/${id}`)
export const fetchUserActivity = (id: string, p: { type?: string; page?: number }) =>
  api<ActivityPage>(`/api/admin/users/${id}/activity${qs({ size: 8, ...p })}`)
export const patchUser = (id: string, body: Schemas['AdminUserPatch']) =>
  api<UserRow>(`/api/admin/users/${id}`, { method: 'PATCH', json: body })
export const createUser = (body: Schemas['AdminUserCreate']) => api<UserRow>('/api/admin/users', { method: 'POST', json: body })
export const assignSubscription = (id: string, body: Schemas['AssignSubscriptionIn']) =>
  api<Subscription>(`/api/admin/users/${id}/subscription`, { method: 'POST', json: body })
export const fetchSubscriptions = (p: ListParams) => api<SubscriptionPage>(`/api/admin/subscriptions${qs({ size: PAGE_SIZE, ...p })}`)
export const fetchJobs = (p: ListParams) => api<JobPage>(`/api/admin/jobs${qs({ size: PAGE_SIZE, ...p })}`)
