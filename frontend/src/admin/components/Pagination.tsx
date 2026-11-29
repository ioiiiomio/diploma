import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fmtNum, pageWindow } from '../utils'

export function Pagination({
  page, pages, total, size, noun, onChange,
}: { page: number; pages: number; total: number; size: number; noun: string; onChange: (p: number) => void }) {
  const from = total ? (page - 1) * size + 1 : 0
  const to = Math.min(page * size, total)
  return (
    <div className="adm-pagination">
      <span className="muted" aria-live="polite">
        Showing {fmtNum(from)}–{fmtNum(to)} of {fmtNum(total)} {noun}
      </span>
      {pages > 1 && (
        <nav aria-label="Pagination" className="adm-pages">
          <button type="button" className="adm-page" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}>
            <ChevronLeft size={16} aria-hidden />
          </button>
          {pageWindow(page, pages).map((p, i) =>
            p === '…' ? (
              <span key={`e${i}`} className="adm-page-gap" aria-hidden>…</span>
            ) : (
              <button
                key={p} type="button" className={`adm-page${p === page ? ' is-active' : ''}`}
                aria-current={p === page ? 'page' : undefined} aria-label={`Page ${p}`} onClick={() => onChange(p)}
              >
                {p}
              </button>
            ),
          )}
          <button type="button" className="adm-page" aria-label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)}>
            <ChevronRight size={16} aria-hidden />
          </button>
        </nav>
      )}
    </div>
  )
}
