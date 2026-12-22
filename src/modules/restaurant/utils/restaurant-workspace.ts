import type { Product } from '@/modules/products/types/product'
import type {
  RestaurantOrderItem,
  RestaurantOrderModifier,
  RestaurantTableOrder,
  RestaurantWorkspaceState,
} from '@/modules/restaurant/types/restaurant'

const defaultZoneNames = [
  'Sala principal',
  'Segundo piso',
  'Tercer piso',
  'Terraza',
  'Afuera',
]

const defaultModifierGroups: Array<{
  title: string
  options: RestaurantOrderModifier[]
}> = [
  {
    title: 'Adiciones',
    options: [
      { id: 'sauce', label: 'Salsa extra', amount: 0, kind: 'ADD' },
      { id: 'protein', label: 'Proteina adicional', amount: 5000, kind: 'ADD' },
      { id: 'drink', label: 'Bebida pequena', amount: 3000, kind: 'ADD' },
    ],
  },
  {
    title: 'Sin ingredientes',
    options: [
      { id: 'no-rice', label: 'Sin arroz', amount: 0, kind: 'REMOVE' },
      { id: 'no-onion', label: 'Sin cebolla', amount: 0, kind: 'REMOVE' },
      { id: 'no-sauce', label: 'Sin salsa', amount: 0, kind: 'REMOVE' },
    ],
  },
]

export const restaurantPaymentMethods = [
  { value: 'CASH', label: 'Efectivo' },
  { value: 'CARD', label: 'Tarjeta' },
  { value: 'TRANSFER', label: 'Transferencia bancaria' },
  { value: 'DIGITAL_WALLET', label: 'Nequi / Daviplata' },
  { value: 'BANK_DEPOSIT', label: 'Consignación bancaria' },
  { value: 'OTHER', label: 'Otro' },
] as const

export function getDefaultModifierGroups() {
  return defaultModifierGroups
}

export function getRestaurantModifierGroups(options: RestaurantOrderModifier[]) {
  return [
    { title: 'Adiciones', options: options.filter(option => option.kind === 'ADD') },
    { title: 'Sin ingredientes', options: options.filter(option => option.kind === 'REMOVE') },
  ].filter(group => group.options.length > 0)
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function createRestaurantOrderItem(
  product: Product,
  quantity = 1,
): RestaurantOrderItem {
  return {
    id: createId('item'),
    productId: product.id,
    productName: product.name,
    unitPrice: product.price,
    quantity,
    note: '',
    modifiers: [],
  }
}

export function calculateOrderItemUnitPrice(item: RestaurantOrderItem) {
  const modifierTotal = item.modifiers.reduce((total, modifier) => {
    if (modifier.kind === 'REMOVE') {
      return total - modifier.amount
    }

    return total + modifier.amount
  }, 0)

  return Math.max(item.unitPrice + modifierTotal, 0)
}

export function calculateOrderItemTotal(item: RestaurantOrderItem) {
  return calculateOrderItemUnitPrice(item) * item.quantity
}

export function calculateOrderSubtotal(items: RestaurantOrderItem[]) {
  return items.reduce((total, item) => total + calculateOrderItemTotal(item), 0)
}

export function buildSaleItemsFromOrderItems(
  items: RestaurantOrderItem[],
  extraAmount = 0,
) {
  const groupedItems = new Map<
    string,
    { productId: string; quantity: number; total: number }
  >()
  const orderSubtotal = calculateOrderSubtotal(items)

  for (const item of items) {
    const currentItem = groupedItems.get(item.productId)

    if (!currentItem) {
      groupedItems.set(item.productId, {
        productId: item.productId,
        quantity: item.quantity,
        total: calculateOrderItemTotal(item),
      })
      continue
    }

    currentItem.quantity += item.quantity
    currentItem.total += calculateOrderItemTotal(item)
  }

  let allocatedCents = 0
  let cumulativeSubtotal = 0
  const extraCents = Math.round(extraAmount * 100)
  return [...groupedItems.values()].map((item) => {
    cumulativeSubtotal += item.total
    const cumulativeExtra = orderSubtotal > 0
      ? Math.round((cumulativeSubtotal / orderSubtotal) * extraCents)
      : 0
    const totalCents = Math.max(0, Math.round(item.total * 100) + cumulativeExtra - allocatedCents)
    allocatedCents = cumulativeExtra
    const unitPriceCents = Math.ceil(totalCents / item.quantity)
    const roundingDiscount = unitPriceCents * item.quantity - totalCents
    return {
      productId: item.productId,
      quantity: item.quantity,
      unitPriceOverride: unitPriceCents / 100,
      ...(roundingDiscount > 0 ? { discountOverride: roundingDiscount / 100 } : {}),
    }
  })
}

export function createDefaultRestaurantWorkspace(): RestaurantWorkspaceState {
  const zones = defaultZoneNames.map((name, index) => ({
    id: `zone-${index + 1}`,
    name,
    sortOrder: index,
  }))

  const tables = Array.from({ length: 14 }, (_, index) => ({
    id: `table-${index + 1}`,
    zoneId: zones[0].id,
    name: `Mesa ${index + 1}`,
    sortOrder: index,
  }))

  return {
    zones,
    tables,
    orders: {},
  }
}

export function createEmptyTableOrder(input: {
  tableId: string
  employeeId: string
  employeeName: string
  guestCount: number
  comment: string
}): RestaurantTableOrder {
  const now = new Date().toISOString()

  return {
    tableId: input.tableId,
    status: 'OPEN',
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    guestCount: input.guestCount,
    comment: input.comment,
    items: [],
    openedAt: now,
    updatedAt: now,
  }
}

export function touchTableOrder(order: RestaurantTableOrder) {
  return {
    ...order,
    updatedAt: new Date().toISOString(),
  }
}
