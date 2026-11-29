import type { Job } from './jobsApi'

export type StepKey = 'upload' | 'transcribing' | 'scoring' | 'summarizing'
export type StepState = 'done' | 'active' | 'pending' | 'skipped'

export const STEPS: StepKey[] = ['upload', 'transcribing', 'scoring', 'summarizing']

/** Uploading is always finished once a job exists; baseline mode skips scoring; `queued` = all waiting. */
export function stepStates(job: Pick<Job, 'status' | 'mode'>): Record<StepKey, StepState> {
  const current = job.status === 'queued' ? -1 : STEPS.indexOf(job.status as StepKey)
  const out = {} as Record<StepKey, StepState>
  STEPS.forEach((key, i) => {
    if (key === 'upload') out[key] = 'done'
    else if (key === 'scoring' && job.mode === 'baseline') out[key] = 'skipped'
    else if (i < current) out[key] = 'done'
    else if (i === current) out[key] = 'active'
    else out[key] = 'pending'
  })
  return out
}
