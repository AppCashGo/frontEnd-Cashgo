import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { invalidateCashRegisterQueries } from '@/modules/cash-register/hooks/use-cash-register-query'
import { dashboardSummaryQueryKey } from '@/modules/dashboard/hooks/use-dashboard-summary-query'
import { productsQueryKey } from '@/modules/products/hooks/use-products-query'
import { customersQueryKey } from '@/modules/customers/hooks/use-customers-query'
import { heldSalesQueryKey } from '@/modules/sales/hooks/use-held-sales-query'
import {
  cancelSale,
  createSale,
  createSaleReturn,
  getSales,
  updateSale,
} from '@/modules/sales/services/sales-api'
import type {
  CancelSaleInput,
  CreateSaleInput,
  SaleReturnInput,
  UpdateSaleInput,
} from '@/modules/sales/types/sale'

export const salesQueryKey = ['sales'] as const

export function invalidateSaleFlowQueries(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all([
    invalidateCashRegisterQueries(queryClient),
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    queryClient.invalidateQueries({ queryKey: ['reports'] }),
    queryClient.invalidateQueries({ queryKey: dashboardSummaryQueryKey }),
    queryClient.invalidateQueries({
      queryKey: productsQueryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: salesQueryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: customersQueryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: heldSalesQueryKey,
    }),
  ])
}

export function useSalesQuery() {
  return useQuery({
    queryKey: salesQueryKey,
    queryFn: getSales,
  })
}

export function useCreateSaleMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: CreateSaleInput) => createSale(input),
    onSuccess: async () => {
      await invalidateSaleFlowQueries(queryClient)
    },
  })
}

export function useCancelSaleMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ saleId, input }: { saleId: string; input: CancelSaleInput }) =>
      cancelSale(saleId, input),
    onSuccess: async () => {
      await invalidateSaleFlowQueries(queryClient)
    },
  })
}

export function useUpdateSaleMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ saleId, input }: { saleId: string; input: UpdateSaleInput }) =>
      updateSale(saleId, input),
    onSuccess: async () => {
      await invalidateSaleFlowQueries(queryClient)
    },
  })
}

export function useCreateSaleReturnMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ saleId, input }: { saleId: string; input: SaleReturnInput }) =>
      createSaleReturn(saleId, input),
    onSuccess: async () => {
      await invalidateSaleFlowQueries(queryClient)
    },
  })
}
