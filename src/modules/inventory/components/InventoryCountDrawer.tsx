import {
  ArrowLeft,
  Camera,
  Check,
  ClipboardCheck,
  ClipboardList,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  TriangleAlert,
  XCircle,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BarcodeScannerModal } from '@/shared/barcode/BarcodeScannerModal'
import { normalizeBarcode } from '@/shared/barcode/normalize-barcode'
import { playBarcodeScanSound } from '@/shared/barcode/barcode-scan-sound'
import { useHardwareBarcodeScanner } from '@/shared/barcode/use-hardware-barcode-scanner'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { useCompleteInventoryAuditMutation } from '@/modules/inventory/hooks/use-inventory-query'
import {
  auditReasons,
  cancelInventoryAudit,
  createInventoryAudit,
  downloadInventoryAuditPdf,
  getInventoryAudit,
  inventoryAuditsQueryKey,
  listInventoryAudits,
  recountInventoryAudit,
  saveInventoryAudit,
  type AuditItem,
  type AuditLineInput,
  type AuditReason,
  type InventoryAudit,
} from '@/modules/inventory/services/inventory-audits-api'
import type {
  InventoryCountResult,
  InventoryProductCategory,
} from '@/modules/inventory/types/inventory'
import { SideDrawer } from '@/shared/components/ui/SideDrawer'
import { AppButton } from '@/shared/components/ui/AppButton'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { formatCurrency } from '@/shared/utils/format-currency'
import { downloadWorkbook } from '@/shared/utils/download-workbook'
import { downloadPdfBlob } from '@/shared/utils/pdf-document-actions'
import styles from './InventoryCountDrawer.module.css'

type Screen = 'HISTORY' | 'CREATE' | 'COUNT' | 'REVIEW' | 'DETAIL'
type Edits = Record<number, AuditLineInput>
type Props = {
  isOpen: boolean
  categories: InventoryProductCategory[]
  persistenceKey: string
  onClose: () => void
  onApplied: (result: InventoryCountResult) => void
}

const date = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
})
const movementLabels: Record<string, string> = {
  SALE_OUT: 'Venta',
  SALE_CANCELLED_IN: 'Anulación de venta',
  INITIAL_STOCK: 'Stock inicial',
  IN: 'Entrada de inventario',
  OUT: 'Salida de inventario',
  ADJUSTMENT: 'Ajuste de inventario',
  PRODUCTION_IN: 'Producción',
  WASTE_OUT: 'Merma',
  RETURN_IN: 'Devolución',
  DAMAGED_OUT: 'Daño',
}
const statuses = {
  DRAFT: 'En borrador',
  COMPLETED: 'Finalizado',
  CANCELLED: 'Cancelado',
}

function readLegacyDraft(key: string): Record<string, string> {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (data?.version !== 1 || !data.counts || typeof data.counts !== 'object')
      return {}
    return Object.fromEntries(
      Object.entries(data.counts).filter(
        ([, value]) =>
          typeof value === 'string' &&
          /^\d+$/.test(value) &&
          Number(value) <= 2_147_483_647,
      ),
    ) as Record<string, string>
  } catch {
    return {}
  }
}

function toEdit(item: AuditItem): AuditLineInput {
  return {
    productId: item.productId,
    countedStock: item.countedStock,
    classification: item.classification,
    note: item.note,
  }
}

function differenceLabel(value: number) {
  return value === 0
    ? 'Coincide'
    : value > 0
      ? `Sobran ${value}`
      : `Faltan ${Math.abs(value)}`
}

function auditResult(audit: InventoryAudit): InventoryCountResult {
  return {
    countedCount: audit.countedCount,
    adjustedCount: audit.adjustedCount,
    unchangedCount: audit.unchangedCount,
    totalDifference: audit.totalDifference,
    adjustments: audit.items
      .filter((item) => item.difference !== null && item.difference !== 0)
      .map((item) => ({
        productId: String(item.productId),
        productName: item.name,
        previousStock: item.expectedStock,
        countedStock: item.countedStock!,
        difference: item.difference!,
      })),
  }
}

export function InventoryCountDrawer({
  isOpen,
  categories,
  persistenceKey,
  onClose,
  onApplied,
}: Props) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId)
  const queryClient = useQueryClient()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const completeMutation = useCompleteInventoryAuditMutation()
  const auditsQuery = useQuery({
    queryKey: [...inventoryAuditsQueryKey, businessId],
    queryFn: listInventoryAudits,
    enabled: isOpen && Boolean(businessId),
  })
  const [screen, setScreen] = useState<Screen>('HISTORY')
  const [audit, setAudit] = useState<InventoryAudit | null>(null)
  const auditRef = useRef<InventoryAudit | null>(null)
  const [edits, setEdits] = useState<Edits>({})
  const editsRef = useRef<Edits>({})
  const dirty = useRef(new Map<number, AuditLineInput>())
  const inflight = useRef<Promise<boolean> | null>(null)
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [blind, setBlind] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [listFilter, setListFilter] = useState<
    'all' | 'DRAFT' | 'COMPLETED' | 'CANCELLED'
  >('all')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [legacy, setLegacy] = useState<Record<string, string>>({})
  const inputRefs = useRef(new Map<number, HTMLInputElement>())

  useEffect(() => {
    if (isOpen) setLegacy(readLegacyDraft(persistenceKey))
  }, [isOpen, persistenceKey])

  function refreshList() {
    void queryClient.invalidateQueries({ queryKey: inventoryAuditsQueryKey })
  }

  function useRecord(record: InventoryAudit, resetEdits: boolean) {
    auditRef.current = record
    setAudit(record)
    if (resetEdits) {
      const next = Object.fromEntries(
        record.items.map((item) => [item.productId, toEdit(item)]),
      )
      editsRef.current = next
      dirty.current.clear()
      setEdits(next)
    }
  }

  const flush = useCallback(async (): Promise<boolean> => {
    if (inflight.current) return inflight.current
    const pending = async () => {
      setSaving(true)
      try {
        while (dirty.current.size && auditRef.current?.status === 'DRAFT') {
          const active = auditRef.current
          const batch = [...dirty.current.values()].slice(0, 500)
          batch.forEach((item) => dirty.current.delete(item.productId))
          try {
            const saved = await saveInventoryAudit(
              active.id,
              active.revision,
              batch,
            )
            auditRef.current = saved
            setAudit(saved)
            setError('')
          } catch (failure) {
            batch.forEach((item) => {
              if (!dirty.current.has(item.productId))
                dirty.current.set(item.productId, item)
            })
            setError(
              getErrorMessage(failure, 'No se pudo guardar el borrador.'),
            )
            return false
          }
        }
        void queryClient.invalidateQueries({
          queryKey: inventoryAuditsQueryKey,
        })
        return true
      } finally {
        setSaving(false)
      }
    }
    if (!dirty.current.size) return true
    inflight.current = pending()
    try {
      return await inflight.current
    } finally {
      inflight.current = null
    }
  }, [queryClient])

  useEffect(() => {
    if (!isOpen || !dirty.current.size) return
    const timer = window.setTimeout(() => void flush(), 700)
    return () => window.clearTimeout(timer)
  }, [edits, isOpen, flush])

  useEffect(() => {
    if (
      !isOpen ||
      screen !== 'COUNT' ||
      busy ||
      saving ||
      audit?.status !== 'DRAFT'
    )
      return
    const id = audit.id
    let cancelled = false
    const timer = window.setInterval(async () => {
      const previous = auditRef.current
      if (
        !previous ||
        previous.id !== id ||
        dirty.current.size ||
        inflight.current
      )
        return
      try {
        const record = await getInventoryAudit(id)
        if (
          cancelled ||
          auditRef.current !== previous ||
          dirty.current.size ||
          inflight.current
        )
          return
        auditRef.current = record
        setAudit(record)
        if (record.revision !== previous.revision) {
          const values = Object.fromEntries(
            record.items.map((item) => [item.productId, toEdit(item)]),
          )
          editsRef.current = values
          setEdits(values)
          setNotice('El conteo fue actualizado desde otro dispositivo.')
          if (record.status !== 'DRAFT') setScreen('DETAIL')
        }
      } catch {
        // The explicit refresh and the completion endpoint still validate stock.
      }
    }, 15_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [isOpen, screen, busy, saving, audit?.id, audit?.status])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty.current.size && !inflight.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  function updateLine(productId: number, change: Partial<AuditLineInput>) {
    const current = editsRef.current[productId]
    if (!current) return
    const next = { ...current, ...change }
    if (
      change.countedStock !== undefined &&
      change.countedStock !== current.countedStock
    ) {
      next.classification = null
      next.note = null
    }
    const values = { ...editsRef.current, [productId]: next }
    editsRef.current = values
    dirty.current.set(productId, next)
    setEdits(values)
  }

  async function openAudit(id: number) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const record = await getInventoryAudit(id)
      useRecord(record, true)
      setSearch('')
      setFilter('all')
      setScreen(record.status === 'DRAFT' ? 'COUNT' : 'DETAIL')
    } catch (failure) {
      setError(getErrorMessage(failure, 'No pudimos abrir el conteo.'))
    } finally {
      setBusy(false)
    }
  }

  function openCreate() {
    setTitle(`Conteo del ${new Date().toLocaleDateString('es-CO')}`)
    setCategory('')
    setBlind(false)
    setError('')
    setScreen('CREATE')
  }

  async function startAudit(importLegacy = false) {
    if (busy) return
    if (
      importLegacy &&
      !(await confirm({
        title: 'Recuperar conteo anterior',
        description:
          'Las cantidades se guardarán como borrador con una nueva referencia de inventario. Comprueba físicamente los productos recuperados antes de aplicar diferencias.',
        confirmLabel: 'Recuperar borrador',
      }))
    )
      return
    if (!importLegacy && !title.trim())
      return setError('Escribe un nombre para el conteo.')
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const record = await createInventoryAudit({
        title: importLegacy ? 'Conteo local recuperado' : title.trim(),
        categoryId: !importLegacy && category ? Number(category) : undefined,
        blind: !importLegacy && blind,
      })
      useRecord(record, true)
      setScreen('COUNT')
      setSearch('')
      setFilter('all')
      if (importLegacy) {
        const items = record.items
          .filter((item) => legacy[String(item.productId)] !== undefined)
          .map((item) => ({
            ...toEdit(item),
            countedStock: Number(legacy[String(item.productId)]),
          }))
        for (const item of items) updateLine(item.productId, item)
        if (await flush()) {
          localStorage.removeItem(persistenceKey)
          setLegacy({})
          setNotice(
            'Conteo recuperado. Comprueba nuevamente las cantidades antes de finalizar.',
          )
        }
      }
      refreshList()
    } catch (failure) {
      setError(getErrorMessage(failure, 'No pudimos iniciar el conteo.'))
    } finally {
      setBusy(false)
    }
  }

  async function leave(close: boolean) {
    if (busy) return
    if (!(await flush())) return
    setScreen('HISTORY')
    setAudit(null)
    auditRef.current = null
    setError('')
    setNotice('')
    refreshList()
    if (close) onClose()
  }

  async function reload(discard = false) {
    const active = auditRef.current
    if (!active || busy) return
    if (
      discard &&
      dirty.current.size > 0 &&
      !(await confirm({
        title: 'Recargar conteo',
        description:
          'Se descartarán los cambios que aún no pudieron guardarse en el servidor.',
        confirmLabel: 'Recargar',
        tone: 'warning',
      }))
    )
      return
    setBusy(true)
    try {
      if (!discard && !(await flush())) return
      if (inflight.current) await inflight.current
      const record = await getInventoryAudit(active.id)
      useRecord(record, true)
      setError('')
      setNotice('Existencias actualizadas.')
      if (record.status !== 'DRAFT') setScreen('DETAIL')
    } catch (failure) {
      setError(getErrorMessage(failure, 'No fue posible actualizar el conteo.'))
    } finally {
      setBusy(false)
    }
  }

  async function recount(item: AuditItem) {
    const active = auditRef.current
    if (!active || busy) return
    setBusy(true)
    setError('')
    try {
      if (!(await flush())) return
      const current = auditRef.current!
      const record = await recountInventoryAudit(current.id, current.revision, [
        item.productId,
      ])
      useRecord(record, true)
      setNotice(
        `Referencia de ${item.name} actualizada. Vuelve a contarlo físicamente.`,
      )
      setScreen('COUNT')
      setFilter('all')
      setSearch(item.name)
      requestAnimationFrame(() =>
        inputRefs.current.get(item.productId)?.focus(),
      )
    } catch (failure) {
      setError(
        getErrorMessage(failure, 'No fue posible actualizar la referencia.'),
      )
    } finally {
      setBusy(false)
    }
  }

  async function review() {
    const active = auditRef.current
    if (!active || busy) return
    setBusy(true)
    setError('')
    try {
      if (!(await flush())) return
      const record = await getInventoryAudit(active.id)
      useRecord(record, true)
      setScreen(record.status === 'DRAFT' ? 'REVIEW' : 'DETAIL')
      setSearch('')
      setFilter('all')
    } catch (failure) {
      setError(getErrorMessage(failure, 'No fue posible revisar el conteo.'))
    } finally {
      setBusy(false)
    }
  }

  async function finalize() {
    if (busy || !auditRef.current) return
    setBusy(true)
    setError('')
    try {
      if (!(await flush())) return
      const active = auditRef.current!
      const counted = active.items.filter((item) => item.countedStock !== null)
      if (counted.some((item) => item.hasMovement || item.unavailable)) {
        setError(
          'Actualiza y vuelve a contar los productos que tuvieron movimientos. Los productos no disponibles deben quedar sin contar.',
        )
        return
      }
      if (
        counted.some(
          (item) =>
            item.difference !== 0 &&
            (!item.classification ||
              (item.classification === 'OTHER' && !item.note)),
        )
      ) {
        setError(
          'Selecciona una causa para cada diferencia y escribe la observación cuando corresponda.',
        )
        return
      }
      const partial = counted.length < active.productCount
      if (
        !(await confirm({
          title: partial
            ? 'Finalizar conteo parcial'
            : 'Aplicar diferencias de inventario',
          description: partial
            ? `Quedarán ${active.productCount - counted.length} productos sin contar. Se ajustarán únicamente las existencias revisadas.`
            : 'Se actualizarán las existencias de los productos con diferencias y quedará registrado el resultado de la auditoría.',
          confirmLabel: 'Finalizar y aplicar',
        }))
      )
        return
      const record = await completeMutation.mutateAsync({
        id: active.id,
        revision: active.revision,
        allowPartial: partial,
      })
      useRecord(record, true)
      setScreen('DETAIL')
      setNotice('Auditoría finalizada y guardada en el historial.')
      onApplied(auditResult(record))
      refreshList()
    } catch (failure) {
      setError(getErrorMessage(failure, 'No se pudo finalizar el conteo.'))
      const current = auditRef.current
      if (current) {
        try {
          const record = await getInventoryAudit(current.id)
          useRecord(record, true)
          if (record.status !== 'DRAFT') setScreen('DETAIL')
        } catch {
          // Retain the saved draft when the refresh fails.
        }
      }
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    if (!auditRef.current || busy) return
    if (
      !(await confirm({
        title: 'Cancelar conteo',
        description:
          'El borrador quedará en el historial como cancelado y no se modificarán existencias.',
        confirmLabel: 'Cancelar conteo',
        cancelLabel: 'Volver',
        tone: 'danger',
      }))
    )
      return
    setBusy(true)
    try {
      if (!(await flush())) return
      const current = auditRef.current!
      useRecord(await cancelInventoryAudit(current.id, current.revision), true)
      setScreen('DETAIL')
      setNotice('Conteo cancelado.')
      refreshList()
    } catch (failure) {
      setError(getErrorMessage(failure, 'No se pudo cancelar el conteo.'))
    } finally {
      setBusy(false)
    }
  }

  const handleScan = useCallback(
    (raw: string, shouldPlaySound = true) => {
      if (busy) return
      const code = normalizeBarcode(raw)
      const item = auditRef.current?.items.find(
        (candidate) =>
          Boolean(candidate.barcode) &&
          normalizeBarcode(candidate.barcode!) === code,
      )
      if (shouldPlaySound) setScannerOpen(false)
      if (!item)
        return setError(`El código ${code} no pertenece a este conteo.`)
      if (item.unavailable || item.hasMovement)
        return setError(
          'Actualiza la referencia de este producto y vuelve a contarlo.',
        )
      const current = editsRef.current[item.productId]
      const quantity = (current?.countedStock ?? 0) + 1
      if (quantity > 2_147_483_647) return
      const next = {
        ...current,
        countedStock: quantity,
        classification: null,
        note: null,
      }
      const values = { ...editsRef.current, [item.productId]: next }
      editsRef.current = values
      dirty.current.set(item.productId, next)
      setEdits(values)
      setError('')
      setSearch(item.name)
      setFilter('all')
      if (shouldPlaySound) playBarcodeScanSound()
      setNotice(`${item.name} · ${quantity} unidades contadas`)
    },
    [busy],
  )

  useHardwareBarcodeScanner({
    enabled: isOpen && screen === 'COUNT' && !scannerOpen && !busy,
    onScan: handleScan,
  })

  async function download(kind: 'pdf' | 'excel') {
    if (!audit || busy) return
    setBusy(true)
    try {
      if (kind === 'pdf') {
        const result = await downloadInventoryAuditPdf(audit.id)
        downloadPdfBlob(
          result.blob,
          result.filename ?? `auditoria-${audit.id}.pdf`,
        )
      } else {
        await downloadWorkbook({
          title: `Auditoría #${audit.id} · ${audit.title} · ${statuses[audit.status]}`,
          filename: `auditoria-inventario-${audit.id}.xlsx`,
          headers: [
            'Producto',
            'SKU',
            'Categoría',
            'Sistema',
            'Conteo físico',
            'Diferencia',
            'Costo unitario',
            'Impacto',
            'Causa',
            'Observación',
            'Contado por',
            'Fecha de conteo',
            'Reconteos',
            'Cerrado por',
            'Fecha de cierre',
          ],
          rows: audit.items.map((item) => [
            item.name,
            item.sku,
            item.categoryName,
            item.expectedStock,
            item.countedStock,
            item.difference,
            item.unitCost,
            item.difference === null ? null : item.difference * item.unitCost,
            item.classification ? auditReasons[item.classification] : null,
            item.note,
            item.countedByName,
            item.countedAt ? date.format(new Date(item.countedAt)) : null,
            item.recounts.length,
            audit.closedByName,
            audit.closedAt ? date.format(new Date(audit.closedAt)) : null,
          ]),
          formats: {
            3: 'number',
            4: 'number',
            5: 'number',
            6: 'money',
            7: 'money',
            12: 'number',
          },
          totals: [
            'TOTAL',
            null,
            null,
            null,
            null,
            audit.totalDifference,
            null,
            audit.netValue,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
          ],
        })
      }
    } catch (failure) {
      setError(getErrorMessage(failure, 'No se pudo descargar el reporte.'))
    } finally {
      setBusy(false)
    }
  }

  const openAudits = auditsQuery.data ?? []
  const visibleAudits = openAudits.filter(
    (item) => listFilter === 'all' || item.status === listFilter,
  )
  const items = audit?.items ?? []
  const countedCount = items.filter(
    (item) =>
      edits[item.productId]?.countedStock !== null &&
      edits[item.productId]?.countedStock !== undefined,
  ).length
  const changes = items.filter((item) => item.hasMovement || item.unavailable)
  const visibleItems = items.filter((item) => {
    const input = edits[item.productId]
    const counted =
      input?.countedStock !== null && input?.countedStock !== undefined
    const diff = counted ? input.countedStock! - item.expectedStock : null
    if (filter === 'pending' && counted) return false
    if (filter === 'differences' && (diff === null || diff === 0)) return false
    if (filter === 'movements' && !item.hasMovement && !item.unavailable)
      return false
    const match = search.trim().toLocaleLowerCase('es-CO')
    return (
      !match ||
      [item.name, item.sku, item.barcode, item.categoryName].some((value) =>
        value?.toLocaleLowerCase('es-CO').includes(match),
      )
    )
  })
  const progress = items.length ? (countedCount / items.length) * 100 : 0
  const footer = (
    <div className={styles.footerActions}>
      {screen === 'HISTORY' ? (
        <AppButton variant="secondary" onClick={() => void leave(true)}>
          Cerrar
        </AppButton>
      ) : null}
      {screen === 'CREATE' ? (
        <>
          <AppButton variant="secondary" onClick={() => setScreen('HISTORY')}>
            Volver al historial
          </AppButton>
          <AppButton
            disabled={busy || !title.trim()}
            startIcon={<ClipboardList />}
            onClick={() => void startAudit()}
          >
            Iniciar auditoría
          </AppButton>
        </>
      ) : null}
      {screen === 'COUNT' ? (
        <>
          <AppButton
            variant="secondary"
            disabled={busy}
            onClick={() => void leave(false)}
          >
            Guardar y salir
          </AppButton>
          <AppButton
            disabled={busy || !countedCount}
            startIcon={<ClipboardCheck />}
            onClick={() => void review()}
          >
            Revisar ({countedCount})
          </AppButton>
        </>
      ) : null}
      {screen === 'REVIEW' ? (
        <>
          <AppButton
            variant="secondary"
            disabled={busy}
            startIcon={<ArrowLeft />}
            onClick={() => {
              setScreen('COUNT')
              setFilter('all')
            }}
          >
            Volver al conteo
          </AppButton>
          <AppButton
            isLoading={completeMutation.isPending}
            disabled={busy || !countedCount}
            variant="success"
            startIcon={<Check />}
            onClick={() => void finalize()}
          >
            Finalizar y aplicar
          </AppButton>
        </>
      ) : null}
      {screen === 'DETAIL' ? (
        <>
          <AppButton
            variant="secondary"
            startIcon={<ArrowLeft />}
            onClick={() => void leave(false)}
          >
            Volver al historial
          </AppButton>
          <div className={styles.reportActions}>
            <AppButton
              variant="secondary"
              disabled={busy}
              startIcon={<FileSpreadsheet />}
              onClick={() => void download('excel')}
            >
              Excel
            </AppButton>
            <AppButton
              disabled={busy}
              startIcon={<FileText />}
              onClick={() => void download('pdf')}
            >
              PDF
            </AppButton>
          </div>
        </>
      ) : null}
    </div>
  )

  return (
    <>
      <SideDrawer
        isOpen={isOpen}
        isCloseDisabled={busy}
        title={
          screen === 'HISTORY'
            ? 'Auditorías de inventario'
            : screen === 'CREATE'
              ? 'Nuevo conteo'
              : (audit?.title ?? 'Inventario físico')
        }
        description={
          screen === 'HISTORY'
            ? 'Consulta y continúa los conteos de tu negocio.'
            : screen === 'COUNT'
              ? 'Cuenta físicamente las existencias. El avance se guarda en el servidor.'
              : undefined
        }
        bodyClassName={styles.drawerBody}
        panelClassName={styles.drawer}
        footer={footer}
        onClose={() => void leave(true)}
      >
        {error && (
          <div className={styles.errorMessage} role="alert">
            <TriangleAlert /> <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className={styles.notice} role="status">
            {notice}
          </div>
        )}
        {screen === 'HISTORY' && (
          <>
            <div className={styles.historyTools}>
              <div className={styles.historyFilters}>
                {(['all', 'DRAFT', 'COMPLETED', 'CANCELLED'] as const).map(
                  (value) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={listFilter === value}
                      onClick={() => setListFilter(value)}
                    >
                      {value === 'all' ? 'Todas' : statuses[value]}{' '}
                      <b>
                        {
                          openAudits.filter(
                            (item) => value === 'all' || item.status === value,
                          ).length
                        }
                      </b>
                    </button>
                  ),
                )}
              </div>
              <AppButton startIcon={<Plus />} onClick={openCreate}>
                Nuevo conteo
              </AppButton>
            </div>
            {Object.keys(legacy).length > 0 && (
              <div className={styles.tip}>
                <span>
                  Encontramos un borrador del conteo anterior en este
                  dispositivo.
                </span>
                <AppButton
                  variant="secondary"
                  disabled={busy}
                  size="sm"
                  onClick={() => void startAudit(true)}
                >
                  Recuperar
                </AppButton>
              </div>
            )}
            {auditsQuery.isLoading && (
              <p className={styles.emptyState}>Consultando historial…</p>
            )}
            {auditsQuery.isError && (
              <AppButton
                variant="secondary"
                onClick={() => void auditsQuery.refetch()}
              >
                Reintentar consulta
              </AppButton>
            )}
            {!auditsQuery.isLoading && !visibleAudits.length && (
              <p className={styles.emptyState}>
                No hay auditorías en esta vista. Inicia un conteo para verificar
                tu inventario.
              </p>
            )}
            <div className={styles.historyList}>
              {visibleAudits.map((item) => (
                <article className={styles.historyCard} key={item.id}>
                  <span className={styles.historyIcon}>
                    <ClipboardCheck />
                  </span>
                  <div>
                    <div className={styles.inline}>
                      <strong>{item.title}</strong>
                      <span className={styles.status} data-status={item.status}>
                        {statuses[item.status]}
                      </span>
                    </div>
                    <small>
                      {item.scopeLabel} ·{' '}
                      {date.format(new Date(item.createdAt))} ·{' '}
                      {item.createdByName}
                    </small>
                    <small>
                      {item.countedCount}/{item.productCount} referencias ·{' '}
                      {item.blind ? 'Ciego' : 'Visible'}
                      {item.status === 'COMPLETED'
                        ? ` · ${item.adjustedCount} corregidas`
                        : ''}
                    </small>
                    {item.status === 'COMPLETED' && (
                      <small>
                        Impacto neto {formatCurrency(item.netValue)}
                      </small>
                    )}
                  </div>
                  <AppButton
                    disabled={busy}
                    variant={item.status === 'DRAFT' ? 'primary' : 'secondary'}
                    startIcon={<Eye />}
                    onClick={() => void openAudit(item.id)}
                  >
                    {item.status === 'DRAFT' ? 'Continuar' : 'Ver detalle'}
                  </AppButton>
                </article>
              ))}
            </div>
          </>
        )}

        {screen === 'CREATE' && (
          <div className={styles.createForm}>
            <label>
              Nombre del conteo
              <input
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label>
              Categoría
              <select
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">Todo el inventario</option>
                {categories.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={styles.modeCard}
              aria-pressed={!blind}
              onClick={() => setBlind(false)}
            >
              <Eye />
              <span>
                <strong>Conteo visible</strong>
                <small>Muestra las existencias esperadas al contar.</small>
              </span>
            </button>
            <button
              type="button"
              className={styles.modeCard}
              aria-pressed={blind}
              onClick={() => setBlind(true)}
            >
              <EyeOff />
              <span>
                <strong>Conteo ciego</strong>
                <small>
                  Oculta las existencias del sistema hasta la revisión.
                </small>
              </span>
            </button>
          </div>
        )}

        {audit && ['COUNT', 'REVIEW', 'DETAIL'].includes(screen) && (
          <>
            <div className={styles.auditMeta}>
              <div>
                <span className={styles.status} data-status={audit.status}>
                  {statuses[audit.status]}
                </span>
                <small>
                  {audit.scopeLabel} · #{audit.id} ·{' '}
                  {audit.blind ? 'Conteo ciego' : 'Conteo visible'}
                </small>
              </div>
              <small>
                Creado por {audit.createdByName} ·{' '}
                {date.format(new Date(audit.createdAt))}
              </small>
              {audit.closedAt && (
                <small>
                  Cerrado por {audit.closedByName} ·{' '}
                  {date.format(new Date(audit.closedAt))}
                </small>
              )}
              {audit.status === 'DRAFT' && (
                <div className={styles.historyTools}>
                  <span className={styles.saved}>
                    {saving
                      ? 'Guardando…'
                      : dirty.current.size
                        ? 'Cambios sin guardar'
                        : 'Guardado en el servidor'}
                  </span>
                  <div className={styles.inline}>
                    <AppButton
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      startIcon={<RefreshCw />}
                      onClick={() =>
                        void reload(Boolean(error && dirty.current.size))
                      }
                    >
                      Actualizar datos
                    </AppButton>
                    <AppButton
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      startIcon={<XCircle />}
                      onClick={() => void cancel()}
                    >
                      Cancelar conteo
                    </AppButton>
                  </div>
                </div>
              )}
            </div>
            <div className={styles.progressCard}>
              <div>
                <span>Referencias contadas</span>
                <strong>
                  {countedCount} de {items.length}
                </strong>
              </div>
              <div className={styles.progressTrack}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <small>
                {Math.round(progress)}% completado ·{' '}
                {items.length - countedCount} pendientes
              </small>
            </div>
            {audit.status === 'DRAFT' && changes.length > 0 && (
              <div className={styles.movementNotice} role="status">
                <TriangleAlert />
                <span>
                  <strong>
                    {changes.length} productos con cambios de inventario
                  </strong>
                  <br />
                  Las ventas, compras y otros movimientos posteriores a la
                  referencia requieren actualizar y recontar esos productos.
                </span>
                <AppButton
                  size="sm"
                  variant="secondary"
                  onClick={() => setFilter('movements')}
                >
                  Ver productos
                </AppButton>
              </div>
            )}
            {screen === 'COUNT' && (
              <div className={styles.tip}>
                <ScanBarcode />
                <span>
                  Escanea cada unidad para sumar una al conteo, o escribe la
                  cantidad física. El número cero confirma que el producto no
                  está disponible físicamente.
                </span>
              </div>
            )}
            {(screen === 'REVIEW' || screen === 'DETAIL') && (
              <div className={styles.reviewSummary}>
                <article>
                  <span>Con diferencias</span>
                  <strong>{audit.adjustedCount}</strong>
                </article>
                <article>
                  <span>Faltantes al costo</span>
                  <strong>{formatCurrency(audit.shortageValue)}</strong>
                </article>
                <article>
                  <span>Sobrantes al costo</span>
                  <strong>{formatCurrency(audit.surplusValue)}</strong>
                </article>
                <article>
                  <span>Impacto neto</span>
                  <strong>{formatCurrency(audit.netValue)}</strong>
                </article>
              </div>
            )}
            <div className={styles.filters}>
              <label className={styles.searchField}>
                <Search />
                <input
                  data-barcode-scanner="true"
                  placeholder="Nombre, SKU o código de barras"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              {screen === 'COUNT' && (
                <AppButton
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  startIcon={<Camera />}
                  onClick={() => setScannerOpen(true)}
                >
                  Escanear
                </AppButton>
              )}
              <select
                aria-label="Filtrar productos del conteo"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">Todos los productos</option>
                <option value="pending">Solo pendientes</option>
                {(!audit.blind || screen !== 'COUNT') && (
                  <option value="differences">Con diferencias</option>
                )}
                {audit.status === 'DRAFT' && (
                  <option value="movements">Con movimientos</option>
                )}
              </select>
            </div>
            <div className={styles.productList}>
              {visibleItems.map((item) => {
                const input = edits[item.productId] ?? toEdit(item)
                const counted = input.countedStock !== null
                const difference = counted
                  ? input.countedStock! - item.expectedStock
                  : null
                const showExpected = !audit.blind || screen !== 'COUNT'
                const changed = item.hasMovement || item.unavailable
                return (
                  <article
                    key={item.productId}
                    className={styles.auditRow}
                    data-changed={changed}
                  >
                    <div className={styles.auditRowMain}>
                      <div className={styles.productInfo}>
                        <strong>{item.name}</strong>
                        <span>
                          {[item.categoryName, item.sku || item.barcode]
                            .filter(Boolean)
                            .join(' · ') || 'Sin código'}
                        </span>
                        {screen !== 'COUNT' && item.countedByName && (
                          <small>
                            Contado por {item.countedByName} ·{' '}
                            {item.countedAt
                              ? date.format(new Date(item.countedAt))
                              : ''}
                          </small>
                        )}
                      </div>
                      {showExpected && (
                        <div className={styles.systemStock}>
                          <span>Sistema</span>
                          <strong>{item.expectedStock}</strong>
                        </div>
                      )}
                      <label className={styles.countField}>
                        <span>Físico</span>
                        {screen === 'COUNT' ? (
                          <input
                            ref={(node) => {
                              if (node)
                                inputRefs.current.set(item.productId, node)
                              else inputRefs.current.delete(item.productId)
                            }}
                            aria-label={`Conteo físico de ${item.name}`}
                            disabled={busy || changed}
                            inputMode="numeric"
                            type="text"
                            placeholder="—"
                            value={input.countedStock ?? ''}
                            onChange={(event) => {
                              const raw = event.target.value.replace(/\D/g, '')
                              if (raw === '' || Number(raw) <= 2_147_483_647)
                                updateLine(item.productId, {
                                  countedStock: raw === '' ? null : Number(raw),
                                })
                            }}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter') return
                              event.preventDefault()
                              const next = visibleItems
                                .slice(visibleItems.indexOf(item) + 1)
                                .find(
                                  (candidate) =>
                                    edits[candidate.productId]?.countedStock ===
                                      null &&
                                    !candidate.hasMovement &&
                                    !candidate.unavailable,
                                )
                              if (next)
                                inputRefs.current.get(next.productId)?.focus()
                            }}
                          />
                        ) : (
                          <strong>{input.countedStock ?? '—'}</strong>
                        )}
                      </label>
                      {screen === 'COUNT' && showExpected && (
                        <AppButton
                          size="sm"
                          variant="secondary"
                          disabled={busy || changed}
                          onClick={() =>
                            updateLine(item.productId, {
                              countedStock: item.expectedStock,
                            })
                          }
                        >
                          Igual
                        </AppButton>
                      )}
                      <span
                        className={
                          difference === null || !showExpected
                            ? styles.pendingLabel
                            : difference === 0
                              ? styles.differenceOk
                              : difference > 0
                                ? styles.differencePositive
                                : styles.differenceNegative
                        }
                      >
                        {!counted
                          ? 'Pendiente'
                          : !showExpected
                            ? 'Contado'
                            : differenceLabel(difference!)}
                      </span>
                    </div>
                    {changed && audit.status === 'DRAFT' && (
                      <div className={styles.changedLine}>
                        <span>
                          {item.unavailable
                            ? 'Producto no disponible'
                            : showExpected
                              ? `Existencia actual: ${item.currentStock} · Requiere reconteo`
                              : 'Hubo movimientos · Requiere reconteo'}
                          {item.lastMovement && (
                            <small> · Último movimiento: {movementLabels[item.lastMovement.type] ?? 'Inventario'} · {date.format(new Date(item.lastMovement.createdAt))}</small>
                          )}
                        </span>
                        {!item.unavailable && (
                          <AppButton
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            startIcon={<RefreshCw />}
                            onClick={() => void recount(item)}
                          >
                            Actualizar y recontar
                          </AppButton>
                        )}
                        {item.unavailable && counted && (
                          <AppButton
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() =>
                              updateLine(item.productId, { countedStock: null })
                            }
                          >
                            Dejar pendiente
                          </AppButton>
                        )}
                      </div>
                    )}
                    {screen !== 'COUNT' && counted && difference !== 0 && (
                      <div className={styles.classifyRow}>
                        <span>
                          Impacto{' '}
                          <strong>
                            {formatCurrency(difference! * item.unitCost)}
                          </strong>
                        </span>
                        {screen === 'REVIEW' ? (
                          <>
                            <label>
                              Causa de la diferencia
                              <select
                                disabled={busy}
                                aria-label={`Causa de ${item.name}`}
                                value={input.classification ?? ''}
                                onChange={(event) =>
                                  updateLine(item.productId, {
                                    classification: event.target.value
                                      ? (event.target.value as AuditReason)
                                      : null,
                                  })
                                }
                              >
                                <option value="">Selecciona la causa</option>
                                {Object.entries(auditReasons).map(
                                  ([key, label]) => (
                                    <option key={key} value={key}>
                                      {label}
                                    </option>
                                  ),
                                )}
                              </select>
                            </label>
                            <label>
                              Observación
                              <input
                                disabled={busy}
                                maxLength={200}
                                value={input.note ?? ''}
                                placeholder="Describe lo encontrado"
                                onChange={(event) =>
                                  updateLine(item.productId, {
                                    note: event.target.value,
                                  })
                                }
                              />
                            </label>
                          </>
                        ) : (
                          <span>
                            {input.classification
                              ? auditReasons[input.classification]
                              : 'Sin clasificación'}
                            {input.note ? ` · ${input.note}` : ''}
                          </span>
                        )}
                      </div>
                    )}
                    {item.recounts.length > 0 && screen !== 'COUNT' && (
                      <details className={styles.recounts}>
                        <summary>Reconteos ({item.recounts.length})</summary>
                        {item.recounts.map((event, index) => (
                          <p key={index}>
                            {date.format(new Date(event.at))} · {event.by} ·
                            referencia {event.previousExpectedStock} →{' '}
                            {event.refreshedStock} · conteo anterior{' '}
                            {event.previousCountedStock ?? '—'}
                          </p>
                        ))}
                      </details>
                    )}
                  </article>
                )
              })}
              {!visibleItems.length && (
                <p className={styles.emptyState}>
                  No hay productos con los filtros seleccionados.
                </p>
              )}
            </div>
          </>
        )}
      </SideDrawer>
      <BarcodeScannerModal
        isOpen={scannerOpen}
        repeatScan
        resultMessage={error || notice}
        title="Escanear producto para contar"
        onClose={() => setScannerOpen(false)}
        onDetected={(barcode) => handleScan(barcode, false)}
      />
      {confirmationDialog}
    </>
  )
}
