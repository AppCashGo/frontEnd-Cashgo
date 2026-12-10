import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Moon, Palette, Sun } from 'lucide-react'
import { AppButton } from '@/shared/components/ui/AppButton'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import { useAppTranslation } from '@/shared/i18n/use-app-translation'
import { palettes, useAppearance, type AppearancePalette } from './appearance-context'
import styles from './AppearanceControls.module.css'

export function AppearanceControls() {
  const { languageCode } = useAppTranslation()
  const language = languageCode === 'en' ? 'en' : 'es'
  const spanish = language === 'es'
  const { preferences, setPalette, toggleMode } = useAppearance()
  const [isOpen, setIsOpen] = useState(false)
  const groupId = useId()
  const isDark = preferences.mode === 'dark'
  const heading = spanish ? 'Apariencia' : 'Appearance'
  const paletteLabel = spanish ? 'Paleta de colores' : 'Color palette'
  const modeLabel = spanish ? 'Modo nocturno' : 'Night mode'

  return (
    <div className={styles.controls}>
      <button
        aria-label={heading}
        aria-haspopup="dialog"
        className={styles.control}
        onClick={() => setIsOpen(true)}
        title={heading}
        type="button"
      >
        <Palette aria-hidden="true" />
        <span>{heading}</span>
      </button>
      <button
        aria-label={modeLabel}
        aria-pressed={isDark}
        className={styles.control}
        onClick={toggleMode}
        title={isDark ? (spanish ? 'Activar modo claro' : 'Turn on light mode') : modeLabel}
        type="button"
      >
        {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      </button>
      {isOpen && createPortal(
        <ModalShell
          ariaLabelledBy={`${groupId}-title`}
          closeLabel={spanish ? 'Cerrar' : 'Close'}
          isOpen
          onClose={() => setIsOpen(false)}
          panelClassName={styles.panel}
        >
          <div className={styles.heading}>
            <span className={styles.headingIcon}><Palette aria-hidden="true" /></span>
            <div>
              <h2 id={`${groupId}-title`}>{heading}</h2>
              <p>{spanish ? 'Personaliza cómo se ve CashGo en este navegador.' : 'Customize how CashGo looks in this browser.'}</p>
            </div>
          </div>
          <fieldset className={styles.palettes}>
            <legend>{paletteLabel}</legend>
            {(Object.keys(palettes) as AppearancePalette[]).map((id) => {
              const palette = palettes[id]
              return (
                <label className={styles.option} key={id}>
                  <input
                    checked={preferences.palette === id}
                    name={groupId}
                    onChange={() => setPalette(id)}
                    type="radio"
                  />
                  <span className={styles.optionContent}>
                    <span aria-hidden="true" className={styles.swatches}>
                      {palette.swatches.map((color) => <span key={color} style={{ backgroundColor: color }} />)}
                    </span>
                    <span className={styles.optionName}>
                      {palette[language]}
                      {preferences.palette === id && <Check aria-hidden="true" size={16} />}
                    </span>
                  </span>
                </label>
              )
            })}
          </fieldset>
          <div className={styles.footer}>
            <AppButton onClick={() => setIsOpen(false)}>{spanish ? 'Listo' : 'Done'}</AppButton>
          </div>
        </ModalShell>,
        document.body,
      )}
    </div>
  )
}
