import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ChevronDown, FileDown, History, RefreshCw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { AppButton } from '@/shared/components/ui/AppButton'
import { getJson } from '@/shared/services/api-client'
import { downloadWorkbook } from '@/shared/utils/download-workbook'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './OperationalAuditPage.module.css'

const areas = { SALES: 'Ventas', INVENTORY: 'Inventario', CASH: 'Caja' } as const
type Area = keyof typeof areas

type AuditValue = string | number | boolean | null | AuditValue[] | { [key: string]: AuditValue }
type Entry = {
  id: number
  source: string
  area: Area
  action: string
  reference: string
  actorName: string | null
  actorUserId: number | null
  reason: string | null
  occurredAt: string
  changes: Record<string, { before: AuditValue; after: AuditValue }>
}

type AuditPage = { entries: Entry[]; nextCursor: string | null }

const actionLabels: Record<string, string> = {
  SALE_CREATED: 'Venta registrada',
  SALE_RECORDED: 'Registro histórico de venta',
  SALE_EDITED: 'Venta corregida',
  SALE_PAYMENT_CHANGED: 'Medio de pago corregido',
  SALE_CONVERTED_TO_CREDIT: 'Venta pasada a crédito',
  SALE_CANCELLED: 'Venta anulada',
  SALE_RETURNED: 'Devolución registrada',
  PRODUCT_CREATED: 'Producto creado',
  PRODUCT_EDITED: 'Producto actualizado',
  PRODUCT_REMOVED: 'Producto retirado',
  STOCK_INITIAL_STOCK: 'Existencias iniciales',
  STOCK_DAMAGED_OUT: 'Salida por daño',
  STOCK_ADJUSTMENT: 'Ajuste de existencias',
  STOCK_IN: 'Entrada de inventario',
  STOCK_OUT: 'Salida de inventario',
  STOCK_PURCHASE_IN: 'Compra recibida',
  STOCK_SUPPLIER_RETURN_OUT: 'Devolución a proveedor',
  STOCK_SALE_OUT: 'Salida por venta',
  STOCK_SALE_CANCELLED_IN: 'Reposición por anulación',
  STOCK_RETURN_IN: 'Reposición por devolución',
  STOCK_PRODUCTION_IN: 'Producción registrada',
  STOCK_WASTE_OUT: 'Merma registrada',
  CASH_OPENED: 'Apertura de caja',
  CASH_CLOSED: 'Cierre de caja',
  CASH_ENTRY: 'Movimiento de caja',
  CASH_MOVEMENT: 'Movimiento de caja',
  CASH_TRANSFER: 'Traslado entre medios de pago',
  CASH_RESERVE_TRANSFER: 'Traslado de reserva',
  CASH_RESERVE_ADJUSTED: 'Reserva ajustada',
  CASH_RESERVE_CORRECTED: 'Conciliación de reserva corregida',
  CASH_RESERVE_REVERSED: 'Conciliación de reserva anulada',
}

const fieldLabels: Record<string, string> = {
  status: 'Estado', saleDate: 'Fecha de venta', subtotal: 'Subtotal',
  discount: 'Descuento', taxes: 'Impuestos', taxLabel: 'Etiqueta fiscal',
  deliveryFee: 'Costo de envío', total: 'Total', netTotal: 'Total neto',
  customerId: 'Cliente', cashRegisterId: 'Turno', notes: 'Observaciones',
  balance: 'Saldo pendiente', dueDate: 'Vencimiento', items: 'Productos',
  payments: 'Pagos', method: 'Medio de pago', returnAmount: 'Importe devuelto',
  name: 'Nombre', sku: 'SKU', barcode: 'Código de barras', description: 'Descripción',
  categoryId: 'Categoría', price: 'Precio', cost: 'Costo', stock: 'Existencias',
  minStock: 'Stock mínimo', unit: 'Unidad', inventoryBehavior: 'Tipo de inventario',
  isActive: 'Activo', isVisibleInCatalog: 'Visible en el catálogo', deleted: 'Retirado',
  responsibleUserId: 'Responsable del turno', openingAmount: 'Saldo de apertura',
  closingAmount: 'Efectivo contado', balances: 'Saldos por medio de pago',
  type: 'Tipo de movimiento', amount: 'Importe', fromMethod: 'Medio de origen',
  toMethod: 'Medio de destino', fromBalance: 'Saldo de origen',
  toBalance: 'Saldo de destino', direction: 'Dirección', reserveBalance: 'Saldo de reserva',
  productId: 'Producto', product: 'Producto', quantity: 'Cantidad', saleItemId: 'Línea de venta',
}
const enumLabels: Record<string, string> = {
  OPEN: 'Abierta', CLOSED: 'Cerrada', PAID: 'Pagada', COMPLETED: 'Completada',
  PARTIALLY_PAID: 'Pago parcial',
  PENDING_PAYMENT: 'Pendiente de pago', PARTIAL_PAYMENT: 'Pago parcial', CANCELLED: 'Anulada',
  CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', CREDIT: 'Crédito',
  INCOME: 'Ingreso', EXPENSE: 'Egreso', TO_RESERVE: 'Hacia la reserva',
  FROM_RESERVE: 'Desde la reserva', DIGITAL_WALLET: 'Billetera digital',
}

const time = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'America/Bogota',
})

function showValue(value: AuditValue): string {
  if (value === null) return '—'
  if (Array.isArray(value)) return value.length ? value.map(showValue).join('\n') : 'Sin registros'
  if (typeof value === 'object') {
    return Object.entries(value).map(([key, child]) => `${fieldLabels[key] ?? key}: ${showValue(child)}`).join(' · ')
  }
  if (typeof value === 'boolean') return value ? 'Sí' : 'No'
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value) && !Number.isNaN(Date.parse(value))) {
      return time.format(new Date(value))
    }
    return enumLabels[value] ?? value
  }
  return String(value)
}

const emptyFilters = { from: '', to: '', actor: '' }

function actorLabel(entry: Entry) {
  return entry.actorName ?? (entry.actorUserId ? `Usuario #${entry.actorUserId}` : 'Autor no registrado')
}

function changeColumn(entry: Entry, side: 'before' | 'after') {
  return Object.entries(entry.changes)
    .map(([key, change]) => `${fieldLabels[key] ?? key}: ${showValue(change[side])}`)
    .join('\n')
}

export function OperationalAuditPage() {
  const role = useAuthSessionStore((state) => state.user?.role)
  const [draft, setDraft] = useState(emptyFilters)
  const [applied, setApplied] = useState(emptyFilters)
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [area, setArea] = useState<Area | null>(null)
  const filters = (Object.keys(areas) as Area[]).filter((item) => item !== 'INVENTORY' || role !== 'ACCOUNTANT')
  const authors = useQuery({
    queryKey: ['operational-audit-actors'],
    queryFn: () => getJson<{ id: number; name: string }[]>('/operational-audit/actors'),
  })
  const invalidRange = Boolean(draft.from && draft.to && draft.from > draft.to)
  const hasPendingFilters = draft.from !== applied.from || draft.to !== applied.to ||
    draft.actor !== applied.actor

  function auditPath(cursor?: string | null, batch?: 'export') {
    const params = new URLSearchParams()
    if (area) params.set('area', area)
    for (const [key, value] of Object.entries(applied)) {
      if (value) params.set(key, value)
    }
    if (cursor) params.set('cursor', cursor)
    if (batch) params.set('batch', batch)
    return `/operational-audit?${params}`
  }

  const query = useInfiniteQuery({
    queryKey: ['operational-audit', area, applied],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getJson<AuditPage>(auditPath(pageParam)),
    getNextPageParam: (page) => page.nextCursor,
  })
  const entries = query.data?.pages.flatMap((page) => page.entries) ?? []

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (invalidRange) return
    setExportError('')
    setApplied(draft)
  }

  async function exportHistory() {
    if (isExporting || !entries.length) return
    setIsExporting(true)
    setExportError('')
    const { user, accessToken } = useAuthSessionStore.getState()
    const rows: (string | number | null)[][] = []
    let cursor: string | null = null

    try {
      do {
        const result: AuditPage = await getJson<AuditPage>(auditPath(cursor, 'export'), {
          accessToken: accessToken ?? undefined,
          businessId: user?.businessId,
        })
        for (const entry of result.entries) {
          rows.push([
            time.format(new Date(entry.occurredAt)), areas[entry.area],
            actionLabels[entry.action] ?? entry.action, entry.reference,
            actorLabel(entry), entry.actorUserId, entry.reason,
            changeColumn(entry, 'before'), changeColumn(entry, 'after'),
          ])
        }
        cursor = result.nextCursor
        const session = useAuthSessionStore.getState()
        if (session.accessToken !== accessToken || session.user?.businessId !== user?.businessId ||
            session.user?.role !== user?.role) return
      } while (cursor)

      if (!rows.length) {
        setExportError('Ya no hay registros que coincidan con estos filtros.')
        return
      }
      await downloadWorkbook({
        title: 'Historial de auditoría',
        filename: 'historial-de-auditoria.xlsx',
        headers: ['Fecha y hora (Colombia)', 'Área', 'Acción', 'Referencia', 'Usuario',
          'ID de usuario', 'Motivo', 'Antes', 'Después'],
        rows,
      })
    } catch (error) {
      setExportError(getErrorMessage(error, 'No pudimos descargar el historial en Excel.'))
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <RetailPageLayout
      title={<><History className={styles.titleIcon} aria-hidden="true" /> Historial de auditoría</>}
      meta="Consulta quién hizo cada cambio registrado, cuándo ocurrió y qué se modificó."
      actions={<>
        <AppButton onClick={() => { void query.refetch(); void authors.refetch() }} disabled={query.isFetching}
          startIcon={<RefreshCw aria-hidden="true" size={16} />} variant="secondary">Actualizar</AppButton>
        <AppButton onClick={() => void exportHistory()} disabled={isExporting || query.isFetching || hasPendingFilters || !entries.length}
          startIcon={<FileDown aria-hidden="true" size={16} />}>
          {isExporting ? 'Preparando Excel…' : 'Exportar a Excel'}
        </AppButton>
      </>}
    >
      <div className={styles.filters} role="group" aria-label="Filtrar por área">
        {[null, ...filters].map((filter) => (
          <button key={filter ?? 'all'} type="button" aria-pressed={area === filter}
            disabled={isExporting} onClick={() => { setArea(filter); setExportError('') }}>{filter ? areas[filter] : 'Todas'}</button>
        ))}
      </div>
      <form className={styles.dateFilters} onSubmit={applyFilters} aria-label="Filtros del historial">
        <label>Desde
          <input type="date" name="from" value={draft.from}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label>Hasta
          <input type="date" name="to" value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        </label>
        <label>Usuario
          <select value={draft.actor} onChange={(event) => setDraft({ ...draft, actor: event.target.value })}>
            <option value="">Todos los usuarios</option>
            <option value="unrecorded">Autor no registrado</option>
            {authors.data?.map(({ id, name }) => <option key={id} value={String(id)}>{name} (#{id})</option>)}
          </select>
        </label>
        <div className={styles.filterActions}>
          <AppButton type="submit" variant="secondary" disabled={invalidRange || isExporting}>Aplicar filtros</AppButton>
          <AppButton type="button" variant="secondary" disabled={isExporting ||
            (!area && !Object.values(draft).some(Boolean) && !Object.values(applied).some(Boolean))}
            onClick={() => { setArea(null); setDraft(emptyFilters); setApplied(emptyFilters); setExportError('') }}>
            Limpiar
          </AppButton>
        </div>
      </form>
      {invalidRange && <p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
      {hasPendingFilters && !invalidRange && <p role="status">Aplica los filtros antes de exportar.</p>}
      {authors.isError && <p role="status">No pudimos cargar la lista de usuarios. Usa Actualizar para reintentar.</p>}
      {exportError && <p role="alert">{exportError}</p>}
      <div className={styles.timeline}>
        {query.isPending && <p role="status">Cargando historial…</p>}
        {query.isError && (
          <p role="alert">{getErrorMessage(query.error, 'No pudimos cargar el historial.')}</p>
        )}
        {!query.isPending && !query.isError && entries.length === 0 &&
          <p className={styles.empty}>No hay cambios que coincidan con estos filtros.</p>}
        {entries.map((entry) => (
          <details key={`${entry.source}:${entry.id}`} className={styles.entry}>
            <summary>
              <span className={styles.action}>
                <span className={styles.area} data-area={entry.area}>{areas[entry.area]}</span>
                <strong>{actionLabels[entry.action] ?? 'Movimiento de inventario'}</strong>
                <span className={styles.subtle}>{entry.reference}</span>
              </span>
              <span className={styles.actor}>{actorLabel(entry)}</span>
              <time dateTime={entry.occurredAt} className={styles.subtle}>{time.format(new Date(entry.occurredAt))}</time>
              <ChevronDown size={17} aria-hidden="true" className={styles.chevron} />
            </summary>
            <div className={styles.detail}>
              {entry.reason && <p className={styles.reason}>{entry.reason}</p>}
              <dl className={styles.changes}>
                {Object.entries(entry.changes).map(([field, { before, after }]) => (
                  <div className={styles.change} key={field}>
                    <dt>{fieldLabels[field] ?? field}</dt>
                    <dd><small>Antes</small><span>{showValue(before)}</span></dd>
                    <dd><small>Después</small><span>{showValue(after)}</span></dd>
                  </div>
                ))}
              </dl>
            </div>
          </details>
        ))}
      </div>
      {query.hasNextPage && (
        <div className={styles.more}>
          <AppButton onClick={() => void query.fetchNextPage()} disabled={query.isFetching}
            variant="secondary">{query.isFetchingNextPage ? 'Cargando…' : 'Ver cambios anteriores'}</AppButton>
        </div>
      )}
      <p className={styles.timezone}>Hora de Colombia</p>
    </RetailPageLayout>
  )
}
