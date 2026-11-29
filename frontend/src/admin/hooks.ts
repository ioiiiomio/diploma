import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/** Read/write one URL query param; changing any param other than `page` resets to page 1. */
export function useParam(name: string): [string, (value: string) => void] {
  const [params, setParams] = useSearchParams()
  const value = params.get(name) ?? ''
  const set = useCallback(
    (next: string) =>
      setParams(
        () => {
          // Read the CURRENT url, not the router's snapshot: setSearchParams updaters are not queued, so two quick
          // filter changes would otherwise both start from the same stale params and the second would undo the first.
          const n = new URLSearchParams(window.location.search)
          if (next) n.set(name, next)
          else n.delete(name)
          if (name !== 'page') n.delete('page')
          return n
        },
        { replace: true },
      ),
    [name, setParams],
  )
  return [value, set]
}

export function usePage(): [number, (p: number) => void] {
  const [raw, setRaw] = useParam('page')
  const page = Math.max(parseInt(raw, 10) || 1, 1)
  return [page, (p) => setRaw(p > 1 ? String(p) : '')]
}

/**
 * A text input bound to a URL query param with debounce: typing updates the input immediately and the URL
 * (hence the query) after `delay` ms; external URL changes (e.g. the top-bar search) update the input.
 */
export function useSearchInput(name: string, delay = 300): [string, (v: string) => void] {
  const [urlValue, setUrlValue] = useParam(name)
  const [input, setInput] = useState(urlValue)
  const [prevUrl, setPrevUrl] = useState(urlValue)
  if (urlValue !== prevUrl) {
    setPrevUrl(urlValue)
    setInput(urlValue)
  }
  useEffect(() => {
    if (input === urlValue) return
    const id = setTimeout(() => setUrlValue(input), delay) // untrimmed, so the input is never rewritten under the cursor
    return () => clearTimeout(id)
  }, [input, urlValue, setUrlValue, delay])
  return [input, setInput]
}
