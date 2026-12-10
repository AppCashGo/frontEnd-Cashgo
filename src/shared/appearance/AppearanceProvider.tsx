import { useEffect, useLayoutEffect, useState, type PropsWithChildren } from 'react'
import { AppearanceContext, palettes, type AppearancePreferences } from './appearance-context'
import './appearance.css'

const defaults: AppearancePreferences = { palette: 'cashgo', mode: 'light' }

function readPreferences(storageKey: string): AppearancePreferences {
  try {
    const raw = window.localStorage.getItem(storageKey)
    const value = raw ? JSON.parse(raw) as Partial<AppearancePreferences> | null : null
    return {
      palette: value?.palette && Object.prototype.hasOwnProperty.call(palettes, value.palette)
        ? value.palette
        : defaults.palette,
      mode: value?.mode === 'dark' ? 'dark' : 'light',
    }
  } catch {
    return defaults
  }
}

export function AppearanceProvider({ userId, children }: PropsWithChildren<{ userId: string }>) {
  const storageKey = `cashgo:appearance:${userId}`
  const [preferences, setPreferences] = useState(() => readPreferences(storageKey))

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.appPalette = preferences.palette
    root.dataset.appMode = preferences.mode
    return () => {
      delete root.dataset.appPalette
      delete root.dataset.appMode
    }
  }, [preferences])

  useEffect(() => {
    function syncFromStorage(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setPreferences(readPreferences(storageKey))
    }
    window.addEventListener('storage', syncFromStorage)
    return () => window.removeEventListener('storage', syncFromStorage)
  }, [storageKey])

  function update(next: AppearancePreferences) {
    setPreferences(next)
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // The active appearance is still available for this session.
    }
  }

  return (
    <AppearanceContext.Provider value={{
      preferences,
      setPalette: (palette) => update({ ...preferences, palette }),
      toggleMode: () => update({ ...preferences, mode: preferences.mode === 'light' ? 'dark' : 'light' }),
    }}>
      {children}
    </AppearanceContext.Provider>
  )
}
