import { useEffect, useId, useMemo, useState } from 'react'
import {
  CalendarClock,
  LayoutGrid,
  History,
  CheckCircle2,
  ClipboardPlus,
  Eye,
  Pencil,
  PackageCheck,
  PackageOpen,
  Plus,
  Send,
  ShoppingBasket,
  Trash2,
  Truck,
  XCircle,
} from 'lucide-react'
import {
  useCancelPurchaseOrderMutation,
  useCreatePurchaseOrderMutation,
  usePurchaseOrdersQuery,
  useRegisterInventoryPurchaseMutation,
  useReplenishmentSuggestionsQuery,
  useSendPurchaseOrderMutation,
  useUpdatePurchaseOrderMutation,
} from '@/modules/inventory/hooks/use-inventory-query'
import { ReplenishmentSuggestions } from '@/modules/inventory/components/ReplenishmentSuggestions'
import type { PurchaseOrder, PurchaseOrderStatus, ReplenishmentSuggestion } from '@/modules/inventory/types/inventory'
import type { Product } from '@/modules/products/types/product'
import type { SupplierSummary } from '@/modules/suppliers/types/supplier'
import { DrawerTabs, DrawerTabPanel } from '@/shared/components/ui/DrawerTabs'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { AppButton } from '@/shared/components/ui/AppButton'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { formatCurrency } from '@/shared/utils/format-currency'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import { toDateInputValue } from '@/shared/utils/date-input'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './PurchaseOrdersPanel.module.css'

type DraftItem = { key: string; productId: string; quantity: string; unitCost: string }

const statusLabels: Record<PurchaseOrderStatus, string> = {
  DRAFT: 'Borrador',
  ORDERED: 'Enviada',
  PARTIALLY_RECEIVED: 'Recepción parcial',
  RECEIVED: 'Recibida',
  CANCELLED: 'Cancelada',
}

const orderDateFormatter = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' })
const deliveryDateFormatter = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' })
const paymentStatusLabels = { PAID: 'Pagada', PENDING: 'Pendiente', CANCELLED: 'Anulada' } as const

function orderName(order: PurchaseOrder) {
  return order.reference || `Orden #${order.id}`
}

function orderTotal(order: PurchaseOrder) {
  return order.items.reduce((total, item) => total + item.orderedQuantity * item.unitCost, 0)
}

function canEditOrder(order: PurchaseOrder) {
  return order.status === 'DRAFT' || order.status === 'ORDERED'
}

function canReceiveOrder(order: PurchaseOrder) {
  return order.status === 'ORDERED' || order.status === 'PARTIALLY_RECEIVED'
}

function canCancelOrder(order: PurchaseOrder) {
  return order.status !== 'CANCELLED' && order.status !== 'RECEIVED'
}

function createItem(productId = '', quantity = '', unitCost = ''): DraftItem {
  return { key: crypto.randomUUID(), productId, quantity, unitCost }
}

type OrderDetailTab = 'summary' | 'receipts' | 'history'

type Props = { products: Product[]; suppliers: SupplierSummary[] }

export function PurchaseOrdersPanel({ products, suppliers }: Props) {
  const ordersQuery = usePurchaseOrdersQuery()
  const suggestionsQuery = useReplenishmentSuggestionsQuery()
  const createMutation = useCreatePurchaseOrderMutation()
  const updateMutation = useUpdatePurchaseOrderMutation()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const sendMutation = useSendPurchaseOrderMutation()
  const cancelMutation = useCancelPurchaseOrderMutation()
  const receiveMutation = useRegisterInventoryPurchaseMutation()
  const [createOpen, setCreateOpen] = useState(false)
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'closed'>('all')
  const [showAllOrders, setShowAllOrders] = useState(false)
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(() => new Set())
  const [draftSuggestionIds, setDraftSuggestionIds] = useState<ReadonlySet<string>>(() => new Set())
  const [receiveOrder, setReceiveOrder] = useState<PurchaseOrder | null>(null)
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null)
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null)
  const detailTabsId = useId()
  const [detailTab, setDetailTab] = useState<OrderDetailTab>('summary')
  useEffect(() => { setDetailTab('summary') }, [detailOrderId])
  const [historyFeedback, setHistoryFeedback] = useState<{ message: string; error: boolean } | null>(null)
  const [supplierId, setSupplierId] = useState('')
  const [reference, setReference] = useState('')
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [items, setItems] = useState<DraftItem[]>([createItem()])
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const orders = ordersQuery.data ?? []
  const suggestions = suggestionsQuery.data ?? []
  const actionableSuggestions = suggestions.filter((suggestion) => suggestion.suggestedQuantity > 0)
  const purchasableProducts = useMemo(
    () => products.filter((product) => product.isActive && product.inventoryBehavior === 'PURCHASED' && product.productType !== 'VARIANT_PARENT'),
    [products],
  )
  const detailOrder = orders.find((order) => order.id === detailOrderId) ?? null
  const isSaving = createMutation.isPending || updateMutation.isPending
  const isActionPending = sendMutation.isPending || cancelMutation.isPending || receiveMutation.isPending || isSaving
  const partialOrderCount = orders.filter((order) => order.status === 'PARTIALLY_RECEIVED').length
  const activeOrders = orders.filter((order) => !['RECEIVED', 'CANCELLED'].includes(order.status))
  const filteredOrders = orderFilter === 'active' ? activeOrders : orderFilter === 'closed'
    ? orders.filter((order) => order.status === 'RECEIVED' || order.status === 'CANCELLED')
    : orders
  const visibleOrders = showAllOrders ? filteredOrders : filteredOrders.slice(0, 6)
  const normalizedItems = items.flatMap((item) => {
    const quantity = Number(item.quantity)
    const unitCost = Number(item.unitCost)
    return item.productId && item.unitCost.trim() && Number.isInteger(quantity) && quantity > 0 && Number.isFinite(unitCost) && unitCost >= 0
      ? [{ productId: item.productId, quantity, unitCost }]
      : []
  })
  const estimatedOrderTotal = normalizedItems.reduce(
    (total, item) => total + item.quantity * item.unitCost,
    0,
  )

  function toggleSuggestion(productId: string) {
    setSelectedProductIds((current) => {
      const next = new Set(current)
      if (next.has(productId)) {
        next.delete(productId)
      } else {
        next.add(productId)
      }
      return next
    })
  }

  function openCreate(selection: ReplenishmentSuggestion[] = []) {
    if (isSaving) return
    setEditingOrder(null)
    setSupplierId('')
    setReference('')
    setExpectedDate('')
    setNotes('')
    setDraftSuggestionIds(new Set(selection.map(({ productId }) => productId)))
    setItems(selection.length
      ? selection.map((suggestion) => createItem(
          suggestion.productId,
          String(suggestion.suggestedQuantity),
          String(suggestion.unitCost),
        ))
      : [createItem()],
    )
    setFeedback(null)
    setCreateOpen(true)
  }

  function openEdit(order: PurchaseOrder) {
    if (!canEditOrder(order) || isActionPending) return
    setDetailOrderId(null)
    setEditingOrder(order)
    setSupplierId(order.supplierId)
    setReference(order.reference ?? '')
    setExpectedDate(order.expectedDate ? toDateInputValue(order.expectedDate) : '')
    setNotes(order.notes ?? '')
    setItems(order.items.map(item => createItem(item.productId, String(item.orderedQuantity), String(item.unitCost))))
    setDraftSuggestionIds(new Set())
    setFeedback(null)
    setCreateOpen(true)
  }

  async function saveOrder() {
    if (!supplierId) return setFeedback('Selecciona el proveedor de la orden.')
    if (!normalizedItems.length || normalizedItems.length !== items.length) return setFeedback('Completa producto, cantidad y costo de cada línea.')
    if (new Set(normalizedItems.map((item) => item.productId)).size !== normalizedItems.length) return setFeedback('Cada producto solo puede aparecer una vez.')
    try {
      const input = {
        supplierId,
        reference: reference.trim() || undefined,
        expectedDate: expectedDate || undefined,
        notes: notes.trim() || undefined,
        items: normalizedItems,
      }
      if (editingOrder) {
        await updateMutation.mutateAsync({
          orderId: editingOrder.id,
          input: { ...input, expectedUpdatedAt: editingOrder.updatedAt },
        })
      } else {
        await createMutation.mutateAsync(input)
      }
      setHistoryFeedback({ message: editingOrder ? 'Orden actualizada.' : 'Orden guardada como borrador.', error: false })
      const submittedSuggestions = new Set(
        normalizedItems.filter(({ productId }) => draftSuggestionIds.has(productId))
          .map(({ productId }) => productId),
      )
      if (submittedSuggestions.size > 0) {
        setSelectedProductIds((current) => new Set(
          [...current].filter((productId) => !submittedSuggestions.has(productId)),
        ))
      }
      setCreateOpen(false)
    } catch (error) {
      setFeedback(getErrorMessage(error, editingOrder ? 'No fue posible actualizar la orden.' : 'No fue posible crear la orden de compra.'))
      if (editingOrder) void ordersQuery.refetch()
    }
  }

  async function sendOrder(order: PurchaseOrder) {
    setHistoryFeedback(null)
    try {
      await sendMutation.mutateAsync(order.id)
      setHistoryFeedback({ message: 'Orden marcada como enviada.', error: false })
    } catch (error) {
      setHistoryFeedback({ message: getErrorMessage(error, 'No fue posible enviar la orden.'), error: true })
      void ordersQuery.refetch()
    }
  }

  async function cancelOrder(order: PurchaseOrder) {
    const accepted = await confirm({
      title: `Cancelar ${orderName(order)}`,
      description: order.status === 'PARTIALLY_RECEIVED'
        ? 'Se cancelarán las unidades pendientes de recibir. Las recepciones ya registradas se conservarán.'
        : 'La orden dejará de estar activa y ya no podrá recibirse.',
      confirmLabel: 'Cancelar orden',
      cancelLabel: 'Volver',
      tone: 'danger',
    })
    if (!accepted) return
    setHistoryFeedback(null)
    try {
      await cancelMutation.mutateAsync(order.id)
      setHistoryFeedback({ message: 'Orden cancelada.', error: false })
    } catch (error) {
      setHistoryFeedback({ message: getErrorMessage(error, 'No fue posible cancelar la orden.'), error: true })
      void ordersQuery.refetch()
    }
  }

  function openReceive(order: PurchaseOrder) {
    if (!canReceiveOrder(order) || isActionPending) return
    setDetailOrderId(null)
    setReceiveOrder(order)
    setReceiveQuantities(Object.fromEntries(order.items.map((item) => [item.productId, String(item.orderedQuantity - item.receivedQuantity)])))
    setFeedback(null)
  }

  async function receiveOrderItems() {
    if (!receiveOrder) return
    const hasInvalidQuantity = receiveOrder.items.some(item => {
      const quantity = Number(receiveQuantities[item.productId] ?? 0)
      return !Number.isInteger(quantity) || quantity < 0 || quantity > item.orderedQuantity - item.receivedQuantity
    })
    if (hasInvalidQuantity) return setFeedback('Revisa las cantidades: deben ser enteras y no superar las unidades pendientes.')
    const receivedItems = receiveOrder.items.flatMap((item) => {
      const remaining = item.orderedQuantity - item.receivedQuantity
      const quantity = Number(receiveQuantities[item.productId] ?? 0)
      return Number.isInteger(quantity) && quantity > 0 && quantity <= remaining
        ? [{ productId: item.productId, quantity, unitCost: item.unitCost }]
        : []
    })
    if (!receivedItems.length) return setFeedback('Ingresa al menos una cantidad válida para recibir.')
    try {
      await receiveMutation.mutateAsync({
        purchaseOrderId: receiveOrder.id,
        purchaseOrderUpdatedAt: receiveOrder.updatedAt,
        supplierId: receiveOrder.supplierId,
        items: receivedItems,
        reference: receiveOrder.reference ?? `OC-${receiveOrder.id}`,
        paymentMethod: 'OTHER',
        status: 'PENDING',
        amountPaid: 0,
        reason: `Recepción de orden de compra #${receiveOrder.id}`,
      })
      setReceiveOrder(null)
      setHistoryFeedback({ message: 'Recepción registrada correctamente.', error: false })
    } catch (error) {
      setFeedback(getErrorMessage(error, 'No fue posible registrar la recepción.'))
      void ordersQuery.refetch()
    }
  }

  function renderOrderActions(order: PurchaseOrder, includeView = true) {
    return (
      <div className={styles.actions}>
        {includeView && <AppButton size="sm" variant="secondary" startIcon={<Eye aria-hidden="true" />} onClick={() => { setHistoryFeedback(null); setDetailOrderId(order.id) }}>Ver</AppButton>}
        {canEditOrder(order) && <AppButton disabled={isActionPending} size="sm" variant="secondary" startIcon={<Pencil aria-hidden="true" />} onClick={() => openEdit(order)}>Editar</AppButton>}
        {order.status === 'DRAFT' && <AppButton disabled={isActionPending} size="sm" variant="secondary" startIcon={<Send aria-hidden="true" />} onClick={() => void sendOrder(order)}>Enviar</AppButton>}
        {canReceiveOrder(order) && <AppButton disabled={isActionPending} size="sm" variant="success" startIcon={<PackageCheck aria-hidden="true" />} onClick={() => openReceive(order)}>Recibir</AppButton>}
        {canCancelOrder(order) && <AppButton disabled={isActionPending} size="sm" aria-label={`Cancelar orden ${order.reference || order.id}`} className={styles.cancelAction} variant="ghost" startIcon={<XCircle aria-hidden="true" />} onClick={() => void cancelOrder(order)}>Cancelar</AppButton>}
      </div>
    )
  }

  return (
    <section className={styles.panel}>
      <div className={styles.heading}>
        <div className={styles.headingLead}>
          <span><Truck aria-hidden="true" /></span>
          <h2>Órdenes de compra</h2>
        </div>
        <AppButton disabled={createMutation.isPending} startIcon={<Plus aria-hidden="true" />} onClick={() => openCreate()}>Nueva orden</AppButton>
      </div>

      <div className={styles.metrics}>
        <span><ShoppingBasket aria-hidden="true" /><b>{activeOrders.length}</b><small>{activeOrders.length === 1 ? "orden activa" : "órdenes activas"}</small></span>
        <span><PackageOpen aria-hidden="true" /><b>{partialOrderCount}</b><small>{partialOrderCount === 1 ? "recepción parcial" : "recepciones parciales"}</small></span>
        <span><CalendarClock aria-hidden="true" /><b>{actionableSuggestions.length}</b><small>{actionableSuggestions.length === 1 ? "producto por reponer" : "productos por reponer"}</small></span>
      </div>

      {suggestionsQuery.isLoading ? <p className={styles.empty}>Cargando sugerencias de reposición…</p> : null}
      {suggestionsQuery.isError && !suggestions.length ? (
        <div className={styles.suggestionsError} role="alert">
          <span>No pudimos cargar las sugerencias de reposición.</span>
          <AppButton size="sm" variant="secondary" onClick={() => void suggestionsQuery.refetch()}>Reintentar</AppButton>
        </div>
      ) : null}
      {suggestions.length ? (
        <ReplenishmentSuggestions
          suggestions={suggestions}
          selectedProductIds={selectedProductIds}
          onToggle={toggleSuggestion}
          onClear={() => setSelectedProductIds(new Set())}
          onReview={openCreate}
        />
      ) : null}

      <div className={styles.historyHeader}>
        <h3>Historial de órdenes</h3>
        <div className={styles.orderFilters} role="group" aria-label="Filtrar órdenes de compra">
          {([
            ['all', 'Todas', orders.length],
            ['active', 'Activas', activeOrders.length],
            ['closed', 'Cerradas', orders.length - activeOrders.length],
          ] as const).map(([value, label, count]) => (
            <button key={value} type="button" aria-pressed={orderFilter === value} onClick={() => { setOrderFilter(value); setShowAllOrders(false) }}>
              {label} <span aria-hidden="true">{count}</span>
            </button>
          ))}
        </div>
      </div>
      {historyFeedback && <p className={historyFeedback.error ? styles.feedback : styles.historySuccess} role={historyFeedback.error ? "alert" : "status"}>{historyFeedback.message}</p>}
      <div className={styles.orderList}>
        {ordersQuery.isLoading ? <p className={styles.empty} role="status">Cargando órdenes de compra…</p> : null}
        {ordersQuery.isError ? (
          <div className={styles.suggestionsError} role="alert">
            <span>No pudimos cargar el historial de órdenes.</span>
            <AppButton size="sm" variant="secondary" onClick={() => void ordersQuery.refetch()}>Reintentar historial</AppButton>
          </div>
        ) : null}
        {!ordersQuery.isLoading && !ordersQuery.isError && filteredOrders.length === 0 ? (
          <p className={styles.empty}>{orders.length > 0 ? 'No hay órdenes que coincidan con este filtro.' : 'Aún no hay órdenes. Puedes crear una manualmente o desde las sugerencias de reposición.'}</p>
        ) : null}
        {visibleOrders.map((order) => {
          const ordered = order.items.reduce((total, item) => total + item.orderedQuantity, 0)
          const received = order.items.reduce((total, item) => total + item.receivedQuantity, 0)
          const auditActor = order.status === 'CANCELLED'
            ? order.cancelledByUser
            : order.orderedByUser ?? order.createdByUser
          const auditAction = order.status === 'CANCELLED'
            ? 'Cancelada por'
            : order.orderedByUser
              ? 'Enviada por'
              : 'Creada por'
          return (
            <article key={order.id}>
              <div className={styles.orderIcon}>{order.status === 'RECEIVED' ? <CheckCircle2 aria-hidden="true" /> : <ShoppingBasket aria-hidden="true" />}</div>
              <div className={styles.orderMain}><span><strong>{order.reference || `Orden #${order.id}`}</strong><em className={styles[order.status.toLowerCase()]}>{statusLabels[order.status]}</em></span><small>{order.supplier.name} · {order.items.length} productos · {received}/{ordered} unidades recibidas</small><small className={styles.orderAudit}>{auditAction} {auditActor?.name ?? 'usuario no registrado'}</small></div>
              <strong className={styles.total}>{formatCurrency(orderTotal(order))}</strong>
              {renderOrderActions(order)}
            </article>
          )
        })}
      </div>

      {filteredOrders.length > 6 && (
        <AppButton size="sm" variant="secondary" onClick={() => setShowAllOrders((value) => !value)}>
          {showAllOrders ? 'Mostrar menos órdenes' : `Ver las ${filteredOrders.length} órdenes`}
        </AppButton>
      )}

      <AppDrawer
        description="Define proveedor, fecha esperada y productos. La orden no afecta inventario hasta recibirla."
        isOpen={createOpen}
        size="lg"
        title={editingOrder ? `Editar ${orderName(editingOrder)}` : "Nueva orden de compra"}
        titleAccessory={<span className={styles.drawerIcon}><ClipboardPlus aria-hidden="true" /></span>}
        footer={(
          <div className={styles.draftFooter}>
            <span aria-live="polite">Costo estimado <strong>{formatCurrency(estimatedOrderTotal)}</strong></span>
            <AppButton
              isLoading={isSaving}
              loadingLabel="Guardando orden…"
              startIcon={<ClipboardPlus aria-hidden="true" />}
              onClick={() => void saveOrder()}
            >
              {editingOrder ? "Guardar cambios" : "Crear borrador de orden"}
            </AppButton>
          </div>
        )}
        onClose={() => { if (!isSaving) setCreateOpen(false) }}
      >
        <div className={styles.formGrid}>
          <label>
            <span>Proveedor</span>
            <SearchableSelect
              aria-label="Proveedor"
              value={supplierId}
              onChange={(event) => setSupplierId(event.target.value)}
            >
              <option value="">Selecciona un proveedor</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
              ))}
            </SearchableSelect>
          </label>
          <label><span>Fecha esperada</span><input type="date" value={expectedDate} onChange={(event) => setExpectedDate(event.target.value)} /></label>
          <label className={styles.fullField}><span>Referencia opcional</span><input maxLength={120} placeholder="Ej. OC-2026-001" value={reference} onChange={(event) => setReference(event.target.value)} /></label>
          <label className={styles.fullField}><span>Observaciones (opcional)</span><textarea maxLength={500} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
        </div>
        <div className={styles.linesHeading}><div><strong>Productos solicitados</strong><small>{items.length} {items.length === 1 ? 'línea' : 'líneas'}</small></div><AppButton size="sm" startIcon={<Plus aria-hidden="true" />} variant="secondary" onClick={() => setItems((current) => [...current, createItem()])}>Agregar</AppButton></div>
        <div className={styles.lineList}>{items.map((item, index) => <div className={styles.line} key={item.key}><b>{index + 1}</b><label><span>Producto</span><SearchableSelect value={item.productId} onChange={(event) => { const product = purchasableProducts.find((candidate) => candidate.id === event.target.value); setItems((current) => current.map((line) => line.key === item.key ? { ...line, productId: event.target.value, unitCost: product ? String(product.cost) : line.unitCost } : line)) }}><option value="">Selecciona</option>{purchasableProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · stock {product.stock}</option>)}</SearchableSelect></label><label><span>Cantidad</span><input min="1" type="number" value={item.quantity} onChange={(event) => setItems((current) => current.map((line) => line.key === item.key ? { ...line, quantity: event.target.value } : line))} /></label><label><span>Costo unitario</span><input min="0" step="0.01" type="number" value={item.unitCost} onChange={(event) => setItems((current) => current.map((line) => line.key === item.key ? { ...line, unitCost: event.target.value } : line))} /></label><button aria-label={`Quitar línea ${index + 1}`} disabled={items.length === 1} type="button" onClick={() => setItems((current) => current.filter((line) => line.key !== item.key))}><Trash2 aria-hidden="true" /></button></div>)}</div>
        {feedback ? <p className={styles.feedback} role="alert">{feedback}</p> : null}
      </AppDrawer>

      <AppDrawer
        isOpen={Boolean(detailOrder)}
        size="lg"
        title={detailOrder ? orderName(detailOrder) : 'Detalle de orden'}
        titleAccessory={<span className={styles.drawerIcon}><Eye aria-hidden="true" /></span>}
        description={detailOrder ? detailOrder.supplier.name : "Consulta el pedido y sus recepciones registradas."}
        scrollKey={detailTab}
        headerStatus={detailOrder && <span className={`${styles.detailStatus} ${styles[detailOrder.status.toLowerCase()]}`}>{statusLabels[detailOrder.status]}</span>}
        navigation={detailOrder && <DrawerTabs id={detailTabsId} label="Secciones de la orden" value={detailTab} onChange={setDetailTab} tabs={[
          { value: 'summary', label: 'Resumen', icon: <LayoutGrid aria-hidden="true" /> },
          { value: 'receipts', label: 'Recepciones', icon: <PackageCheck aria-hidden="true" />, count: detailOrder.purchases.length },
          { value: 'history', label: 'Historial', icon: <History aria-hidden="true" /> },
        ]} />}
        footer={detailOrder ? renderOrderActions(detailOrder, false) : undefined}
        onClose={() => setDetailOrderId(null)}
      >
        {detailOrder && <OrderDetails order={detailOrder} tabsId={detailTabsId} activeTab={detailTab} />}
        {historyFeedback && <p className={historyFeedback.error ? styles.feedback : styles.historySuccess} role={historyFeedback.error ? "alert" : "status"}>{historyFeedback.message}</p>}
      </AppDrawer>

      <AppDrawer description="Puedes recibir una parte ahora y completar la orden más adelante." isOpen={Boolean(receiveOrder)} size="md" title={receiveOrder ? `Recibir ${receiveOrder.reference || `orden #${receiveOrder.id}`}` : 'Recibir orden'} titleAccessory={<span className={styles.drawerIcon}><PackageCheck aria-hidden="true" /></span>} footer={<AppButton isLoading={receiveMutation.isPending} loadingLabel="Registrando recepción…" startIcon={<PackageCheck aria-hidden="true" />} variant="success" onClick={() => void receiveOrderItems()}>Registrar recepción como compra pendiente</AppButton>} onClose={() => { if (!receiveMutation.isPending) setReceiveOrder(null) }}>
        <div className={styles.receiveList}>{receiveOrder?.items.map((item) => { const remaining = item.orderedQuantity - item.receivedQuantity; return <label key={item.id}><span><strong>{item.product.name}</strong><small>Pedido {item.orderedQuantity} · recibido {item.receivedQuantity} · pendiente {remaining}</small></span><input aria-label={`Cantidad recibida de ${item.product.name}`} disabled={remaining === 0 || receiveMutation.isPending} max={remaining} min="0" type="number" value={receiveQuantities[item.productId] ?? ''} onChange={(event) => setReceiveQuantities((current) => ({ ...current, [item.productId]: event.target.value }))} /></label> })}</div>
        <div className={styles.receiveNotice}><PackageOpen aria-hidden="true" /><span>La recepción incrementará inventario, actualizará el costo y creará una cuenta por pagar al proveedor.</span></div>
        {feedback ? <p className={styles.feedback} role="alert">{feedback}</p> : null}
      </AppDrawer>
      {confirmationDialog}
    </section>
  )
}


function OrderDetails({ order, tabsId, activeTab }: { order: PurchaseOrder; tabsId: string; activeTab: OrderDetailTab }) {
  const ordered = order.items.reduce((sum, item) => sum + item.orderedQuantity, 0)
  const received = order.items.reduce((sum, item) => sum + item.receivedQuantity, 0)
  const activity = [
    { label: 'Creada', date: order.createdAt, actor: order.createdByUser },
    { label: 'Enviada', date: order.orderedAt, actor: order.orderedByUser },
    { label: 'Recibida', date: order.receivedAt, actor: null },
    { label: 'Cancelada', date: order.cancelledAt, actor: order.cancelledByUser },
  ].filter(event => event.date)

  return (
    <div className={styles.detailStack}>
      <DrawerTabPanel id={tabsId} tab="summary" activeTab={activeTab}>
      <div className={styles.detailHeader}>
        <div>
          <span>Valor de la orden</span>
          <strong>{formatCurrency(orderTotal(order))}</strong>
        </div>
      </div>
      <dl className={styles.detailInfo}>
        <div><dt>Proveedor</dt><dd>{order.supplier.name}</dd></div>
        <div><dt>Entrega esperada</dt><dd>{order.expectedDate ? deliveryDateFormatter.format(new Date(order.expectedDate)) : 'Sin fecha definida'}</dd></div>
        <div><dt>Creada el</dt><dd>{orderDateFormatter.format(new Date(order.createdAt))}</dd></div>
        <div><dt>Última actualización</dt><dd>{orderDateFormatter.format(new Date(order.updatedAt))}</dd></div>
      </dl>
      {order.notes && <div className={styles.detailNotes}><strong>Observaciones</strong><p>{order.notes}</p></div>}
      <section className={styles.detailSection}>
        <h3>Productos solicitados</h3>
        <div className={styles.detailStats}>
          <span><strong>{ordered}</strong> Pedidas</span>
          <span><strong>{received}</strong> Recibidas</span>
          <span><strong>{ordered - received}</strong> {order.status === 'CANCELLED' ? 'Canceladas' : 'Pendientes'}</span>
        </div>
        <div className={styles.detailTableWrap}>
          <table className={styles.detailTable}>
            <thead><tr><th>Producto</th><th>Pedido</th><th>Recibido</th><th>Costo unitario</th><th>Subtotal</th></tr></thead>
            <tbody>{order.items.map(item => <tr key={item.id}><td>{item.product.name}</td><td>{item.orderedQuantity}</td><td>{item.receivedQuantity}</td><td>{formatCurrency(item.unitCost)}</td><td>{formatCurrency(item.orderedQuantity * item.unitCost)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      </DrawerTabPanel>
      <DrawerTabPanel id={tabsId} tab="receipts" activeTab={activeTab}>
      <section className={styles.detailSection}>
        <h3>Recepciones registradas</h3>
        {order.purchases.length ? <ul className={styles.detailActivity}>
          {order.purchases.map(purchase => <li key={purchase.id}><div><strong>Compra #{purchase.id}</strong><small>{orderDateFormatter.format(new Date(purchase.purchaseDate))} · {paymentStatusLabels[purchase.status] ?? purchase.status}</small></div><strong>{formatCurrency(purchase.total)}</strong></li>)}
        </ul> : <p className={styles.empty}>Todavía no se han registrado recepciones.</p>}
      </section>

      </DrawerTabPanel>
      <DrawerTabPanel id={tabsId} tab="history" activeTab={activeTab}>
      <section className={styles.detailSection}>
        <h3>Historial de actividad</h3>
        <ul className={styles.detailActivity}>{activity.map(event => <li key={event.label}><div><strong>{event.label}{event.actor ? ` por ${event.actor.name}` : ''}</strong><small>{orderDateFormatter.format(new Date(event.date!))}</small></div></li>)}</ul>
      </section>
      </DrawerTabPanel>

    </div>
  )
}
