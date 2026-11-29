import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays } from 'lucide-react'
import { useId, useState } from 'react'
import { adminError, assignSubscription, fetchPlans, keys } from '../adminApi'
import { dateInputValue, endOfDayISO, isFutureDay } from '../utils'
import { Modal } from './Modal'

export interface PlanTarget {
  id: string
  name: string
  email: string
}

/** Admin assigns a plan with an optional expiry date and note (POST /api/admin/users/{id}/subscription). */
export function ChangePlanModal({
  user, initialPlan, initialExpiry, title = 'Change plan', onClose,
}: {
  user: PlanTarget
  /** plan code to pre-select (defaults to "pro") */
  initialPlan?: string
  /** YYYY-MM-DD to pre-fill (used by "Extend") */
  initialExpiry?: string
  title?: string
  onClose: () => void
}) {
  const qc = useQueryClient()
  const ids = useId()
  const plans = useQuery({ queryKey: keys.plans, queryFn: fetchPlans, staleTime: 5 * 60_000 })
  const [plan, setPlan] = useState(initialPlan ?? 'pro')
  // null = "not touched": Pro then defaults to +30 days, Free to no expiry
  const [expiry, setExpiry] = useState<string | null>(initialExpiry ?? null)
  const [note, setNote] = useState('')

  const effective = expiry ?? (plan === 'pro' ? dateInputValue(30) : '')
  const pastDate = effective !== '' && !isFutureDay(effective)

  const save = useMutation({
    mutationFn: () =>
      assignSubscription(user.id, { plan, expires_at: effective ? endOfDayISO(effective) : null, note: note.trim() || null }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.all })
      onClose()
    },
  })

  return (
    <Modal title={title} subtitle={`Update the subscription plan for ${user.name || user.email}.`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!pastDate) save.mutate()
        }}
      >
        <fieldset className="adm-plan-cards">
          <legend className="sr-only">Plan</legend>
          {plans.isPending && <span className="skeleton" style={{ height: 64, gridColumn: '1 / -1' }} />}
          {plans.isError && <p className="alert alert-danger" role="alert" style={{ gridColumn: '1 / -1' }}>{adminError(plans.error)}</p>}
          {plans.data?.map((p) => (
            <label key={p.code} className={`adm-plan-card${plan === p.code ? ' is-selected' : ''}`}>
              <input type="radio" name={`${ids}-plan`} value={p.code} checked={plan === p.code} onChange={() => setPlan(p.code)} />
              <span className="adm-radio" aria-hidden />
              <span>
                <strong>{p.name}</strong>
                <small>Up to {p.monthly_minutes} minutes / month</small>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="field" style={{ marginTop: 18 }}>
          <label htmlFor={`${ids}-exp`}>Expiry date</label>
          <div className="adm-input-icon">
            <CalendarDays size={18} aria-hidden />
            <input
              id={`${ids}-exp`} className="input" type="date" value={effective} min={dateInputValue(0)}
              onChange={(e) => setExpiry(e.target.value)} aria-invalid={pastDate}
            />
          </div>
          {pastDate ? (
            <span className="field-error" role="alert">The expiry date must be in the future.</span>
          ) : (
            <span className="faint" style={{ fontSize: 13 }}>
              {effective ? 'The user falls back to the Free plan after this date.' : 'No expiry: the plan stays until changed.'}
            </span>
          )}
        </div>

        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor={`${ids}-note`}>Note <span className="faint">(optional)</span></label>
          <textarea
            id={`${ids}-note`} className="textarea" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)}
            placeholder="E.g., student project access, extended for research, etc."
          />
        </div>

        {save.isError && <p className="alert alert-danger" role="alert" style={{ marginTop: 14 }}>{adminError(save.error)}</p>}

        <div className="adm-modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={save.isPending}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending || plans.isPending || pastDate}>
            {save.isPending ? 'Saving…' : 'Confirm'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
