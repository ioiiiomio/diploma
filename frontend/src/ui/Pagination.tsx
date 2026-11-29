import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { pageList } from './pageList'

interface Props {
  page: number
  pages: number
  total: number
  size: number
  onPage: (p: number) => void
}

export function Pagination({ page, pages, total, size, onPage }: Props) {
  const { t } = useTranslation()
  if (total === 0) return null
  const from = (page - 1) * size + 1
  const to = Math.min(page * size, total)
  return (
    <nav className="pagination" aria-label={t('history.pagination')}>
      <span className="muted">{t('history.showing', { from, to, total })}</span>
      <div className="pagination-pages">
        <button type="button" className="btn btn-icon btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t('common.previous')}>
          <ChevronLeft size={18} aria-hidden />
        </button>
        {pageList(page, pages).map((p, i) =>
          p === '…' ? (
            <span key={`gap${i}`} className="faint" aria-hidden>…</span>
          ) : (
            <button
              key={p} type="button" className={`btn btn-icon btn-sm ${p === page ? 'btn-lime' : ''}`}
              aria-current={p === page ? 'page' : undefined} aria-label={t('history.pageOf', { page: p, pages })} onClick={() => onPage(p)}
            >
              {p}
            </button>
          ),
        )}
        <button type="button" className="btn btn-icon btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t('common.next')}>
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>
    </nav>
  )
}
