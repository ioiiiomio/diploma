import { Ban, CircleCheck, CircleX, Crown, Download, LogIn, Shield, ShieldCheck, Trash, Upload, UserPlus, Activity } from 'lucide-react'
import type { ActivityKind } from '../utils'

const ICONS: Record<ActivityKind, { icon: typeof Activity; tone: string }> = {
  signup: { icon: UserPlus, tone: 'indigo' },
  login: { icon: LogIn, tone: 'neutral' },
  upload: { icon: Upload, tone: 'indigo' },
  done: { icon: CircleCheck, tone: 'lime' },
  failed: { icon: CircleX, tone: 'red' },
  export: { icon: Download, tone: 'neutral' },
  delete: { icon: Trash, tone: 'neutral' },
  plan: { icon: Crown, tone: 'indigo' },
  block: { icon: Ban, tone: 'red' },
  unblock: { icon: ShieldCheck, tone: 'lime' },
  role: { icon: Shield, tone: 'indigo' },
  other: { icon: Activity, tone: 'neutral' },
}

export function ActivityIcon({ kind }: { kind: ActivityKind }) {
  const { icon: Icon, tone } = ICONS[kind]
  return (
    <span className={`adm-act-icon adm-tone-${tone}`} aria-hidden>
      <Icon size={17} />
    </span>
  )
}
