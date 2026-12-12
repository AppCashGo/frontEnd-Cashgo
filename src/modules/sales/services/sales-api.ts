import type {
  CancelSaleInput,
  ConvertSaleToCreditInput,
  CreateSaleInput,
  SaleReturnInput,
  SalesHistoryFilters,
  SalesHistoryResponse,
  UpdateSaleInput,
  UpdateSalePaymentMethodInput,
} from '@/modules/sales/types/sale'
import { ApiError, getBlob, getJson, patchJson, postJson } from '@/shared/services/api-client'
import { getAuthAccessToken, getAuthBusinessId } from '@/shared/services/auth-session'
import {
  normalizeSaleRecord,
  type SaleApiRecord,
} from '@/modules/sales/utils/normalize-sale-record'
import { normalizeNumber } from '@/shared/utils/normalize-number'

const pendingSaleRequests = new Map<string, Promise<ReturnType<typeof normalizeSaleRecord>>>()
const saleAttemptKeys = new Map<string, string>()

export function createSaleIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }

  return `sale-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export async function createSale(
  input: CreateSaleInput,
  offlineSession?: { accessToken: string; businessId: string; userId: string },
) {
  const accessToken = offlineSession?.accessToken ?? getAuthAccessToken()
  const businessId = offlineSession?.businessId ?? getAuthBusinessId()
  const requestSignature = JSON.stringify([accessToken, businessId, offlineSession?.userId, input])
  const pendingRequest = pendingSaleRequests.get(requestSignature)

  if (pendingRequest) {
    return pendingRequest
  }

  const idempotencyKey =
    input.idempotencyKey ?? saleAttemptKeys.get(requestSignature) ?? createSaleIdempotencyKey()
  saleAttemptKeys.set(requestSignature, idempotencyKey)
  const requestInput = {
    ...input,
    idempotencyKey,
    ...(offlineSession && {
      offlineBusinessId: offlineSession.businessId,
      offlineUserId: offlineSession.userId,
    }),
  }
  const request = postJson<SaleApiRecord, typeof requestInput>('/sales', requestInput, {
    accessToken,
    businessId,
    handleGlobalAuthFailure: !offlineSession,
    suppressWriteErrorNotification: Boolean(offlineSession),
    suppressNetworkWriteNotification: true,
  }).then(normalizeSaleRecord)

  pendingSaleRequests.set(requestSignature, request)
  void request.then(
    () => {
      globalThis.setTimeout(() => {
        if (pendingSaleRequests.get(requestSignature) === request) {
          pendingSaleRequests.delete(requestSignature)
        }
        saleAttemptKeys.delete(requestSignature)
      }, 5_000)
    },
    (error) => {
      pendingSaleRequests.delete(requestSignature)
      if (!(error instanceof ApiError) || error.code !== 'CASH_SESSION_REQUIRED') {
        saleAttemptKeys.delete(requestSignature)
      } else {
        globalThis.setTimeout(() => saleAttemptKeys.delete(requestSignature), 30 * 60 * 1_000)
      }
    },
  )

  return request
}

export async function getSales() {
  const sales = await getJson<SaleApiRecord[]>('/sales', {
    accessToken: getAuthAccessToken(),
  })

  return sales.map(normalizeSaleRecord)
}

export async function getSale(saleId: string) {
  const sale = await getJson<SaleApiRecord>(`/sales/${saleId}`, {
    accessToken: getAuthAccessToken(),
  })

  return normalizeSaleRecord(sale)
}

type SalesHistoryApiResponse = Omit<SalesHistoryResponse, 'items' | 'facets'> & {
  summary: {
    salesTotal: number | string
    salesCount: number | string
    grossProfit: number | string
    collectedTotal: number | string
    outstandingTotal: number | string
    paymentMethods: Array<{
      method: SalesHistoryResponse['summary']['paymentMethods'][number]['method']
      amount: number | string
    }>
  }
  items: Array<
    Omit<
      SalesHistoryResponse['items'][number],
      'id' | 'total' | 'collectedAmount' | 'balance' | 'customer' | 'seller' | 'invoice'
    > & {
      id: string | number
      total: number | string
      collectedAmount: number | string
      balance: number | string
      customer:
        | ({ id: string | number } & NonNullable<SalesHistoryResponse['items'][number]['customer']>)
        | null
      seller:
        | ({ id: string | number } & NonNullable<SalesHistoryResponse['items'][number]['seller']>)
        | null
      invoice:
        | ({ id: string | number } & NonNullable<SalesHistoryResponse['items'][number]['invoice']>)
        | null
    }
  >
  facets: {
    sellers: Array<{ id: string | number; name: string }>
  }
}

export async function getSalesHistory(filters: SalesHistoryFilters) {
  const searchParams = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') searchParams.set(key, String(value))
  })
  const suffix = searchParams.size > 0 ? `?${searchParams.toString()}` : ''
  const response = await getJson<SalesHistoryApiResponse>(`/sales/history${suffix}`, {
    accessToken: getAuthAccessToken(),
  })

  return {
    ...response,
    summary: {
      ...response.summary,
      salesTotal: normalizeNumber(response.summary.salesTotal),
      salesCount: normalizeNumber(response.summary.salesCount),
      grossProfit: normalizeNumber(response.summary.grossProfit),
      collectedTotal: normalizeNumber(response.summary.collectedTotal),
      outstandingTotal: normalizeNumber(response.summary.outstandingTotal),
      paymentMethods: response.summary.paymentMethods.map((item) => ({
        ...item,
        amount: normalizeNumber(item.amount),
      })),
    },
    items: response.items.map((item) => ({
      ...item,
      id: String(item.id),
      total: normalizeNumber(item.total),
      collectedAmount: normalizeNumber(item.collectedAmount),
      balance: normalizeNumber(item.balance),
      customer: item.customer ? { ...item.customer, id: String(item.customer.id) } : null,
      seller: item.seller ? { ...item.seller, id: String(item.seller.id) } : null,
      invoice: item.invoice ? { ...item.invoice, id: String(item.invoice.id) } : null,
    })),
    facets: {
      sellers: response.facets.sellers.map((seller) => ({
        ...seller,
        id: String(seller.id),
      })),
    },
  } satisfies SalesHistoryResponse
}

export async function cancelSale(saleId: string, input: CancelSaleInput) {
  const sale = await patchJson<SaleApiRecord, CancelSaleInput>(`/sales/${saleId}/cancel`, input, {
    accessToken: getAuthAccessToken(),
  })

  return normalizeSaleRecord(sale)
}

export async function updateSale(saleId: string, input: UpdateSaleInput) {
  const sale = await patchJson<SaleApiRecord, UpdateSaleInput>(`/sales/${saleId}`, input, {
    accessToken: getAuthAccessToken(),
  })

  return normalizeSaleRecord(sale)
}

export async function updateSalePaymentMethod(
  paymentId: string,
  input: UpdateSalePaymentMethodInput,
) {
  const sale = await patchJson<SaleApiRecord, UpdateSalePaymentMethodInput>(
    `/sales/payments/${paymentId}/method`,
    input,
    { accessToken: getAuthAccessToken() },
  )

  return normalizeSaleRecord(sale)
}

export async function convertSaleToCredit(
  saleId: string,
  input: ConvertSaleToCreditInput,
) {
  const sale = await patchJson<SaleApiRecord, ConvertSaleToCreditInput>(
    `/sales/${saleId}/convert-to-credit`,
    input,
    { accessToken: getAuthAccessToken() },
  )

  return normalizeSaleRecord(sale)
}

export function getSaleReceiptPreferences(businessId: string) {
  return getJson<{ autoPrintSaleTicket: boolean }>('/sales/receipt-preferences', { businessId })
}

export function getPrintableSaleTicket(saleId: string, businessId: string) {
  return getJson<{ html: string }>(`/sales/${saleId}/ticket`, { businessId })
}

export function downloadSaleReceipt(saleId: string) {
  return getBlob(`/sales/${saleId}/receipt`, {
    accept: 'application/pdf',
    accessToken: getAuthAccessToken(),
  })
}

export async function createSaleReturn(saleId: string, input: SaleReturnInput) {
  const sale = await postJson<SaleApiRecord, SaleReturnInput>(`/sales/${saleId}/returns`, input, {
    accessToken: getAuthAccessToken(),
  })

  return normalizeSaleRecord(sale)
}

export function downloadSaleReturnCreditNote(saleId: string, returnId: string) {
  return getBlob(`/sales/${saleId}/returns/${returnId}/credit-note`, {
    accept: 'text/html',
    accessToken: getAuthAccessToken(),
  })
}
