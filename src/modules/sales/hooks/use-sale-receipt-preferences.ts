import { useQuery } from '@tanstack/react-query'
import { getSaleReceiptPreferences } from '@/modules/sales/services/sales-api'

export function saleReceiptPreferencesQueryKey(businessId: string) {
  return ['sales', 'receipt-preferences', businessId] as const
}

export function useSaleReceiptPreferences(businessId: string) {
  return useQuery({
    queryKey: saleReceiptPreferencesQueryKey(businessId),
    queryFn: () => getSaleReceiptPreferences(businessId),
    enabled: Boolean(businessId),
    staleTime: 60_000,
    retry: false,
  })
}
