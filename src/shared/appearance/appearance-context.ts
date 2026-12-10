import { createContext, useContext } from 'react'

export const palettes = {
  cashgo: { es: 'Azul CashGo', en: 'CashGo Blue', swatches: ['#1d5fa7', '#163b49', '#eaf4fd'] },
  forest: { es: 'Bosque', en: 'Forest', swatches: ['#21704e', '#23483a', '#e6f5eb'] },
  violet: { es: 'Violeta', en: 'Violet', swatches: ['#6940a8', '#483267', '#f2ebfc'] },
  terracotta: { es: 'Terracota', en: 'Terracotta', swatches: ['#9a432f', '#62382e', '#fbeee8'] },
} as const

export type AppearancePalette = keyof typeof palettes
export type AppearancePreferences = { palette: AppearancePalette; mode: 'light' | 'dark' }

export const AppearanceContext = createContext<{
  preferences: AppearancePreferences
  setPalette: (palette: AppearancePalette) => void
  toggleMode: () => void
} | null>(null)

export function useAppearance() {
  const appearance = useContext(AppearanceContext)
  if (!appearance) throw new Error('AppearanceProvider is required')
  return appearance
}
