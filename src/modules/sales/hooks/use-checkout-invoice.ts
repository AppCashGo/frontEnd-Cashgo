import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { requestAlanubeProductionInvoice } from '@/modules/billing/services/alanube-connection-api'
import { billingQueryKey } from '@/modules/billing/hooks/use-billing-query'
import { getCheckoutInvoiceAvailability } from '@/modules/billing/services/alegra-connection-api'
import type { BillingInvoiceStatus } from '@/modules/billing/types/billing'
import { getInvoiceCustomerIssue } from '@/modules/customers/utils/invoice-customer-details'
import type { CustomerSummary } from '@/modules/customers/types/customer'
import { ApiError } from '@/shared/services/api-client'
import { getErrorMessage } from '@/shared/utils/get-error-message'

type CheckoutInvoiceMode = 'electronic' | null
type CheckoutInvoiceAvailability = 'loading' | 'error' | 'disabled' | 'ready'

export type CheckoutInvoiceProgress =
  | { state: 'requesting' }
  | { state: 'received'; invoiceId: number; status: BillingInvoiceStatus }
  | { state: 'problem'; message: string }

export function getCheckoutInvoiceIssue(
  availability: CheckoutInvoiceAvailability,
  online: boolean,
  customer: CustomerSummary | undefined,
) {
  if (!online) return 'Conéctate a internet para solicitar la factura electrónica.'
  if (availability === 'loading') return 'Verificando la disponibilidad de facturación electrónica…'
  if (availability === 'error') return 'No pudimos verificar la facturación electrónica. Puedes reintentar sin perder la venta.'
  if (availability === 'disabled') return 'Emisión desactivada para este negocio.'
  if (!customer) return 'Selecciona un cliente con documento y correo electrónico.'
  if (customer.documentType?.trim().toUpperCase() === 'NIT') {
    return 'La factura para compradores con NIT requiere clasificación fiscal adicional.'
  }
  return getInvoiceCustomerIssue(customer)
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
  const [selection, setSelection] = useState<{ businessId: string; customerId: string; mode: CheckoutInvoiceMode; checked: boolean } | null>(null)
  const [result, setResult] = useState<{ saleId: string; businessId: string; progress: CheckoutInvoiceProgress } | null>(null)
  const mode: CheckoutInvoiceMode = availability.data?.issuanceEnabled ? 'electronic' : null
  const availabilityStatus: CheckoutInvoiceAvailability = availability.isPending || availability.isRefetching && availability.isError
    ? 'loading'
    : availability.isError ? 'error' : mode ? 'ready' : 'disabled'
  function isSelected(eligible: boolean) {
    if (selection?.businessId === businessId && selection.customerId === customerId &&
      selection.mode === mode) {
      return selection.checked
    }
    return eligible && Boolean(mode && availability.data?.autoInvoiceSales)
  }

  function select(checked: boolean) {
    setSelection({ businessId, customerId, mode, checked })
  }

  function resetSelection() {
    setSelection(null)
  }

  function issue(saleId: string) {
    if (!mode) return
    setResult({ saleId, businessId, progress: { state: 'requesting' } })
    function update(progress: CheckoutInvoiceProgress) {
      setResult(current => current?.saleId === saleId && current.businessId === businessId
        ? { saleId, businessId, progress }
        : current)
      void queryClient.invalidateQueries({ queryKey: billingQueryKey })
    }

    void requestAlanubeProductionInvoice(businessId, saleId).then(
      ({ id, status }) => update({ state: 'received', invoiceId: id, status }),
      (error: unknown) => update({
        state: 'problem',
        message: error instanceof ApiError && (error.isNetworkError || error.status >= 500)
          ? 'No pudimos confirmar el resultado. Consulta Facturación antes de volver a emitir.'
          : getErrorMessage(error, 'Revisa la venta en Facturación antes de intentar la emisión.'),
      }),
    )
  }

  return {
    mode, availabilityStatus, isSelected, select, resetSelection, issue,
    retryAvailability: () => void availability.refetch(),
    result: result?.businessId === businessId ? result : null,
  }
}
