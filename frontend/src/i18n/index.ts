import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import en from './locales/en.json'
import kk from './locales/kk.json'
import ru from './locales/ru.json'
import resultsEn from './locales/results.en.json'
import resultsKk from './locales/results.kk.json'
import resultsRu from './locales/results.ru.json'

export const LANGUAGES = ['en', 'ru', 'kk'] as const
export type UiLang = (typeof LANGUAGES)[number]

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // `results.*` strings live in their own files (owned by the Results screen module)
    resources: {
      en: { translation: { ...en, results: resultsEn } },
      ru: { translation: { ...ru, results: resultsRu } },
      kk: { translation: { ...kk, results: resultsKk } },
    },
    supportedLngs: LANGUAGES as unknown as string[],
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    detection: { order: ['localStorage', 'navigator'], lookupLocalStorage: 'summyai.lang', caches: ['localStorage'] },
  })

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng
})
document.documentElement.lang = i18n.language

export default i18n
