import type { InvoiceProduct, PurchaseInvoiceReview } from '@/modules/inventory/services/purchase-invoice-api'
import type { Product } from '@/modules/products/types/product'
import type { SupplierSummary } from '@/modules/suppliers/types/supplier'

export type ReviewedPurchaseItem = { productId: string; quantity: number; unitCost: number; lineTotal: number }
export type InvoiceRow = {
  id: number
  description: string
  quantity: string
  baseCost: string
  taxRate: string
  icoAmount?: string
  ibuaAmount?: string
  discountAmount?: string
  productId: string
  candidateIds: string[]
  sourceKey?: string
  rememberProduct?: boolean
  rememberedProductId?: string
  unitsPerPackage?: string
  sourcePackSize?: number | null
  inventoryPresentationSize?: string
}

export const purchaseCurrency = new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2,
})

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

// Counts of discrete items, as opposed to volume, weight, or length.
export function presentationUnits(description: string): number | null {
  const text = description.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
  const candidates = [
    ...text.matchAll(/(?:\bx\s*|[)\d]\s*x\s*)(\d{1,5})(?!\d|[.,]\d)(?!\s*(?:ml|cl|l|lt|litros?|g|gr|kg|mg|cm|mm|m)\b)/g),
    ...text.matchAll(/\b(?:bandejas?|cubetas?|cartones?|cajas?|paquetes?|packs?|canastas?|estuches?|bolsas?|sixpack)\s*(?:de\s*)?(\d{1,5})(?!\d)(?!\s*(?:ml|cl|l|lt|g|gr|kg|mg|cm|mm|m)\b)/g),
    ...text.matchAll(/\b(\d{1,5})\s*(?:unidades?|unds?|uds?|huevos?|piezas?)\b/g),
    ...text.matchAll(/\b(?:pet|nr|kit|pack)\s*\(\s*(\d{1,5})\s*\)/g),
  ].map(match => Number(match[1])).filter(count => count > 0)
  if (/\bmedia docena\b/.test(text)) candidates.push(6)
  else if (/\bdocena\b/.test(text)) candidates.push(12)
  if (/\bsixpack\b/.test(text)) candidates.push(6)
  const unique = [...new Set(candidates)]
  return unique.length === 1 ? unique[0] : null
}

export function invoicePresentationUnits(line: InvoiceProduct): number | null {
  // An explicitly printed total quantity has priority over a pack reference in the name.
  if (line.totalUnits != null && line.quantity && line.totalUnits % line.quantity === 0) {
    return line.totalUnits / line.quantity
  }
  if (line.isPackage && line.unitsPerPackage != null) return line.unitsPerPackage
  if (line.isPackage) return presentationUnits(line.description)
  return presentationUnits(line.description) ?? 1
}

export function configureInvoicePresentation(row: InvoiceRow, product?: Pick<Product, 'name' | 'variantName' | 'unit'>): InvoiceRow {
  if (row.sourcePackSize === undefined) return row
  const sourceSize = row.sourcePackSize
  const targetName = product ? [product.name, product.variantName].filter(Boolean).join(' ') : ''
  const targetSize = product
    ? presentationUnits(targetName) ??
      (sourceSize === 1 || (product.unit === 'UNIT' && !/\b(?:bandeja|cubeta|carton|caja|paquete|pack|canasta|estuche)\b/.test(normalize(targetName))) ? 1 : null)
    : 1
  // For a known individual product with no conversion, keep the simple line layout.
  if (sourceSize === 1 && targetSize === 1) {
    return { ...row, unitsPerPackage: undefined, inventoryPresentationSize: undefined }
  }
  return {
    ...row,
    unitsPerPackage: sourceSize == null ? '' : String(sourceSize),
    inventoryPresentationSize: targetSize == null ? '' : String(targetSize),
  }
}

function invoiceNameTokens(value: string) {
  return normalize(value)
    .replace(/\b(?:hys|head (?:and )?shoulders|h s)\b/g, 'head shoulders')
    .replace(/(\p{L})(\d)/gu, '$1 $2')
    .replace(/(\d)(\p{L})/gu, '$1 $2')
    .replace(/\b(?:mililitros?|mls)\b/g, 'ml')
    .replace(/\b(?:gramos?|grs?)\b/g, 'g')
    .replace(/\b(?:de|del|la|el|y|and|x)\b/g, ' ')
    .trim().split(/\s+/).filter(Boolean)
}

export function isSameInvoiceProductName(left: string, right: string) {
  const name = invoiceNameTokens(left).join(' ')
  return Boolean(name && name === invoiceNameTokens(right).join(' '))
}

const genericTokens = new Set(['ml', 'g', 'l', 'kg', 'pack', 'caja', 'unidad', 'unidades', 'promo', 'promocion'])

export function matchInvoiceProduct(line: InvoiceProduct, products: Product[]) {
  const barcode = normalizeCode(line.barcode)
  const sku = normalizeCode(line.sku)
  const codeMatches = products.filter(product =>
    (barcode && barcode === normalizeCode(product.barcode)) ||
    (sku && sku === normalizeCode(product.sku)),
  )
  const match = (matches: Product[]) => ({
    id: matches.length === 1 ? matches[0].id : '',
    candidateIds: matches.map(product => product.id),
  })
  if (codeMatches.length) return match(codeMatches)

  const tokens = invoiceNameTokens(line.description)
  const searchNames = [tokens, invoiceNameTokens(line.catalogSearchName ?? '')].map(parts =>
    [...new Set(parts.filter(token => /\p{L}/u.test(token) && !genericTokens.has(token)))],
  ).filter(parts => parts.length)
  if (!searchNames.length) return match([])

  const invoiceKey = tokens.join(' ')
  const entries = products.map(product => ({ product, tokens: invoiceNameTokens(product.name) }))
  const exact = entries.filter(entry => entry.tokens.join(' ') === invoiceKey)
  if (exact.length) return match(exact.map(entry => entry.product))

  // Similar names can denote different flavors, sizes or packs. Offer them in the picker for confirmation.
  const sourcePack = invoicePresentationUnits(line)
  const sizeTokens = sourcePack && sourcePack > 1 && line.catalogSearchName
    ? invoiceNameTokens(line.catalogSearchName)
    : tokens.filter(token => sourcePack === 1 || token !== String(sourcePack))
  const numbers = sizeTokens.filter(token => /^\d+$/.test(token))
  const candidates = entries.flatMap(({ product, tokens: candidate }) => {
    const targetPack = presentationUnits(product.name)
    const candidateNumbers = candidate.filter(token => /^\d+$/.test(token) && (targetPack === null || token !== String(targetPack)))
    if (numbers.length && candidateNumbers.length && numbers.some(number => !candidateNumbers.includes(number))) return []
    const score = Math.max(...searchNames.map(names => {
      const overlap = names.filter(name => candidate.some(token =>
        name === token || (name.length >= 4 && token.startsWith(name)),
      )).length
      return overlap && overlap / names.length >= 0.5 ? overlap / names.length + overlap / candidate.length : 0
    }))
    return score ? [{ id: product.id, score }] : []
  }).sort((left, right) => right.score - left.score)
  return { id: '', candidateIds: candidates.slice(0, 6).map(candidate => candidate.id) }
}

export function matchesInvoiceProductSearch(product: Product, query: string) {
  const terms = invoiceNameTokens(query)
  const text = invoiceNameTokens([product.name, product.sku, product.barcode, product.description].filter(Boolean).join(' '))
  const code = normalizeCode(query)
  return Boolean(code && [product.sku, product.barcode].some(value => normalizeCode(value).includes(code))) ||
    terms.every(term => text.some(token => token.includes(term)))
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
  const sourceQuantity = parseWholeQuantity(row.quantity)
  const packSize = row.unitsPerPackage === undefined ? 1 : parseWholeQuantity(row.unitsPerPackage)
  const inventorySize = row.inventoryPresentationSize === undefined ? 1 : parseWholeQuantity(row.inventoryPresentationSize)
  const quantity = sourceQuantity * packSize / inventorySize
  const baseCost = parseEditableDecimal(row.baseCost)
  const taxRate = row.taxRate.trim() ? parseEditableDecimal(row.taxRate) : 0
  const icoAmount = row.icoAmount?.trim() ? parseEditableDecimal(row.icoAmount) : 0
  const ibuaAmount = row.ibuaAmount?.trim() ? parseEditableDecimal(row.ibuaAmount) : 0
  const discountAmount = row.discountAmount?.trim() ? parseEditableDecimal(row.discountAmount) : 0
  const grossTotal = roundMonetaryAmount(baseCost * sourceQuantity)
  const baseTotal = roundMonetaryAmount(grossTotal - discountAmount)
  const vatAmount = roundMonetaryAmount(baseTotal * taxRate / 100)
  const lineTotal = roundMonetaryAmount(baseTotal + vatAmount + icoAmount + ibuaAmount)
  const unitCost = roundMonetaryAmount(lineTotal / quantity)
  const quantityValid = Number.isFinite(sourceQuantity)
  const conversionValid = Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 2_147_483_647
  const valid = conversionValid &&
    Number.isFinite(unitCost) && unitCost >= 0 && unitCost <= 99_999_999.99 &&
    taxRate >= 0 && taxRate <= 100 && Number.isFinite(icoAmount) && icoAmount >= 0 &&
    Number.isFinite(ibuaAmount) && ibuaAmount >= 0 && Number.isFinite(discountAmount) && discountAmount >= 0 && discountAmount <= grossTotal &&
    Number.isFinite(lineTotal) && lineTotal <= 99_999_999.99

  return { valid, quantityValid, conversionValid, sourceQuantity, packSize, inventorySize, quantity, unitCost, lineTotal, icoAmount, ibuaAmount, discountAmount, vatAmount }
}

function parseWholeQuantity(value: string) {
  const quantity = /^\d+$/.test(value.trim()) ? Number(value) : NaN
  return Number.isSafeInteger(quantity) && quantity > 0 && quantity <= 2_147_483_647 ? quantity : NaN
}

export function getInvoiceProductLinks(rows: InvoiceRow[]) {
  const chosen = new Map<string, Set<string>>()
  for (const { sourceKey, productId } of rows) {
    if (!sourceKey || !productId) continue
    const productIds = chosen.get(sourceKey) ?? new Set<string>()
    productIds.add(productId)
    chosen.set(sourceKey, productIds)
  }
  const pending = new Map<string, string>()
  for (const { sourceKey, productId, rememberProduct } of rows) {
    if (sourceKey && rememberProduct && chosen.get(sourceKey)?.size === 1) {
      pending.set(sourceKey, productId)
    }
  }
  return Array.from(pending, ([sourceKey, productId]) => ({ sourceKey, productId }))
}

export function getReviewedPurchase(rows: InvoiceRow[]) {
  const grouped = new Map<string, { quantity: number; total: number }>()
  let valid = rows.length > 0
  let quantity = 0
  let total = 0
  let icoTotal = 0
  let vatTotal = 0
  let ibuaTotal = 0
  let discountTotal = 0
  for (const row of rows) {
    const line = parseInvoiceRow(row)
    if (!line.valid || !row.productId) valid = false
    if (!line.valid) continue
    quantity += line.quantity
    total += line.lineTotal
    icoTotal += line.icoAmount
    ibuaTotal += line.ibuaAmount
    discountTotal += line.discountAmount
    vatTotal += line.vatAmount
    if (!row.productId) continue
    const group = grouped.get(row.productId) ?? { quantity: 0, total: 0 }
    group.quantity += line.quantity
    group.total += line.lineTotal
    grouped.set(row.productId, group)
  }

  const items = [...grouped].map(([productId, item]) => ({
    productId,
    quantity: item.quantity,
    unitCost: roundMonetaryAmount(item.total / item.quantity),
    lineTotal: roundMonetaryAmount(item.total),
  }))
  const hasDuplicates = grouped.size < rows.filter(row => row.productId).length

  return {
    valid: valid && items.every(item => item.quantity <= 2_147_483_647),
    items,
    quantity,
    total: roundMonetaryAmount(total),
    icoTotal: roundMonetaryAmount(icoTotal),
    ibuaTotal: roundMonetaryAmount(ibuaTotal),
    discountTotal: roundMonetaryAmount(discountTotal),
    vatTotal: roundMonetaryAmount(vatTotal),
    hasDuplicates,
  }
}

export function invoiceDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}
