import { api, type Schemas } from '../api/http'

export type Job = Schemas['JobOut']
export type JobPage = Schemas['Page_JobOut_']
export type JobStatus = Job['status']

const ACTIVE: JobStatus[] = ['queued', 'transcribing', 'scoring', 'summarizing']
export const isActive = (s: JobStatus) => ACTIVE.includes(s)

export const JOBS_KEY = ['jobs'] as const
export const jobKey = (id: string) => ['job', id] as const

export const fetchJob = (id: string) => api<Job>(`/api/jobs/${id}`)
export const deleteJob = (id: string) => api<void>(`/api/jobs/${id}`, { method: 'DELETE' })
export const retryJob = (id: string) => api<Job>(`/api/jobs/${id}/retry`, { method: 'POST' })
