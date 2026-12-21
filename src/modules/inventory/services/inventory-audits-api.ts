import {
  getBlob,
  getJson,
  patchJson,
  postJson,
} from '@/shared/services/api-client'

export const auditReasons = {
  COUNT_ERROR: 'Error de conteo o registro',
  LOSS: 'Pérdida o faltante',
  DAMAGE: 'Producto dañado',
  EXPIRED: 'Producto vencido',
  UNRECORDED_ENTRY: 'Entrada sin registrar',
  UNRECORDED_EXIT: 'Salida sin registrar',
  OTHER: 'Otra causa',
}

export type AuditReason = keyof typeof auditReasons
export type AuditStatus = 'DRAFT' | 'COMPLETED' | 'CANCELLED'
export type AuditSummary = {
  id: number
  title: string
  scopeLabel: string
  categoryId: number | null
  blind: boolean
  status: AuditStatus
  revision: number
  createdAt: string
  updatedAt: string
  closedAt: string | null
  createdByName: string
  closedByName: string | null
  productCount: number
  countedCount: number
  adjustedCount: number
  unchangedCount: number
  totalDifference: number
  shortageValue: number
  surplusValue: number
  netValue: number
}

export type AuditItem = {
  productId: number
  name: string
  sku: string | null
  barcode: string | null
  categoryName: string | null
  expectedStock: number
  currentStock: number | null
  countedStock: number | null
  countedAt: string | null
  countedByName: string | null
  classification: AuditReason | null
  note: string | null
  unitCost: number
  difference: number | null
  hasMovement: boolean
  lastMovement?: { type: string; quantity: number; createdAt: string } | null
  unavailable: boolean
  recounts: Array<{
    at: string
    by: string
    previousExpectedStock: number
    previousCountedStock: number | null
    refreshedStock: number
  }>
}

export type InventoryAudit = AuditSummary & { items: AuditItem[] }
export type AuditLineInput = {
  productId: number
  countedStock: number | null
  classification: AuditReason | null
  note: string | null
}

const route = '/inventory/audits'
export const inventoryAuditsQueryKey = ['inventory', 'audits'] as const

export const listInventoryAudits = () => getJson<AuditSummary[]>(route)
export const getInventoryAudit = (id: number) =>
  getJson<InventoryAudit>(`${route}/${id}`)

export const createInventoryAudit = (input: {
  title: string
  categoryId?: number
  blind: boolean
}) => postJson<InventoryAudit, typeof input>(route, input)

export const saveInventoryAudit = (
  id: number,
  revision: number,
  items: AuditLineInput[],
) =>
  patchJson<InventoryAudit, { revision: number; items: AuditLineInput[] }>(
    `${route}/${id}`,
    { revision, items },
  )

export const recountInventoryAudit = (
  id: number,
  revision: number,
  productIds: number[],
) =>
  postJson<InventoryAudit, { revision: number; productIds: number[] }>(
    `${route}/${id}/recount`,
    { revision, productIds },
  )

export const completeInventoryAudit = (
  id: number,
  revision: number,
  allowPartial: boolean,
) =>
  postJson<InventoryAudit, { revision: number; allowPartial: boolean }>(
    `${route}/${id}/complete`,
    { revision, allowPartial },
  )

export const cancelInventoryAudit = (id: number, revision: number) =>
  postJson<InventoryAudit, { revision: number }>(`${route}/${id}/cancel`, {
    revision,
  })

export const downloadInventoryAuditPdf = (id: number) =>
  getBlob(`${route}/${id}/pdf`, { accept: 'application/pdf' })
