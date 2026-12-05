import { useQuery } from '@tanstack/react-query'
import { getAlegraConnectionConfiguration } from '@/modules/billing/services/alegra-connection-api'
import { getAlanubeProductionConfiguration } from '@/modules/billing/services/alanube-connection-api'
import { Download, MessageCircle, Printer, ReceiptText, RotateCcw, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { createCustomerCollectionActivity } from '@/modules/customers/services/customers-api'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusinessCategory, getActiveBusinessRole } from '@/modules/auth/utils/get-active-business'
import { getModuleNavigationRoutes } from '@/routes/module-navigation-routes'
import type { CheckoutInvoiceProgress } from '@/modules/sales/hooks/use-checkout-invoice'
import { useSaleReceiptPreferences } from '@/modules/sales/hooks/use-sale-receipt-preferences'
import { downloadSaleReceipt, getPrintableSaleTicket } from '@/modules/sales/services/sales-api'
import { printSaleTicket } from '@/modules/sales/utils/print-sale-ticket'
import type { SaleReceipt } from '@/modules/sales/types/sale'
import { routePaths } from '@/routes/route-paths'
import { AppButton } from '@/shared/components/ui/AppButton'
import { formatCurrency } from '@/shared/utils/format-currency'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { normalizeWhatsAppPhone } from '@/shared/utils/normalize-whatsapp-phone'
import {
  downloadPdfBlob,
  openWhatsApp,
  sharePdfFile,
} from '@/shared/utils/pdf-document-actions'
import styles from './SaleCompletionActions.module.css'

export function SaleCompletionActions({
  sale,
  invoiceProgress,
  onRegisterAnother,
  onCorrectSale,
  summary,
}: {
  sale: SaleReceipt
  invoiceProgress?: CheckoutInvoiceProgress
  onRegisterAnother: () => void
  onCorrectSale?: () => void
  summary?: ReactNode
}) {
  const user = useAuthSessionStore((state) => state.user)
  const businessName = user?.businessName ?? 'CashGo'
  const businessId = user?.businessId ?? ''
  const role = getActiveBusinessRole(user)
  const canManageAlegra = role === 'OWNER' || role === 'ADMIN'
  const canViewBilling = getModuleNavigationRoutes('es', getActiveBusinessCategory(user), role)
    .some((route) => route.path === routePaths.billing && route.isVisible)
  const invoiceMessage = invoiceProgress?.state === 'requesting'
    ? invoiceProgress.sandbox ? 'Enviando factura de prueba a Alanube…' : 'Solicitando factura electrónica…'
    : invoiceProgress?.state === 'problem' || invoiceProgress?.state === 'sandbox'
      ? invoiceProgress.message
      : invoiceProgress?.status === 'APPROVED'
        ? 'Factura electrónica aprobada por la DIAN.'
        : invoiceProgress?.status === 'REJECTED'
          ? 'La DIAN rechazó la factura. Revisa el detalle en Facturación.'
          : 'Factura electrónica pendiente. Consulta el estado en Facturación.'
  const alegraConfiguration = useQuery({
    queryKey: ['billing', 'alegra', businessId],
    queryFn: () => getAlegraConnectionConfiguration(businessId),
    enabled: Boolean(businessId && canManageAlegra && !invoiceProgress),
    staleTime: 60_000,
    retry: false,
  })
  const alanubeConfiguration = useQuery({
    queryKey: ['billing', 'alanube-production', businessId],
    queryFn: () => getAlanubeProductionConfiguration(businessId),
    enabled: Boolean(businessId && canManageAlegra && !invoiceProgress),
    retry: false,
  })
  const receiptPreferences = useSaleReceiptPreferences(businessId)
  const handledSale = useRef('')
  const [activeAction, setActiveAction] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    if (!receiptPreferences.isSuccess || !businessId) return
    const key = `${businessId}:${sale.id}`
    if (handledSale.current === key) return
    handledSale.current = key
    if (!receiptPreferences.data.autoPrintSaleTicket) return

    setActiveAction('print')
    void (async () => {
      try {
        const { html } = await getPrintableSaleTicket(sale.id, businessId)
        if (useAuthSessionStore.getState().user?.businessId === businessId) {
          await printSaleTicket(html)
        }
      } catch {
        setFeedback('La venta quedó registrada. Puedes usar Imprimir para abrir el ticket.')
      } finally {
        setActiveAction(null)
      }
    })()
  }, [businessId, receiptPreferences.data, receiptPreferences.isSuccess, sale.id])

  async function run(action: 'print' | 'download' | 'share') {
    setActiveAction(action)
    setFeedback(null)
    try {
      if (action === 'print') {
        handledSale.current = `${businessId}:${sale.id}`
        const { html } = await getPrintableSaleTicket(sale.id, businessId)
        await printSaleTicket(html)
        return
      }

      const { blob, filename } = await downloadSaleReceipt(sale.id)
      const resolvedFilename = filename ?? `${sale.saleNumber}.pdf`
      if (action === 'download') {
        downloadPdfBlob(blob, resolvedFilename)
      } else {
        if (!sale.customer?.phone) throw new Error('El cliente no tiene teléfono registrado.')
        const phone = normalizeWhatsAppPhone(sale.customer.phone)
        if (!/^\d{10,15}$/.test(phone)) throw new Error('El teléfono del cliente no tiene un formato válido.')
        const balance = sale.accountReceivable?.balance ?? 0
        const message = `Hola ${sale.customer.name}, te compartimos el comprobante de la venta ${sale.saleNumber} por ${formatCurrency(sale.total)}. Gracias, ${businessName}.`
        const result = await sharePdfFile({ blob, filename: resolvedFilename, title: `Venta ${sale.saleNumber}`, text: message })
        if (sale.accountReceivable) {
          await createCustomerCollectionActivity(sale.accountReceivable.id, {
            type: 'REMINDER',
            channel: 'WHATSAPP',
            notes: balance > 0 ? `${message} Saldo pendiente: ${formatCurrency(balance)}.` : message,
          })
        }
        if (result === 'downloaded') openWhatsApp(phone, message)
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setFeedback(getErrorMessage(error, 'No pudimos preparar el comprobante.'))
      }
    } finally {
      setActiveAction(null)
    }
  }

  return (
    <div className={styles.wrapper} data-modal={Boolean(summary) || undefined}>
      <div className={styles.body}>
        {summary}
        {invoiceProgress && (
          <div className={styles.invoiceStatus} role="status">
            <ReceiptText aria-hidden="true" size={18} />
            <span>{invoiceMessage}</span>
            {canViewBilling && invoiceProgress.state === 'sandbox' && invoiceProgress.saleId && (
              <Link to={`${routePaths.billing}?sandboxSale=${encodeURIComponent(invoiceProgress.saleId)}`}>Ver factura de prueba</Link>
            )}
            {invoiceProgress.state === 'sandbox' && invoiceProgress.retry && (
              <AppButton size="sm" variant="secondary" onClick={invoiceProgress.retry}>Comprobar factura de prueba</AppButton>
            )}
            {canViewBilling && invoiceProgress.state === 'received' && (
              <Link to={`${routePaths.billing}?invoice=${invoiceProgress.invoiceId}`}>Ver factura</Link>
            )}
            {canViewBilling && invoiceProgress.state === 'problem' && (
              <Link to={routePaths.billing}>Ir a Facturación</Link>
            )}
          </div>
        )}
        <div className={styles.secondary}>
        <AppButton disabled={activeAction !== null && activeAction !== 'print'} isLoading={activeAction === 'print'} loadingLabel="Preparando…" startIcon={<Printer aria-hidden="true" />} variant="secondary" onClick={() => void run('print')}>Imprimir</AppButton>
        <AppButton disabled={activeAction !== null && activeAction !== 'download'} isLoading={activeAction === 'download'} loadingLabel="Descargando…" startIcon={<Download aria-hidden="true" />} variant="secondary" onClick={() => void run('download')}>Descargar</AppButton>
        {sale.customer ? <AppButton disabled={activeAction !== null && activeAction !== 'share'} isLoading={activeAction === 'share'} loadingLabel="Compartiendo…" startIcon={<MessageCircle aria-hidden="true" />} variant="secondary" onClick={() => void run('share')}>Compartir</AppButton> : null}
        {!invoiceProgress && !sale.invoice && canManageAlegra && (alanubeConfiguration.data?.issuanceEnabled || alegraConfiguration.data?.issuanceEnabled) && (
          <Link to={`${routePaths.billing}?sale=${encodeURIComponent(sale.saleNumber)}`}>
            <ReceiptText aria-hidden="true" size={16} /> Facturar electrónicamente
          </Link>
        )}
        {onCorrectSale ? <AppButton startIcon={<Undo2 aria-hidden="true" />} variant="warning" onClick={onCorrectSale}>Corregir o devolver</AppButton> : null}
        </div>
        {summary && feedback ? <p role="alert">{feedback}</p> : null}
      </div>
      <div className={styles.primary}>
        <AppButton startIcon={<RotateCcw aria-hidden="true" />} onClick={onRegisterAnother}>Registrar otra venta</AppButton>
        <Link to={routePaths.sales}>Volver al resumen de ventas</Link>
      </div>
      {!summary && feedback ? <p role="alert">{feedback}</p> : null}
    </div>
  )
}
