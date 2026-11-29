import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { api, ApiError, type Schemas } from '../api/http'

export type Me = Schemas['MeOut']

interface AuthValue {
  user: Me | null
  isLoading: boolean
  login: (email: string, password: string) => Promise<Me>
  register: (email: string, password: string, name: string) => Promise<Me>
  logout: () => Promise<void>
  /** re-fetch /api/me (e.g. after an upload changed the usage numbers) */
  refresh: () => Promise<void>
}

const AuthContext = createContext<AuthValue | null>(null)
// eslint-disable-next-line react-refresh/only-export-components
export const ME_KEY = ['me'] as const

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<Me | null> => {
      try {
        return await api<Me>('/api/me')
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return null
        throw e
      }
    },
    staleTime: 60_000,
    retry: false,
  })

  /** Switch the signed-in user: drop everything cached for the previous user, then publish the new `me`.
   *  NOTE: never `qc.clear()` here — it detaches the mounted `useQuery(['me'])` observer, which then never
   *  sees the new value (the app would keep showing the anonymous UI until a reload). */
  const setUser = useCallback((me: Me | null) => {
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] })
    qc.setQueryData(ME_KEY, me)
  }, [qc])

  const login = useCallback(async (email: string, password: string) => {
    const me = await api<Me>('/api/auth/login', { method: 'POST', json: { email, password } })
    setUser(me)
    return me
  }, [setUser])

  const register = useCallback(async (email: string, password: string, name: string) => {
    const me = await api<Me>('/api/auth/register', { method: 'POST', json: { email, password, name } })
    setUser(me)
    return me
  }, [setUser])

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' })
    } finally {
      setUser(null)
    }
  }, [setUser])

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ME_KEY }), [qc])

  const value = useMemo<AuthValue>(
    () => ({ user: data ?? null, isLoading, login, register, logout, refresh }),
    [data, isLoading, login, register, logout, refresh],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
