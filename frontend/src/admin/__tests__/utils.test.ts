import { describe, expect, it } from 'vitest'
import {
  deriveSubscriptionStatus, describeActivity, dateInputValue, endOfDayISO, fmtDuration, fmtProcessing, initials,
  isFutureDay, niceAxis, pageWindow, timeAgo, avatarColor,
} from '../utils'

const NOW = new Date('2026-11-29T12:00:00Z').getTime()
const days = (n: number) => new Date(NOW + n * 86_400_000).toISOString()

describe('deriveSubscriptionStatus', () => {
  it('active without expiry stays active', () => {
    expect(deriveSubscriptionStatus({ status: 'active', expires_at: null }, NOW)).toBe('active')
  })
  it('active ending within 7 days is "expiring" (Expiring soon)', () => {
    expect(deriveSubscriptionStatus({ status: 'active', expires_at: days(3) }, NOW)).toBe('expiring')
    expect(deriveSubscriptionStatus({ status: 'active', expires_at: days(7) }, NOW)).toBe('expiring')
  })
  it('active ending later than 7 days stays active', () => {
    expect(deriveSubscriptionStatus({ status: 'active', expires_at: days(8) }, NOW)).toBe('active')
  })
  it('active but already past its expiry is shown as expired', () => {
    expect(deriveSubscriptionStatus({ status: 'active', expires_at: days(-1) }, NOW)).toBe('expired')
  })
  it('non-active statuses are passed through', () => {
    expect(deriveSubscriptionStatus({ status: 'expired', expires_at: days(-5) }, NOW)).toBe('expired')
    expect(deriveSubscriptionStatus({ status: 'cancelled', expires_at: days(3) }, NOW)).toBe('cancelled')
  })
  it('window is configurable', () => {
    expect(deriveSubscriptionStatus({ status: 'active', expires_at: days(10) }, NOW, 14)).toBe('expiring')
  })
})

describe('formatting', () => {
  it('timeAgo', () => {
    expect(timeAgo(new Date(NOW - 20_000).toISOString(), NOW)).toBe('just now')
    expect(timeAgo(new Date(NOW - 5 * 60_000).toISOString(), NOW)).toBe('5 min ago')
    expect(timeAgo(new Date(NOW - 3 * 3_600_000).toISOString(), NOW)).toBe('3 h ago')
    expect(timeAgo(new Date(NOW - 2 * 86_400_000).toISOString(), NOW)).toBe('2 d ago')
    expect(timeAgo(null, NOW)).toBe('—')
  })
  it('fmtDuration', () => {
    expect(fmtDuration(2901)).toBe('48:21')
    expect(fmtDuration(4328)).toBe('1:12:08')
    expect(fmtDuration(null)).toBe('—')
  })
  it('fmtProcessing', () => {
    expect(fmtProcessing('2026-11-26T14:32:00Z', '2026-11-26T14:36:18Z')).toBe('4 min 18 s')
    expect(fmtProcessing('2026-11-26T14:32:00Z', '2026-11-26T14:32:09Z')).toBe('9 s')
    expect(fmtProcessing('2026-11-26T14:32:00Z', null)).toBe('—')
  })
  it('initials and avatar colour are stable', () => {
    expect(initials('Aigerim Amanzhol')).toBe('AA')
    expect(initials('Madonna')).toBe('MA')
    expect(initials('', 'x@y.kz')).toBe('X@')
    expect(avatarColor('a@b.kz')).toEqual(avatarColor('a@b.kz'))
  })
})

describe('dates', () => {
  it('dateInputValue / endOfDayISO / isFutureDay', () => {
    expect(dateInputValue(30, new Date(2026, 10, 29, 12))).toBe('2026-12-29')
    expect(new Date(endOfDayISO('2026-12-31')).getFullYear()).toBe(2026)
    expect(isFutureDay('2099-01-01')).toBe(true)
    expect(isFutureDay('2000-01-01')).toBe(false)
  })
})

describe('pageWindow', () => {
  it('shows everything for few pages', () => expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5]))
  it('first pages with trailing ellipsis (like the mockup)', () => expect(pageWindow(1, 156)).toEqual([1, 2, 3, 4, 5, '…', 156]))
  it('middle', () => expect(pageWindow(50, 156)).toEqual([1, '…', 49, 50, 51, '…', 156]))
  it('last pages', () => expect(pageWindow(156, 156)).toEqual([1, '…', 152, 153, 154, 155, 156]))
})

describe('niceAxis', () => {
  it('rounds to 4 whole-number ticks', () => {
    expect(niceAxis(0)).toEqual({ step: 1, top: 4 })
    expect(niceAxis(148)).toEqual({ step: 50, top: 200 })
    expect(niceAxis(7)).toEqual({ step: 2, top: 8 })
  })
})

describe('describeActivity', () => {
  it('plan_changed shows the transition and the admin', () => {
    const d = describeActivity({ type: 'plan_changed', meta: { from_plan: 'free', to_plan: 'pro', admin_email: 'admin@summyai.kz' } })
    expect(d.kind).toBe('plan')
    expect(d.title).toBe('Plan changed: free → pro')
    expect(d.detail).toContain('admin@summyai.kz')
  })
  it('login via register is a signup', () => {
    expect(describeActivity({ type: 'login', meta: { method: 'register' } }).title).toBe('New user signed up')
    expect(describeActivity({ type: 'login', meta: { method: 'password' } }).title).toBe('User logged in')
  })
  it('job events carry duration, language and mode', () => {
    const d = describeActivity({ type: 'job_done', meta: { duration_sec: 2901, lang: 'ru', mode: 'both' } })
    expect(d.detail).toBe('48:21 · RU · Compare')
  })
  it('unknown types do not crash', () => {
    expect(describeActivity({ type: 'something_new', meta: {} }).title).toBe('something new')
  })
})
