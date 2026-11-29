import { describe, expect, it } from 'vitest'
import { formatDuration } from '../../ui/format'
import { pageList } from '../../ui/pageList'
import { checkDuration, checkFile } from '../uploadRules'

describe('formatDuration', () => {
  it('formats mm:ss and h:mm:ss', () => {
    expect(formatDuration(0)).toBe('00:00')
    expect(formatDuration(65)).toBe('01:05')
    expect(formatDuration(3725)).toBe('1:02:05')
    expect(formatDuration(null)).toBe('—')
  })
})

describe('pageList', () => {
  it('lists all pages when there are few', () => expect(pageList(2, 5)).toEqual([1, 2, 3, 4, 5]))
  it('collapses the middle', () => expect(pageList(6, 20)).toEqual([1, '…', 5, 6, 7, '…', 20]))
  it('keeps the start together', () => expect(pageList(1, 20)).toEqual([1, 2, '…', 20]))
})

describe('upload rules', () => {
  it('accepts supported extensions case-insensitively', () => {
    expect(checkFile(new File(['x'], 'A.MP3'))).toBeNull()
    expect(checkFile(new File(['x'], 'a.txt'))?.code).toBe('unsupported_format')
  })
  it('limits duration to 2 hours but tolerates unknown durations', () => {
    expect(checkDuration(7200)).toBeNull()
    expect(checkDuration(7201)?.code).toBe('audio_too_long')
    expect(checkDuration(null)).toBeNull()
  })
})
