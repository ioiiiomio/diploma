import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { adminError, createUser, fetchPlans, keys } from '../adminApi'
import { Modal } from './Modal'

/** Admin creates an account (POST /api/admin/users). */
export function AddUserModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) {
  const qc = useQueryClient()
  const ids = useId()
  const plans = useQuery({ queryKey: keys.plans, queryFn: fetchPlans, staleTime: 5 * 60_000 })
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'user' as 'user' | 'admin', plan: 'free' })
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }))

  const create = useMutation({
    mutationFn: () => createUser({ ...form, name: form.name.trim(), email: form.email.trim() }),
    onSuccess: async (u) => {
      await qc.invalidateQueries({ queryKey: keys.all })
      onCreated?.(u.id)
      onClose()
    },
  })

  return (
    <Modal title="Add user" subtitle="Create an account. The user can change the password later." onClose={onClose}>
      <form
        className="adm-form"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <div className="field">
          <label htmlFor={`${ids}-name`}>Name</label>
          <input id={`${ids}-name`} className="input" required maxLength={200} value={form.name} onChange={(e) => set('name', e.target.value)} data-autofocus />
        </div>
        <div className="field">
          <label htmlFor={`${ids}-email`}>Email</label>
          <input id={`${ids}-email`} className="input" type="email" required value={form.email} onChange={(e) => set('email', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${ids}-pw`}>Password <span className="faint">(min. 8 characters)</span></label>
          <input id={`${ids}-pw`} className="input" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={form.password} onChange={(e) => set('password', e.target.value)} />
        </div>
        <div className="adm-form-row">
          <div className="field">
            <label htmlFor={`${ids}-plan`}>Plan</label>
            <select id={`${ids}-plan`} className="select" value={form.plan} onChange={(e) => set('plan', e.target.value)}>
              {(plans.data ?? [{ code: 'free', name: 'Free' }]).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${ids}-role`}>Role</label>
            <select id={`${ids}-role`} className="select" value={form.role} onChange={(e) => set('role', e.target.value as 'user' | 'admin')}>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>
        {create.isError && <p className="alert alert-danger" role="alert">{adminError(create.error)}</p>}
        <div className="adm-modal-actions">
          <button type="button" className="btn" onClick={onClose} disabled={create.isPending}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={create.isPending}>{create.isPending ? 'Creating…' : 'Create user'}</button>
        </div>
      </form>
    </Modal>
  )
}
