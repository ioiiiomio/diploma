import { Ellipsis } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface MenuItem {
  label: string
  icon?: ReactNode
  danger?: boolean
  onSelect: () => void
}

/** "⋯" actions menu. The popup is position:fixed so it is not clipped by scrolling table wrappers. */
export function RowMenu({ items, label }: { items: MenuItem[]; label: string }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.adm-menu')) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close()
        btn.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [pos])

  const open = () => {
    const r = btn.current?.getBoundingClientRect()
    if (r) setPos({ top: r.bottom + 6, right: window.innerWidth - r.right })
  }

  return (
    <span onClick={(e) => e.stopPropagation()}>
      <button
        ref={btn} type="button" className="adm-icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={!!pos}
        onClick={() => (pos ? setPos(null) : open())}
      >
        <Ellipsis size={18} aria-hidden />
      </button>
      {pos && (
        <div className="adm-menu" role="menu" style={{ top: pos.top, right: pos.right }}>
          {items.map((it) => (
            <button
              key={it.label} type="button" role="menuitem" className={`adm-menu-item${it.danger ? ' is-danger' : ''}`}
              onClick={() => {
                setPos(null)
                it.onSelect()
              }}
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
