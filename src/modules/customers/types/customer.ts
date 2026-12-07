export type CustomerSummary = {
  id: string
  name: string
  email: string | null
  phone: string | null
  avatarUrl: string | null
  documentType: string | null
  documentNumber: string | null
  address: string | null
  notes: string | null
  balance: number
  overdueBalance: number
  oldestOverdueDays?: number
  currentBalance: number
  overdue1To30Balance: number
  overdue31To60Balance: number
  overdueOver60Balance: number
  undatedBalance: number
  overdueReceivablesCount: number
  openReceivablesCount: number
  nextDueDate: string | null
  purchaseCount: number
  lastPurchaseAt: string | null
  createdAt: string
  updatedAt: string
}

export type CustomerPurchaseHistoryItem = {
  saleId: string
  saleNumber: string
  status: string
  total: number
  createdAt: string
  itemCount: number
  products: CustomerPurchaseHistoryProduct[]
}

export type CustomerPurchaseHistoryProduct = {
  productId: string
  name: string
  sku: string | null
  imageUrl?: string | null
  quantity: number
  unitPrice: number
  subtotal: number
}

export type CustomerPaymentMethod =
  | 'CASH'
  | 'CARD'
  | 'TRANSFER'
  | 'DIGITAL_WALLET'
  | 'BANK_DEPOSIT'
  | 'CREDIT'
  | 'OTHER'

export type CustomerReceivablePayment = {
  id: string
  paymentBatchId: string | null
  paymentOrigin: string | null
  amount: number
  method: CustomerPaymentMethod
  reference: string | null
  notes: string | null
  createdAt: string
}

export type CustomerReceivablePaymentReport = {
  id: string
  amount: number
  method: CustomerPaymentMethod
  reference: string | null
  notes: string | null
  proofUrl: string
  status: 'PENDING' | 'REVIEWING' | 'APPROVED' | 'REJECTED'
  reviewNote: string | null
  createdAt: string
}

export type CustomerReceivableCollectionActivity = {
  id: string
  type: 'REMINDER' | 'PAYMENT_PROMISE' | 'NOTE'
  channel: 'WHATSAPP' | 'EMAIL' | 'COPY' | 'MANUAL' | null
  promisedAmount: number | null
  promisedDate: string | null
  promiseStatus: CustomerPromiseStatus | null
  resolvedAt: string | null
  deliveryStatus: 'PREPARED' | 'SENT' | 'FAILED' | null
  deliveryError: string | null
  deliveredAt: string | null
  notes: string | null
  createdByUserId: string | null
  createdByName: string | null
  createdAt: string
}

export type CustomerPromiseStatus =
  | 'PENDING'
  | 'FULFILLED'
  | 'BROKEN'
  | 'CANCELLED'

export type CustomerCollectionAgendaPromise = {
  id: string
  receivableId: string
  customerId: string
  customerName: string
  customerPhone: string | null
  saleNumber: string
  balance: number
  promisedAmount: number | null
  promisedDate: string | null
  status: CustomerPromiseStatus | null
  notes: string | null
  createdByName: string | null
  createdAt: string
  resolvedAt: string | null
}

export type CustomerPendingReminder = {
  receivableId: string
  customerId: string
  customerName: string
  customerPhone: string | null
  saleNumber: string
  balance: number
  dueDate: string | null
  lastReminderAt: string | null
}

export type CustomerCollectionAgenda = {
  deliveryCapabilities: {
    email: boolean
  }
  summary: {
    upcoming: number
    dueToday: number
    broken: number
    fulfilled: number
    remindersPending: number
  }
  promises: CustomerCollectionAgendaPromise[]
  remindersPending: CustomerPendingReminder[]
}

export type CustomerReminderEmailInput = {
  message: string
}

export type CustomerReceivable = {
  id: string
  saleId: string
  saleNumber: string
  saleDate: string
  amount: number
  paidAmount: number
  balance: number
  dueDate: string | null
  status: string
  notes: string | null
  createdAt: string
  payments: CustomerReceivablePayment[]
  paymentReports: CustomerReceivablePaymentReport[]
  collectionActivities: CustomerReceivableCollectionActivity[]
}

export type CustomerPaymentReportReviewInput = {
  approved: boolean
  cashRegisterId?: string
  note?: string
}

export type CustomerDetail = CustomerSummary & {
  purchaseHistory: CustomerPurchaseHistoryItem[]
  receivables: CustomerReceivable[]
}

export type CustomerMutationInput = {
  name: string
  email?: string | null
  phone?: string | null
  documentType?: string | null
  documentNumber?: string | null
  address?: string | null
  notes?: string | null
  balance?: number
}

export type CustomerPaymentInput = {
  amount: number
  method: CustomerPaymentMethod
  cashRegisterId?: string
  reference?: string
  notes?: string
}

export type CustomerOldestPaymentInput = CustomerPaymentInput & {
  expectedOutstandingBalance?: number
}

export type CustomerPaymentMethodCorrectionInput = {
  method?: CustomerPaymentMethod
  reason: string
  applyToBatch?: boolean
  paymentOrigin?: string | null
}

export type CustomerPaymentAllocation = {
  paymentId: string
  receivableId: string
  saleId: string
  saleNumber: string
  amount: number
  remainingBalance: number
  status: string
}

export type CustomerOldestPaymentResult = {
  customerId: string
  amount: number
  allocations: CustomerPaymentAllocation[]
}

export type CustomerReceivableTermsInput = {
  dueDate: string | null
  notes: string | null
}

export type CustomerCollectionActivityInput = {
  type: 'REMINDER' | 'PAYMENT_PROMISE' | 'NOTE'
  channel?: 'WHATSAPP' | 'EMAIL' | 'COPY' | 'MANUAL'
  promisedAmount?: number
  promisedDate?: string
  notes?: string
}
