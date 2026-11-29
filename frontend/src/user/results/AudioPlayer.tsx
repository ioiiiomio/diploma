import { Pause, Play } from 'lucide-react'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatClock } from './lib'
import './results.css'

export interface PlayerHandle {
  /** Jump to `sec`; starts playback when `play` is true. Works before the audio metadata has loaded. */
  seek: (sec: number, opts?: { play?: boolean }) => void
}

interface Props {
  url: string
  /** shown until the audio element reports its own duration */
  fallbackDuration: number
  /** current playback position, ~4x/s while playing */
  onTime?: (sec: number) => void
  /** false when the presigned URL is about to expire */
  isFresh: () => boolean
  refreshUrl: () => unknown
}

/**
 * Compact audio player for the presigned URL. Seeks requested before `loadedmetadata`
 * (or while the URL is being refreshed) are remembered and applied as soon as the media is ready.
 */
const AudioPlayer = forwardRef<PlayerHandle, Props>(function AudioPlayer(
  { url, fallbackDuration, onTime, isFresh, refreshUrl },
  ref,
) {
  const { t } = useTranslation()
  const audioRef = useRef<HTMLAudioElement>(null)
  const pending = useRef<{ t: number; play?: boolean } | null>(null)
  const lastTime = useRef(0)
  const wasPlaying = useRef(false)
  const lastErrorAt = useRef(0)
  const prevUrl = useRef(url)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(fallbackDuration)
  const [playing, setPlaying] = useState(false)

  const publishTime = useCallback(
    (sec: number) => {
      lastTime.current = sec
      setTime(sec)
      onTime?.(sec)
    },
    [onTime],
  )

  /** Apply the remembered seek once the media knows its length (readyState >= HAVE_METADATA). */
  const applyPending = useCallback(() => {
    const a = audioRef.current
    const p = pending.current
    if (!a || !p || a.readyState < 1) return
    pending.current = null
    a.currentTime = p.t
    publishTime(p.t)
    if (p.play) void Promise.resolve(a.play()).catch(() => undefined) // autoplay can be blocked
  }, [publishTime])

  useImperativeHandle(
    ref,
    () => ({
      seek(sec, opts) {
        pending.current = { t: Math.max(0, sec), play: opts?.play }
        if (!isFresh()) {
          void refreshUrl() // the new src fires loadedmetadata, which applies the pending seek
          return
        }
        applyPending()
      },
    }),
    [applyPending, isFresh, refreshUrl],
  )

  // URL replaced (refetched before expiry): resume where we were once the new source is ready.
  useEffect(() => {
    if (prevUrl.current === url) return
    prevUrl.current = url
    if (!pending.current && lastTime.current > 0) pending.current = { t: lastTime.current, play: wasPlaying.current }
  }, [url])

  function onError() {
    // An expired/invalid presigned URL surfaces as a media error: fetch a fresh one (at most every 10 s).
    if (Date.now() - lastErrorAt.current < 10_000) return
    lastErrorAt.current = Date.now()
    if (!pending.current && lastTime.current > 0) pending.current = { t: lastTime.current, play: wasPlaying.current }
    void refreshUrl()
  }

  function toggle() {
    const a = audioRef.current
    if (!a) return
    if (a.paused) void Promise.resolve(a.play()).catch(() => undefined)
    else a.pause()
  }

  const withHours = Math.max(duration, fallbackDuration) >= 3600
  const pct = duration > 0 ? Math.min(100, (time / duration) * 100) : 0

  return (
    <div className="res-player" role="group" aria-label={t('results.player.label')}>
      <button
        type="button"
        className="btn btn-lime btn-icon res-player__btn"
        onClick={toggle}
        aria-label={playing ? t('results.player.pause') : t('results.player.play')}
      >
        {playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
      </button>
      <span className="res-player__time" aria-hidden="true">
        {formatClock(time, withHours)} / {formatClock(duration, withHours)}
      </span>
      <input
        className="res-player__seek"
        type="range"
        min={0}
        max={Math.max(duration, 1)}
        step={1}
        value={Math.min(time, Math.max(duration, 1))}
        style={{ ['--pct' as string]: `${pct}%` }}
        aria-label={t('results.player.seek')}
        aria-valuetext={`${formatClock(time, withHours)} / ${formatClock(duration, withHours)}`}
        onChange={(e) => {
          const v = Number(e.target.value)
          pending.current = { t: v }
          setTime(v)
          applyPending()
        }}
      />
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setDuration(d)
          applyPending()
        }}
        onTimeUpdate={(e) => publishTime(e.currentTarget.currentTime)}
        onPlay={() => {
          wasPlaying.current = true
          setPlaying(true)
        }}
        onPause={() => {
          wasPlaying.current = false
          setPlaying(false)
        }}
        onEnded={() => setPlaying(false)}
        onError={onError}
      />
    </div>
  )
})

export default AudioPlayer
