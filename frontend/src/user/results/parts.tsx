import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { speakerNumber, speakerStyle, type Score } from './lib'
import './results.css'

/** Importance badge: colour + number + label, never colour alone. */
export function ScoreBadge({ score }: { score: Score }) {
  const { t } = useTranslation()
  const label = t(`results.scores.${score}.label`)
  return (
    <span
      className={`res-score res-score--${score}`}
      title={`${t('results.scores.aria', { score, label })} — ${t(`results.scores.${score}.desc`)}`}
    >
      <strong>{score}</strong>
      <span>{label}</span>
    </span>
  )
}

/** "SPEAKER_00" -> "Speaker 1", with a stable colour per speaker. */
export function SpeakerPill({ speaker }: { speaker: string }) {
  const { t } = useTranslation()
  const n = speakerNumber(speaker)
  const label = n !== null ? t('results.transcript.speaker', { n }) : speaker
  return (
    <span className={`res-spk res-spk--${speakerStyle(speaker)}`}>
      <span className="res-spk__dot" aria-hidden="true" />
      {label}
    </span>
  )
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  } catch {
    return false
  }
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useTranslation()
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function onClick() {
    const ok = await writeClipboard(text)
    setState(ok ? 'copied' : 'failed')
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState('idle'), 2000)
  }

  return (
    <button type="button" className="btn btn-sm" onClick={() => void onClick()} disabled={!text} aria-label={label}>
      {state === 'copied' ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
      <span>{t('results.summary.copy')}</span>
      <span className="sr-only" role="status" aria-live="polite">
        {state === 'copied' ? t('results.summary.copied') : state === 'failed' ? t('results.summary.copyFailed') : ''}
      </span>
      {state === 'copied' && <span aria-hidden="true" className="res-copied">{t('results.summary.copied')}</span>}
      {state === 'failed' && <span aria-hidden="true" className="res-copied res-copied--fail">{t('results.summary.copyFailed')}</span>}
    </button>
  )
}
