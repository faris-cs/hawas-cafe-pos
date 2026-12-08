'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { LanguageContext, translate, localizedMenuName, type Language, type TranslationKey } from '@/lib/i18n'

const LANGUAGE_STORAGE_KEY = 'hawas-cafe-language'

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>('ar')
  const direction: 'rtl' | 'ltr' = language === 'ar' ? 'rtl' : 'ltr'

  const setLanguage = useCallback((nextLanguage: Language) => {
    setLanguageState(nextLanguage)
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage)
  }, [])

  useEffect(() => {
    const savedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    if (savedLanguage === 'ar' || savedLanguage === 'en') setLanguageState(savedLanguage)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = direction
  }, [language, direction])

  const t = useCallback((key: TranslationKey, values?: Record<string, string | number>) => translate(language, key, values), [language])
  const menuName = useCallback((name: string) => localizedMenuName(language, name), [language])
  const value = useMemo(() => ({ language, direction, setLanguage, t, menuName }), [language, direction, setLanguage, t, menuName])

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}
