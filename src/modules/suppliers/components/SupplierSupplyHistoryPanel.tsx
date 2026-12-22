import { WorkspaceTabs } from '@/shared/components/ui/WorkspaceTabs'
import { SalesPaymentIcon, SalesProductPhoto } from '@/modules/sales/components/SalesVisuals'
import { RecordActions, type RecordAction } from '@/shared/components/ui/RecordActions'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { useId, useMemo, useState } from 'react'
import {
  Ban,
  ChevronDown,
  Download,
  FileCheck2,
  Pencil,
  ReceiptText,
  RotateCcw,
  Save,
  ShoppingBag,
  WalletCards,
  X,
} from 'lucide-react'
import {
  useCurrentCashRegisterQuery,
  useReserveSummaryQuery,
} from '@/modules/cash-register/hooks/use-cash-register-query'
import type { PaymentFundSource } from '@/modules/cash-register/types/cash-register'
import type { ExpensePaymentMethod } from '@/modules/expenses/types/expense'
import {
  getExpensePaymentMethodLabel,
  getExpenseStatusLabel,
  toExpenseDateInputValue,
  toExpenseRequestDate,
} from '@/modules/expenses/utils/format-expense'
import type {
  SupplierPurchasePaymentInput,
  SupplierPurchaseReturnInput,
  SupplierPurchaseUpdateInput,
  SupplierSupplyHistoryItem,
} from '@/modules/suppliers/types/supplier'
import { SurfaceCard } from '@/shared/components/ui/SurfaceCard'
import { AppButton } from '@/shared/components/ui/AppButton'
import { useAppTranslation } from '@/shared/i18n/use-app-translation'
import { formatCurrency } from '@/shared/utils/format-currency'
import { formatDateTime } from '@/shared/utils/format-date-time'
import { PrivateMediaLink } from '@/shared/components/ui/PrivateMediaLink'
import { resolveApiAssetUrl } from '@/shared/services/api-client'
import styles from './SupplierSupplyHistoryPanel.module.css'

type SupplierSupplyHistoryPanelProps = {
  supplierName: string | null
  externalTabs?: { id: string; view: HistoryView }
  purchaseHistory: SupplierSupplyHistoryItem[]
  isLoading: boolean
  payingPurchaseId?: string | null
  cancellingPurchaseId?: string | null
  editingPurchaseId?: string | null
  returningPurchaseId?: string | null
  paymentError?: string | null
  onRegisterPayment?: (
    purchaseId: string,
    input: SupplierPurchasePaymentInput,
  ) => Promise<void>
  onDownloadReceipt?: (purchaseId: string) => void
  onCancelPurchase?: (purchaseId: string, reason: string) => Promise<void>
  onUpdatePurchase?: (
    purchaseId: string,
    input: SupplierPurchaseUpdateInput,
  ) => Promise<void>
  onCreateReturn?: (
    purchaseId: string,
    input: SupplierPurchaseReturnInput,
  ) => Promise<void>
  onDownloadCreditNote?: (purchaseId: string, returnId: string) => void
}

type PaymentDraft = {
  purchaseId: string
  amount: string
  method: ExpensePaymentMethod
  fundSource: PaymentFundSource
  reference: string
  paymentDate: string
}

type PurchaseEditDraft = {
  purchaseId: string
  reference: string
  purchaseDate: string
  dueDate: string
  notes: string
  items: Record<string, { quantity: string; unitCost: string }>
  paymentMethod: ExpensePaymentMethod
  fundSource: PaymentFundSource
}

export type HistoryView = 'PURCHASES' | 'PENDING' | 'PAYMENTS'

const englishPaymentMethodLabels = {
  CASH: 'Cash',
  CARD: 'Card',
  TRANSFER: 'Transfer',
  DIGITAL_WALLET: 'Digital wallet',
  BANK_DEPOSIT: 'Bank deposit',
  CREDIT: 'Credit',
  OTHER: 'Other',
} as const

const englishStatusLabels = {
  PAID: 'Paid',
  PENDING: 'Pending',
  CANCELLED: 'Cancelled',
} as const

const paymentMethods = Object.keys(
  englishPaymentMethodLabels,
) as ExpensePaymentMethod[]

export function SupplierSupplyHistoryPanel({
  supplierName,
  externalTabs,
  purchaseHistory,
  isLoading,
  payingPurchaseId = null,
  cancellingPurchaseId = null,
  editingPurchaseId = null,
  returningPurchaseId = null,
  paymentError = null,
  onRegisterPayment,
  onDownloadReceipt,
  onCancelPurchase,
  onUpdatePurchase,
  onCreateReturn,
  onDownloadCreditNote,
}: SupplierSupplyHistoryPanelProps) {
  const { languageCode } = useAppTranslation()
  const currentCashRegisterQuery = useCurrentCashRegisterQuery()
  const reserveSummaryQuery = useReserveSummaryQuery()
  const isEnglish = languageCode === 'en'
  const formatLocalizedDateTime = (value: string) =>
    formatDateTime(value, isEnglish ? 'en-US' : 'es-CO')
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft | null>(null)
  const [cancellationDraft, setCancellationDraft] = useState<{
    purchaseId: string
    reason: string
  } | null>(null)
  const [returnDraft, setReturnDraft] = useState<{
    purchaseId: string
    quantities: Record<string, string>
    reason: string
    refundMethod: ExpensePaymentMethod
    returnDate: string
  } | null>(null)
  const [editDraft, setEditDraft] = useState<PurchaseEditDraft | null>(null)
  const localTabsId = useId()
  const [localView, setHistoryView] = useState<HistoryView>('PURCHASES')
  const historyTabsId = externalTabs?.id ?? localTabsId
  const historyView = externalTabs?.view ?? localView
  const paymentHistory = useMemo(
    () =>
      purchaseHistory
        .flatMap((purchase) =>
          purchase.payments.map((payment) => ({
            ...payment,
            purchaseId: purchase.purchaseId,
            purchaseReference: purchase.reference,
            purchaseTotal: purchase.netTotal,
            purchaseBalance: purchase.balance,
            products: purchase.items,
          })),
        )
        .sort(
          (left, right) =>
            new Date(right.paymentDate).getTime() -
            new Date(left.paymentDate).getTime(),
        ),
    [purchaseHistory],
  )
  const paymentHistoryTotal = paymentHistory.reduce(
    (total, payment) => total + payment.amount,
    0,
  )

  const pendingPurchases = purchaseHistory.filter((purchase) => purchase.status === 'PENDING' && purchase.balance > 0)
  const visiblePurchases = historyView === 'PENDING' ? pendingPurchases : purchaseHistory
  const actionsBusy = [payingPurchaseId, cancellingPurchaseId, editingPurchaseId, returningPurchaseId].some(Boolean)

  function focusPurchaseForm(formId: string) {
    requestAnimationFrame(() => {
      const form = document.getElementById(formId)
      form?.scrollIntoView({ block: 'nearest' })
      form?.focus({ preventScroll: true })
    })
  }

  function getPaymentMethodLabel(method: ExpensePaymentMethod) {
    return isEnglish
      ? englishPaymentMethodLabels[method]
      : getExpensePaymentMethodLabel(method)
  }

  function startPayment(purchase: SupplierSupplyHistoryItem) {
    setEditDraft(null)
    setCancellationDraft(null)
    setReturnDraft(null)
    setPaymentDraft({
      purchaseId: purchase.purchaseId,
      amount: String(purchase.balance),
      method: purchase.paymentMethod === 'CREDIT' ? 'CASH' : purchase.paymentMethod,
      fundSource: 'REGISTER',
      reference: '',
      paymentDate: toExpenseDateInputValue(new Date()),
    })
    focusPurchaseForm(`supplier-payment-${purchase.purchaseId}`)
  }

  function startEditing(purchase: SupplierSupplyHistoryItem) {
    setPaymentDraft(null)
    setCancellationDraft(null)
    setReturnDraft(null)
    setEditDraft({
      purchaseId: purchase.purchaseId,
      reference: purchase.reference ?? '',
      purchaseDate: toExpenseDateInputValue(new Date(purchase.purchaseDate)),
      dueDate: purchase.dueDate
        ? toExpenseDateInputValue(new Date(purchase.dueDate))
        : '',
      notes: purchase.notes ?? '',
      paymentMethod: purchase.paymentMethod,
      fundSource: purchase.payments[0]?.fundSource ?? 'REGISTER',
      items: Object.fromEntries(
        purchase.items.map((item) => [
          item.id,
          { quantity: String(item.quantity), unitCost: String(item.unitCost) },
        ]),
      ),
    })
    focusPurchaseForm(`supplier-edit-${purchase.purchaseId}`)
  }

  return (
    <SurfaceCard className={styles.card}>
      <div className={styles.header}>
        <div className={styles.headingGroup}>
          <span className={styles.headerIcon} aria-hidden="true">
            <ReceiptText size={20} />
          </span>
          <div>
            <h3 className={styles.title}>
              {isEnglish ? 'Purchase and payment activity' : 'Compras y pagos'}
            </h3>
            {supplierName ? <p className={styles.historySubtitle}>{supplierName}</p> : null}
          </div>
        </div>
      </div>

      {!externalTabs && <WorkspaceTabs
        id={historyTabsId}
        label={isEnglish ? 'Supplier activity' : 'Actividad del proveedor'}
        className={styles.historyTabs}
        tabClassName={styles.historyTab}
        activeClassName={styles.historyTabActive}
        value={historyView}
        onChange={setHistoryView}
        tabs={[
          { value: 'PURCHASES', label: isEnglish ? 'Purchases' : 'Compras', count: purchaseHistory.length, icon: <ShoppingBag aria-hidden="true" /> },
          { value: 'PENDING', label: isEnglish ? 'To pay' : 'Por pagar', count: pendingPurchases.length, icon: <ReceiptText aria-hidden="true" /> },
          { value: 'PAYMENTS', label: isEnglish ? 'Payments' : 'Pagos', count: paymentHistory.length, icon: <WalletCards aria-hidden="true" /> },
        ]}
      />}
      <div
        aria-labelledby={`${historyTabsId}-${historyView}`}
        className={styles.historyPanel}
        id={`${historyTabsId}-panel`}
        role="tabpanel"
        tabIndex={0}
      >
      {isLoading ? (
        <div className={styles.loadingState}>
          <p className={styles.loadingTitle}>
            {isEnglish
              ? 'Loading purchase history...'
              : 'Cargando historial...'}
          </p>
          <p className={styles.loadingDescription}>
            {isEnglish
              ? 'Fetching purchases, balances and payments.'
              : 'Consultando compras, saldos y pagos.'}
          </p>
        </div>
      ) : null}

      {!isLoading && historyView !== 'PAYMENTS' && visiblePurchases.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>
            {historyView === 'PENDING'
              ? isEnglish ? 'No outstanding purchases' : 'El proveedor está al día'
              : isEnglish ? 'No purchases yet' : 'Aún no hay compras registradas'}
          </p>
          <p className={styles.emptyDescription}>
            {historyView === 'PENDING'
              ? isEnglish ? 'Purchases with a balance appear here.' : 'Aquí aparecen las compras con saldo pendiente.'
              : isEnglish ? 'Inventory purchases for this supplier will appear here.' : 'Aquí aparecen las compras de inventario de este proveedor.'}
          </p>
        </div>
      ) : null}

      {!isLoading && historyView === 'PAYMENTS' && paymentHistory.length === 0 ? (
        <div className={styles.emptyState}>
          <p className={styles.emptyTitle}>
            {isEnglish ? 'No payments yet' : 'Aún no hay abonos registrados'}
          </p>
          <p className={styles.emptyDescription}>
            {isEnglish
              ? 'Each payment made to this supplier will appear here with its purchase and payment details.'
              : 'Cada abono que realices a este proveedor aparecerá aquí con la compra y los datos del pago.'}
          </p>
        </div>
      ) : null}

      {!isLoading && historyView === 'PAYMENTS' && paymentHistory.length > 0 ? (
        <div className={styles.paymentHistorySection}>
          <div className={styles.paymentHistorySummary}>
            <div>
              <span>{isEnglish ? 'Recorded payments' : 'Abonos registrados'}</span>
              <strong>{paymentHistory.length}</strong>
            </div>
            <div>
              <span>{isEnglish ? 'Total paid' : 'Total abonado'}</span>
              <strong>{formatCurrency(paymentHistoryTotal)}</strong>
            </div>
          </div>

          <div className={styles.paymentHistoryList}>
            {paymentHistory.map((payment, paymentIndex) => (
              <article className={styles.paymentHistoryItem} key={payment.id}>
                <div className={styles.paymentHistoryTopRow}>
                  <div>
                    <p>
                      {isEnglish ? 'Payment movement' : 'Movimiento de abono'} #
                      {paymentHistory.length - paymentIndex}
                    </p>
                    <span>{formatLocalizedDateTime(payment.paymentDate)}</span>
                  </div>
                  <strong>{formatCurrency(payment.amount)}</strong>
                </div>

                <div className={styles.paymentHistoryPurchase}>
                  <span>{isEnglish ? 'Applied to' : 'Aplicado a'}</span>
                  <strong>
                    {payment.purchaseReference ||
                      `${isEnglish ? 'Purchase' : 'Compra'} ${payment.purchaseId}`}
                  </strong>
                  <small>
                    {isEnglish ? 'Purchase total' : 'Total de la compra'}{' '}
                    {formatCurrency(payment.purchaseTotal)} ·{' '}
                    {isEnglish ? 'Current balance' : 'Saldo actual'}{' '}
                    {formatCurrency(payment.purchaseBalance)}
                  </small>
                </div>

                <div className={styles.paymentHistoryDetails}>
                  <div>
                    <span>{isEnglish ? 'Payment method' : 'Medio de pago'}</span>
                    <strong className={styles.paymentMethod}>
                      <SalesPaymentIcon method={payment.method} />
                      {getPaymentMethodLabel(payment.method)}
                    </strong>
                  </div>
                  <div>
                    <span>{isEnglish ? 'Money source' : 'Origen del dinero'}</span>
                    <strong>
                      {payment.fundSource === 'RESERVE'
                        ? isEnglish
                          ? 'Business reserve'
                          : 'Reserva del negocio'
                        : isEnglish
                          ? 'Open register'
                          : 'Caja abierta'}
                    </strong>
                  </div>
                  <div>
                    <span>{isEnglish ? 'Reference' : 'Referencia'}</span>
                    <strong>
                      {payment.reference ||
                        (isEnglish ? 'No reference' : 'Sin referencia')}
                    </strong>
                  </div>
                </div>

                {payment.products.length > 0 ? (
                  <details className={styles.purchaseDisclosure}>
                    <summary>
                      <ShoppingBag aria-hidden="true" />
                      {isEnglish ? 'Purchase products' : 'Productos de la compra'}
                      <ChevronDown aria-hidden="true" />
                    </summary>
                    <div className={styles.purchaseItemsList}>
                      {payment.products.map((item) => (
                        <SupplierPurchaseProduct key={item.id} item={item} isEnglish={isEnglish} />
                      ))}
                    </div>
                  </details>
                ) : null}

                {payment.notes ? (
                  <p className={styles.paymentHistoryNotes}>{payment.notes}</p>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      ) : null}

      {!isLoading && historyView !== 'PAYMENTS' && visiblePurchases.length > 0 ? (
        <div className={styles.historyList}>
          {paymentError ? (
            <p className={styles.paymentError} role="alert">{paymentError}</p>
          ) : null}
          {visiblePurchases.map((purchase) => {
            const isPaymentOpen =
              paymentDraft?.purchaseId === purchase.purchaseId
            const draftedPaymentAmount = isPaymentOpen
              ? Number(paymentDraft?.amount ?? 0)
              : 0
            const draftedMethodBalance = isPaymentOpen
              ? paymentDraft?.fundSource === 'RESERVE'
                ? (reserveSummaryQuery.data?.balances?.find(
                    (balance) => balance.method === paymentDraft.method,
                  )?.amount ?? 0)
                : (currentCashRegisterQuery.data?.paymentMethods?.find(
                    (paymentMethod) =>
                      paymentMethod.method === paymentDraft?.method,
                  )?.expectedAmount ?? 0)
              : 0
            const draftedPaymentShortfall = Math.max(
              draftedPaymentAmount - draftedMethodBalance,
              0,
            )
            const isPartial =
              purchase.status === 'PENDING' && purchase.paidAmount > 0
            const returnAmount =
              returnDraft?.purchaseId === purchase.purchaseId
                ? purchase.items.reduce(
                    (total, item) =>
                      total +
                      Math.max(
                        0,
                        Number(returnDraft.quantities[item.id] ?? 0),
                      ) *
                        item.unitCost,
                    0,
                  )
                : 0
            const refundRequired = Math.max(0, returnAmount - purchase.balance)
            const isEditing = editDraft?.purchaseId === purchase.purchaseId
            const editedTotal = isEditing
              ? purchase.items.reduce((total, item) => {
                  const editedItem = editDraft.items[item.id]
                  return (
                    total +
                    Number(editedItem?.quantity ?? 0) *
                      Number(editedItem?.unitCost ?? 0)
                  )
                }, 0)
              : purchase.total
            const hasInvalidEditedItem = isEditing
              ? purchase.items.some((item) => {
                  const editedItem = editDraft.items[item.id]
                  const quantity = Number(editedItem?.quantity ?? 0)
                  const unitCost = Number(editedItem?.unitCost ?? -1)
                  return (
                    !Number.isInteger(quantity) ||
                    quantity < 1 ||
                    !Number.isFinite(unitCost) ||
                    unitCost < 0
                  )
                })
              : false

            const purchaseActions: RecordAction[] = []
            if (onDownloadReceipt) {
              purchaseActions.push({
                label: isEnglish ? 'Download receipt' : 'Descargar comprobante',
                icon: Download,
                run: () => onDownloadReceipt(purchase.purchaseId),
              })
            }
            if (purchase.status !== 'CANCELLED' && purchase.returns.length === 0 && purchase.inventoryReturnTotal === 0 && onUpdatePurchase) {
              purchaseActions.push({
                label: isEnglish ? 'Edit purchase' : 'Editar compra',
                icon: Pencil,
                disabled: actionsBusy,
                run: () => startEditing(purchase),
              })
            }
            if (purchase.status !== 'CANCELLED' && purchase.items.some((item) => item.availableToReturn > 0) && onCreateReturn) {
              purchaseActions.push({
                label: isEnglish ? 'Return products' : 'Devolver productos',
                icon: RotateCcw,
                tone: 'amber',
                disabled: actionsBusy,
                run: () => {
                  setPaymentDraft(null)
                  setCancellationDraft(null)
                  setEditDraft(null)
                  setReturnDraft({
                    purchaseId: purchase.purchaseId,
                    quantities: {},
                    reason: '',
                    refundMethod: purchase.paymentMethod === 'CREDIT' ? 'OTHER' : purchase.paymentMethod,
                    returnDate: toExpenseDateInputValue(new Date()),
                  })
                  focusPurchaseForm(`supplier-return-${purchase.purchaseId}`)
                },
              })
            }
            if (purchase.status !== 'CANCELLED' && onCancelPurchase) {
              purchaseActions.push({
                label: isEnglish ? 'Cancel purchase' : 'Anular compra',
                icon: Ban,
                tone: 'danger',
                disabled: actionsBusy,
                run: () => {
                  setPaymentDraft(null)
                  setReturnDraft(null)
                  setEditDraft(null)
                  setCancellationDraft({ purchaseId: purchase.purchaseId, reason: '' })
                  focusPurchaseForm(`supplier-cancel-${purchase.purchaseId}`)
                },
              })
            }

            return (
              <article key={purchase.purchaseId} className={styles.historyItem}>
                <div className={styles.historyTopRow}>
                  <div>
                    <p className={styles.purchaseId}>
                      {purchase.reference ||
                        `${isEnglish ? 'Purchase' : 'Compra'} ${purchase.purchaseId}`}
                    </p>
                    <p className={styles.purchaseDate}>
                      {formatLocalizedDateTime(purchase.purchaseDate)}
                      {purchase.dueDate
                        ? ` · ${isEnglish ? 'Due' : 'Vence'} ${formatLocalizedDateTime(purchase.dueDate)}`
                        : ''}
                    </p>
                  </div>

                  <strong className={styles.purchaseTotal}>
                    {formatCurrency(purchase.netTotal)}
                    {purchase.returnedAmount > 0 || purchase.inventoryReturnTotal > 0 ? (
                      <small>
                        {isEnglish ? 'Original' : 'Original'}:{' '}
                        {formatCurrency(purchase.total + purchase.inventoryReturnTotal)}
                      </small>
                    ) : null}
                  </strong>
                </div>
                {purchase.inventoryReturnTotal > 0 ? (
                  <p className={styles.purchaseDate}>
                    {isEnglish ? 'Inventory return applied' : 'Devolución de inventario aplicada'}
                    {' · −'}{formatCurrency(purchase.inventoryReturnTotal)}
                  </p>
                ) : null}

                <div className={styles.balanceGrid}>
                  <div>
                    <span>{isEnglish ? 'Paid' : 'Pagado'}</span>
                    <strong>{formatCurrency(purchase.paidAmount)}</strong>
                  </div>
                  <div>
                    <span>{isEnglish ? 'Outstanding' : 'Pendiente'}</span>
                    <strong>{formatCurrency(purchase.balance)}</strong>
                  </div>
                  <span
                    className={`${styles.statusPill} ${
                      purchase.status === 'PAID'
                        ? styles.statusPaid
                        : purchase.status === 'PENDING'
                          ? styles.statusPending
                          : styles.statusCancelled
                    }`}
                  >
                    {isPartial
                      ? isEnglish
                        ? 'Partial'
                        : 'Parcial'
                      : isEnglish
                        ? englishStatusLabels[purchase.status]
                        : getExpenseStatusLabel(purchase.status)}
                  </span>
                </div>

                {purchase.items.length > 0 ? (
                  <details className={styles.purchaseDisclosure}>
                    <summary>
                      <ShoppingBag aria-hidden="true" />
                      {isEnglish ? 'Products and costs' : 'Productos y costos'}
                      <small>{purchase.items.length}</small>
                      <ChevronDown aria-hidden="true" />
                    </summary>
                    <div className={styles.purchaseItemsList}>
                      {purchase.items.map((item) => (
                        <SupplierPurchaseProduct key={item.id} item={item} isEnglish={isEnglish} />
                      ))}
                    </div>
                  </details>
                ) : null}

                {purchase.payments.length > 0 ? (
                  <details className={styles.purchaseDisclosure}>
                    <summary>
                      <WalletCards aria-hidden="true" />
                      {isEnglish ? 'Recorded payments' : 'Pagos registrados'}
                      <small>{purchase.payments.length}</small>
                      <ChevronDown aria-hidden="true" />
                    </summary>
                    <div className={styles.paymentsList}>
                      {purchase.payments.map((payment) => (
                        <div key={payment.id}>
                          <span className={styles.paymentMethod}>
                            <SalesPaymentIcon method={payment.method} />
                            {getPaymentMethodLabel(payment.method)} · {formatLocalizedDateTime(payment.paymentDate)}
                            {' · '}{payment.fundSource === 'RESERVE'
                              ? isEnglish ? 'Reserve' : 'Reserva'
                              : isEnglish ? 'Open register' : 'Caja abierta'}
                          </span>
                          <strong>{formatCurrency(payment.amount)}</strong>
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}

                {purchase.returns.length > 0 ? (
                  <div className={styles.creditNotesList}>
                    <strong>
                      {isEnglish ? 'Credit notes' : 'Notas crédito'}
                    </strong>
                    {purchase.returns.map((purchaseReturn) => (
                      <div key={purchaseReturn.id}>
                        <span>
                          {purchaseReturn.creditNumber} ·{' '}
                          {formatLocalizedDateTime(purchaseReturn.returnDate)}
                        </span>
                        <strong>
                          -{formatCurrency(purchaseReturn.amount)}
                        </strong>
                        {onDownloadCreditNote ? (
                          <AppButton
                            size="sm"
                            startIcon={<Download aria-hidden="true" size={15} />}
                            type="button"
                            variant="link"
                            onClick={() =>
                              onDownloadCreditNote(
                                purchase.purchaseId,
                                purchaseReturn.id,
                              )
                            }
                          >
                            {isEnglish ? 'Download' : 'Descargar'}
                          </AppButton>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}

                {purchase.notes ? (
                  <p className={styles.purchaseNotes}>{purchase.notes}</p>
                ) : null}

                {purchase.invoiceImageUrl ? (
                  <PrivateMediaLink
                    className={styles.invoiceAttachment}
                    path={purchase.invoiceImageUrl}
                    language={isEnglish ? 'en' : 'es'}
                    previewAlt={
                      isEnglish
                        ? `Invoice for purchase ${purchase.purchaseId}`
                        : `Factura de la compra ${purchase.purchaseId}`
                    }
                  >
                    <span>
                      <strong>
                        {isEnglish ? 'Invoice attached' : 'Factura adjunta'}
                      </strong>
                      <small>
                        {isEnglish
                          ? 'Open the original photo'
                          : 'Abrir la foto original'}
                      </small>
                    </span>
                  </PrivateMediaLink>
                ) : null}

                {purchase.status === 'CANCELLED' ? (
                  <div className={styles.cancellationNotice}>
                    <strong>
                      {isEnglish ? 'Cancelled purchase' : 'Compra anulada'}
                    </strong>
                    <span>
                      {purchase.cancellationReason ??
                        (isEnglish
                          ? 'No reason recorded.'
                          : 'Sin motivo registrado.')}
                    </span>
                    {purchase.cancelledAt ? (
                      <small>{formatLocalizedDateTime(purchase.cancelledAt)}</small>
                    ) : null}
                  </div>
                ) : null}

                <div className={styles.purchaseActions}>
                  {purchase.status === 'PENDING' && purchase.balance > 0 && onRegisterPayment ? (
                    <AppButton
                      disabled={actionsBusy}
                      size="sm"
                      startIcon={<WalletCards aria-hidden="true" size={16} />}
                      type="button"
                      variant="success"
                      onClick={() => startPayment(purchase)}
                    >
                      {isEnglish ? 'Register payment' : 'Registrar abono'}
                    </AppButton>
                  ) : null}
                  {purchaseActions.length > 0 ? (
                    <RecordActions
                      label={isEnglish ? 'Purchase' : 'Compra'}
                      context={purchase.reference || String(purchase.purchaseId)}
                      actions={purchaseActions}
                    />
                  ) : null}
                </div>

                {isEditing && editDraft ? (
                  <div className={styles.editPurchaseForm} id={`supplier-edit-${purchase.purchaseId}`} tabIndex={-1}>
                    <div className={styles.editPurchaseHeader}>
                      <div>
                        <strong>
                          {isEnglish ? 'Correct purchase' : 'Corregir compra'}
                        </strong>
                        <p>
                          {isEnglish
                            ? 'Changes update inventory, product costs and the original payment.'
                            : 'Los cambios actualizarán inventario, costos y el pago original.'}
                        </p>
                      </div>
                      <strong>{formatCurrency(editedTotal)}</strong>
                    </div>

                    <div className={styles.editPurchaseItems}>
                      {purchase.items.map((item) => (
                        <div key={item.id}>
                          <span>
                            <strong>{item.productName}</strong>
                            <small>{item.sku ?? 'Sin SKU'}</small>
                          </span>
                          <label>
                            <span>{isEnglish ? 'Quantity' : 'Cantidad'}</span>
                            <input
                              min="1"
                              step="1"
                              type="number"
                              value={editDraft.items[item.id]?.quantity ?? ''}
                              onChange={(event) =>
                                setEditDraft({
                                  ...editDraft,
                                  items: {
                                    ...editDraft.items,
                                    [item.id]: {
                                      ...editDraft.items[item.id],
                                      quantity: event.target.value,
                                    },
                                  },
                                })
                              }
                            />
                          </label>
                          <label>
                            <span>{isEnglish ? 'Unit cost' : 'Costo unitario'}</span>
                            <input
                              min="0"
                              step="0.01"
                              type="number"
                              value={editDraft.items[item.id]?.unitCost ?? ''}
                              onChange={(event) =>
                                setEditDraft({
                                  ...editDraft,
                                  items: {
                                    ...editDraft.items,
                                    [item.id]: {
                                      ...editDraft.items[item.id],
                                      unitCost: event.target.value,
                                    },
                                  },
                                })
                              }
                            />
                          </label>
                        </div>
                      ))}
                    </div>

                    <label>
                      <span>{isEnglish ? 'Reference' : 'Referencia'}</span>
                      <input
                        maxLength={120}
                        value={editDraft.reference}
                        onChange={(event) =>
                          setEditDraft({
                            ...editDraft,
                            reference: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>
                        {isEnglish ? 'Payment method' : 'Método de pago'}
                      </span>
                      <SearchableSelect
                        value={editDraft.paymentMethod}
                        onChange={(event) =>
                          setEditDraft({
                            ...editDraft,
                            paymentMethod: event.target
                              .value as ExpensePaymentMethod,
                            fundSource:
                              event.target.value === 'CREDIT'
                                ? 'REGISTER'
                                : editDraft.fundSource,
                          })
                        }
                      >
                        {paymentMethods.map((method) => (
                          <option key={method} value={method}>
                            {getPaymentMethodLabel(method)}
                          </option>
                        ))}
                      </SearchableSelect>
                    </label>
                    <label>
                      <span>
                        {isEnglish
                          ? 'Money source'
                          : '¿De dónde salió el dinero?'}
                      </span>
                      <SearchableSelect
                        disabled={
                          purchase.payments.length !== 1 ||
                          editDraft.paymentMethod === 'CREDIT'
                        }
                        value={editDraft.fundSource}
                        onChange={(event) =>
                          setEditDraft({
                            ...editDraft,
                            fundSource: event.target.value as PaymentFundSource,
                          })
                        }
                      >
                        <option value="REGISTER">
                          {isEnglish
                            ? 'Open register'
                            : 'Caja abierta del turno'}
                        </option>
                        <option value="RESERVE">
                          {isEnglish
                            ? 'Business reserve'
                            : 'Reserva del negocio'}
                        </option>
                      </SearchableSelect>
                      {purchase.payments.length === 0 ? (
                        <small className={styles.editPurchaseFieldHint}>
                          {isEnglish
                            ? 'This credit purchase does not have a payment to reassign yet.'
                            : 'Esta compra a crédito todavía no tiene un pago para reasignar.'}
                        </small>
                      ) : purchase.payments.length > 1 ? (
                        <small className={styles.editPurchaseFieldHint}>
                          {isEnglish
                            ? 'The source cannot be changed here because this purchase has multiple payments.'
                            : 'No se puede cambiar aquí porque la compra tiene varios abonos.'}
                        </small>
                      ) : null}
                    </label>
                    <label>
                      <span>{isEnglish ? 'Purchase date' : 'Fecha de compra'}</span>
                      <input
                        type="date"
                        value={editDraft.purchaseDate}
                        onChange={(event) =>
                          setEditDraft({
                            ...editDraft,
                            purchaseDate: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>{isEnglish ? 'Due date' : 'Fecha de vencimiento'}</span>
                      <input
                        min={editDraft.purchaseDate}
                        type="date"
                        value={editDraft.dueDate}
                        onChange={(event) =>
                          setEditDraft({
                            ...editDraft,
                            dueDate: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label className={styles.editPurchaseNotes}>
                      <span>{isEnglish ? 'Notes' : 'Notas'}</span>
                      <textarea
                        maxLength={500}
                        rows={3}
                        value={editDraft.notes}
                        onChange={(event) =>
                          setEditDraft({
                            ...editDraft,
                            notes: event.target.value,
                          })
                        }
                      />
                    </label>

                    <div className={styles.editPurchaseNotice}>
                      {isEnglish
                        ? 'For safety, products cannot be added or removed here. You can correct the quantity and cost of every original line.'
                        : 'Por seguridad no se agregan ni eliminan productos aquí. Puedes corregir la cantidad y el costo de cada producto original.'}
                    </div>
                    <div className={styles.paymentFormActions}>
                      <AppButton
                        size="sm"
                        startIcon={<X aria-hidden="true" size={16} />}
                        type="button"
                        variant="secondary"
                        onClick={() => setEditDraft(null)}
                      >
                        {isEnglish ? 'Cancel' : 'Cancelar'}
                      </AppButton>
                      <AppButton
                        disabled={
                          editingPurchaseId !== null ||
                          hasInvalidEditedItem ||
                          editedTotal < 0 ||
                          !editDraft.purchaseDate ||
                          Boolean(
                            editDraft.dueDate &&
                              editDraft.dueDate < editDraft.purchaseDate,
                          )
                        }
                        isLoading={editingPurchaseId === purchase.purchaseId}
                        loadingLabel={isEnglish ? 'Saving...' : 'Guardando...'}
                        size="sm"
                        startIcon={<Save aria-hidden="true" size={16} />}
                        type="button"
                        variant="primary"
                        onClick={async () => {
                          try {
                            await onUpdatePurchase?.(purchase.purchaseId, {
                              items: purchase.items.map((item) => ({
                                purchaseItemId: Number(item.id),
                                quantity: Number(
                                  editDraft.items[item.id]?.quantity,
                                ),
                                unitCost: Number(
                                  editDraft.items[item.id]?.unitCost,
                                ),
                              })),
                              paymentMethod: editDraft.paymentMethod,
                              fundSource: editDraft.fundSource,
                              reference: editDraft.reference.trim() || null,
                              purchaseDate: toExpenseRequestDate(
                                editDraft.purchaseDate,
                              ),
                              dueDate: editDraft.dueDate
                                ? toExpenseRequestDate(editDraft.dueDate)
                                : null,
                              notes: editDraft.notes.trim() || null,
                            })
                            setEditDraft(null)
                          } catch {
                            // The page exposes the API error above the purchase list.
                          }
                        }}
                      >
                        {isEnglish ? 'Save correction' : 'Guardar corrección'}
                      </AppButton>
                    </div>
                  </div>
                ) : null}

                {returnDraft?.purchaseId === purchase.purchaseId ? (
                  <div className={styles.returnForm} id={`supplier-return-${purchase.purchaseId}`} tabIndex={-1}>
                    <div className={styles.returnFormHeader}>
                      <div>
                        <strong>
                          {isEnglish
                            ? 'Create credit note'
                            : 'Crear nota crédito'}
                        </strong>
                        <p>
                          {isEnglish
                            ? 'Choose the products and quantities returned to the supplier.'
                            : 'Selecciona los productos y las cantidades que regresan al proveedor.'}
                        </p>
                      </div>
                      <strong>{formatCurrency(returnAmount)}</strong>
                    </div>
                    <div className={styles.returnItems}>
                      {purchase.items.map((item) => (
                        <label key={item.id}>
                          <span>
                            <strong>{item.productName}</strong>
                            <small>
                              {isEnglish ? 'Available' : 'Disponible'}:{' '}
                              {item.availableToReturn}
                            </small>
                          </span>
                          <input
                            max={item.availableToReturn}
                            min="0"
                            step="1"
                            type="number"
                            value={returnDraft.quantities[item.id] ?? ''}
                            onChange={(event) =>
                              setReturnDraft({
                                ...returnDraft,
                                quantities: {
                                  ...returnDraft.quantities,
                                  [item.id]: event.target.value,
                                },
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <label>
                      <span>
                        {isEnglish ? 'Return date' : 'Fecha de devolución'}
                      </span>
                      <input
                        type="date"
                        value={returnDraft.returnDate}
                        onChange={(event) =>
                          setReturnDraft({
                            ...returnDraft,
                            returnDate: event.target.value,
                          })
                        }
                      />
                    </label>
                    {refundRequired > 0 ? (
                      <label>
                        <span>
                          {isEnglish ? 'Refund method' : 'Método de reembolso'}{' '}
                          · {formatCurrency(refundRequired)}
                        </span>
                        <SearchableSelect
                          value={returnDraft.refundMethod}
                          onChange={(event) =>
                            setReturnDraft({
                              ...returnDraft,
                              refundMethod: event.target
                                .value as ExpensePaymentMethod,
                            })
                          }
                        >
                          {paymentMethods
                            .filter((method) => method !== 'CREDIT')
                            .map((method) => (
                              <option key={method} value={method}>
                                {getPaymentMethodLabel(method)}
                              </option>
                            ))}
                        </SearchableSelect>
                      </label>
                    ) : (
                      <p className={styles.balanceApplicationNotice}>
                        {isEnglish
                          ? 'The credit note will reduce the outstanding balance.'
                          : 'La nota crédito reducirá primero el saldo pendiente.'}
                      </p>
                    )}
                    <label className={styles.returnReason}>
                      <span>
                        {isEnglish ? 'Reason' : 'Motivo de la devolución'}
                      </span>
                      <textarea
                        maxLength={255}
                        rows={3}
                        value={returnDraft.reason}
                        onChange={(event) =>
                          setReturnDraft({
                            ...returnDraft,
                            reason: event.target.value,
                          })
                        }
                      />
                    </label>
                    <div className={styles.paymentFormActions}>
                      <AppButton
                        size="sm"
                        startIcon={<X aria-hidden="true" size={16} />}
                        type="button"
                        variant="secondary"
                        onClick={() => setReturnDraft(null)}
                      >
                        {isEnglish ? 'Go back' : 'Volver'}
                      </AppButton>
                      <AppButton
                        disabled={
                          returningPurchaseId !== null ||
                          returnAmount <= 0 ||
                          !returnDraft.returnDate ||
                          returnDraft.reason.trim().length < 3 ||
                          purchase.items.some((item) => {
                            const quantity = Number(
                              returnDraft.quantities[item.id] ?? 0,
                            )
                            return (
                              !Number.isInteger(quantity) ||
                              quantity < 0 ||
                              quantity > item.availableToReturn
                            )
                          })
                        }
                        isLoading={returningPurchaseId === purchase.purchaseId}
                        loadingLabel={isEnglish ? 'Saving...' : 'Guardando...'}
                        size="sm"
                        startIcon={<FileCheck2 aria-hidden="true" size={16} />}
                        type="button"
                        variant="warning"
                        onClick={async () => {
                          try {
                            await onCreateReturn?.(purchase.purchaseId, {
                              items: purchase.items
                                .map((item) => ({
                                  purchaseItemId: Number(item.id),
                                  quantity: Number(
                                    returnDraft.quantities[item.id] ?? 0,
                                  ),
                                }))
                                .filter((item) => item.quantity > 0),
                              reason: returnDraft.reason.trim(),
                              refundMethod:
                                refundRequired > 0
                                  ? returnDraft.refundMethod
                                  : undefined,
                              returnDate: toExpenseRequestDate(
                                returnDraft.returnDate,
                              ),
                            })
                            setReturnDraft(null)
                          } catch {
                            // The purchase alert shows the API error and the draft stays open.
                          }
                        }}
                      >
                        {isEnglish ? 'Create credit note' : 'Crear nota crédito'}
                      </AppButton>
                    </div>
                  </div>
                ) : null}

                {cancellationDraft?.purchaseId === purchase.purchaseId ? (
                  <div className={styles.cancellationForm} id={`supplier-cancel-${purchase.purchaseId}`} tabIndex={-1}>
                    <div>
                      <strong>
                        {isEnglish
                          ? 'Confirm purchase cancellation'
                          : 'Confirma la anulación de la compra'}
                      </strong>
                      <p>
                        {isEnglish
                          ? 'Inventory will be removed and cash payments will be reversed. This action cannot be undone.'
                          : 'Se retirará el inventario y se reversarán los pagos en efectivo. Esta acción no se puede deshacer.'}
                      </p>
                    </div>
                    <label>
                      <span>
                        {isEnglish ? 'Reason' : 'Motivo de la anulación'}
                      </span>
                      <textarea
                        maxLength={255}
                        rows={3}
                        value={cancellationDraft.reason}
                        onChange={(event) =>
                          setCancellationDraft({
                            ...cancellationDraft,
                            reason: event.target.value,
                          })
                        }
                      />
                    </label>
                    <div className={styles.paymentFormActions}>
                      <AppButton
                        size="sm"
                        startIcon={<X aria-hidden="true" size={16} />}
                        type="button"
                        variant="secondary"
                        onClick={() => setCancellationDraft(null)}
                      >
                        {isEnglish ? 'Go back' : 'Volver'}
                      </AppButton>
                      <AppButton
                        disabled={
                          cancellingPurchaseId !== null ||
                          cancellationDraft.reason.trim().length < 3
                        }
                        isLoading={cancellingPurchaseId === purchase.purchaseId}
                        loadingLabel={isEnglish ? 'Cancelling...' : 'Anulando...'}
                        size="sm"
                        startIcon={<Ban aria-hidden="true" size={16} />}
                        type="button"
                        variant="danger"
                        onClick={async () => {
                          try {
                            await onCancelPurchase?.(
                              purchase.purchaseId,
                              cancellationDraft.reason.trim(),
                            )
                            setCancellationDraft(null)
                          } catch {
                            // The purchase alert shows the API error and the draft stays open.
                          }
                        }}
                      >
                        {isEnglish ? 'Confirm cancellation' : 'Confirmar anulación'}
                      </AppButton>
                    </div>
                  </div>
                ) : null}

                {isPaymentOpen && paymentDraft ? (
                  <div className={styles.paymentForm} id={`supplier-payment-${purchase.purchaseId}`} tabIndex={-1}>
                    <label>
                      <span>{isEnglish ? 'Amount' : 'Valor del abono'}</span>
                      <input
                        max={purchase.balance}
                        min="0.01"
                        step="0.01"
                        type="number"
                        value={paymentDraft.amount}
                        onChange={(event) =>
                          setPaymentDraft({
                            ...paymentDraft,
                            amount: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>
                        {isEnglish
                          ? 'Money source'
                          : '¿De dónde sale el dinero?'}
                      </span>
                      <SearchableSelect
                        value={paymentDraft.fundSource}
                        onChange={(event) =>
                          setPaymentDraft({
                            ...paymentDraft,
                            fundSource: event.target.value as PaymentFundSource,
                          })
                        }
                      >
                        <option value="REGISTER">
                          {isEnglish
                            ? 'Open register'
                            : 'Caja abierta del turno'}
                        </option>
                        <option value="RESERVE">
                          {isEnglish
                            ? 'Business reserve'
                            : 'Reserva del negocio'}
                        </option>
                      </SearchableSelect>
                    </label>
                    <label>
                      <span>
                        {isEnglish ? 'Payment method' : 'Método de pago'}
                      </span>
                      <SearchableSelect
                        value={paymentDraft.method}
                        onChange={(event) =>
                          setPaymentDraft({
                            ...paymentDraft,
                            method: event.target.value as ExpensePaymentMethod,
                          })
                        }
                      >
                        {paymentMethods.map((method) => (
                          <option key={method} value={method}>
                            {getPaymentMethodLabel(method)}
                          </option>
                        ))}
                      </SearchableSelect>
                    </label>
                    <label>
                      <span>
                        {isEnglish ? 'Payment date' : 'Fecha del pago'}
                      </span>
                      <input
                        type="date"
                        value={paymentDraft.paymentDate}
                        onChange={(event) =>
                          setPaymentDraft({
                            ...paymentDraft,
                            paymentDate: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>{isEnglish ? 'Reference' : 'Referencia'}</span>
                      <input
                        maxLength={120}
                        value={paymentDraft.reference}
                        onChange={(event) =>
                          setPaymentDraft({
                            ...paymentDraft,
                            reference: event.target.value,
                          })
                        }
                      />
                    </label>
                    {paymentDraft.method !== 'CREDIT' &&
                    draftedPaymentShortfall >= 0.01 ? (
                      <div
                        className={styles.paymentBalanceWarning}
                        role="alert"
                      >
                        <strong>
                          {isEnglish
                            ? 'Insufficient balance in this payment method'
                            : 'Saldo insuficiente en este medio de pago'}
                        </strong>
                        <span>
                          {paymentDraft.fundSource === 'RESERVE'
                            ? isEnglish
                              ? 'Reserve available'
                              : 'Reserva disponible'
                            : isEnglish
                              ? 'Register available'
                              : 'Caja disponible'}
                          : {formatCurrency(draftedMethodBalance)} ·{' '}
                          {isEnglish ? 'It would remain at' : 'Quedaría en'}{' '}
                          {formatCurrency(-draftedPaymentShortfall)}.
                        </span>
                      </div>
                    ) : null}
                    <div className={styles.paymentFormActions}>
                      <AppButton
                        size="sm"
                        startIcon={<X aria-hidden="true" size={16} />}
                        type="button"
                        variant="secondary"
                        onClick={() => setPaymentDraft(null)}
                      >
                        {isEnglish ? 'Cancel' : 'Cancelar'}
                      </AppButton>
                      <AppButton
                        disabled={
                          payingPurchaseId !== null ||
                          Number(paymentDraft.amount) <= 0 ||
                          Number(paymentDraft.amount) > purchase.balance
                        }
                        isLoading={payingPurchaseId === purchase.purchaseId}
                        loadingLabel={isEnglish ? 'Saving...' : 'Guardando...'}
                        size="sm"
                        startIcon={<WalletCards aria-hidden="true" size={16} />}
                        type="button"
                        variant="success"
                        onClick={async () => {
                          try {
                            await onRegisterPayment?.(purchase.purchaseId, {
                              amount: Number(paymentDraft.amount),
                              method: paymentDraft.method,
                              fundSource: paymentDraft.fundSource,
                              reference:
                                paymentDraft.reference.trim() || undefined,
                              paymentDate: toExpenseRequestDate(
                                paymentDraft.paymentDate,
                              ),
                            })
                            setPaymentDraft(null)
                          } catch {
                            // The purchase alert shows the API error and the draft stays open.
                          }
                        }}
                      >
                        {isEnglish ? 'Save payment' : 'Guardar abono'}
                      </AppButton>
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      ) : null}
      </div>
    </SurfaceCard>
  )
}

function SupplierPurchaseProduct({
  item,
  isEnglish,
}: {
  item: SupplierSupplyHistoryItem['items'][number]
  isEnglish: boolean
}) {
  return (
    <div className={styles.purchaseProduct}>
      <SalesProductPhoto compact src={resolveApiAssetUrl(item.imageUrl)} />
      <div className={styles.purchaseProductCopy}>
        <strong>{item.productName}</strong>
        <small>
          {item.quantity} × {formatCurrency(item.unitCost)}
          {item.sku ? ` · SKU ${item.sku}` : ''}
        </small>
        {item.unitCost === 0 ? (
          <span className={styles.giftItemBadge}>{isEnglish ? 'Gift' : 'Obsequio'}</span>
        ) : null}
      </div>
      <strong className={styles.purchaseProductTotal}>{formatCurrency(item.subtotal)}</strong>
    </div>
  )
}
