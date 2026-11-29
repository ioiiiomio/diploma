import { avatarColor, initials } from '../utils'

export function Avatar({ name, email, size = 36 }: { name?: string | null; email?: string | null; size?: number }) {
  const c = avatarColor(email || name || '?')
  return (
    <span
      className="adm-avatar"
      aria-hidden="true"
      style={{ width: size, height: size, background: c.bg, color: c.fg, fontSize: size * 0.38 }}
    >
      {initials(name, email)}
    </span>
  )
}
