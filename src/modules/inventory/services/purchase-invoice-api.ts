import type { ExpensePaymentMethod } from '@/modules/expenses/types/expense'
import { postFormData } from '@/shared/services/api-client'

export type InvoiceProduct = {
  description: string
  catalogSearchName?: string | null
  sku: string | null
  barcode: string | null
  quantity: number | null
  unitCost: number | null
  taxRate: number | null
  icoAmount?: number | null
  ibuaAmount?: number | null
  grossAmount?: number | null
  discountAmount?: number | null
  totalUnits?: number | null
  lineTotal: number | null
  isPackage?: boolean
  unitsPerPackage?: number | null
  sourceKey?: string
  rememberedProductId?: number
}

export type PurchaseInvoiceReview = {
  supplierName: string | null
  supplierDocument: string | null
  reference: string | null
  purchaseDate: string | null
  dueDate: string | null
  paymentStatus: 'PAID' | 'PENDING' | 'UNKNOWN'
  paymentMethod: ExpensePaymentMethod | 'UNKNOWN'
  invoiceTotal: number | null
  icoTotal?: number | null
  ibuaTotal?: number | null
  hasIco?: boolean
  hasIbua?: boolean
  warnings: string[]
  items: InvoiceProduct[]
}

export function reviewPurchaseInvoice(file: File) {
  const body = new FormData()
  body.append('file', file)
  return postFormData<PurchaseInvoiceReview>('/assistant/purchase-invoices/review', body)
}
