import type { InvoiceProduct, PurchaseInvoiceReview } from '@/modules/inventory/services/purchase-invoice-api'
import type { Product } from '@/modules/products/types/product'
import type { SupplierSummary } from '@/modules/suppliers/types/supplier'

export type ReviewedPurchaseItem = { productId: string; quantity: number; unitCost: number }
export type InvoiceRow = {
  id: number
  description: string
  quantity: string
  baseCost: string
  taxRate: string
  productId: string
  suggested: boolean
}

export function roundMonetaryAmount(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function parseEditableDecimal(value: string) {
  const cleanedValue = value.replace(/\s/g, '').replace(/^\$/, '')
  let normalizedValue = cleanedValue.replace(',', '.')

  if (/^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(cleanedValue)) {
    normalizedValue = cleanedValue.replace(/\./g, '').replace(',', '.')
  } else if (/^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/.test(cleanedValue)) {
    normalizedValue = cleanedValue.replace(/,/g, '')
  }

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalizedValue)) return Number.NaN
  return Number(normalizedValue)
}

function normalize(value: string | null | undefined) {
  return (value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function normalizeCode(value: string | null | undefined) {
  return (value ?? '').trim().toLowerCase()
}

export function matchInvoiceProduct(line: InvoiceProduct, products: Product[]) {
  const barcode = normalizeCode(line.barcode)
  const sku = normalizeCode(line.sku)
  const codeMatches = products.filter(product =>
    (barcode && barcode === normalizeCode(product.barcode)) ||
    (sku && sku === normalizeCode(product.sku)),
  )
  const name = normalize(line.description)
  const matches = codeMatches.length || !name
    ? codeMatches
    : products.filter(product => normalize(product.name) === name)

  return { id: matches.length === 1 ? matches[0].id : '', suggested: matches.length > 0 }
}

export function matchInvoiceSupplier(invoice: PurchaseInvoiceReview, suppliers: SupplierSummary[]) {
  const document = invoice.supplierDocument?.replace(/\D/g, '')
  const name = normalize(invoice.supplierName)
  const identities = document ? suppliers.filter(supplier =>
    supplier.documentNumber?.replace(/\D/g, '') === document,
  ) : []
  const matches = identities.length || !name ? identities : suppliers.filter(
    supplier => normalize(supplier.name) === name,
  )

  return matches.length === 1 ? matches[0].id : ''
}

export function parseInvoiceRow(row: InvoiceRow) {
  const quantity = /^\d+$/.test(row.quantity.trim()) ? Number(row.quantity) : NaN
  const baseCost = parseEditableDecimal(row.baseCost)
  const taxRate = row.taxRate.trim() ? parseEditableDecimal(row.taxRate) : 0
  const unitCost = roundMonetaryAmount(baseCost * (1 + taxRate / 100))
  const valid =
    Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 2_147_483_647 &&
    Number.isFinite(unitCost) && unitCost >= 0 && unitCost <= 99_999_999.99 &&
    taxRate >= 0 && taxRate <= 100

  return { valid, quantity, unitCost }
}

export function getReviewedPurchase(rows: InvoiceRow[]) {
  const grouped = new Map<string, { quantity: number; total: number }>()
  let valid = rows.length > 0
  let quantity = 0
  let total = 0
  for (const row of rows) {
    const line = parseInvoiceRow(row)
    if (!line.valid || !row.productId) valid = false
    if (!line.valid) continue
    quantity += line.quantity
    total += line.unitCost * line.quantity
    if (!row.productId) continue
    const group = grouped.get(row.productId) ?? { quantity: 0, total: 0 }
    group.quantity += line.quantity
    group.total += line.quantity * line.unitCost
    grouped.set(row.productId, group)
  }

  const items = [...grouped].map(([productId, item]) => ({
    productId,
    quantity: item.quantity,
    unitCost: roundMonetaryAmount(item.total / item.quantity),
  }))
  const hasDuplicates = grouped.size < rows.filter(row => row.productId).length
  const finalTotal = valid
    ? items.reduce((sum, item) => sum + item.quantity * item.unitCost, 0)
    : total

  return {
    valid: valid && items.every(item => item.quantity <= 2_147_483_647),
    items,
    quantity,
    total: roundMonetaryAmount(finalTotal),
    hasDuplicates,
  }
}

export function invoiceDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}
