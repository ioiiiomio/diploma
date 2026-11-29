import { ArrowRight, ArrowDown, Filter, Languages, Layers, ListChecks, Mic, Play, Sparkles, GraduationCap, Briefcase, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { LanguageSwitcher } from '../ui/LanguageSwitcher'
import { Logo } from '../ui/Logo'
import './user.css'

const BARS = [10, 18, 28, 14, 34, 22, 40, 26, 16, 30, 20, 36, 12, 24, 32, 18, 10, 22]

function HeroVisual() {
  const { t } = useTranslation()
  return (
    <div className="land-visual" aria-hidden>
      <div className="land-chip"><Filter size={16} />{t('landing.chipImportant')}</div>
      <div className="land-audio">
        <span className="land-play"><Play size={16} fill="currentColor" /></span>
        <div className="land-wave">{BARS.map((h, i) => <i key={i} style={{ height: h }} />)}</div>
        <div className="land-file"><strong>interview.mp3</strong><span>48:21</span></div>
      </div>
      <ArrowDown className="land-arrow" size={34} />
      <div className="land-summary">
        <div className="row" style={{ gap: 8, fontWeight: 700 }}><Sparkles size={18} color="var(--indigo)" />{t('landing.cardSummary')}</div>
        {[100, 82, 64].map((w, i) => (
          <div key={i} className="land-line"><i /><span style={{ width: `${w}%` }} /></div>
        ))}
      </div>
    </div>
  )
}

export default function Landing() {
  const { t } = useTranslation()
  const features = [
    { icon: <Mic size={22} />, text: t('landing.features.transcribe') },
    { icon: <Layers size={22} />, text: t('landing.features.score') },
    { icon: <ListChecks size={22} />, text: t('landing.features.compare') },
    { icon: <Languages size={22} />, text: t('landing.features.langs') },
  ]
  const audiences = [
    { icon: <Users size={26} />, key: 'students' },
    { icon: <GraduationCap size={26} />, key: 'researchers' },
    { icon: <Briefcase size={26} />, key: 'professionals' },
  ] as const

  return (
    <div className="land">
      <header className="land-header">
        <Link to="/" aria-label="SummyAI"><Logo size={30} /></Link>
        <nav className="land-nav" aria-label={t('shell.mainNav')}>
          <a href="#features">{t('landing.nav.features')}</a>
          <a href="#how">{t('landing.nav.how')}</a>
        </nav>
        <div className="row">
          <LanguageSwitcher />
          <Link to="/login" className="btn btn-sm">{t('landing.nav.login')}</Link>
          <Link to="/register" className="btn btn-sm btn-lime">{t('landing.nav.start')}</Link>
        </div>
      </header>

      <main>
        <section className="land-hero">
          <div className="land-hero-text">
            <div className="land-badge">
              <Sparkles size={16} color="var(--indigo)" aria-hidden />
              {t('landing.badge.audio')} <ArrowRight size={14} aria-hidden /> {t('landing.badge.transcript')} <ArrowRight size={14} aria-hidden /> {t('landing.badge.insights')}
            </div>
            <h1 className="land-title">
              {t('landing.heroA')} <span className="land-hl">{t('landing.heroB')}</span>
            </h1>
            <p className="land-lead">{t('landing.heroText')}</p>
            <div className="row" style={{ flexWrap: 'wrap', gap: 14 }}>
              <Link to="/register" className="btn btn-primary btn-lg">{t('landing.ctaStart')}<ArrowRight size={18} aria-hidden /></Link>
              <a href="#how" className="btn btn-lg"><Play size={16} aria-hidden />{t('landing.ctaHow')}</a>
            </div>
          </div>
          <HeroVisual />
        </section>

        <section id="features" className="land-section" aria-label={t('landing.features.title')}>
          <ul className="land-features">
            {features.map((f, i) => (
              <li key={i}><span className="land-feature-icon">{f.icon}</span><span>{f.text}</span></li>
            ))}
          </ul>
          <ul className="land-audiences">
            {audiences.map((a) => (
              <li key={a.key}>
                <span className="land-aud-icon">{a.icon}</span>
                <div><strong>{t(`landing.audiences.${a.key}.title`)}</strong><p className="muted">{t(`landing.audiences.${a.key}.text`)}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section id="how" className="land-section">
          <h2 style={{ textAlign: 'center', marginBottom: 24 }}>{t('landing.how.title')}</h2>
          <div className="land-steps">
            {(['upload', 'score', 'summary'] as const).map((k) => (
              <div key={k} className="card">
                <h3>{t(`landing.how.${k}.title`)}</h3>
                <p className="muted" style={{ marginTop: 8 }}>{t(`landing.how.${k}.text`)}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="land-footer muted">{t('landing.footer')}</footer>
    </div>
  )
}
