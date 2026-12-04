import { Link } from 'react-router-dom'
import { routePaths } from '@/routes/route-paths'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Minus, Pencil, Plus, ReceiptText, RotateCcw, Search, XCircle } from 'lucide-react'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusinessRole } from '@/modules/auth/utils/get-active-business'
import { getSaleFiscalAdjustment } from '@/modules/sales/utils/get-sale-fiscal-adjustment'
import {
  useCancelSaleMutation,
  useCreateSaleReturnMutation,
  useUpdateSaleMutation,
} from '@/modules/sales/hooks/use-create-sale-mutation'
import {
  downloadSaleReceipt,
  downloadSaleReturnCreditNote,
} from '@/modules/sales/services/sales-api'
import type { SalePaymentMethod, SaleReceipt, SaleReturnInput } from '@/modules/sales/types/sale'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { COLLECTED_PAYMENT_METHOD_OPTIONS } from '@/shared/payments/payment-methods'
import { downloadBlobFile } from '@/shared/utils/download-blob-file'
import { formatCurrency } from '@/shared/utils/format-currency'
import { formatDate } from '@/shared/utils/format-date'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { toOperationDateTime } from '@/shared/utils/date-input'
import { toDateOnlyRequestDate, toDateInputValue } from '@/shared/utils/date-input'
import { isCashSessionRequiredError } from '@/modules/cash-register/utils/is-cash-session-required-error'
import styles from './SalesHistoryDrawer.module.css'

type SalesHistoryDrawerProps = {
  initialSaleId?: string | null
  initialMode?: 'edit' | 'return' | 'returnRemaining' | 'cancel' | null
  isOpen: boolean
  sales: SaleReceipt[]
  onClose: () => void
  onCashSessionRequired?: () => void
}

type DraftMode = 'edit' | 'return' | 'cancel' | null

type EditItemDraft = {
  quantity: string
  unitPrice: string
}

const refundMethods: Array<{ value: SalePaymentMethod; label: string }> =
  COLLECTED_PAYMENT_METHOD_OPTIONS.map(({ value, label }) => ({
    value: value as SalePaymentMethod,
    label,
  }))

function todayInputValue() {
  const now = new Date()
  const offset = now.getTimezoneOffset() * 60_000
  return new Date(now.getTime() - offset).toISOString().slice(0, 10)
}

function saleReturnedAmount(sale: SaleReceipt) {
  return sale.returns.reduce((total, item) => total + item.amount, 0)
}

function statusLabel(sale: SaleReceipt) {
  if (sale.status === 'CANCELLED') return 'Anulada'
  if (saleReturnedAmount(sale) >= sale.total - 0.01) return 'Devuelta'
  if (sale.returns.length > 0) return 'Devolución parcial'
  if (sale.status === 'PENDING_PAYMENT') return 'Pendiente'
  if (sale.status === 'PARTIALLY_PAID') return 'Pago parcial'
  return 'Pagada'
}

export function SalesHistoryDrawer({
  initialSaleId = null,
  initialMode = null,
  isOpen,
  sales,
  onClose,
  onCashSessionRequired,
}: SalesHistoryDrawerProps) {
  const role = useAuthSessionStore((state) => getActiveBusinessRole(state.user))
  const canManageReturns = ['OWNER', 'ADMIN', 'MANAGER'].includes(role ?? '')
  const cancelMutation = useCancelSaleMutation()
  const returnMutation = useCreateSaleReturnMutation()
  const updateMutation = useUpdateSaleMutation()
  const [search, setSearch] = useState('')
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null)
  const [draftMode, setDraftMode] = useState<DraftMode>(null)
  const [reason, setReason] = useState('')
  const [returnDate, setReturnDate] = useState(todayInputValue)
  const [refundMethod, setRefundMethod] = useState<SalePaymentMethod>('CASH')
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [feedback, setFeedback] = useState<string | null>(null)
  const [editItems, setEditItems] = useState<Record<string, EditItemDraft>>({})
  const [editSaleDate, setEditSaleDate] = useState('')
  const [editDueDate, setEditDueDate] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editReason, setEditReason] = useState('')
  const initialModeAppliedRef = useRef(false)

  const normalizedSearch = search.trim().toLowerCase()
  const visibleSales = useMemo(
    () =>
      sales.filter((sale) =>
        [sale.saleNumber, sale.customer?.name, sale.notes]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(normalizedSearch),
      ),
    [normalizedSearch, sales],
  )
  const selectedSale = sales.find((sale) => sale.id === selectedSaleId) ?? null
  const fiscalAdjustment = getSaleFiscalAdjustment(selectedSale)
  const selectedLines =
    selectedSale?.items
      .map((item) => ({
        item,
        available: item.quantity - item.returnedQuantity,
        quantity: Math.max(0, Number(quantities[item.id] ?? 0)),
      }))
      .filter((line) => line.available > 0) ?? []
  const originalItemsAmount =
    selectedSale?.items.reduce((total, item) => total + item.price * item.quantity, 0) ?? 0
  const estimatedReturnAmount = selectedSale
    ? selectedLines.reduce(
        (total, line) =>
          total +
          (originalItemsAmount > 0
            ? (selectedSale.total * line.item.price * line.quantity) / originalItemsAmount
            : 0),
        0,
      )
    : 0
  const estimatedRefund = Math.max(
    estimatedReturnAmount - (selectedSale?.accountReceivable?.balance ?? 0),
    0,
  )
  const estimatedEditTotal = selectedSale
    ? Math.max(
        selectedSale.items.reduce((total, item) => {
          const draft = editItems[item.id]
          const quantity = Number(draft?.quantity)
          const unitPrice = Number(draft?.unitPrice)

          return (
            total +
            (Number.isFinite(quantity) && Number.isFinite(unitPrice) ? quantity * unitPrice : 0)
          )
        }, 0) +
          selectedSale.deliveryFee -
          selectedSale.discountTotal,
        0,
      )
    : 0
  const isSubmitting =
    cancelMutation.isPending || returnMutation.isPending || updateMutation.isPending

  useEffect(() => {
    if (isOpen && initialSaleId) {
      setSelectedSaleId(initialSaleId)
    }
  }, [initialSaleId, isOpen])

  useEffect(() => {
    if (!isOpen) {
      initialModeAppliedRef.current = false
      return
    }
    if (
      !initialMode ||
      !selectedSale ||
      selectedSale.id !== initialSaleId ||
      initialModeAppliedRef.current
    ) {
      return
    }

    initialModeAppliedRef.current = true
    setFeedback(null)
    if (fiscalAdjustment || !canManageReturns) return
    if (initialMode === 'cancel') {
      setReason('')
      setDraftMode('cancel')
      return
    }
    if (initialMode === 'return' || initialMode === 'returnRemaining') {
      setQuantities(initialMode === 'returnRemaining'
        ? Object.fromEntries(selectedSale.items.map((item) => [
            item.id, String(Math.max(0, item.quantity - item.returnedQuantity)),
          ]))
        : {})
      setReason('')
      setReturnDate(todayInputValue())
      setDraftMode('return')
      return
    }
    setEditItems(
      Object.fromEntries(
        selectedSale.items.map((item) => [
          item.id,
          {
            quantity: String(item.quantity),
            unitPrice: String(item.price),
          },
        ]),
      ),
    )
    setEditSaleDate(toDateInputValue(selectedSale.saleDate))
    setEditDueDate(toDateInputValue(selectedSale.accountReceivable?.dueDate ?? ''))
    setEditNotes(selectedSale.notes ?? '')
    setEditReason('')
    setDraftMode('edit')
  }, [canManageReturns, fiscalAdjustment, initialMode, initialSaleId, isOpen, selectedSale])

  function resetDraft() {
    setDraftMode(null)
    setReason('')
    setQuantities({})
    setReturnDate(todayInputValue())
    setRefundMethod('CASH')
    setFeedback(null)
    setEditItems({})
    setEditSaleDate('')
    setEditDueDate('')
    setEditNotes('')
    setEditReason('')
  }

  function startEditing() {
    if (!selectedSale) return

    setFeedback(null)
    setEditItems(
      Object.fromEntries(
        selectedSale.items.map((item) => [
          item.id,
          {
            quantity: String(item.quantity),
            unitPrice: String(item.price),
          },
        ]),
      ),
    )
    setEditSaleDate(toDateInputValue(selectedSale.saleDate))
    setEditDueDate(toDateInputValue(selectedSale.accountReceivable?.dueDate ?? ''))
    setEditNotes(selectedSale.notes ?? '')
    setEditReason('')
    setDraftMode('edit')
  }

  function selectSale(saleId: string) {
    setSelectedSaleId(saleId)
    resetDraft()
  }

  function updateReturnQuantity(itemId: string, quantity: number, maximum: number) {
    const nextQuantity = Math.max(0, Math.min(Math.trunc(quantity), maximum))
    setQuantities((current) => ({
      ...current,
      [itemId]: String(nextQuantity),
    }))
  }

  function selectFullReturn() {
    setQuantities(
      Object.fromEntries(
        selectedLines.map((line) => [line.item.id, String(line.available)]),
      ),
    )
  }

  async function downloadReceipt(sale: SaleReceipt) {
    try {
      const { blob, filename } = await downloadSaleReceipt(sale.id)
      downloadBlobFile(blob, filename ?? `${sale.saleNumber}.pdf`)
    } catch (error) {
      setFeedback(getErrorMessage(error, 'No pudimos descargar el comprobante.'))
    }
  }

  async function downloadCreditNote(saleId: string, returnId: string) {
    try {
      const { blob, filename } = await downloadSaleReturnCreditNote(saleId, returnId)
      downloadBlobFile(blob, filename ?? `nota-credito-${returnId}.html`)
    } catch (error) {
      setFeedback(getErrorMessage(error, 'No pudimos descargar la nota crédito.'))
    }
  }

  async function submitReturn() {
    if (!selectedSale) return

    const items = selectedLines
      .filter((line) => Number.isInteger(line.quantity) && line.quantity > 0)
      .map((line) => ({
        saleItemId: line.item.id,
        quantity: line.quantity,
      }))
    const hasInvalidQuantity = selectedLines.some(
      (line) =>
        line.quantity < 0 || !Number.isInteger(line.quantity) || line.quantity > line.available,
    )
    if (items.length === 0 || hasInvalidQuantity || reason.trim().length < 3) {
      setFeedback('Selecciona cantidades válidas y escribe el motivo de la devolución.')
      return
    }

    const input: SaleReturnInput = {
      items,
      reason: reason.trim(),
      returnDate: toOperationDateTime(returnDate),
      refundMethod: estimatedRefund > 0 ? refundMethod : undefined,
    }

    try {
      await returnMutation.mutateAsync({ saleId: selectedSale.id, input })
      setFeedback('La devolución se registró correctamente.')
      setDraftMode(null)
      setQuantities({})
      setReason('')
    } catch (error) {
      if (isCashSessionRequiredError(error)) {
        onCashSessionRequired?.()
        return
      }
      setFeedback(getErrorMessage(error, 'No pudimos registrar la devolución.'))
    }
  }

  async function submitCancellation() {
    if (!selectedSale) return
    if (reason.trim().length < 3) {
      setFeedback('Escribe un motivo de anulación de al menos 3 caracteres.')
      return
    }
    try {
      await cancelMutation.mutateAsync({
        saleId: selectedSale.id,
        input: { reason: reason.trim() },
      })
      setFeedback('La venta fue anulada y el inventario quedó restaurado.')
      setDraftMode(null)
      setReason('')
    } catch (error) {
      if (isCashSessionRequiredError(error)) {
        onCashSessionRequired?.()
        return
      }
      setFeedback(getErrorMessage(error, 'No pudimos anular la venta.'))
    }
  }

  async function submitEdit() {
    if (!selectedSale) return

    const items = selectedSale.items.map((item) => ({
      saleItemId: item.id,
      quantity: Number(editItems[item.id]?.quantity),
      unitPrice: Number(editItems[item.id]?.unitPrice),
    }))
    const hasInvalidItem = items.some(
      (item) =>
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        !Number.isFinite(item.unitPrice) ||
        item.unitPrice < 0,
    )
    if (
      hasInvalidItem ||
      !editSaleDate ||
      editReason.trim().length < 3 ||
      (editDueDate && editDueDate < editSaleDate)
    ) {
      setFeedback(
        'Revisa cantidades, precios y fechas, y escribe un motivo de al menos 3 caracteres.',
      )
      return
    }

    try {
      await updateMutation.mutateAsync({
        saleId: selectedSale.id,
        input: {
          items,
          saleDate: toOperationDateTime(editSaleDate, selectedSale.saleDate),
          dueDate: editDueDate ? toDateOnlyRequestDate(editDueDate) : null,
          notes: editNotes.trim() || null,
          reason: editReason.trim(),
        },
      })
      setFeedback('La factura fue corregida y el inventario quedó actualizado.')
      setDraftMode(null)
    } catch (error) {
      setFeedback(getErrorMessage(error, 'No pudimos editar la factura.'))
    }
  }

  return (
    <AppDrawer
      description="Consulta comprobantes, devoluciones y notas crédito."
      isOpen={isOpen}
      size="lg"
      title={selectedSale ? selectedSale.saleNumber : 'Historial de ventas'}
      onClose={() => {
        if (initialSaleId) {
          setSelectedSaleId(null)
          resetDraft()
          onClose()
          return
        }

        if (selectedSale) {
          setSelectedSaleId(null)
          resetDraft()
          return
        }
        onClose()
      }}
    >
      {!selectedSale ? (
        <>
          <label className={styles.searchField}>
            <Search aria-hidden="true" />
            <input
              placeholder="Buscar por venta o cliente"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div className={styles.salesList}>
            {visibleSales.length === 0 ? (
              <div className={styles.emptyState}>No encontramos ventas con ese criterio.</div>
            ) : (
              visibleSales.map((sale) => (
                <button
                  className={styles.saleCard}
                  key={sale.id}
                  type="button"
                  onClick={() => selectSale(sale.id)}
                >
                  <span>
                    <strong>{sale.saleNumber}</strong>
                    <small>
                      {sale.customer?.name ?? 'Venta de mostrador'} · {formatDate(sale.saleDate)}
                    </small>
                  </span>
                  <span className={styles.saleCardValue}>
                    <strong>{formatCurrency(sale.total)}</strong>
                    <small>{statusLabel(sale)}</small>
                  </span>
                </button>
              ))
            )}
          </div>
        </>
      ) : (
        <div className={styles.detail}>
          <section className={styles.summaryCard}>
            <div>
              <span>Cliente</span>
              <strong>{selectedSale.customer?.name ?? 'Venta de mostrador'}</strong>
            </div>
            <div>
              <span>Total original</span>
              <strong>{formatCurrency(selectedSale.total)}</strong>
            </div>
            <div>
              <span>Notas crédito</span>
              <strong>-{formatCurrency(saleReturnedAmount(selectedSale))}</strong>
            </div>
            <div>
              <span>Total neto</span>
              <strong>
                {formatCurrency(selectedSale.total - saleReturnedAmount(selectedSale))}
              </strong>
            </div>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <div>
                <strong>Productos vendidos</strong>
                <small>Selecciona una acción para gestionar esta venta.</small>
              </div>
              <button
                className={styles.iconButton}
                type="button"
                onClick={() => void downloadReceipt(selectedSale)}
              >
                <Download aria-hidden="true" /> Comprobante
              </button>
            </div>
            <div className={styles.itemList}>
              {selectedSale.items.map((item) => (
                <div className={styles.itemRow} key={item.id}>
                  <span>
                    <strong>{item.product.name}</strong>
                    <small>
                      {item.quantity - item.returnedQuantity} de {item.quantity} disponibles para
                      devolver
                    </small>
                  </span>
                  <strong>{formatCurrency(item.price * item.quantity)}</strong>
                </div>
              ))}
            </div>
          </section>

          {selectedSale.returns.length > 0 ? (
            <section className={styles.section}>
              <strong>Notas crédito</strong>
              <div className={styles.creditList}>
                {selectedSale.returns.map((saleReturn) => (
                  <div key={saleReturn.id}>
                    <span>
                      <strong>{saleReturn.creditNumber}</strong>
                      <small>
                        {formatDate(saleReturn.returnDate)} · {saleReturn.reason}
                      </small>
                    </span>
                    <span>
                      <strong>{formatCurrency(saleReturn.amount)}</strong>
                      <button
                        type="button"
                        onClick={() => void downloadCreditNote(selectedSale.id, saleReturn.id)}
                      >
                        Descargar
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {feedback ? (
            <p className={styles.feedback} role="status">
              {feedback}
            </p>
          ) : null}

          {draftMode === 'edit' && !fiscalAdjustment ? (
            <section className={styles.actionForm}>
              <div className={styles.sectionHeader}>
                <div>
                  <strong>Editar factura pendiente</strong>
                  <small>Corrige cantidades, precios y fechas de los productos originales.</small>
                </div>
                <strong>{formatCurrency(estimatedEditTotal)}</strong>
              </div>

              <div className={styles.editItems}>
                {selectedSale.items.map((item) => (
                  <div className={styles.editItemRow} key={item.id}>
                    <span>
                      <strong>{item.product.name}</strong>
                      <small>Producto original de la factura</small>
                    </span>
                    <label>
                      <span>Cantidad</span>
                      <input
                        inputMode="numeric"
                        min="1"
                        step="1"
                        type="number"
                        value={editItems[item.id]?.quantity ?? ''}
                        onChange={(event) =>
                          setEditItems((current) => ({
                            ...current,
                            [item.id]: {
                              ...current[item.id],
                              quantity: event.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                    <label>
                      <span>Precio unitario</span>
                      <input
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        type="number"
                        value={editItems[item.id]?.unitPrice ?? ''}
                        onChange={(event) =>
                          setEditItems((current) => ({
                            ...current,
                            [item.id]: {
                              ...current[item.id],
                              unitPrice: event.target.value,
                            },
                          }))
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>

              <div className={styles.fieldGrid}>
                <label>
                  <span>Fecha de venta</span>
                  <input
                    type="date"
                    value={editSaleDate}
                    onChange={(event) => setEditSaleDate(event.target.value)}
                  />
                </label>
                <label>
                  <span>Fecha de vencimiento</span>
                  <input
                    min={editSaleDate}
                    type="date"
                    value={editDueDate}
                    onChange={(event) => setEditDueDate(event.target.value)}
                  />
                </label>
              </div>

              <label className={styles.reasonField}>
                <span>Notas de la factura</span>
                <textarea
                  maxLength={500}
                  value={editNotes}
                  onChange={(event) => setEditNotes(event.target.value)}
                />
              </label>
              <label className={styles.reasonField}>
                <span>Motivo de la corrección</span>
                <textarea
                  maxLength={255}
                  placeholder="Ej. cantidad o precio registrado incorrectamente"
                  value={editReason}
                  onChange={(event) => setEditReason(event.target.value)}
                />
              </label>

              <div className={styles.formActions}>
                <button
                  className={styles.secondaryButton}
                  disabled={isSubmitting}
                  type="button"
                  onClick={resetDraft}
                >
                  Volver
                </button>
                <button
                  className={styles.primaryButton}
                  disabled={isSubmitting || editReason.trim().length < 3}
                  type="button"
                  onClick={() => void submitEdit()}
                >
                  {updateMutation.isPending ? 'Guardando…' : 'Guardar corrección'}
                </button>
              </div>
            </section>
          ) : null}

          {draftMode === 'return' && !fiscalAdjustment ? (
            <section className={styles.actionForm}>
              <div className={styles.sectionHeader}>
                <div>
                  <strong>Corregir con devolución</strong>
                  <small>Elige qué unidades regresan. CashGo ajustará inventario, caja y cartera.</small>
                </div>
                <div className={styles.returnHeaderActions}>
                  <button type="button" onClick={selectFullReturn}>Devolver todo</button>
                  <strong>{formatCurrency(estimatedReturnAmount)}</strong>
                </div>
              </div>
              <div className={styles.returnItems}>
                {selectedLines.map((line) => (
                  <div className={styles.returnItem} key={line.item.id}>
                    <span>
                      <strong>{line.item.product.name}</strong>
                      <small>Máximo {line.available}</small>
                    </span>
                    <div className={styles.returnQuantityControls}>
                      <button
                        aria-label={`Disminuir devolución de ${line.item.product.name}`}
                        disabled={line.quantity <= 0}
                        type="button"
                        onClick={() =>
                          updateReturnQuantity(
                            line.item.id,
                            line.quantity - 1,
                            line.available,
                          )
                        }
                      >
                        <Minus aria-hidden="true" />
                      </button>
                      <input
                        aria-label={`Cantidad a devolver de ${line.item.product.name}`}
                        inputMode="numeric"
                        min="0"
                        max={line.available}
                        step="1"
                        type="number"
                        value={quantities[line.item.id] ?? '0'}
                        onChange={(event) =>
                          updateReturnQuantity(
                            line.item.id,
                            Number(event.target.value),
                            line.available,
                          )
                        }
                      />
                      <button
                        aria-label={`Aumentar devolución de ${line.item.product.name}`}
                        disabled={line.quantity >= line.available}
                        type="button"
                        onClick={() =>
                          updateReturnQuantity(
                            line.item.id,
                            line.quantity + 1,
                            line.available,
                          )
                        }
                      >
                        <Plus aria-hidden="true" />
                      </button>
                      <button
                        className={styles.returnAllButton}
                        type="button"
                        onClick={() =>
                          updateReturnQuantity(
                            line.item.id,
                            line.available,
                            line.available,
                          )
                        }
                      >
                        Todo
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className={styles.fieldGrid}>
                <label>
                  <span>Fecha</span>
                  <input
                    type="date"
                    value={returnDate}
                    onChange={(event) => setReturnDate(event.target.value)}
                  />
                </label>
                {estimatedRefund > 0 ? (
                  <label>
                    <span>Método de reembolso</span>
                    <SearchableSelect
                      value={refundMethod}
                      onChange={(event) => setRefundMethod(event.target.value as SalePaymentMethod)}
                    >
                      {refundMethods.map((method) => (
                        <option key={method.value} value={method.value}>
                          {method.label}
                        </option>
                      ))}
                    </SearchableSelect>
                  </label>
                ) : (
                  <div className={styles.balanceNotice}>
                    <span>Aplicado a cartera</span>
                    <strong>
                      {formatCurrency(
                        Math.min(
                          estimatedReturnAmount,
                          selectedSale.accountReceivable?.balance ?? 0,
                        ),
                      )}
                    </strong>
                  </div>
                )}
              </div>
              <div className={styles.reasonField}>
                <span>Motivo</span>
                <div className={styles.reasonPresets}>
                  {['Producto incorrecto', 'Cliente cambió de opinión', 'Error en cantidad'].map(
                    (preset) => (
                      <button key={preset} type="button" onClick={() => setReason(preset)}>
                        {preset}
                      </button>
                    ),
                  )}
                </div>
                <textarea
                  aria-label="Motivo de la devolución"
                  maxLength={255}
                  placeholder="Ej. producto defectuoso o cambio solicitado"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
              <div className={styles.formActions}>
                <button
                  className={styles.secondaryButton}
                  disabled={isSubmitting}
                  type="button"
                  onClick={resetDraft}
                >
                  Cancelar
                </button>
                <button
                  className={styles.primaryButton}
                  disabled={
                    isSubmitting ||
                    estimatedReturnAmount <= 0 ||
                    reason.trim().length < 3
                  }
                  type="button"
                  onClick={() => void submitReturn()}
                >
                  {returnMutation.isPending ? 'Registrando…' : 'Registrar devolución'}
                </button>
              </div>
            </section>
          ) : null}

          {draftMode === 'cancel' && !fiscalAdjustment ? (
            <section className={styles.actionForm}>
              <strong>Anular venta completa</strong>
              <p>
                Esta acción revierte los pagos registrados y el saldo pendiente. Los productos
                que manejan existencias regresan al inventario.
              </p>
              <div className={styles.reasonField}>
                <span>Motivo de anulación</span>
                <div className={styles.reasonPresets}>
                  {['Venta duplicada', 'Venta registrada por error', 'Cliente canceló la compra'].map(
                    (preset) => (
                      <button key={preset} type="button" onClick={() => setReason(preset)}>
                        {preset}
                      </button>
                    ),
                  )}
                </div>
                <textarea
                  aria-label="Motivo de la anulación"
                  maxLength={255}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
              <div className={styles.formActions}>
                <button
                  className={styles.secondaryButton}
                  disabled={isSubmitting}
                  type="button"
                  onClick={resetDraft}
                >
                  Volver
                </button>
                <button
                  className={styles.dangerButton}
                  disabled={isSubmitting || reason.trim().length < 3}
                  type="button"
                  onClick={() => void submitCancellation()}
                >
                  {cancelMutation.isPending ? 'Anulando…' : 'Confirmar anulación'}
                </button>
              </div>
            </section>
          ) : null}

          {fiscalAdjustment === 'ELECTRONIC' && selectedSale.invoice && (
            <Link className={styles.secondaryButton} to={`${routePaths.billing}?invoice=${selectedSale.invoice.id}`}>
              <ReceiptText aria-hidden="true" />
              Ver factura electrónica
            </Link>
          )}
          {fiscalAdjustment === 'SANDBOX' && (
            <Link className={styles.secondaryButton} to={`${routePaths.billing}?sandboxSale=${selectedSale.id}`}>
              <RotateCcw aria-hidden="true" />
              <span><strong>Ver factura de prueba</strong><small>Consulta las notas crédito y gestiona devoluciones</small></span>
            </Link>
          )}

          {canManageReturns && !draftMode && selectedSale.status !== 'CANCELLED' && !fiscalAdjustment ? (
            <div className={styles.mainActions}>
              {selectedSale.accountReceivable &&
              selectedSale.accountReceivable.balance > 0 &&
              selectedSale.returns.length === 0 &&
              !selectedSale.invoice ? (
                <button className={styles.secondaryButton} type="button" onClick={startEditing}>
                  <Pencil aria-hidden="true" />
                  <span><strong>Corregir venta pendiente</strong><small>Ajustar cantidades, precios o fecha</small></span>
                </button>
              ) : null}
              {selectedLines.length > 0 ? (
                <button
                  className={styles.primaryButton}
                  type="button"
                  onClick={() => {
                    setFeedback(null)
                    setDraftMode('return')
                  }}
                >
                  <RotateCcw aria-hidden="true" />
                  <span><strong>Corregir o devolver</strong><small>Regresar una parte o toda la compra</small></span>
                </button>
              ) : null}
              {selectedSale.returns.length === 0 ? (
                <button
                  className={styles.dangerGhostButton}
                  type="button"
                  onClick={() => {
                    setFeedback(null)
                    setDraftMode('cancel')
                  }}
                >
                  <XCircle aria-hidden="true" />
                  <span><strong>Anular venta completa</strong><small>Revertir toda la operación</small></span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
    </AppDrawer>
  )
}
