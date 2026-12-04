import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  CalendarClock,
  Calculator,
  Download,
  MessageCircle,
  PackageOpen,
  Pencil,
  Printer,
  ReceiptText,
  Undo2,
  WalletCards,
  XCircle,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusinessRole } from '@/modules/auth/utils/get-active-business'
import { AlanubeSandboxCreditNotes } from '@/modules/billing/components/AlanubeSandboxCreditNotes'
import { useCurrentCashRegisterQuery } from '@/modules/cash-register/hooks/use-cash-register-query'
import {
  createCustomerCollectionActivity,
  registerCustomerPayment,
  updateCustomerPaymentMethod,
} from '@/modules/customers/services/customers-api'
import type { CustomerPaymentMethod } from '@/modules/customers/types/customer'
import { useSaleDetailQuery } from '@/modules/sales/hooks/use-sales-history-query'
import { getSaleFiscalAdjustment } from '@/modules/sales/utils/get-sale-fiscal-adjustment'
import {
  convertSaleToCredit,
  downloadSaleReceipt,
  updateSalePaymentMethod,
} from '@/modules/sales/services/sales-api'
import { routePaths } from '@/routes/route-paths'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { AppButton } from '@/shared/components/ui/AppButton'
import { useAppTranslation } from '@/shared/i18n/use-app-translation'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import {
  COLLECTED_PAYMENT_METHOD_OPTIONS,
  getSharedPaymentMethodLabel,
} from '@/shared/payments/payment-methods'
import { formatCurrency } from '@/shared/utils/format-currency'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { isCashSessionRequiredError } from '@/modules/cash-register/utils/is-cash-session-required-error'
import { normalizeWhatsAppPhone } from '@/shared/utils/normalize-whatsapp-phone'
import {
  downloadPdfBlob,
  openWhatsApp,
  printPdfBlob,
  sharePdfFile,
} from '@/shared/utils/pdf-document-actions'
import styles from './SaleDetailDrawer.module.css'
import { SalesHistoryDrawer } from './SalesHistoryDrawer'

type SaleDetailDrawerProps = {
  saleId: string | null
  onClose: () => void
  onCashSessionRequired?: () => void
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

export function SaleDetailDrawer({
  saleId,
  onClose,
  onCashSessionRequired,
}: SaleDetailDrawerProps) {
  const queryClient = useQueryClient()
  const { languageCode } = useAppTranslation()
  const businessName = useAuthSessionStore(
    (state) => state.user?.businessName ?? 'CashGo',
  )
  const userRole = useAuthSessionStore((state) => getActiveBusinessRole(state.user))
  const businessId = useAuthSessionStore((state) => state.user?.businessId)
  const cashRegisterQuery = useCurrentCashRegisterQuery()
  const saleQuery = useSaleDetailQuery(saleId)
  const sale = saleQuery.data ?? null
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isPaymentOpen, setPaymentOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<CustomerPaymentMethod>('CASH')
  const [reference, setReference] = useState('')
  const [activeAction, setActiveAction] = useState<string | null>(null)
  const [correctionPaymentKey, setCorrectionPaymentKey] = useState<string | null>(null)
  const [correctionMethod, setCorrectionMethod] = useState<CustomerPaymentMethod>('CASH')
  const [correctionReason, setCorrectionReason] = useState('')
  const [saleEditorMode, setSaleEditorMode] = useState<'edit' | 'return' | 'returnRemaining' | 'cancel' | null>(null)
  const [fiscalAction, setFiscalAction] = useState<'RETURN' | 'CANCELLATION' | 'REMAINDER' | null>(null)
  const [isCreditCorrectionOpen, setCreditCorrectionOpen] = useState(false)
  const [creditCorrectionReason, setCreditCorrectionReason] = useState('')
  const [creditDueDate, setCreditDueDate] = useState('')
  const payments = useMemo(
    () => [
      ...(sale?.payments ?? []).map((payment) => ({
        ...payment,
        source: 'SALE' as const,
      })),
      ...(sale?.accountReceivable?.payments ?? []).map((payment) => ({
        ...payment,
        source: 'RECEIVABLE' as const,
      })),
    ],
    [sale],
  )
  const canCorrectPayments =
    userRole !== null &&
    ['OWNER', 'ADMIN', 'MANAGER', 'CASHIER', 'ACCOUNTANT'].includes(userRole)
  const canManageSale =
    userRole !== null && ['OWNER', 'ADMIN', 'MANAGER'].includes(userRole)
  const isCancelled = sale?.status === 'CANCELLED'
  const returnedTotal = sale?.returns.reduce((sum, item) => sum + item.amount, 0) ?? 0
  const netTotal = isCancelled ? 0 : Math.max(0, (sale?.total ?? 0) - returnedTotal)
  const balance = isCancelled ? 0 : (sale?.accountReceivable?.balance ?? 0)
  const collected = Math.max(0, netTotal - balance)
  const sandboxStatus = sale?.alanubeSandboxInvoice?.status
  const fiscalAdjustment = getSaleFiscalAdjustment(sale)
  const requiresSandbox = fiscalAdjustment === 'SANDBOX'
  const canStartSandbox = sandboxStatus === 'ACCEPTED' || sandboxStatus === 'ACCEPTED_WITH_OBSERVATIONS'
  const canAdjust = Boolean(sale && canManageSale && !isCancelled &&
    fiscalAdjustment !== 'ELECTRONIC' && (!requiresSandbox || (canStartSandbox && businessId)))
  const hasReturnableItems = sale?.items.some((item) => item.quantity > item.returnedQuantity)
  const hasReturns = returnedTotal > 0
  const adjustmentLabel = isCancelled ? 'Anulada' : hasReturns
    ? netTotal <= 0 ? 'Devuelta' : 'Devolución parcial'
    : null
  const canEditSale = Boolean(
    sale &&
      canManageSale &&
      sale.status !== 'CANCELLED' &&
      sale.accountReceivable &&
      sale.accountReceivable.balance > 0 &&
      sale.returns.length === 0 &&
      !fiscalAdjustment &&
      !sale.invoice,
  )
  const canConvertToCredit = Boolean(
    sale &&
      canManageSale &&
      sale.status === 'COMPLETED' &&
      sale.customer &&
      sale.payments.length > 0 &&
      !sale.accountReceivable &&
      sale.returns.length === 0 &&
      !requiresSandbox &&
      !sale.invoice,
  )

  useEffect(() => {
    setSaleEditorMode(null)
    setFiscalAction(null)
    setCreditCorrectionOpen(false)
  }, [saleId])

  const paymentMutation = useMutation({
    mutationFn: async () => {
      if (!sale?.accountReceivable) {
        throw new Error('La venta no tiene una cuenta por cobrar activa.')
      }
      const parsedAmount = Number(amount)
      if (
        !Number.isFinite(parsedAmount) ||
        parsedAmount <= 0 ||
        parsedAmount > balance
      ) {
        throw new Error('Ingresa un abono válido que no supere el saldo pendiente.')
      }
      return registerCustomerPayment(sale.accountReceivable.id, {
        amount: parsedAmount,
        method,
        cashRegisterId: cashRegisterQuery.data?.id,
        reference: reference.trim() || undefined,
      })
    },
    onSuccess: async () => {
      setFeedback('El abono se registró correctamente.')
      setPaymentOpen(false)
      setAmount('')
      setReference('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['cash-register'] }),
      ])
    },
    onError: (error) => {
      if (isCashSessionRequiredError(error)) {
        setFeedback('Debes abrir caja para registrar el abono.')
        onCashSessionRequired?.()
        return
      }
      setFeedback(getErrorMessage(error, 'No pudimos registrar el abono.'))
    },
  })

  const paymentMethodMutation = useMutation({
    mutationFn: async (payment: (typeof payments)[number]) => {
      const input = {
        method: correctionMethod,
        reason: correctionReason.trim(),
      }

      if (payment.source === 'SALE') {
        return updateSalePaymentMethod(payment.id, input)
      }

      return updateCustomerPaymentMethod(payment.id, input)
    },
    onSuccess: async () => {
      setFeedback('El medio de pago se corrigió correctamente.')
      setCorrectionPaymentKey(null)
      setCorrectionReason('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['cash-register'] }),
      ])
    },
    onError: (error) => {
      setFeedback(getErrorMessage(error, 'No pudimos corregir el medio de pago.'))
    },
  })

  const creditCorrectionMutation = useMutation({
    mutationFn: async () => {
      if (!sale) throw new Error('La venta ya no está disponible.')
      if (creditCorrectionReason.trim().length < 3) {
        throw new Error('Escribe el motivo de la corrección.')
      }

      return convertSaleToCredit(sale.id, {
        dueDate: creditDueDate || null,
        reason: creditCorrectionReason.trim(),
      })
    },
    onSuccess: async () => {
      setFeedback('La venta quedó a crédito y el pago salió de la caja esperada.')
      setCreditCorrectionOpen(false)
      setCreditCorrectionReason('')
      setCreditDueDate('')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['customers'] }),
        queryClient.invalidateQueries({ queryKey: ['cash-register'] }),
      ])
    },
    onError: (error) => {
      if (isCashSessionRequiredError(error)) {
        setFeedback('La caja original debe continuar abierta para hacer esta corrección.')
        onCashSessionRequired?.()
        return
      }
      setFeedback(getErrorMessage(error, 'No pudimos convertir la venta a crédito.'))
    },
  })

  async function handleDocument(action: 'download' | 'print' | 'share') {
    if (!sale) return
    setActiveAction(action)
    setFeedback(null)
    try {
      const { blob, filename } = await downloadSaleReceipt(sale.id)
      const resolvedFilename = filename ?? `${sale.saleNumber}.pdf`
      if (action === 'download') {
        downloadPdfBlob(blob, resolvedFilename)
        setFeedback('El comprobante se descargó en PDF.')
      } else if (action === 'print') {
        printPdfBlob(blob)
        setFeedback('El comprobante está listo para imprimir.')
      } else {
        if (!sale.customer?.phone) {
          throw new Error('El cliente no tiene teléfono registrado.')
        }
        const phone = normalizeWhatsAppPhone(sale.customer.phone)
        if (!/^\d{10,15}$/.test(phone)) {
          throw new Error('El teléfono del cliente no tiene un formato válido.')
        }
        const message = `Hola ${sale.customer.name}, te compartimos el detalle de la venta ${sale.saleNumber} por ${formatCurrency(sale.total)}${balance > 0 ? `, con saldo pendiente de ${formatCurrency(balance)}` : ''}. Gracias, ${businessName}.`
        const result = await sharePdfFile({
          blob,
          filename: resolvedFilename,
          title: `Venta ${sale.saleNumber}`,
          text: message,
        })
        if (sale.accountReceivable) {
          await createCustomerCollectionActivity(sale.accountReceivable.id, {
            type: 'REMINDER',
            channel: 'WHATSAPP',
            notes: message,
          })
        }
        if (result === 'downloaded') {
          openWhatsApp(phone, message)
          setFeedback(
            'Descargamos el PDF y abrimos WhatsApp. Adjunta el archivo antes de enviar.',
          )
        } else {
          setFeedback(
            'El PDF y el mensaje están listos en el selector para compartir.',
          )
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setFeedback('Cancelaste la acción de compartir.')
      } else {
        setFeedback(getErrorMessage(error, 'No pudimos preparar el documento.'))
      }
    } finally {
      setActiveAction(null)
    }
  }

  function submitPayment(event: FormEvent) {
    event.preventDefault()
    setFeedback(null)
    paymentMutation.mutate()
  }

  function startPaymentMethodCorrection(payment: (typeof payments)[number]) {
    setCreditCorrectionOpen(false)
    setCorrectionPaymentKey(`${payment.source}:${payment.id}`)
    setCorrectionMethod(payment.method)
    setCorrectionReason('')
    setFeedback(null)
  }

  function submitCreditCorrection(event: FormEvent) {
    event.preventDefault()
    setFeedback(null)
    creditCorrectionMutation.mutate()
  }

  function submitPaymentMethodCorrection(
    event: FormEvent,
    payment: (typeof payments)[number],
  ) {
    event.preventDefault()
    setFeedback(null)

    if (correctionMethod === payment.method) {
      setFeedback('Selecciona un medio de pago diferente al actual.')
      return
    }
    if (correctionReason.trim().length < 3) {
      setFeedback('Escribe el motivo de la corrección.')
      return
    }

    paymentMethodMutation.mutate(payment)
  }

  return (
    <>
      <AppDrawer
      description="Productos, pagos y documentos asociados a la venta."
      isOpen={saleId !== null}
      size="xl"
      title={sale?.saleNumber ?? 'Detalle de venta'}
      titleAccessory={<span className={styles.drawerTitleIcon}><ReceiptText aria-hidden="true" /></span>}
      onClose={onClose}
    >
      {saleQuery.isLoading ? <p className={styles.state}>Cargando venta…</p> : null}
      {saleQuery.isError ? (
        <div className={styles.error} role="alert">
          <strong>No pudimos cargar la venta.</strong>
          <span>
            {getErrorMessage(
              saleQuery.error,
              'La venta no existe o ya no está disponible.',
            )}
          </span>
        </div>
      ) : null}
      {sale ? (
        <div className={styles.content}>
          <div className={styles.headingRow}>
            <div>
              <span className={styles.muted}>Fecha y hora</span>
              <strong>{formatDateTime(sale.saleDate)}</strong>
            </div>
            <span
              className={`${styles.status} ${
                adjustmentLabel ? styles.statusAdjusted : balance > 0 ? styles.statusPending : styles.statusPaid
              }`}
            >
              {adjustmentLabel ?? (balance > 0 ? (collected > 0 ? 'Pago parcial' : 'Pendiente') : 'Pagada')}
            </span>
          </div>

          <div className={styles.peopleGrid}>
            <section className={styles.personCard}>
              <div className={styles.avatar}>
                {initials(sale.customer?.name ?? 'VM')}
              </div>
              <div>
                <span className={styles.muted}>Cliente</span>
                <strong>{sale.customer?.name ?? 'Venta de mostrador'}</strong>
                {sale.customer?.phone ? <small>{sale.customer.phone}</small> : null}
                {sale.customer?.documentNumber ? (
                  <small>Documento: {sale.customer.documentNumber}</small>
                ) : null}
              </div>
            </section>
            <section className={styles.personCard}>
              <div className={styles.avatar}>
                {initials(sale.seller?.name ?? 'NA')}
              </div>
              <div>
                <span className={styles.muted}>Vendedor</span>
                <strong>{sale.seller?.name ?? 'Sin asignar'}</strong>
                {sale.seller?.role ? <small>{sale.seller.role}</small> : null}
              </div>
            </section>
          </div>

          <section className={styles.section}>
            <h3 className={styles.sectionTitle}><PackageOpen aria-hidden="true" /> Productos</h3>
            <div className={styles.tableScroller}>
              <table aria-label="Productos de la venta" className={styles.table} role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">Producto</th>
                    <th role="columnheader" scope="col">Cantidad</th>
                    <th role="columnheader" scope="col">Precio unitario</th>
                    <th role="columnheader" scope="col">Subtotal</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {sale.items.map((item) => (
                    <tr key={item.id} role="row">
                      <td data-label="Producto" role="cell">
                        <strong>{item.product.name}</strong>
                        {item.product.sku ? <small>SKU {item.product.sku}</small> : null}
                      </td>
                      <td data-label="Cantidad" role="cell">
                        {item.quantity}
                        {item.returnedQuantity > 0 && <small>{item.returnedQuantity} devuelta(s)</small>}
                      </td>
                      <td data-label="Precio unitario" role="cell">{formatCurrency(item.price)}</td>
                      <td data-label="Subtotal" role="cell">{formatCurrency(item.price * item.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className={styles.financialGrid}>
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}><WalletCards aria-hidden="true" /> Pagos</h3>
              {payments.length > 0 ? (
                payments.map((payment) => {
                  const paymentKey = `${payment.source}:${payment.id}`

                  return (
                  <div
                    className={styles.paymentItem}
                    key={paymentKey}
                  >
                    <div className={styles.paymentRow}>
                      <span>
                        {getSharedPaymentMethodLabel(payment.method)}
                        <small>{formatDateTime(payment.createdAt)}</small>
                      </span>
                      <div className={styles.paymentAmountActions}>
                        <strong>{formatCurrency(payment.amount)}</strong>
                        {canCorrectPayments && !isCancelled && !requiresSandbox ? (
                          <AppButton
                            className={styles.correctPaymentButton}
                            size="sm"
                            startIcon={<Pencil aria-hidden="true" />}
                            variant="ghost"
                            onClick={() => startPaymentMethodCorrection(payment)}
                          >
                            Corregir
                          </AppButton>
                        ) : null}
                      </div>
                    </div>
                    {correctionPaymentKey === paymentKey ? (
                      <form
                        className={styles.paymentCorrectionForm}
                        onSubmit={(event) => submitPaymentMethodCorrection(event, payment)}
                      >
                        <strong>Corregir medio de pago</strong>
                        <label>
                          <span>Medio correcto</span>
                          <SearchableSelect
                            disabled={paymentMethodMutation.isPending}
                            value={correctionMethod}
                            onChange={(event) =>
                              setCorrectionMethod(event.target.value as CustomerPaymentMethod)
                            }
                          >
                            {COLLECTED_PAYMENT_METHOD_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </SearchableSelect>
                        </label>
                        <label>
                          <span>Motivo de la corrección *</span>
                          <input
                            disabled={paymentMethodMutation.isPending}
                            maxLength={255}
                            placeholder="Ej. El cliente pagó por Nequi"
                            value={correctionReason}
                            onChange={(event) => setCorrectionReason(event.target.value)}
                          />
                        </label>
                        <small>
                          Solo se puede corregir mientras la caja de esta venta continúe abierta.
                        </small>
                        <div className={styles.paymentCorrectionActions}>
                          <AppButton
                            disabled={paymentMethodMutation.isPending}
                            size="sm"
                            variant="secondary"
                            onClick={() => setCorrectionPaymentKey(null)}
                          >
                            Cancelar
                          </AppButton>
                          <AppButton isLoading={paymentMethodMutation.isPending} loadingLabel="Guardando…" size="sm" startIcon={<Pencil aria-hidden="true" />} type="submit">
                            Guardar corrección
                          </AppButton>
                        </div>
                      </form>
                    ) : null}
                  </div>
                  )
                })
              ) : (
                <p className={styles.muted}>No se registraron pagos.</p>
              )}
              {canConvertToCredit ? (
                <div className={styles.creditCorrectionBlock}>
                  {!isCreditCorrectionOpen ? (
                    <AppButton
                      className={styles.convertToCreditButton}
                      startIcon={<Undo2 aria-hidden="true" />}
                      variant="warning"
                      onClick={() => {
                        setCorrectionPaymentKey(null)
                        setCreditCorrectionOpen(true)
                        setFeedback(null)
                      }}
                    >
                      El cliente no pagó · Cambiar a crédito
                    </AppButton>
                  ) : (
                    <form
                      className={styles.creditCorrectionForm}
                      onSubmit={submitCreditCorrection}
                    >
                      <div className={styles.creditCorrectionHeading}>
                        <span className={styles.creditCorrectionIcon}>
                          <Undo2 aria-hidden="true" />
                        </span>
                        <div>
                          <strong>Cambiar venta pagada a crédito</strong>
                          <small>
                            Se retirarán {formatCurrency(sale.total)} de los pagos de esta
                            venta y se creará una cuenta por cobrar al cliente.
                          </small>
                        </div>
                      </div>
                      <label>
                        <span>Fecha acordada de pago <small>Opcional</small></span>
                        <div className={styles.inputWithIcon}>
                          <CalendarClock aria-hidden="true" />
                          <input
                            disabled={creditCorrectionMutation.isPending}
                            type="date"
                            value={creditDueDate}
                            onChange={(event) => setCreditDueDate(event.target.value)}
                          />
                        </div>
                      </label>
                      <label>
                        <span>Motivo de la corrección *</span>
                        <input
                          disabled={creditCorrectionMutation.isPending}
                          maxLength={255}
                          placeholder="Ej. Se registró como pagada por error"
                          value={creditCorrectionReason}
                          onChange={(event) =>
                            setCreditCorrectionReason(event.target.value)
                          }
                        />
                      </label>
                      <p className={styles.creditCorrectionWarning}>
                        Esta acción cambia el saldo de caja y la deuda del cliente. Quedará
                        registrada en la auditoría y solo puede hacerse con la caja original
                        abierta.
                      </p>
                      <div className={styles.paymentCorrectionActions}>
                        <AppButton
                          disabled={creditCorrectionMutation.isPending}
                          size="sm"
                          variant="secondary"
                          onClick={() => setCreditCorrectionOpen(false)}
                        >
                          Cancelar
                        </AppButton>
                        <AppButton
                          disabled={
                            creditCorrectionReason.trim().length < 3
                          }
                          isLoading={creditCorrectionMutation.isPending}
                          loadingLabel="Aplicando corrección…"
                          size="sm"
                          startIcon={<Undo2 aria-hidden="true" />}
                          type="submit"
                        >
                          Confirmar venta a crédito
                        </AppButton>
                      </div>
                    </form>
                  )}
                </div>
              ) : null}
            </section>
            <section className={`${styles.section} ${styles.totals}`}>
              <h3 className={styles.sectionTitle}><Calculator aria-hidden="true" /> Resumen</h3>
              <div><span>Subtotal</span><strong>{formatCurrency(sale.subtotal)}</strong></div>
              {sale.discountTotal > 0 ? <div><span>Descuentos</span><strong>-{formatCurrency(sale.discountTotal)}</strong></div> : null}
              {sale.taxTotal > 0 ? <div><span>Impuestos</span><strong>{formatCurrency(sale.taxTotal)}</strong></div> : null}
              {adjustmentLabel && (
                <>
                  <div><span>Total original</span><strong>{formatCurrency(sale.total)}</strong></div>
                  <div><span>{isCancelled ? 'Anulado' : 'Devuelto'}</span><strong>−{formatCurrency(isCancelled ? sale.total : returnedTotal)}</strong></div>
                </>
              )}
              <div className={styles.total}><span>{adjustmentLabel ? 'Valor neto' : 'Total'}</span><strong>{formatCurrency(netTotal)}</strong></div>
              <div><span>{adjustmentLabel ? 'Cobrado neto' : 'Abonado'}</span><strong>{formatCurrency(collected)}</strong></div>
              <div className={balance > 0 ? styles.balance : ''}><span>Saldo pendiente</span><strong>{formatCurrency(balance)}</strong></div>
            </section>
          </div>

          {isPaymentOpen && sale.accountReceivable ? (
            <form className={styles.paymentForm} onSubmit={submitPayment}>
              <h3>Registrar abono</h3>
              <label>
                <span>Valor</span>
                <input max={balance} min="0.01" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} />
              </label>
              <label>
                <span>Método</span>
                <SearchableSelect value={method} onChange={(event) => setMethod(event.target.value as CustomerPaymentMethod)}>
                  {COLLECTED_PAYMENT_METHOD_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </SearchableSelect>
              </label>
              <label>
                <span>Referencia</span>
                <input value={reference} onChange={(event) => setReference(event.target.value)} />
              </label>
              <div className={styles.formActions}>
                <AppButton variant="secondary" onClick={() => setPaymentOpen(false)}>Cancelar</AppButton>
                <AppButton isLoading={paymentMutation.isPending} loadingLabel="Registrando abono…" startIcon={<WalletCards aria-hidden="true" />} type="submit">Guardar abono</AppButton>
              </div>
            </form>
          ) : null}

          {paymentMutation.isError ? (
            <p className={styles.feedback} role="alert">
              {getErrorMessage(paymentMutation.error, 'No pudimos registrar el abono.')}
            </p>
          ) : null}
          {feedback ? <p className={styles.feedback} role="status">{feedback}</p> : null}

          {canAdjust && (!hasReturns || hasReturnableItems) && (
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}><Undo2 aria-hidden="true" /> Ajustar venta</h3>
              <p className={styles.muted}>
                {requiresSandbox
                  ? 'La devolución o anulación genera una nota crédito vinculada a la factura de prueba.'
                  : 'CashGo registra el ajuste en el historial y actualiza caja e inventario.'}
              </p>
              <div className={styles.adjustmentActions}>
                {hasReturnableItems && (
                  <AppButton startIcon={<Undo2 aria-hidden="true" />} variant="secondary"
                    onClick={() => requiresSandbox ? setFiscalAction('RETURN') : setSaleEditorMode('return')}>
                    Devolver productos
                  </AppButton>
                )}
                <AppButton startIcon={<XCircle aria-hidden="true" />} variant="danger"
                  onClick={() => {
                    if (requiresSandbox) setFiscalAction(hasReturns ? 'REMAINDER' : 'CANCELLATION')
                    else setSaleEditorMode(hasReturns ? 'returnRemaining' : 'cancel')
                  }}>
                  {hasReturns ? 'Devolver todo lo restante' : 'Anular venta'}
                </AppButton>
              </div>
            </section>
          )}
          {fiscalAdjustment === 'ELECTRONIC' && !isCancelled && (
            <section className={styles.section}>
              <h3 className={styles.sectionTitle}><ReceiptText aria-hidden="true" /> Ajuste fiscal</h3>
              <p className={styles.muted}>
                Consulta el estado de la factura en Facturación. Una devolución o anulación de una factura emitida requiere una nota crédito.
              </p>
            </section>
          )}
          {fiscalAction && businessId && requiresSandbox && canStartSandbox && (
            <>
              <AlanubeSandboxCreditNotes
                key={`${sale.id}:${fiscalAction}`}
                businessId={businessId}
                saleId={Number(sale.id)}
                languageCode={languageCode}
                initialAction={fiscalAction}
              />
              <div className={styles.actions}>
                <AppButton variant="secondary" onClick={() => setFiscalAction(null)}>Cerrar ajuste</AppButton>
              </div>
            </>
          )}
          <div className={styles.actions}>
            {canEditSale ? (
              <AppButton
                className={styles.editSaleAction}
                startIcon={<Pencil aria-hidden="true" />}
                variant="outline"
                onClick={() => setSaleEditorMode('edit')}
              >
                Editar venta
              </AppButton>
            ) : null}
            <AppButton disabled={activeAction !== null} startIcon={<Printer aria-hidden="true" />} variant="secondary" onClick={() => void handleDocument('print')}>Imprimir</AppButton>
            <AppButton disabled={activeAction !== null} startIcon={<Download aria-hidden="true" />} variant="secondary" onClick={() => void handleDocument('download')}>Descargar</AppButton>
            {sale.customer ? <AppButton disabled={activeAction !== null} startIcon={<MessageCircle aria-hidden="true" />} variant="secondary" onClick={() => void handleDocument('share')}>Compartir</AppButton> : null}
            {balance > 0 && sale.accountReceivable ? <AppButton startIcon={<WalletCards aria-hidden="true" />} onClick={() => setPaymentOpen(true)}>Registrar abono</AppButton> : null}
            {sale.invoice ? <Link to={`${routePaths.billing}?invoice=${sale.invoice.id}`}><ReceiptText /> {sale.invoice.documentNumber}</Link> : null}
            {sale.alanubeSandboxInvoice && (
              <Link to={`${routePaths.billing}?sandboxSale=${sale.id}`}><ReceiptText /> Ver factura de prueba</Link>
            )}
          </div>
        </div>
      ) : null}
      </AppDrawer>

      <SalesHistoryDrawer
        initialMode={saleEditorMode}
        initialSaleId={sale?.id ?? null}
        isOpen={saleEditorMode !== null && sale !== null}
        sales={sale ? [sale] : []}
        onCashSessionRequired={onCashSessionRequired}
        onClose={() => setSaleEditorMode(null)}
      />
    </>
  )
}
