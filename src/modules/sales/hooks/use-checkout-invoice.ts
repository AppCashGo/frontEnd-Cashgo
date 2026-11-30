import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { billingQueryKey } from '@/modules/billing/hooks/use-billing-query'
import { getCheckoutInvoiceAvailability, requestCheckoutInvoice } from '@/modules/billing/services/alegra-connection-api'
import type { BillingInvoiceStatus } from '@/modules/billing/types/billing'
import { getInvoiceCustomerIssue } from '@/modules/customers/utils/invoice-customer-details'
import type { CustomerSummary } from '@/modules/customers/types/customer'
import { ApiError } from '@/shared/services/api-client'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import type { SalePaymentMethod } from '../types/sale'

export type CheckoutInvoiceProgress =
  | { state: 'requesting' }
  | { state: 'received'; invoiceId: number; status: BillingInvoiceStatus }
  | { state: 'problem'; message: string }

export function getCheckoutInvoiceIssue(
  available: boolean,
  online: boolean,
  customer: CustomerSummary | undefined,
) {
  if (!online) return 'Conéctate a internet para solicitar la factura electrónica.'
  if (!available) return 'Emisión desactivada para este negocio.'
  if (!customer) return 'Selecciona un cliente con documento y correo electrónico.'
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
  const [selection, setSelection] = useState<{ businessId: string; customerId: string } | null>(null)
  const [result, setResult] = useState<{ saleId: string; businessId: string; progress: CheckoutInvoiceProgress } | null>(null)
  const selected = selection !== null && selection.businessId === businessId && selection.customerId === customerId

  function select(checked: boolean) {
    setSelection(checked && customerId ? { businessId, customerId } : null)
  }

  function issue(saleId: string) {
    setResult({ saleId, businessId, progress: { state: 'requesting' } })
    function update(progress: CheckoutInvoiceProgress) {
      setResult(current => current?.saleId === saleId && current.businessId === businessId
        ? { saleId, businessId, progress }
        : current)
      void queryClient.invalidateQueries({ queryKey: billingQueryKey })
    }
    void requestCheckoutInvoice(businessId, saleId).then(
      ({ id, status }) => update({ state: 'received', invoiceId: id, status }),
      (error: unknown) => update({
        state: 'problem',
        message: error instanceof ApiError && (error.isNetworkError || error.status >= 500)
          ? 'No pudimos confirmar el resultado. Consulta Facturación antes de volver a emitir.'
          : getErrorMessage(error, 'Revisa la venta en Facturación antes de intentar la emisión.'),
      }),
    )
  }

  return { availability, selected, select, issue, result: result?.businessId === businessId ? result : null }
}
