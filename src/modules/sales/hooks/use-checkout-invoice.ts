import { getAlanubeSandboxInvoiceStatusLabel } from '@/modules/billing/i18n/billing-copy'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { alanubeSandboxInvoicesKey, requestAlanubeProductionInvoice, requestAlanubeSandboxInvoice } from '@/modules/billing/services/alanube-connection-api'
import { billingQueryKey } from '@/modules/billing/hooks/use-billing-query'
import { getCheckoutInvoiceAvailability, requestCheckoutInvoice } from '@/modules/billing/services/alegra-connection-api'
import type { BillingInvoiceStatus } from '@/modules/billing/types/billing'
import { getInvoiceCustomerIssue } from '@/modules/customers/utils/invoice-customer-details'
import type { CustomerSummary } from '@/modules/customers/types/customer'
import { ApiError } from '@/shared/services/api-client'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import type { SalePaymentMethod } from '../types/sale'

type CheckoutInvoiceMode = 'sandbox' | 'electronic' | null

export type CheckoutInvoiceProgress =
  | { state: 'requesting'; sandbox?: boolean }
  | { state: 'sandbox'; message: string; saleId?: string; retry?: () => void }
  | { state: 'received'; invoiceId: number; status: BillingInvoiceStatus }
  | { state: 'problem'; message: string }

export function getCheckoutInvoiceIssue(
  mode: CheckoutInvoiceMode,
  online: boolean,
  customer: CustomerSummary | undefined,
  sandboxSaleSupported: boolean,
  alanubeEnabled = false,
) {
  if (!online) return 'Conéctate a internet para solicitar la factura electrónica.'
  if (!mode) return 'Emisión desactivada para este negocio.'
  if (mode === 'sandbox') return sandboxSaleSupported ? null : 'Para la prueba, usa efectivo y productos sin impuestos, descuentos ni domicilio.'
  if (!customer) return 'Selecciona un cliente con documento y correo electrónico.'
  if (alanubeEnabled && customer.documentType?.trim().toUpperCase() === 'NIT') {
    return 'La emisión con Alanube para compradores con NIT requiere clasificación fiscal adicional.'
  }
  return getInvoiceCustomerIssue(customer)
}

export function isInvoiceCashPaymentSupported(method: SalePaymentMethod) {
  return ['CASH', 'CARD', 'TRANSFER', 'BANK_DEPOSIT'].includes(method)
}

export function useCheckoutInvoice(businessId: string, customerId: string) {
  const availability = useQuery({
    queryKey: ['checkout-invoice', businessId],
    queryFn: () => getCheckoutInvoiceAvailability(businessId),
    enabled: Boolean(businessId),
    retry: false,
    staleTime: 30_000,
  })
  const queryClient = useQueryClient()
  const alanubeEnabled = availability.data?.alanubeEnabled === true
  const [selection, setSelection] = useState<{ businessId: string; customerId: string; mode: CheckoutInvoiceMode; alanubeEnabled: boolean } | null>(null)
  const [result, setResult] = useState<{ saleId: string; businessId: string; progress: CheckoutInvoiceProgress } | null>(null)
  const mode: CheckoutInvoiceMode = availability.data?.sandboxEnabled ? 'sandbox' : availability.data?.issuanceEnabled ? 'electronic' : null
  const selected = selection !== null && selection.businessId === businessId &&
    selection.customerId === customerId && selection.mode === mode && selection.alanubeEnabled === alanubeEnabled

  function select(checked: boolean) {
    setSelection(checked && mode && (customerId || mode === 'sandbox') ? { businessId, customerId, mode, alanubeEnabled } : null)
  }

  function issue(saleId: string) {
    if (!mode) return
    setResult({ saleId, businessId, progress: { state: 'requesting', sandbox: mode === 'sandbox' } })
    function update(progress: CheckoutInvoiceProgress) {
      setResult(current => current?.saleId === saleId && current.businessId === businessId
        ? { saleId, businessId, progress }
        : current)
      if (mode === 'electronic') void queryClient.invalidateQueries({ queryKey: billingQueryKey })
      if (progress.state === 'sandbox') {
        void queryClient.invalidateQueries({ queryKey: ['sales'] })
        void queryClient.invalidateQueries({ queryKey: [...alanubeSandboxInvoicesKey, businessId] })
      }
    }
    if (mode === 'sandbox') {
      const sendSandboxInvoice = () => {
        update({ state: 'requesting', sandbox: true })
        void requestAlanubeSandboxInvoice(businessId, saleId).then(
          invoice => update({
            state: 'sandbox',
            saleId,
            message: `Factura de prueba ${invoice.number} · ${getAlanubeSandboxInvoiceStatusLabel(invoice.status)}`,
            retry: invoice.canRetry ? sendSandboxInvoice : undefined,
          }),
          (error: unknown) => {
            const retryable = !(error instanceof ApiError) || error.isNetworkError || error.status >= 500 || error.status === 429
            update({
              state: 'sandbox',
              message: retryable
                ? 'La venta quedó registrada. Todavía no pudimos confirmar la factura de prueba.'
                : getErrorMessage(error, 'No pudimos solicitar la factura de prueba.'),
              retry: retryable ? sendSandboxInvoice : undefined,
            })
          },
        )
      }
      sendSandboxInvoice()
      return
    }

    const request = alanubeEnabled ? requestAlanubeProductionInvoice : requestCheckoutInvoice
    void request(businessId, saleId).then(
      ({ id, status }) => update({ state: 'received', invoiceId: id, status }),
      (error: unknown) => update({
        state: 'problem',
        message: error instanceof ApiError && (error.isNetworkError || error.status >= 500)
          ? 'No pudimos confirmar el resultado. Consulta Facturación antes de volver a emitir.'
          : getErrorMessage(error, 'Revisa la venta en Facturación antes de intentar la emisión.'),
      }),
    )
  }

  return { mode, alanubeEnabled, selected, select, issue, result: result?.businessId === businessId ? result : null }
}
