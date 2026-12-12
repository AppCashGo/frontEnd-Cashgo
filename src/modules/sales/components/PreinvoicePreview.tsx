import { useCallback, useRef, useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { AppButton } from '@/shared/components/ui/AppButton'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import { buildPreinvoiceDocument, type PreinvoiceDocument } from '../utils/preinvoice-document'
import styles from './PreinvoicePreview.module.css'

export function PreinvoicePreview({ data, onClose }: {
  data: PreinvoiceDocument
  onClose: () => void
}) {
  const [thermal, setThermal] = useState(false)
  const [isReady, setReady] = useState(false)
  const [printError, setPrintError] = useState(false)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const handleFrameLoad = useCallback(() => {
    const preview = frameRef.current?.contentDocument
    if (!preview?.querySelector('.sheet')) return
    preview.onkeydown = (event) => {
      if (event.key === 'Escape') closeRef.current()
    }
    setReady(true)
  }, [])

  function print() {
    try {
      const documentWindow = frameRef.current?.contentWindow
      if (!documentWindow) throw new Error('Preinvoice preview unavailable')
      setPrintError(false)
      documentWindow.print()
    } catch {
      setPrintError(true)
    }
  }

  return (
    <ModalShell
      ariaLabelledBy="preinvoice-preview-title"
      closeLabel="Cerrar prefactura"
      isOpen
      panelClassName={styles.panel}
      onClose={onClose}
    >
      <header className={styles.header}>
        <h2 id="preinvoice-preview-title">Vista previa de la prefactura</h2>
        <label className={styles.format}>
          <span>Formato</span>
          <select value={thermal ? 'thermal' : 'letter'} onChange={(event) => {
            setReady(false)
            setPrintError(false)
            setThermal(event.target.value === 'thermal')
          }}>
            <option value="letter">Carta</option>
            <option value="thermal">Térmico ({data.ticketWidth})</option>
          </select>
        </label>
      </header>
      <iframe
        key={thermal ? 'thermal' : 'letter'}
        ref={frameRef}
        className={styles.document}
        title="Documento de prefactura"
        sandbox="allow-same-origin allow-modals"
        srcDoc={buildPreinvoiceDocument(data, thermal)}
        tabIndex={0}
        onLoad={handleFrameLoad}
      />
      <footer className={styles.footer}>
        {printError ? <p role="alert">No pudimos abrir el diálogo de impresión. Intenta nuevamente.</p> : null}
        <AppButton variant="secondary" startIcon={<ArrowLeft aria-hidden="true" />} onClick={onClose}>
          Volver a la venta
        </AppButton>
        <AppButton disabled={!isReady} startIcon={<Printer aria-hidden="true" />} onClick={print}>
          Imprimir o guardar PDF
        </AppButton>
      </footer>
    </ModalShell>
  )
}
