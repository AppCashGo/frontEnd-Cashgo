import type { SalePaymentMethod } from '@/modules/sales/types/sale'

export type RestaurantTableStatus = 'OPEN' | 'CLOSED'

export type RestaurantZone = {
  id: string
  name: string
  sortOrder: number
}

export type RestaurantTable = {
  id: string
  zoneId: string
  name: string
  sortOrder: number
}

export type RestaurantOrderModifier = {
  id: string
  label: string
  amount: number
  kind: 'ADD' | 'REMOVE'
}

export type RestaurantOrderItem = {
  id: string
  productId: string
  productName: string
  unitPrice: number
  quantity: number
  note: string
  modifiers: RestaurantOrderModifier[]
}

export type RestaurantTableOrder = {
  tableId: string
  status: Extract<RestaurantTableStatus, 'OPEN'>
  employeeId: string
  employeeName: string
  guestCount: number
  comment: string
  items: RestaurantOrderItem[]
  openedAt: string
  updatedAt: string
}

export type RestaurantWorkspaceState = {
  zones: RestaurantZone[]
  tables: RestaurantTable[]
  orders: Record<string, RestaurantTableOrder>
}

export type RestaurantTableOrderInput = Omit<
  RestaurantTableOrder,
  'status' | 'updatedAt'
> & {
  updatedAt?: string
  expectedUpdatedAt?: string | null
}

export type DeliveryOrderStatus =
  | 'NEW'
  | 'PREPARING'
  | 'ON_ROUTE'
  | 'DELIVERED'
  | 'CANCELLED'

export type DeliveryOrderSource =
  | 'PHONE'
  | 'WHATSAPP'
  | 'INSTAGRAM'
  | 'ON_SITE'
  | 'RAPPI'
  | 'DIDI_FOOD'
  | 'OWN_DELIVERY'

export type DeliveryOrder = {
  id: string
  status: DeliveryOrderStatus
  source: DeliveryOrderSource
  customerId: string
  customerName: string
  phone: string
  address: string
  paymentMethod: SalePaymentMethod
  deliveryFee: number
  discountAmount: number
  tipAmount: number
  notes: string
  items: RestaurantOrderItem[]
  createdAt: string
  updatedAt: string
}

export type CreateDeliveryOrderInput = Omit<
  DeliveryOrder,
  'id' | 'status' | 'createdAt' | 'updatedAt'
> & {
  status?: DeliveryOrderStatus
}

export type UpdateDeliveryOrderInput = Partial<
  Omit<DeliveryOrder, 'id' | 'createdAt' | 'updatedAt'>
>
