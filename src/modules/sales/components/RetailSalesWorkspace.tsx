import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import type { ComponentProps, ReactNode } from 'react'
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle,
  Camera,
  CreditCard,
  Ellipsis,
  LayoutGrid,
  History,
  Layers3,
  PackagePlus,
  Pause,
  Plus,
  ReceiptText,
  ScanBarcode,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  Wallet,
} from 'lucide-react'
import type { CashRegisterDrawerMode } from '@/modules/cash-register/components/CashRegisterSessionDrawer'
import { CashRegisterFlowDrawer } from '@/modules/cash-register/components/CashRegisterFlowDrawer'
import { useCurrentCashRegisterQuery } from '@/modules/cash-register/hooks/use-cash-register-query'
import { QuickCreateCustomerDrawer } from '@/modules/customers/components/QuickCreateCustomerDrawer'
import { useCustomersQuery } from '@/modules/customers/hooks/use-customers-query'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusiness, getActiveBusinessCategory, getActiveBusinessRole } from '@/modules/auth/utils/get-active-business'
import type { CustomerSummary } from '@/modules/customers/types/customer'
import {
  useCreateExpenseMutation,
  useExpenseCategoriesQuery,
} from '@/modules/expenses/hooks/use-expenses-query'
import type {
  ExpensePaymentMethod,
  ExpenseStatus,
} from '@/modules/expenses/types/expense'
import { useInventoryCategoriesQuery } from '@/modules/inventory/hooks/use-inventory-query'
import {
  useProductsQuery,
  useUpdateProductFavoriteMutation,
} from '@/modules/products/hooks/use-products-query'
import type { Product } from '@/modules/products/types/product'
import { matchesProductSearch } from '@/modules/products/utils/matches-product-search'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import {
  canSellProductQuantity,
  getProductAvailabilityLabel,
  getProductSaleAvailability,
} from '@/modules/products/utils/product-sale-availability'
import { useSuppliersQuery } from '@/modules/suppliers/hooks/use-suppliers-query'
import {
  useCreateSaleMutation,
  useSalesQuery,
} from '@/modules/sales/hooks/use-create-sale-mutation'
import { useSaleCart } from '@/modules/sales/hooks/use-sale-cart'
import { SalesHistoryDrawer } from '@/modules/sales/components/SalesHistoryDrawer'
import { SalesBusinessMark, SalesPaymentIcon, SalesProductPhoto } from '@/modules/sales/components/SalesVisuals'
import { CheckoutInvoiceOption } from '@/modules/sales/components/CheckoutInvoiceOption'
import { getCheckoutInvoiceIssue, isInvoiceCashPaymentSupported, useCheckoutInvoice, type CheckoutInvoiceProgress } from '@/modules/sales/hooks/use-checkout-invoice'
import { SaleCompletionActions } from '@/modules/sales/components/SaleCompletionActions'
import { OfflineSalesQueuePanel } from '@/modules/sales/components/OfflineSalesQueuePanel'
import { SaleQuantityInput } from '@/modules/sales/components/SaleQuantityInput'
import { ProductCategoryFilter } from '@/modules/sales/components/ProductCategoryFilter'
import {
  HeldSalesDrawer,
  HoldSaleModal,
} from '@/modules/sales/components/HeldSalesDrawer'
import {
  useCancelHeldSaleMutation,
  useCreateHeldSaleMutation,
  useHeldSalesQuery,
  useRegisterHeldSaleShortagesMutation,
  useUpdateHeldSaleMutation,
} from '@/modules/sales/hooks/use-held-sales-query'
import type { HeldSale } from '@/modules/sales/types/held-sale'
import type {
  CreateSaleInput,
  SalePaymentMethod,
  SaleReceipt,
} from '@/modules/sales/types/sale'
import { useNetworkStatus } from '@/modules/sales/hooks/use-network-status'
import { useOfflineSales } from '@/modules/sales/hooks/use-offline-sales'
import { createSaleIdempotencyKey } from '@/modules/sales/services/sales-api'
import { queueOfflineSale } from '@/modules/sales/services/offline-sales-queue'
import { useBusinessSettingsQuery } from '@/modules/settings/hooks/use-settings-query'
import { routePaths } from '@/routes/route-paths'
import { getModuleNavigationRoutes } from '@/routes/module-navigation-routes'
import retailStyles from '@/shared/components/retail/RetailUI.module.css'
import { RetailEmptyState } from '@/shared/components/retail/RetailEmptyState'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import saleConfirmedMotion from '@/shared/assets/animations/cashgo-sale-confirmed.webp'
import saleConfirmedStill from '@/shared/assets/animations/cashgo-sale-confirmed-still.webp'
import { AppButton } from '@/shared/components/ui/AppButton'
import { SideDrawer } from '@/shared/components/ui/SideDrawer'
import {
  getTodayDateInput,
  toDateOnlyRequestDate,
  toOperationDateTime,
} from '@/shared/utils/date-input'
import { formatCurrency } from '@/shared/utils/format-currency'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { ApiError, resolveApiAssetUrl } from '@/shared/services/api-client'
import { isCashSessionRequiredError } from '@/modules/cash-register/utils/is-cash-session-required-error'
import { BarcodeScannerModal } from '@/shared/barcode/BarcodeScannerModal'
import { normalizeBarcode } from '@/shared/barcode/normalize-barcode'
import { useHardwareBarcodeScanner } from '@/shared/barcode/use-hardware-barcode-scanner'
import {
  COLLECTED_PAYMENT_METHOD_OPTIONS,
  getSharedPaymentMethodLabel,
} from '@/shared/payments/payment-methods'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { isTeamManagementRole } from '@/shared/constants/user-roles'
import { PosAmount } from './PosAmount'
import { PosCatalogLoading, PosCatalogTile } from './PosCatalogTile'
import styles from './RetailSalesWorkspace.module.css'
import pos from './PointOfSaleLayout.module.css'

type RetailStep = 'CATALOG' | 'PAYMENT'
type PendingCashIntent =
  | 'POS_ENTRY'
  | 'CATALOG_CHECKOUT'
  | 'QUICK_SALE'
  | 'QUICK_EXPENSE'
  | 'SALES_HISTORY'
  | null
type RetailSettlement = 'PAID' | 'CREDIT'
type QuickCustomerTarget = 'CATALOG' | 'QUICK_SALE'
type RetailPaymentOption =
  | 'CASH'
  | 'CARD'
  | 'TRANSFER'
  | 'DIGITAL_WALLET'
  | 'BANK_DEPOSIT'
  | 'OTHER'
type CatalogPaymentSplit = {
  id: string
  amountInput: string
  paymentOption: RetailPaymentOption
}
type ProductSortOption =
  | 'NAME_ASC'
  | 'NAME_DESC'
  | 'STOCK_ASC'
  | 'STOCK_DESC'
  | 'SALES_ASC'
  | 'SALES_DESC'
  | 'CREATED_ASC'
  | 'CREATED_DESC'
  | 'PRICE_ASC'
  | 'PRICE_DESC'

type QuickSaleFormState = {
  settlement: RetailSettlement
  saleDate: string
  dueDate: string
  amountInput: string
  initialPayments: CatalogPaymentSplit[]
  customerId: string
  paymentOption: RetailPaymentOption
  note: string
}

type QuickExpenseFormState = {
  status: ExpenseStatus
  expenseDate: string
  categoryId: string
  amountInput: string
  concept: string
  supplierId: string
  paymentOption: RetailPaymentOption
  note: string
}

type SaleTaxBreakdown = {
  key: string
  label: string
  rate: number
  baseAmount: number
  taxAmount: number
}

type SaleCartFinancials = {
  grossSubtotal: number
  subtotalBeforeTax: number
  discountTotal: number
  totalTaxes: number
  total: number
  breakdown: SaleTaxBreakdown[]
}

type CatalogProductEntry = {
  id: string
  name: string
  products: Product[]
  representative: Product
}

type DrawerShellProps = {
  title: string
  subtitle?: string
  icon?: ReactNode
  onClose: () => void
  children: ReactNode
}

const createCustomerSelectValue = '__CREATE_CUSTOMER__'

const paymentOptions = COLLECTED_PAYMENT_METHOD_OPTIONS as Array<{
  value: RetailPaymentOption
  label: string
}>

let creditPaymentSequence = 0

function createCreditInitialPayment(
  paymentOption: RetailPaymentOption = 'CASH',
): CatalogPaymentSplit {
  creditPaymentSequence += 1

  return {
    id: `credit-initial-payment-${creditPaymentSequence}`,
    amountInput: '',
    paymentOption,
  }
}

function CreditInitialPaymentsEditor({
  payments,
  onChange,
}: {
  payments: CatalogPaymentSplit[]
  onChange: (payments: CatalogPaymentSplit[]) => void
}) {
  return (
    <div className={styles.creditPaymentsEditor}>
      <div className={styles.creditPaymentsHeading}>
        <div>
          <strong>Abono inicial</strong>
          <span>Opcional · puedes combinar varios medios</span>
        </div>
        <span>{payments.length} {payments.length === 1 ? 'medio' : 'medios'}</span>
      </div>

      <div className={styles.creditPaymentLines}>
        {payments.map((payment, index) => (
          <div className={styles.creditPaymentLine} key={payment.id}>
            <span className={styles.creditPaymentLineNumber}>{index + 1}</span>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Monto</span>
              <span className={styles.creditAmountInput}>
                <span aria-hidden="true">$</span>
                <input
                  className={styles.input}
                  inputMode="decimal"
                  placeholder="0"
                  type="text"
                  value={payment.amountInput}
                  onBlur={() =>
                    onChange(
                      payments.map((currentPayment) =>
                        currentPayment.id === payment.id
                          ? {
                              ...currentPayment,
                              amountInput: formatEditableNumber(
                                parseAmountInput(currentPayment.amountInput),
                              ),
                            }
                          : currentPayment,
                      ),
                    )
                  }
                  onChange={(event) =>
                    onChange(
                      payments.map((currentPayment) =>
                        currentPayment.id === payment.id
                          ? { ...currentPayment, amountInput: event.target.value }
                          : currentPayment,
                      ),
                    )
                  }
                />
              </span>
            </label>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>Medio</span>
              <SearchableSelect
                className={styles.select}
                value={payment.paymentOption}
                onChange={(event) =>
                  onChange(
                    payments.map((currentPayment) =>
                      currentPayment.id === payment.id
                        ? {
                            ...currentPayment,
                            paymentOption: event.target.value as RetailPaymentOption,
                          }
                        : currentPayment,
                    ),
                  )
                }
              >
                {paymentOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            {payments.length > 1 ? (
              <button
                aria-label={`Eliminar abono ${index + 1}`}
                className={styles.removeCreditPaymentButton}
                type="button"
                onClick={() =>
                  onChange(payments.filter((currentPayment) => currentPayment.id !== payment.id))
                }
              >
                <Trash2 aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {payments.length < 6 ? (
        <button
          className={styles.addCreditPaymentButton}
          type="button"
          onClick={() => onChange([...payments, createCreditInitialPayment('DIGITAL_WALLET')])}
        >
          <Plus aria-hidden="true" /> Agregar otro medio de pago
        </button>
      ) : null}
      <span className={styles.fieldHint}>
        Ejemplo: $25.000 en efectivo y $10.000 por Nequi / Daviplata.
      </span>
    </div>
  )
}

const paymentSplitOptions = ['1', '2', '3', '4', '5', '6', 'Otro'] as const
type PaymentSplitOption = (typeof paymentSplitOptions)[number]
const changeCalculatorQuickAmounts = [1000, 2000, 5000, 10000] as const
const defaultSortOption: ProductSortOption = 'NAME_ASC'
const PRODUCT_PAGE_SIZE = 48
let cashRegisterAudioContext: AudioContext | null = null

const productSortSections: Array<{
  title: string
  options: Array<{
    value: ProductSortOption
    label: string
  }>
}> = [
  {
    title: 'Por stock',
    options: [
      { value: 'STOCK_ASC', label: 'Menos stock' },
      { value: 'STOCK_DESC', label: 'Más stock' },
    ],
  },
  {
    title: 'Por ventas (últimos 30 días)',
    options: [
      { value: 'SALES_ASC', label: 'Menos vendidos' },
      { value: 'SALES_DESC', label: 'Más vendidos' },
    ],
  },
  {
    title: 'Por nombre',
    options: [
      { value: 'NAME_ASC', label: 'Nombre A-Z' },
      { value: 'NAME_DESC', label: 'Nombre Z-A' },
    ],
  },
  {
    title: 'Por fecha de creación',
    options: [
      { value: 'CREATED_ASC', label: 'Más antiguo' },
      { value: 'CREATED_DESC', label: 'Más reciente' },
    ],
  },
  {
    title: 'Por precio',
    options: [
      { value: 'PRICE_ASC', label: 'Más bajo' },
      { value: 'PRICE_DESC', label: 'Más alto' },
    ],
  },
]

function createDefaultQuickSaleState(): QuickSaleFormState {
  return {
    settlement: 'PAID',
    saleDate: getTodayDateInput(),
    dueDate: '',
    amountInput: '',
    initialPayments: [createCreditInitialPayment()],
    customerId: '',
    paymentOption: 'CASH',
    note: '',
  }
}

function createDefaultQuickExpenseState(): QuickExpenseFormState {
  return {
    status: 'PAID',
    expenseDate: getTodayDateInput(),
    categoryId: '',
    amountInput: '',
    concept: '',
    supplierId: '',
    paymentOption: 'CASH',
    note: '',
  }
}

function getProductSoldUnitsLast30Days(
  saleHistory: SaleReceipt[],
  productId: string,
) {
  const cutoffDate = Date.now() - 1000 * 60 * 60 * 24 * 30

  return saleHistory.reduce((totalSoldUnits, sale) => {
    if (
      sale.status === 'CANCELLED' ||
      new Date(sale.createdAt).getTime() < cutoffDate
    ) {
      return totalSoldUnits
    }

    return (
      totalSoldUnits +
      sale.items
        .filter((item) => item.productId === productId)
        .reduce((subtotal, item) => subtotal + item.quantity, 0)
    )
  }, 0)
}

function sortProductsForRetail(
  firstProduct: Product,
  secondProduct: Product,
  option: ProductSortOption,
  saleHistory: SaleReceipt[],
) {
  switch (option) {
    case 'NAME_DESC':
      return secondProduct.name.localeCompare(firstProduct.name)
    case 'STOCK_ASC':
      return firstProduct.stock - secondProduct.stock
    case 'STOCK_DESC':
      return secondProduct.stock - firstProduct.stock
    case 'SALES_ASC':
      return (
        getProductSoldUnitsLast30Days(saleHistory, firstProduct.id) -
        getProductSoldUnitsLast30Days(saleHistory, secondProduct.id)
      )
    case 'SALES_DESC':
      return (
        getProductSoldUnitsLast30Days(saleHistory, secondProduct.id) -
        getProductSoldUnitsLast30Days(saleHistory, firstProduct.id)
      )
    case 'CREATED_ASC':
      return (
        new Date(firstProduct.createdAt).getTime() -
        new Date(secondProduct.createdAt).getTime()
      )
    case 'CREATED_DESC':
      return (
        new Date(secondProduct.createdAt).getTime() -
        new Date(firstProduct.createdAt).getTime()
      )
    case 'PRICE_ASC':
      return firstProduct.price - secondProduct.price
    case 'PRICE_DESC':
      return secondProduct.price - firstProduct.price
    default:
      return firstProduct.name.localeCompare(secondProduct.name)
  }
}

function parseAmountInput(value: string) {
  const cleanedValue = value.trim().replace(/\$/g, '').replace(/\s/g, '')
  const hasComma = cleanedValue.includes(',')
  const hasDot = cleanedValue.includes('.')
  const lastCommaIndex = cleanedValue.lastIndexOf(',')
  const lastDotIndex = cleanedValue.lastIndexOf('.')
  let normalizedValue = cleanedValue

  if (hasComma && hasDot) {
    normalizedValue =
      lastCommaIndex > lastDotIndex
        ? cleanedValue.replace(/\./g, '').replace(',', '.')
        : cleanedValue.replace(/,/g, '')
  } else if (hasComma) {
    normalizedValue = cleanedValue.replace(',', '.')
  } else if (hasDot) {
    const dotSegments = cleanedValue.split('.')
    const looksLikeThousands =
      dotSegments.length > 1 &&
      dotSegments.slice(1).every((segment) => segment.length === 3)
    normalizedValue = looksLikeThousands
      ? cleanedValue.replace(/\./g, '')
      : cleanedValue
  }

  const parsedValue = Number(normalizedValue)

  return Number.isFinite(parsedValue) ? Math.max(parsedValue, 0) : 0
}

function clamp(value: number, minValue: number, maxValue: number) {
  return Math.min(Math.max(value, minValue), maxValue)
}

function formatEditableNumber(value: number) {
  if (Number.isInteger(value)) {
    return value.toString()
  }

  return value.toFixed(2).replace(/\.?0+$/, '')
}

function escapeReceiptHtml(value: string | number) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const replacements: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }

    return replacements[character] ?? character
  })
}

function getPaymentSplitNumber(option: PaymentSplitOption) {
  if (option === 'Otro') {
    return 1
  }

  return Number(option)
}

function splitPaymentAmount(totalAmount: number, paymentCount: number) {
  const safePaymentCount = Math.max(paymentCount, 1)
  const totalCents = Math.round(Math.max(totalAmount, 0) * 100)
  const baseCents = Math.floor(totalCents / safePaymentCount)
  const remainderCents = totalCents - baseCents * safePaymentCount

  return Array.from({ length: safePaymentCount }, (_, index) => {
    const amountCents =
      index === safePaymentCount - 1
        ? baseCents + remainderCents
        : baseCents

    return amountCents / 100
  })
}

function createCatalogPaymentSplits(
  paymentCount: number,
  totalAmount: number,
  currentSplits: CatalogPaymentSplit[] = [],
  fallbackPaymentOption: RetailPaymentOption = 'CASH',
): CatalogPaymentSplit[] {
  return splitPaymentAmount(totalAmount, paymentCount).map((amount, index) => ({
    id: currentSplits[index]?.id ?? `catalog-payment-${index + 1}`,
    amountInput: formatEditableNumber(amount),
    paymentOption: currentSplits[index]?.paymentOption ?? fallbackPaymentOption,
  }))
}

function normalizeOptionalText(value: string) {
  const trimmedValue = value.trim()

  return trimmedValue.length > 0 ? trimmedValue : undefined
}

function getPaymentOptionLabel(option: RetailPaymentOption) {
  return getSharedPaymentMethodLabel(option)
}

function getCashRegisterAudioContext() {
  if (typeof window === 'undefined') {
    return null
  }

  const audioWindow = window as Window & {
    webkitAudioContext?: typeof AudioContext
  }
  const AudioContextConstructor =
    (typeof AudioContext !== 'undefined' ? AudioContext : undefined) ??
    audioWindow.webkitAudioContext

  if (!AudioContextConstructor) {
    return null
  }

  if (!cashRegisterAudioContext || cashRegisterAudioContext.state === 'closed') {
    cashRegisterAudioContext = new AudioContextConstructor()
  }

  return cashRegisterAudioContext
}

function scheduleCashRegisterTone(
  audioContext: AudioContext,
  startTime: number,
  frequency: number,
  duration: number,
  type: OscillatorType,
  volume: number,
) {
  const oscillator = audioContext.createOscillator()
  const gain = audioContext.createGain()

  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequency, startTime)
  gain.gain.setValueAtTime(0.0001, startTime)
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration)

  oscillator.connect(gain)
  gain.connect(audioContext.destination)
  oscillator.start(startTime)
  oscillator.stop(startTime + duration + 0.03)
}

function prepareCashRegisterSound() {
  const audioContext = getCashRegisterAudioContext()

  if (!audioContext || audioContext.state !== 'suspended') {
    return
  }

  void audioContext.resume().catch(() => undefined)
}

function playCashRegisterSound() {
  const audioContext = getCashRegisterAudioContext()

  if (!audioContext) {
    return
  }

  const playSequence = () => {
    const startTime = audioContext.currentTime + 0.02

    scheduleCashRegisterTone(audioContext, startTime, 1568, 0.09, 'triangle', 0.08)
    scheduleCashRegisterTone(
      audioContext,
      startTime + 0.08,
      2093,
      0.11,
      'triangle',
      0.07,
    )
    scheduleCashRegisterTone(
      audioContext,
      startTime + 0.18,
      2637,
      0.13,
      'sine',
      0.05,
    )
    scheduleCashRegisterTone(
      audioContext,
      startTime + 0.28,
      130,
      0.08,
      'square',
      0.045,
    )
  }

  if (audioContext.state === 'suspended') {
    void audioContext.resume().then(playSequence).catch(() => undefined)
    return
  }

  playSequence()
}

function mapRetailPaymentOptionToSaleMethod(
  option: RetailPaymentOption,
): SalePaymentMethod {
  return option
}

function mapRetailPaymentOptionToExpenseMethod(
  option: RetailPaymentOption,
): ExpensePaymentMethod {
  return option
}

function calculateCartFinancials(
  cartItems: Array<{
    product: Product
    quantity: number
    unitPrice: number
  }>,
  discountTotal: number,
): SaleCartFinancials {
  const groupedTaxes = new Map<string, SaleTaxBreakdown>()
  let grossSubtotal = 0
  let subtotalBeforeTax = 0
  let totalTaxes = 0

  for (const item of cartItems) {
    const grossLineTotal = item.unitPrice * item.quantity
    const taxRate = Math.max(item.product.taxRate ?? 0, 0)
    const divisor = 1 + taxRate / 100
    const baseAmount =
      taxRate > 0 ? Number((grossLineTotal / divisor).toFixed(2)) : grossLineTotal
    const taxAmount = Number((grossLineTotal - baseAmount).toFixed(2))
    const breakdownKey = `${item.product.taxLabel ?? 'Sin impuesto'}-${taxRate}`

    grossSubtotal += grossLineTotal
    subtotalBeforeTax += baseAmount
    totalTaxes += taxAmount

    const currentBreakdown = groupedTaxes.get(breakdownKey)

    if (currentBreakdown) {
      groupedTaxes.set(breakdownKey, {
        ...currentBreakdown,
        baseAmount: Number((currentBreakdown.baseAmount + baseAmount).toFixed(2)),
        taxAmount: Number((currentBreakdown.taxAmount + taxAmount).toFixed(2)),
      })
      continue
    }

    groupedTaxes.set(breakdownKey, {
      key: breakdownKey,
      label: item.product.taxLabel ?? 'Sin impuesto',
      rate: taxRate,
      baseAmount,
      taxAmount,
    })
  }

  return {
    grossSubtotal: Number(grossSubtotal.toFixed(2)),
    subtotalBeforeTax: Number(subtotalBeforeTax.toFixed(2)),
    discountTotal: Number(discountTotal.toFixed(2)),
    totalTaxes: Number(totalTaxes.toFixed(2)),
    total: Number(Math.max(grossSubtotal - discountTotal, 0).toFixed(2)),
    breakdown: [...groupedTaxes.values()],
  }
}

function DrawerShell({
  title,
  subtitle,
  icon,
  onClose,
  children,
}: DrawerShellProps) {
  return (
    <SideDrawer
      bodyClassName={styles.drawerBody}
      className={styles.drawerBackdrop}
      closeLabel="Cerrar"
      confirmClose
      description={subtitle}
      isOpen
      panelClassName={styles.drawer}
      title={title}
      titleAccessory={
        icon ? <span className={styles.drawerIconBadge}>{icon}</span> : undefined
      }
      onClose={onClose}
    >
      {children}
    </SideDrawer>
  )
}

function SaleDrawerIcon() {
  return (
    <svg aria-hidden="true" className={styles.drawerIconSvg} viewBox="0 0 24 24">
      <path d="M5 7.5A2.5 2.5 0 0 1 7.5 5H19v14H7.5A2.5 2.5 0 0 0 5 21V7.5Zm3 1.5h8M8 12h8M8 15h5" />
      <path d="M2 9h3v9H2z" />
    </svg>
  )
}

function ExpenseDrawerIcon() {
  return (
    <svg aria-hidden="true" className={styles.drawerIconSvg} viewBox="0 0 24 24">
      <path d="M6 5h12l-1.2 14.2A2 2 0 0 1 14.8 21H9.2a2 2 0 0 1-1.99-1.8L6 5Z" />
      <path d="M9 5V3.8A1.8 1.8 0 0 1 10.8 2h2.4A1.8 1.8 0 0 1 15 3.8V5M9 10h6M9 14h4" />
    </svg>
  )
}

function PrinterIcon() {
  return (
    <svg aria-hidden="true" className={styles.footerUtilityIcon} viewBox="0 0 24 24">
      <path d="M7 8V3h10v5" />
      <path d="M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" />
      <path d="M7 14h10v7H7z" />
      <path d="M17 12h.01" />
    </svg>
  )
}

type ChangeCalculatorModalProps = {
  saleTotal: number
  amountTenderedInput: string
  isSubmitting?: boolean
  onAmountTenderedChange: (value: string) => void
  onClose: () => void
  onConfirm: () => void
}

function SalePaymentModal(props: Omit<ComponentProps<typeof ModalShell>, 'isOpen' | 'className'>) {
  const layerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const layer = layerRef.current
    const viewport = window.visualViewport
    if (!viewport || !layer) return

    const syncViewport = () => {
      layer.style.setProperty('--payment-viewport-height', `${viewport.height}px`)
      layer.style.setProperty('--payment-viewport-top', `${viewport.offsetTop}px`)
    }

    syncViewport()
    viewport.addEventListener('resize', syncViewport)
    viewport.addEventListener('scroll', syncViewport)
    return () => {
      viewport.removeEventListener('resize', syncViewport)
      viewport.removeEventListener('scroll', syncViewport)
    }
  }, [])

  return createPortal(
    <div ref={layerRef}>
      <ModalShell {...props} className={styles.modalBackdrop} isOpen />
    </div>,
    document.body,
  )
}

function ChangeCalculatorModal({
  saleTotal,
  amountTenderedInput,
  isSubmitting = false,
  onAmountTenderedChange,
  onClose,
  onConfirm,
}: ChangeCalculatorModalProps) {
  const amountTendered = parseAmountInput(amountTenderedInput)
  const changeTotal = Math.max(amountTendered - saleTotal, 0)
  const canConfirm = amountTendered >= saleTotal && !isSubmitting

  function handleExactPayment() {
    onAmountTenderedChange(formatEditableNumber(saleTotal))
  }

  function handleQuickAmount(amount: number) {
    onAmountTenderedChange(formatEditableNumber(amountTendered + amount))
  }

  return (
    <SalePaymentModal
      ariaLabel="Calcula el cambio de tu venta"
      closeButtonClassName={styles.changeModalClose}
      closeLabel="Cerrar"
      panelClassName={`${styles.changeModalCard} ${pos.modalEnter}`}
      onClose={onClose}
    >
      <div className={styles.changeModalHeader}>
        <h3 className={styles.changeModalTitle}>Calcula el cambio de tu venta</h3>
        <p className={styles.changeModalSubtitle}>
          Finaliza la transacción en efectivo
        </p>
      </div>

      <div className={styles.changeModalBody}>
        <div className={styles.changeSaleCard}>
          <div>
            <span className={styles.changeSaleCardLabel}>VALOR DE LA VENTA</span>
            <strong className={styles.changeSaleCardAmount}>
              <PosAmount value={saleTotal} />
            </strong>
          </div>
          <span className={styles.changeSaleIcon}>
            <Banknote size={28} aria-hidden="true" />
          </span>
        </div>

        <label className={styles.changeInputGroup}>
          <span className={styles.changeInputLabel}>
            ¿Con cuánto paga tu cliente?
          </span>
          <span className={styles.changeInputBox}>
            <span className={styles.changeCurrencyPrefix}>$</span>
            <input
              className={styles.changeInput}
              inputMode="decimal"
              placeholder="0"
              type="text"
              value={amountTenderedInput}
              onChange={(event) => onAmountTenderedChange(event.target.value)}
            />
            <AppButton
              className={styles.changeExactButton}
              size="sm"
              variant="secondary"
              onClick={handleExactPayment}
            >
              Exacto
            </AppButton>
          </span>
        </label>

        <div className={styles.changeReturnCard}>
          <span>VALOR A DEVOLVER</span>
          <strong><PosAmount value={changeTotal} /></strong>
        </div>

        <div className={styles.changeQuickAmounts}>
          {changeCalculatorQuickAmounts.map((amount) => (
            <button
              key={amount}
              className={styles.changeQuickAmountButton}
              type="button"
              onClick={() => handleQuickAmount(amount)}
            >
              {formatCurrency(amount)}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.changeModalActions}>
        <AppButton variant="secondary" onClick={onClose}>
          Cancelar
        </AppButton>
        <AppButton
          disabled={!canConfirm}
          isLoading={isSubmitting}
          loadingLabel="Confirmando pago…"
          startIcon={<CheckCircle aria-hidden="true" />}
          onClick={onConfirm}
        >
          Confirmar pago
        </AppButton>
      </div>
    </SalePaymentModal>
  )
}

type PaymentMethodSelectorProps = {
  value: RetailPaymentOption
  onChange: (value: RetailPaymentOption) => void
}

function PaymentMethodSelector({
  value,
  onChange,
}: PaymentMethodSelectorProps) {
  return (
    <div className={styles.paymentMethodsGrid} role="group" aria-label="Medios de pago">
      {paymentOptions.map((option) => {
        const isActive = value === option.value

        return (
          <button
            aria-pressed={isActive}
            key={option.value}
            className={isActive ? styles.paymentMethodCardActive : styles.paymentMethodCard}
            type="button"
            onClick={() => onChange(option.value)}
          >
            <SalesPaymentIcon method={option.value} />
            <span className={styles.paymentMethodLabel}>{option.label}</span>
            {isActive ? (
              <span className={styles.paymentMethodCheck} aria-hidden="true" />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}

type ProductSortDrawerProps = {
  value: ProductSortOption
  onClose: () => void
  onApply: (value: ProductSortOption) => void
}

function ProductSortDrawer({
  value,
  onClose,
  onApply,
}: ProductSortDrawerProps) {
  const [draftValue, setDraftValue] = useState<ProductSortOption>(value)

  return (
    <DrawerShell title="Ordenar inventario" onClose={onClose}>
      <div className={styles.sortDrawerContent}>
        <p className={styles.sortDrawerHint}>
          Solo puedes aplicar un orden a la vez
        </p>

        {productSortSections.map((section) => (
          <div className={styles.sortSection} key={section.title}>
            <p className={styles.sortSectionTitle}>{section.title}</p>
            <div className={styles.sortOptionsGrid}>
              {section.options.map((option) => (
                <button
                  key={option.value}
                  className={
                    draftValue === option.value
                      ? styles.sortOptionButtonActive
                      : styles.sortOptionButton
                  }
                  type="button"
                  onClick={() => setDraftValue(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className={styles.sortDrawerFooter}>
          <button
            className={styles.secondaryActionButton}
            type="button"
            onClick={() => setDraftValue(defaultSortOption)}
          >
            Limpiar
          </button>
          <button
            className={styles.primaryActionButton}
            type="button"
            onClick={() => onApply(draftValue)}
          >
            Aplicar
          </button>
        </div>
      </div>
    </DrawerShell>
  )
}

type SaleSuccessModalProps = {
  sale: SaleReceipt
  invoiceProgress?: CheckoutInvoiceProgress
  onClose: () => void
  onCorrectSale: () => void
}

function SaleSuccessModal({ sale, invoiceProgress, onClose, onCorrectSale }: SaleSuccessModalProps) {
  return (
    <SalePaymentModal
      ariaLabel="Venta creada con éxito"
      closeButtonClassName={styles.saleSuccessCloseButton}
      closeLabel="Cerrar"
      panelClassName={`${styles.saleSuccessModal} ${pos.modalEnter}`}
      onClose={onClose}
    >
      <SaleCompletionActions
        invoiceProgress={invoiceProgress}
        sale={sale}
        onCorrectSale={onCorrectSale}
        onRegisterAnother={onClose}
        summary={(
          <div className={styles.saleSuccessSummary}>
            <picture className={styles.saleSuccessIllustration}>
              <source media="(prefers-reduced-motion: no-preference)" srcSet={saleConfirmedMotion} />
              <img alt="" decoding="async" src={saleConfirmedStill} />
            </picture>
            <h3 className={styles.saleSuccessTitle}>¡Creaste una venta!</h3>

            <div className={styles.saleSuccessValueCard}>
              <div className={styles.saleSuccessIdRow}>
                <span>ID DE VENTA</span>
                <strong>{sale.saleNumber}</strong>
              </div>
              <div className={styles.saleSuccessDivider} />
              <div className={styles.saleSuccessAmountRow}>
                <span>Valor Total</span>
                <strong>{formatCurrency(sale.total)}</strong>
              </div>
            </div>
          </div>
        )}
      />
    </SalePaymentModal>
  )
}

function animateCartRemoval(trigger: HTMLButtonElement) {
  const line = trigger.closest<HTMLElement>('article')
  if (!line || !line.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const { top, left, width, height } = line.getBoundingClientRect()
  const preview = line.cloneNode(true) as HTMLElement
  preview.inert = true
  preview.setAttribute('aria-hidden', 'true')
  Object.assign(preview.style, {
    position: 'fixed',
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
    boxSizing: 'border-box',
    pointerEvents: 'none',
    zIndex: '15',
    animation: 'none',
  })
  document.body.append(preview)
  const animation = preview.animate(
    [{ opacity: 1 }, { opacity: 0, transform: 'translateX(12px)' }],
    { duration: 145, easing: 'ease-out', fill: 'forwards' },
  )
  const removePreview = () => preview.remove()
  void animation.finished.then(removePreview, removePreview)
}

export function RetailSalesWorkspace() {
  const navigate = useNavigate()
  const authUser = useAuthSessionStore((state) => state.user)
  const activeBusiness = getActiveBusiness(authUser)
  const activeRole = getActiveBusinessRole(authUser)
  const canRegisterInventoryShortages = isTeamManagementRole(activeRole)
  const hasCashRegisterPage = getModuleNavigationRoutes(
    'es', getActiveBusinessCategory(authUser), activeRole,
  ).some((route) => route.path === routePaths.cashRegister && route.isVisible)
  const isOnline = useNetworkStatus()
  const offlineSales = useOfflineSales(activeBusiness?.id, authUser?.id)
  const cartPersistenceKey =
    authUser && activeBusiness
      ? `cashgo:sale-draft:${activeBusiness.id}:${authUser.id}`
      : undefined
  const [searchParams, setSearchParams] = useSearchParams()
  const [searchValue, setSearchValue] = useState('')
  const [visibleProductLimit, setVisibleProductLimit] = useState(PRODUCT_PAGE_SIZE)
  const [isBarcodeScannerOpen, setBarcodeScannerOpen] = useState(false)
  const [barcodeNotice, setBarcodeNotice] = useState<{
    tone: 'success' | 'error'
    message: string
    barcode?: string
  } | null>(null)
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [selectedVariantEntry, setSelectedVariantEntry] =
    useState<CatalogProductEntry | null>(null)
  const [saleStep, setSaleStep] = useState<RetailStep>('CATALOG')
  const paymentHeadingRef = useRef<HTMLHeadingElement>(null)
  const cartHeadingRef = useRef<HTMLHeadingElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const operationsRef = useRef<HTMLDetailsElement>(null)
  const [mobileCartOpen, setMobileCartOpen] = useState(false)

  useEffect(() => {
    if (saleStep === 'PAYMENT') {
      paymentHeadingRef.current?.focus()
    }
  }, [saleStep])
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const checkoutInvoice = useCheckoutInvoice(activeBusiness?.id ?? '', selectedCustomerId)
  const [settlement, setSettlement] = useState<RetailSettlement>('PAID')
  const [discountOpen, setDiscountOpen] = useState(false)
  const [discountPercentInput, setDiscountPercentInput] = useState('0')
  const [discountAmountInput, setDiscountAmountInput] = useState('0')
  const [saleDate, setSaleDate] = useState(getTodayDateInput)
  const [creditDueDate, setCreditDueDate] = useState('')
  const [creditInitialPayments, setCreditInitialPayments] = useState<
    CatalogPaymentSplit[]
  >(() => [createCreditInitialPayment()])
  const [paymentSplitCount, setPaymentSplitCount] =
    useState<PaymentSplitOption>('1')
  const [paymentOption, setPaymentOption] =
    useState<RetailPaymentOption>('CASH')
  const [paymentSplits, setPaymentSplits] = useState<CatalogPaymentSplit[]>(() =>
    createCatalogPaymentSplits(1, 0),
  )
  const [receiptNote, setReceiptNote] = useState('')
  const [isQuickSaleDrawerOpen, setQuickSaleDrawerOpen] = useState(false)
  const [quickCustomerTarget, setQuickCustomerTarget] =
    useState<QuickCustomerTarget | null>(null)
  const [isSalesHistoryOpen, setSalesHistoryOpen] = useState(false)
  const [historyInitialSaleId, setHistoryInitialSaleId] = useState<string | null>(null)
  const [historyInitialMode, setHistoryInitialMode] = useState<'return' | null>(null)
  const [isHeldSalesOpen, setHeldSalesOpen] = useState(false)
  const [isHoldSaleModalOpen, setHoldSaleModalOpen] = useState(false)
  const [activeHeldSaleId, setActiveHeldSaleId] = useState<string | null>(null)
  const [isQuickExpenseDrawerOpen, setQuickExpenseDrawerOpen] = useState(false)
  const [isCashRegisterDrawerOpen, setCashRegisterDrawerOpen] = useState(false)
  const [cashRegisterDrawerMode, setCashRegisterDrawerMode] =
    useState<CashRegisterDrawerMode>('manage')
  const [isSortDrawerOpen, setSortDrawerOpen] = useState(false)
  const [isChangeModalOpen, setChangeModalOpen] = useState(false)
  const [pendingCashIntent, setPendingCashIntent] =
    useState<PendingCashIntent>(null)
  const cashEntryPromptedRef = useRef(false)
  const [sortOption, setSortOption] = useState<ProductSortOption>(defaultSortOption)
  const [paymentDetailsOpen, setPaymentDetailsOpen] = useState(false)
  const [amountTenderedInput, setAmountTenderedInput] = useState('')
  const [quickSaleForm, setQuickSaleForm] = useState<QuickSaleFormState>(
    createDefaultQuickSaleState,
  )
  const [quickExpenseForm, setQuickExpenseForm] = useState<QuickExpenseFormState>(
    createDefaultQuickExpenseState,
  )
  const [offlineConfirmation, setOfflineConfirmation] = useState<string | null>(null)
  const deferredSearchValue = useDeferredValue(searchValue.trim().toLowerCase())

  const productsQuery = useProductsQuery()
  const updateFavoriteMutation = useUpdateProductFavoriteMutation()
  const heldSalesQuery = useHeldSalesQuery()
  const createHeldSaleMutation = useCreateHeldSaleMutation()
  const updateHeldSaleMutation = useUpdateHeldSaleMutation()
  const cancelHeldSaleMutation = useCancelHeldSaleMutation()
  const registerHeldSaleShortagesMutation = useRegisterHeldSaleShortagesMutation()
  const customersQuery = useCustomersQuery()
  const currentCashRegisterQuery = useCurrentCashRegisterQuery()
  const createSaleMutation = useCreateSaleMutation()
  const salesQuery = useSalesQuery()
  const expenseCategoriesQuery = useExpenseCategoriesQuery()
  const createExpenseMutation = useCreateExpenseMutation()
  const inventoryCategoriesQuery = useInventoryCategoriesQuery()
  const businessSettingsQuery = useBusinessSettingsQuery()
  const allowSaleWithoutStock =
    businessSettingsQuery.data?.allowSaleWithoutStock ?? false
  const saleCompletionSoundEnabled =
    businessSettingsQuery.data?.saleCompletionSoundEnabled ?? true

  const rawProducts = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const heldSales = useMemo(() => heldSalesQuery.data ?? [], [heldSalesQuery.data])
  const activeHeldSale = useMemo(
    () => heldSales.find((heldSale) => heldSale.id === activeHeldSaleId) ?? null,
    [activeHeldSaleId, heldSales],
  )
  const reservedQuantities = useMemo(() => {
    const quantities = new Map<string, number>()
    for (const heldSale of heldSales) {
      if (heldSale.id === activeHeldSaleId) continue
      for (const item of heldSale.items) {
        quantities.set(
          item.productId,
          (quantities.get(item.productId) ?? 0) + item.quantity,
        )
      }
    }
    return quantities
  }, [activeHeldSaleId, heldSales])
  const products = useMemo(
    () =>
      rawProducts.map((product) => {
        const reservedQuantity = reservedQuantities.get(product.id) ?? 0

        if (
          product.inventoryBehavior === 'MADE_TO_ORDER' &&
          product.recipeAvailability?.availableQuantity !== null &&
          product.recipeAvailability?.availableQuantity !== undefined
        ) {
          return {
            ...product,
            recipeAvailability: {
              ...product.recipeAvailability,
              availableQuantity: allowSaleWithoutStock
                ? product.recipeAvailability.availableQuantity
                : Math.max(
                    product.recipeAvailability.availableQuantity - reservedQuantity,
                    0,
                  ),
            },
          }
        }

        return {
          ...product,
          stock: allowSaleWithoutStock
            ? product.stock
            : Math.max(product.stock - reservedQuantity, 0),
        }
      }),
    [allowSaleWithoutStock, rawProducts, reservedQuantities],
  )
  const customers = useMemo(
    () => customersQuery.data ?? [],
    [customersQuery.data],
  )
  const salesHistory = useMemo(() => salesQuery.data ?? [], [salesQuery.data])
  const currentCashRegister = currentCashRegisterQuery.data ?? null
  const expenseCategories = useMemo(
    () => expenseCategoriesQuery.data ?? [],
    [expenseCategoriesQuery.data],
  )
  const suppliersQuery = useSuppliersQuery()
  const suppliers = useMemo(() => suppliersQuery.data ?? [], [suppliersQuery.data])
  const inventoryCategories = useMemo(
    () => inventoryCategoriesQuery.data ?? [],
    [inventoryCategoriesQuery.data],
  )

  useEffect(() => {
    if (
      currentCashRegisterQuery.isSuccess &&
      !currentCashRegister &&
      !cashEntryPromptedRef.current
    ) {
      cashEntryPromptedRef.current = true
      setPendingCashIntent('POS_ENTRY')
      setCashRegisterDrawerMode('manage')
      setCashRegisterDrawerOpen(true)
    }
  }, [currentCashRegister, currentCashRegisterQuery.isSuccess])

  const {
    cartItems,
    cartQuantitiesByProductId,
    checkoutErrorMessage,
    completedSale,
    totalItems,
    addProduct,
    clearCart,
    clearCheckoutFeedback,
    completeSale,
    decreaseProductQuantity,
    increaseProductQuantity,
    loadCart,
    markCheckoutError,
    removeProduct,
    setProductQuantity,
  } = useSaleCart(products, {
    allowSaleWithoutStock,
    persistenceKey: cartPersistenceKey,
  })

  const hasBlockingOverlay = Boolean(
    isBarcodeScannerOpen || selectedVariantEntry || isCashRegisterDrawerOpen ||
    isSalesHistoryOpen || isHeldSalesOpen || isHoldSaleModalOpen || isSortDrawerOpen ||
    quickCustomerTarget || isQuickSaleDrawerOpen || isQuickExpenseDrawerOpen ||
    isChangeModalOpen || completedSale,
  )

  const handleBarcodeScan = useCallback(
    (rawBarcode: string) => {
      const barcode = normalizeBarcode(rawBarcode)
      const product = products.find(
        (candidate) => normalizeBarcode(candidate.barcode ?? '') === barcode,
      )

      setBarcodeScannerOpen(false)
      setSearchValue('')

      if (!product) {
        setBarcodeNotice({
          tone: 'error',
          barcode,
          message: `No encontramos un producto con el código ${barcode}.`,
        })
        return
      }

      if (!product.isActive) {
        setBarcodeNotice({
          tone: 'error',
          message: `${product.name} está inactivo y no puede agregarse a la venta.`,
        })
        return
      }

      const quantityInCart = cartQuantitiesByProductId.get(product.id) ?? 0
      if (
        !canSellProductQuantity(
          product,
          quantityInCart + 1,
          allowSaleWithoutStock,
        )
      ) {
        setBarcodeNotice({
          tone: 'error',
          message:
            getProductSaleAvailability(product) === 0
              ? `${product.name} no tiene insumos o existencias disponibles.`
              : `Ya agregaste todas las unidades disponibles de ${product.name}.`,
        })
        return
      }

      addProduct(product)
      setBarcodeNotice({
        tone: 'success',
        message: `${product.name} se agregó a la venta.`,
      })
    }, [addProduct, allowSaleWithoutStock, cartQuantitiesByProductId, products],
  )

  useHardwareBarcodeScanner({
    enabled: saleStep === 'CATALOG' && !productsQuery.isLoading && !hasBlockingOverlay,
    onScan: handleBarcodeScan,
  })

  useEffect(() => {
    if (barcodeNotice?.tone !== 'success') return undefined
    const timeoutId = window.setTimeout(() => setBarcodeNotice(null), 2_500)
    return () => window.clearTimeout(timeoutId)
  }, [barcodeNotice])

  useEffect(() => {
    const barcodeFromCreation = searchParams.get('barcode')
    const searchFromDashboard = searchParams.get('search')

    if (searchFromDashboard) {
      setSearchValue(searchFromDashboard)
      setSearchParams((currentParams) => {
        const nextParams = new URLSearchParams(currentParams)
        nextParams.delete('search')
        return nextParams
      }, { replace: true })
      return
    }

    if (!barcodeFromCreation || !productsQuery.isSuccess) return

    handleBarcodeScan(barcodeFromCreation)
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.delete('barcode')
      return nextParams
    }, { replace: true })
  }, [handleBarcodeScan, productsQuery.isSuccess, searchParams, setSearchParams])

  const visibleCategories = useMemo(() => {
    const productCountByCategoryId = products.reduce<Map<string, number>>(
      (counts, product) => {
        if (!product.isActive || !product.isVisibleInCatalog || !product.categoryId) {
          return counts
        }

        counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1)
        return counts
      },
      new Map(),
    )

    return inventoryCategories
      .filter((category) => (productCountByCategoryId.get(category.id) ?? 0) > 0)
      .map((category) => ({
        id: category.id,
        name: category.name,
        productCount: productCountByCategoryId.get(category.id) ?? 0,
      }))
  }, [inventoryCategories, products])

  const filteredProducts = useMemo(() => {
    return products
      .filter((product) => product.isActive && product.isVisibleInCatalog)
      .filter((product) =>
        deferredSearchValue.length === 0
          ? true
          : matchesProductSearch(product, deferredSearchValue) ||
            product.variantGroup?.name
              .toLocaleLowerCase()
              .includes(deferredSearchValue.toLocaleLowerCase()),
      )
      .filter((product) =>
        activeCategoryId ? product.categoryId === activeCategoryId : true,
      )
      .filter((product) => (favoritesOnly ? product.isFavorite : true))
      .sort((firstProduct, secondProduct) =>
        sortProductsForRetail(firstProduct, secondProduct, sortOption, salesHistory),
      )
  }, [
    activeCategoryId,
    deferredSearchValue,
    favoritesOnly,
    products,
    salesHistory,
    sortOption,
  ])
  const catalogEntries = useMemo(() => {
    const groupedProducts = new Map<string, Product[]>()
    const entryOrder: string[] = []

    for (const product of filteredProducts) {
      const entryId = product.variantGroup
        ? `variant-group-${product.variantGroup.id}`
        : `product-${product.id}`
      const currentProducts = groupedProducts.get(entryId)

      if (currentProducts) {
        currentProducts.push(product)
      } else {
        groupedProducts.set(entryId, [product])
        entryOrder.push(entryId)
      }
    }

    return entryOrder.map((entryId) => {
      const entryProducts = groupedProducts.get(entryId) ?? []
      const representative = entryProducts[0]

      return {
        id: entryId,
        name: representative.variantGroup?.name ?? representative.name,
        products: entryProducts,
        representative,
      }
    })
  }, [filteredProducts])
  const visibleCatalogEntries = useMemo(
    () => catalogEntries.slice(0, visibleProductLimit),
    [catalogEntries, visibleProductLimit],
  )
  const hiddenProductCount = catalogEntries.length - visibleCatalogEntries.length

  useEffect(() => {
    setVisibleProductLimit(PRODUCT_PAGE_SIZE)
  }, [activeCategoryId, deferredSearchValue, favoritesOnly, sortOption])

  const favoriteProductCount = products.filter(
    (product) =>
      product.isActive && product.isVisibleInCatalog && product.isFavorite,
  ).length

  const discountTotal = discountOpen ? parseAmountInput(discountAmountInput) : 0
  const cartFinancials = useMemo(
    () => calculateCartFinancials(cartItems, discountTotal),
    [cartItems, discountTotal],
  )
  const totalAmount = cartFinancials.total
  const creditPaymentRows = useMemo(
    () =>
      settlement === 'CREDIT'
        ? creditInitialPayments.map((payment) => ({
            ...payment,
            amount: parseAmountInput(payment.amountInput),
          }))
        : [],
    [creditInitialPayments, settlement],
  )
  const creditInitialPayment = creditPaymentRows.reduce(
    (total, payment) => total + payment.amount,
    0,
  )
  const hasInvalidCreditPayment =
    creditPaymentRows.length > 1 &&
    creditPaymentRows.some((payment) => payment.amount <= 0)
  const creditPendingBalance = Math.max(
    totalAmount - Math.min(creditInitialPayment, totalAmount),
    0,
  )
  const paymentMethod = mapRetailPaymentOptionToSaleMethod(paymentOption)
  const selectedPaymentSplitCount = getPaymentSplitNumber(paymentSplitCount)
  const usesSplitPayments =
    settlement === 'PAID' && selectedPaymentSplitCount > 1
  const splitPaymentRows = useMemo(
    () => paymentSplits.slice(0, selectedPaymentSplitCount),
    [paymentSplits, selectedPaymentSplitCount],
  )
  const splitPaymentTotal = useMemo(
    () =>
      splitPaymentRows.reduce(
        (totalPaid, paymentSplit) =>
          totalPaid + parseAmountInput(paymentSplit.amountInput),
        0,
      ),
    [splitPaymentRows],
  )
  const splitPaymentDifference = totalAmount - splitPaymentTotal
  const areSplitPaymentsBalanced = Math.abs(splitPaymentDifference) < 0.01
  const hasCashCatalogPayment =
    settlement === 'PAID' &&
    (usesSplitPayments
      ? splitPaymentRows.some(
          (paymentSplit) =>
            paymentSplit.paymentOption === 'CASH' &&
            parseAmountInput(paymentSplit.amountInput) > 0,
        )
      : paymentOption === 'CASH')
  const cashCatalogPaymentTotal =
    settlement === 'PAID'
      ? usesSplitPayments
        ? splitPaymentRows
            .filter((paymentSplit) => paymentSplit.paymentOption === 'CASH')
            .reduce(
              (cashTotal, paymentSplit) =>
                cashTotal + parseAmountInput(paymentSplit.amountInput),
              0,
            )
        : paymentOption === 'CASH'
          ? totalAmount
          : 0
      : 0
  const quickSaleAmount = parseAmountInput(quickSaleForm.amountInput)
  const quickSaleCreditPaymentRows =
    quickSaleForm.settlement === 'CREDIT'
      ? quickSaleForm.initialPayments.map((payment) => ({
          ...payment,
          amount: parseAmountInput(payment.amountInput),
        }))
      : []
  const quickSaleInitialPayment = quickSaleCreditPaymentRows.reduce(
    (total, payment) => total + payment.amount,
    0,
  )
  const hasInvalidQuickSaleCreditPayment =
    quickSaleCreditPaymentRows.length > 1 &&
    quickSaleCreditPaymentRows.some((payment) => payment.amount <= 0)
  const quickSalePendingBalance = Math.max(
    quickSaleAmount - Math.min(quickSaleInitialPayment, quickSaleAmount),
    0,
  )
  const quickExpenseAmount = parseAmountInput(quickExpenseForm.amountInput)

  useEffect(() => {
    if (saleStep === 'PAYMENT' && cartItems.length === 0) {
      setSaleStep('CATALOG')
    }
  }, [cartItems.length, saleStep])

  useEffect(() => {
    const saleMode = searchParams.get('sale')

    if (saleMode !== 'products' && saleMode !== 'free') {
      return
    }

    if (saleMode === 'products') {
      setSaleStep('CATALOG')
      setQuickSaleDrawerOpen(false)
    } else {
      clearCheckoutFeedback()
      setChangeModalOpen(false)
      setQuickSaleDrawerOpen(true)
    }

    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.delete('sale')
    setSearchParams(nextSearchParams, { replace: true })
  }, [clearCheckoutFeedback, searchParams, setSearchParams])

  useEffect(() => {
    if (
      activeCategoryId &&
      !visibleCategories.some((category) => category.id === activeCategoryId)
    ) {
      setActiveCategoryId(null)
    }
  }, [activeCategoryId, visibleCategories])

  useEffect(() => {
    if (expenseCategories.length > 0 && quickExpenseForm.categoryId.length === 0) {
      setQuickExpenseForm((currentState) => ({
        ...currentState,
        categoryId: expenseCategories[0].id,
      }))
    }
  }, [expenseCategories, quickExpenseForm.categoryId.length])

  useEffect(() => {
    if (!discountOpen) {
      setDiscountAmountInput('0')
      setDiscountPercentInput('0')
      return
    }

    const currentDiscount = parseAmountInput(discountAmountInput)

    if (currentDiscount > cartFinancials.grossSubtotal) {
      const nextDiscount = clamp(currentDiscount, 0, cartFinancials.grossSubtotal)
      const nextPercent =
        cartFinancials.grossSubtotal > 0
          ? (nextDiscount / cartFinancials.grossSubtotal) * 100
          : 0

      setDiscountAmountInput(formatEditableNumber(nextDiscount))
      setDiscountPercentInput(formatEditableNumber(nextPercent))
    }
  }, [cartFinancials.grossSubtotal, discountAmountInput, discountOpen])

  useEffect(() => {
    if (settlement !== 'PAID') {
      return
    }

    setPaymentSplits((currentSplits) =>
      createCatalogPaymentSplits(
        selectedPaymentSplitCount,
        totalAmount,
        currentSplits,
        paymentOption,
      ),
    )
  }, [paymentOption, selectedPaymentSplitCount, settlement, totalAmount])

  const checkoutInvoiceIssue = getCheckoutInvoiceIssue(
    checkoutInvoice.mode,
    isOnline,
    customers.find((customer) => customer.id === selectedCustomerId),
    settlement === 'PAID' && paymentOption === 'CASH' && !usesSplitPayments &&
      discountTotal === 0 && cartItems.length > 0 &&
      cartItems.every(({ product }) => !product.taxRate),
    checkoutInvoice.alanubeEnabled,
  ) ?? (checkoutInvoice.alanubeEnabled && (settlement !== 'PAID' || usesSplitPayments || !['CASH', 'TRANSFER'].includes(paymentOption))
    ? 'La emisión con Alanube admite ventas de contado en efectivo o transferencia bancaria.'
    : checkoutInvoice.mode === 'sandbox' ? null : discountTotal > 0
    ? 'La factura electrónica aún no admite ventas con descuento.'
    : settlement === 'CREDIT' && (!creditDueDate || creditDueDate < getTodayDateInput())
      ? 'Indica una fecha de vencimiento vigente para la venta a crédito.'
      : settlement === 'PAID' && (usesSplitPayments || !isInvoiceCashPaymentSupported(paymentOption))
        ? 'Usa un solo medio de pago admitido para facturar esta venta.'
        : null)

  function resetPaymentStep() {
    setMobileCartOpen(false)
    checkoutInvoice.select(false)
    setSelectedCustomerId('')
    setSettlement('PAID')
    setDiscountOpen(false)
    setDiscountPercentInput('0')
    setDiscountAmountInput('0')
    setSaleDate(getTodayDateInput())
    setCreditDueDate('')
    setCreditInitialPayments([createCreditInitialPayment()])
    setPaymentSplitCount('1')
    setPaymentOption('CASH')
    setPaymentSplits(createCatalogPaymentSplits(1, 0))
    setReceiptNote('')
    setPaymentDetailsOpen(false)
    setChangeModalOpen(false)
    setAmountTenderedInput('')
  }

  function handleDiscountPercentChange(value: string) {
    const nextPercent = clamp(parseAmountInput(value), 0, 100)
    const nextDiscount = cartFinancials.grossSubtotal * (nextPercent / 100)

    setDiscountPercentInput(formatEditableNumber(nextPercent))
    setDiscountAmountInput(formatEditableNumber(nextDiscount))
  }

  function handleDiscountAmountChange(value: string) {
    const nextDiscount = clamp(
      parseAmountInput(value),
      0,
      cartFinancials.grossSubtotal,
    )
    const nextPercent =
      cartFinancials.grossSubtotal > 0
        ? (nextDiscount / cartFinancials.grossSubtotal) * 100
        : 0

    setDiscountAmountInput(formatEditableNumber(nextDiscount))
    setDiscountPercentInput(formatEditableNumber(nextPercent))
  }

  function handlePaymentSplitCountChange(option: PaymentSplitOption) {
    setPaymentSplitCount(option)
    setPaymentSplits((currentSplits) =>
      createCatalogPaymentSplits(
        getPaymentSplitNumber(option),
        totalAmount,
        currentSplits,
        paymentOption,
      ),
    )
  }

  function handlePaymentSplitAmountChange(splitId: string, value: string) {
    setPaymentSplits((currentSplits) =>
      currentSplits.map((paymentSplit) =>
        paymentSplit.id === splitId
          ? { ...paymentSplit, amountInput: value }
          : paymentSplit,
      ),
    )
  }

  function handlePaymentSplitAmountBlur(splitId: string) {
    setPaymentSplits((currentSplits) =>
      currentSplits.map((paymentSplit) =>
        paymentSplit.id === splitId
          ? {
              ...paymentSplit,
              amountInput: formatEditableNumber(
                parseAmountInput(paymentSplit.amountInput),
              ),
            }
          : paymentSplit,
      ),
    )
  }

  function handlePaymentSplitMethodChange(
    splitId: string,
    nextPaymentOption: RetailPaymentOption,
  ) {
    setPaymentSplits((currentSplits) =>
      currentSplits.map((paymentSplit) =>
        paymentSplit.id === splitId
          ? { ...paymentSplit, paymentOption: nextPaymentOption }
          : paymentSplit,
      ),
    )
  }

  function handleOpenQuickSaleDrawer() {
    clearCheckoutFeedback()
    setChangeModalOpen(false)
    setQuickSaleDrawerOpen(true)
  }

  function handleOpenQuickCustomerDrawer(target: QuickCustomerTarget) {
    setQuickCustomerTarget(target)
  }

  function handleQuickCustomerSelected(customer: CustomerSummary) {
    if (quickCustomerTarget === 'QUICK_SALE') {
      setQuickSaleForm((currentState) => ({
        ...currentState,
        customerId: customer.id,
      }))
    } else {
      setSelectedCustomerId(customer.id)
    }

    setQuickCustomerTarget(null)
  }

  function handleOpenQuickExpenseDrawer() {
    clearCheckoutFeedback()
    setChangeModalOpen(false)
    setQuickExpenseDrawerOpen(true)
  }

  function handleGoToCreateProduct(barcode?: string) {
    const params = new URLSearchParams({ create: 'manual', returnTo: 'sales' })
    if (barcode) params.set('barcode', barcode)
    navigate(`${routePaths.inventory}?${params.toString()}`)
  }

  function handleClearCatalogCart() {
    clearCart()
    setActiveHeldSaleId(null)
    resetPaymentStep()
    setSaleStep('CATALOG')
  }

  async function handleSaveHeldSale(values: {
    label: string
    customerId: string
    notes: string
  }) {
    const input = {
      label: values.label,
      customerId: normalizeOptionalText(values.customerId),
      notes: normalizeOptionalText(values.notes),
      discountTotal,
      items: cartItems.map((item) => ({
        productId: item.product.id,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
      ...(activeHeldSale ? { version: activeHeldSale.version } : {}),
    }

    if (activeHeldSale) {
      await updateHeldSaleMutation.mutateAsync({
        id: activeHeldSale.id,
        input,
      })
    } else {
      await createHeldSaleMutation.mutateAsync(input)
    }

    clearCart()
    resetPaymentStep()
    setActiveHeldSaleId(null)
    setSaleStep('CATALOG')
    setHoldSaleModalOpen(false)
  }

  function handleResumeHeldSale(heldSale: HeldSale) {
    loadCart(
      heldSale.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    )
    setSelectedCustomerId(heldSale.customer?.id ?? '')
    setReceiptNote(heldSale.notes ?? '')
    setDiscountOpen(heldSale.discountTotal > 0)
    setDiscountAmountInput(formatEditableNumber(heldSale.discountTotal))
    setActiveHeldSaleId(heldSale.id)
    setSaleStep('CATALOG')
    setHeldSalesOpen(false)
  }

  async function handleCancelHeldSale(heldSale: HeldSale) {
    await cancelHeldSaleMutation.mutateAsync(heldSale.id)
    if (activeHeldSaleId === heldSale.id) {
      clearCart()
      resetPaymentStep()
      setActiveHeldSaleId(null)
      setSaleStep('CATALOG')
    }
  }

  async function handleRegisterHeldSaleShortages(heldSale: HeldSale) {
    await registerHeldSaleShortagesMutation.mutateAsync(heldSale.id)
    if (activeHeldSaleId === heldSale.id) {
      clearCart()
      setActiveHeldSaleId(null)
    }
  }

  function handlePrintCurrentOrder() {
    if (cartItems.length === 0 || totalAmount <= 0) {
      markCheckoutError('Agrega productos antes de imprimir la prefactura.')
      return
    }

    const printWindow = window.open('', '_blank', 'width=420,height=720')

    if (!printWindow) {
      markCheckoutError('No pudimos abrir la ventana de impresión.')
      return
    }

    const selectedCustomer = customers.find(
      (customer) => customer.id === selectedCustomerId,
    )
    const customerName = selectedCustomer?.name ?? 'Consumidor final'
    const businessName =
      businessSettingsQuery.data?.legalName ??
      businessSettingsQuery.data?.businessName ??
      'Cashgo'
    const businessLogoUrl = resolveApiAssetUrl(businessSettingsQuery.data?.logoUrl)
    const printTicketWidth =
      businessSettingsQuery.data?.printTicketWidth === '58mm' ? '58mm' : '80mm'
    const printShowLogo = businessSettingsQuery.data?.printShowLogo ?? true
    const printShowTaxDetail =
      businessSettingsQuery.data?.printShowTaxDetail ?? true
    const printFooterMessage =
      businessSettingsQuery.data?.printFooterMessage?.trim() ||
      'Gracias por tu compra.'
    const brandMarkup = printShowLogo
      ? businessLogoUrl
        ? `<img class="brand-logo" src="${escapeReceiptHtml(businessLogoUrl)}" alt="${escapeReceiptHtml(businessName)}" />`
        : `<span class="brand-fallback">${escapeReceiptHtml(businessName.slice(0, 1).toUpperCase())}</span>`
      : ''
    const paymentRows =
      settlement === 'CREDIT'
        ? creditInitialPayment > 0
          ? `${creditPaymentRows
              .filter((payment) => payment.amount > 0)
              .map(
                (payment) =>
                  `<p><strong>Abono inicial (${escapeReceiptHtml(getPaymentOptionLabel(payment.paymentOption))}):</strong> ${escapeReceiptHtml(formatCurrency(payment.amount))}</p>`,
              )
              .join('')}<p><strong>Total abonado:</strong> ${escapeReceiptHtml(formatCurrency(creditInitialPayment))}</p><p><strong>Saldo pendiente:</strong> ${escapeReceiptHtml(formatCurrency(creditPendingBalance))}</p>`
          : '<p><strong>Estado:</strong> A crédito, sin abono inicial</p>'
        : usesSplitPayments
          ? splitPaymentRows
              .map(
                (paymentSplit) =>
                  `<p>${escapeReceiptHtml(getPaymentOptionLabel(paymentSplit.paymentOption))}: ${escapeReceiptHtml(formatCurrency(parseAmountInput(paymentSplit.amountInput)))}</p>`,
              )
              .join('')
          : `<p>${escapeReceiptHtml(getPaymentOptionLabel(paymentOption))}: ${escapeReceiptHtml(formatCurrency(totalAmount))}</p>`
    const itemRows = cartItems
      .map((item) => {
        const lineTotal = item.unitPrice * item.quantity

        return `
          <tr>
            <td>
              <strong>${escapeReceiptHtml(item.product.name)}</strong>
              <span>${escapeReceiptHtml(item.quantity)} x ${escapeReceiptHtml(formatCurrency(item.unitPrice))}</span>
            </td>
            <td>${escapeReceiptHtml(formatCurrency(lineTotal))}</td>
          </tr>
        `
      })
      .join('')

    printWindow.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="utf-8" />
          <title>Prefactura</title>
          <style>
            @page {
              size: ${printTicketWidth} auto;
              margin: 0;
            }
            body {
              margin: 0;
              padding: 24px;
              color: #172331;
              font-family: Arial, sans-serif;
            }
            h1 {
              margin: 0 0 8px;
              font-size: 24px;
            }
            .brand {
              display: flex;
              align-items: center;
              gap: 12px;
              margin-bottom: 18px;
            }
            .brand-logo,
            .brand-fallback {
              width: 48px;
              height: 48px;
              border: 1px solid #d8e0ea;
              border-radius: 12px;
              background: #fff;
            }
            .brand-logo {
              object-fit: contain;
            }
            .brand-fallback {
              display: inline-flex;
              align-items: center;
              justify-content: center;
              color: #fff;
              background: #172331;
              font-weight: 800;
            }
            .brand-name {
              margin: 0;
              color: #607089;
              font-weight: 700;
            }
            p {
              margin: 4px 0;
            }
            table {
              width: 100%;
              margin: 20px 0;
              border-collapse: collapse;
            }
            td {
              padding: 10px 0;
              border-bottom: 1px solid #d8e0ea;
              vertical-align: top;
            }
            td:last-child {
              text-align: right;
              font-weight: 700;
            }
            span {
              display: block;
              margin-top: 4px;
              color: #607089;
              font-size: 13px;
            }
            .summary {
              margin-top: 18px;
              padding-top: 14px;
              border-top: 2px solid #172331;
            }
            .summary-row {
              display: flex;
              justify-content: space-between;
              gap: 16px;
              margin: 8px 0;
            }
            .total {
              font-size: 20px;
              font-weight: 800;
            }
          </style>
        </head>
        <body>
          ${
            printShowLogo
              ? `<header class="brand">
                  ${brandMarkup}
                  <div>
                    <h1>Prefactura</h1>
                    <p class="brand-name">${escapeReceiptHtml(businessName)}</p>
                  </div>
                </header>`
              : '<h1>Prefactura</h1>'
          }
          <p><strong>Fecha:</strong> ${escapeReceiptHtml(saleDate)}</p>
          <p><strong>Cliente:</strong> ${escapeReceiptHtml(customerName)}</p>
          <table>
            <tbody>${itemRows}</tbody>
          </table>
          <div class="summary">
            <div class="summary-row">
              <span>Subtotal</span>
              <strong>${escapeReceiptHtml(formatCurrency(cartFinancials.grossSubtotal))}</strong>
            </div>
            <div class="summary-row">
              <span>Descuento</span>
              <strong>${escapeReceiptHtml(formatCurrency(discountTotal))}</strong>
            </div>
            ${
              printShowTaxDetail
                ? `<div class="summary-row">
                    <span>Impuestos</span>
                    <strong>${escapeReceiptHtml(formatCurrency(cartFinancials.totalTaxes))}</strong>
                  </div>`
                : ''
            }
            <div class="summary-row total">
              <span>Total</span>
              <strong>${escapeReceiptHtml(formatCurrency(totalAmount))}</strong>
            </div>
          </div>
          <section>
            <h2>Pago</h2>
            ${paymentRows}
          </section>
          ${
            receiptNote.trim().length > 0
              ? `<p><strong>Nota:</strong> ${escapeReceiptHtml(receiptNote)}</p>`
              : ''
          }
          <p>${escapeReceiptHtml(printFooterMessage)}</p>
        </body>
      </html>
    `)
    printWindow.document.close()
    printWindow.focus()
    window.setTimeout(() => {
      printWindow.print()
    }, 200)
  }

  async function handleCatalogSaleSubmit() {
    if (checkoutInvoice.selected && checkoutInvoiceIssue) {
      markCheckoutError(checkoutInvoiceIssue)
      return
    }
    prepareCashRegisterSound()

    if (!currentCashRegister) {
      beginCashSessionFlow('CATALOG_CHECKOUT')
      return
    }

    if (isOnline) {
      const refreshedSession = await currentCashRegisterQuery.refetch()
      if (!refreshedSession.data) {
        beginCashSessionFlow('CATALOG_CHECKOUT')
        return
      }
    }

    if (settlement === 'PAID' && hasCashCatalogPayment) {
      setAmountTenderedInput(formatEditableNumber(cashCatalogPaymentTotal))
      setChangeModalOpen(true)
      return
    }

    void handleCreateCatalogSale()
  }

  async function handleCreateCatalogSale() {
    if (cartItems.length === 0) {
      return
    }

    clearCheckoutFeedback()
    setOfflineConfirmation(null)

    if (checkoutInvoice.selected && checkoutInvoiceIssue) {
      setChangeModalOpen(false)
      markCheckoutError(checkoutInvoiceIssue)
      return
    }

    const effectiveSettlement = settlement
    const effectiveUsesSplitPayments = usesSplitPayments

    if (effectiveSettlement === 'CREDIT' && selectedCustomerId.trim().length === 0) {
      markCheckoutError(
        'Selecciona un cliente antes de registrar una venta a crédito.',
      )
      return
    }

    if (
      effectiveSettlement === 'CREDIT' &&
      creditDueDate &&
      creditDueDate < saleDate
    ) {
      markCheckoutError(
        'La fecha de vencimiento no puede ser anterior a la fecha de la venta.',
      )
      return
    }

    if (
      effectiveSettlement === 'CREDIT' &&
      creditInitialPayment > totalAmount
    ) {
      markCheckoutError(
        'El abono inicial no puede ser mayor que el total de la venta.',
      )
      return
    }

    if (effectiveSettlement === 'CREDIT' && hasInvalidCreditPayment) {
      markCheckoutError(
        'Completa el monto de cada medio de pago o elimina las líneas vacías.',
      )
      return
    }

    const paidPayments = effectiveUsesSplitPayments
      ? splitPaymentRows.map((paymentSplit) => ({
          method: mapRetailPaymentOptionToSaleMethod(paymentSplit.paymentOption),
          amount: parseAmountInput(paymentSplit.amountInput),
        }))
      : [
          {
            method: paymentMethod,
            amount: totalAmount,
          },
        ]

    const salePayments =
      effectiveSettlement === 'PAID'
        ? paidPayments
        : creditInitialPayment > 0
          ? creditPaymentRows
              .filter((payment) => payment.amount > 0)
              .map((payment) => ({
                method: mapRetailPaymentOptionToSaleMethod(
                  payment.paymentOption,
                ),
                amount: payment.amount,
                notes: 'Abono inicial registrado al crear la venta a crédito.',
              }))
          : []

    if (
      effectiveSettlement === 'PAID' &&
      effectiveUsesSplitPayments &&
      paidPayments.some((payment) => payment.amount <= 0)
    ) {
      markCheckoutError('Todos los pagos deben tener un monto mayor a cero.')
      return
    }

    if (
      effectiveSettlement === 'PAID' &&
      effectiveUsesSplitPayments &&
      !areSplitPaymentsBalanced
    ) {
      markCheckoutError(
        `Los pagos deben sumar exactamente ${formatCurrency(totalAmount)}.`,
      )
      return
    }

    if (!allowSaleWithoutStock) {
      const stockMismatchItem = cartItems.find(
        (item) =>
          !canSellProductQuantity(item.product, item.quantity, false),
      )

      if (stockMismatchItem) {
        markCheckoutError(
          `${stockMismatchItem.product.name} ya no tiene stock suficiente para esta venta.`,
        )
        return
      }
    }

    const saleInput: CreateSaleInput & { idempotencyKey: string } = {
      idempotencyKey: createSaleIdempotencyKey(),
        heldSaleId: activeHeldSaleId ?? undefined,
        items: cartItems.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          unitPriceOverride: item.unitPrice,
        })),
        customerId: normalizeOptionalText(selectedCustomerId),
        cashRegisterId: currentCashRegister?.id,
        discountTotal,
        notes: normalizeOptionalText(receiptNote),
        saleDate: toOperationDateTime(saleDate),
        dueDate:
          effectiveSettlement === 'CREDIT' && creditDueDate
            ? toDateOnlyRequestDate(creditDueDate)
            : undefined,
        payments: salePayments,
    }

    async function saveCatalogSaleOffline() {
      if (!authUser || !activeBusiness) {
        throw new Error('No pudimos identificar el negocio activo.')
      }
      await queueOfflineSale({
        businessId: activeBusiness.id,
        userId: authUser.id,
        input: saleInput,
        total: totalAmount,
        itemCount: totalItems,
      })
      clearCart()
      setActiveHeldSaleId(null)
      resetPaymentStep()
      setSaleStep('CATALOG')
      setChangeModalOpen(false)
      setOfflineConfirmation(
        `La venta por ${formatCurrency(totalAmount)} quedó guardada y se sincronizará automáticamente.` +
          (checkoutInvoice.selected && checkoutInvoice.mode === 'electronic'
            ? ' Solicita la factura desde Facturación después de sincronizar.'
            : ''),
      )
    }

    if (!isOnline) {
      try {
        await saveCatalogSaleOffline()
      } catch (error) {
        markCheckoutError(
          getErrorMessage(error, 'No pudimos guardar la venta en este dispositivo.'),
        )
      }
      return
    }

    try {
      const sale = await createSaleMutation.mutateAsync(saleInput)

      if (checkoutInvoice.selected) checkoutInvoice.issue(sale.id)
      completeSale(sale)
      setActiveHeldSaleId(null)
      if (saleCompletionSoundEnabled) {
        playCashRegisterSound()
      }
      resetPaymentStep()
      setSaleStep('CATALOG')
    } catch (error) {
      if (error instanceof ApiError && error.isNetworkError) {
        try {
          await saveCatalogSaleOffline()
        } catch (storageError) {
          markCheckoutError(
            getErrorMessage(
              storageError,
              'Se perdió la conexión y no pudimos guardar la venta localmente.',
            ),
          )
        }
        return
      }
      if (isCashSessionRequiredError(error)) {
        markCheckoutError(
          'La caja se cerró antes de confirmar. Ábrela para continuar con esta venta.',
        )
        beginCashSessionFlow('CATALOG_CHECKOUT')
        return
      }
      markCheckoutError(
        getErrorMessage(
          error,
          'No pudimos crear la venta en este momento. Intenta otra vez.',
        ),
      )
    }
  }

  async function handleCreateQuickSale() {
    clearCheckoutFeedback()
    setOfflineConfirmation(null)

    if (quickSaleAmount <= 0) {
      markCheckoutError('Ingresa un valor válido para la venta libre.')
      return
    }

    if (quickSaleForm.customerId.trim().length === 0) {
      markCheckoutError('Selecciona un cliente antes de registrar la venta libre.')
      return
    }

    if (
      quickSaleForm.settlement === 'CREDIT' &&
      quickSaleForm.dueDate &&
      quickSaleForm.dueDate < quickSaleForm.saleDate
    ) {
      markCheckoutError(
        'La fecha de vencimiento no puede ser anterior a la fecha de la venta.',
      )
      return
    }

    if (
      quickSaleForm.settlement === 'CREDIT' &&
      quickSaleInitialPayment > quickSaleAmount
    ) {
      markCheckoutError(
        'El abono inicial no puede ser mayor que el total de la venta.',
      )
      return
    }

    if (
      quickSaleForm.settlement === 'CREDIT' &&
      hasInvalidQuickSaleCreditPayment
    ) {
      markCheckoutError(
        'Completa el monto de cada medio de pago o elimina las líneas vacías.',
      )
      return
    }

    if (!currentCashRegister) {
      beginCashSessionFlow('QUICK_SALE')
      return
    }

    if (isOnline) {
      const refreshedSession = await currentCashRegisterQuery.refetch()
      if (!refreshedSession.data) {
        beginCashSessionFlow('QUICK_SALE')
        return
      }
    }

    const quickSaleInput: CreateSaleInput & { idempotencyKey: string } = {
      idempotencyKey: createSaleIdempotencyKey(),
      items: [],
      manualSubtotal: quickSaleAmount,
      customerId: normalizeOptionalText(quickSaleForm.customerId),
      cashRegisterId: currentCashRegister.id,
      notes: normalizeOptionalText(quickSaleForm.note),
      saleDate: toOperationDateTime(quickSaleForm.saleDate),
      dueDate:
        quickSaleForm.settlement === 'CREDIT' && quickSaleForm.dueDate
          ? toDateOnlyRequestDate(quickSaleForm.dueDate)
          : undefined,
      payments:
        quickSaleForm.settlement === 'PAID'
          ? [
              {
                method: mapRetailPaymentOptionToSaleMethod(
                  quickSaleForm.paymentOption,
                ),
                amount: quickSaleAmount,
              },
            ]
          : quickSaleInitialPayment > 0
            ? quickSaleCreditPaymentRows
                .filter((payment) => payment.amount > 0)
                .map((payment) => ({
                  method: mapRetailPaymentOptionToSaleMethod(
                    payment.paymentOption,
                  ),
                  amount: payment.amount,
                  notes:
                    'Abono inicial registrado al crear la venta a crédito.',
                }))
            : [],
    }

    async function saveQuickSaleOffline() {
      if (!authUser || !activeBusiness) {
        throw new Error('No pudimos identificar el negocio activo.')
      }
      await queueOfflineSale({
        businessId: activeBusiness.id,
        userId: authUser.id,
        input: quickSaleInput,
        total: quickSaleAmount,
        itemCount: 1,
      })
      setQuickSaleDrawerOpen(false)
      setQuickSaleForm(createDefaultQuickSaleState())
      setOfflineConfirmation(
        `La venta libre por ${formatCurrency(quickSaleAmount)} quedó guardada y pendiente de sincronización.`,
      )
    }

    if (!isOnline) {
      try {
        await saveQuickSaleOffline()
      } catch (error) {
        markCheckoutError(
          getErrorMessage(error, 'No pudimos guardar la venta en este dispositivo.'),
        )
      }
      return
    }

    try {
      const sale = await createSaleMutation.mutateAsync(quickSaleInput)

      completeSale(sale)
      if (saleCompletionSoundEnabled) {
        playCashRegisterSound()
      }
      setQuickSaleDrawerOpen(false)
      setQuickSaleForm(createDefaultQuickSaleState())
    } catch (error) {
      if (error instanceof ApiError && error.isNetworkError) {
        try {
          await saveQuickSaleOffline()
        } catch (storageError) {
          markCheckoutError(
            getErrorMessage(
              storageError,
              'Se perdió la conexión y no pudimos guardar la venta localmente.',
            ),
          )
        }
        return
      }
      if (isCashSessionRequiredError(error)) {
        markCheckoutError(
          'La caja se cerró antes de confirmar. Ábrela para continuar.',
        )
        beginCashSessionFlow('QUICK_SALE')
        return
      }
      markCheckoutError(
        getErrorMessage(
          error,
          'No pudimos crear la venta libre en este momento.',
        ),
      )
    }
  }

  async function handleCreateQuickExpense() {
    clearCheckoutFeedback()

    if (quickExpenseAmount <= 0) {
      markCheckoutError('Ingresa un valor válido para el gasto.')
      return
    }

    if (quickExpenseForm.status === 'PAID') {
      const refreshedSession = await currentCashRegisterQuery.refetch()
      if (!refreshedSession.data) {
        beginCashSessionFlow('QUICK_EXPENSE')
        return
      }
    }

    if (quickExpenseForm.categoryId.trim().length === 0) {
      markCheckoutError('Selecciona una categoría antes de crear el gasto.')
      return
    }

    if (
      quickExpenseForm.status === 'PENDING' &&
      quickExpenseForm.supplierId.trim().length === 0
    ) {
      markCheckoutError('Selecciona un proveedor antes de registrar un gasto en deuda.')
      return
    }

    try {
      await createExpenseMutation.mutateAsync({
        concept:
          normalizeOptionalText(quickExpenseForm.concept) ??
          expenseCategories.find(
            (category) => category.id === quickExpenseForm.categoryId,
          )?.name ??
          'Gasto rápido',
        categoryId: normalizeOptionalText(quickExpenseForm.categoryId),
        supplierId: normalizeOptionalText(quickExpenseForm.supplierId),
        amount: quickExpenseAmount,
        paymentMethod:
          quickExpenseForm.status === 'PAID'
            ? mapRetailPaymentOptionToExpenseMethod(quickExpenseForm.paymentOption)
            : 'CREDIT',
        fundSource: 'REGISTER',
        status: quickExpenseForm.status,
        expenseDate: toOperationDateTime(quickExpenseForm.expenseDate),
        notes: normalizeOptionalText(quickExpenseForm.note),
      })

      setQuickExpenseDrawerOpen(false)
      setQuickExpenseForm(createDefaultQuickExpenseState())
    } catch (error) {
      if (isCashSessionRequiredError(error)) {
        markCheckoutError(
          'La caja se cerró antes de confirmar. Ábrela para continuar.',
        )
        beginCashSessionFlow('QUICK_EXPENSE')
        return
      }
      markCheckoutError(
        getErrorMessage(
          error,
          'No pudimos registrar el gasto en este momento.',
        ),
      )
    }
  }

  function openCashRegisterDrawer(mode: CashRegisterDrawerMode) {
    setChangeModalOpen(false)
    setCashRegisterDrawerMode(mode)
    setCashRegisterDrawerOpen(true)
  }

  function openSalesHistory() {
    setHistoryInitialSaleId(null)
    setHistoryInitialMode(null)
    setSalesHistoryOpen(true)
  }

  function openSaleCorrection(sale: SaleReceipt) {
    clearCheckoutFeedback()
    setHistoryInitialSaleId(sale.id)
    setHistoryInitialMode('return')
    setSalesHistoryOpen(true)
  }

  function showCatalog() {
    setMobileCartOpen(false)
    setSaleStep('CATALOG')
    window.requestAnimationFrame(() => searchRef.current?.focus())
  }

  function showCart() {
    setMobileCartOpen(true)
    window.requestAnimationFrame(() => cartHeadingRef.current?.focus())
  }

  function beginCashSessionFlow(intent: Exclude<PendingCashIntent, null>) {
    setPendingCashIntent(intent)
    setChangeModalOpen(false)
    setQuickSaleDrawerOpen(false)
    setQuickExpenseDrawerOpen(false)
    if (intent === 'SALES_HISTORY') {
      setSalesHistoryOpen(false)
    }
    markCheckoutError(
      intent === 'SALES_HISTORY'
        ? 'Debes abrir caja para registrar la reversión.'
        : 'Debes abrir caja para continuar con esta operación.',
    )
    openCashRegisterDrawer('manage')
  }

  function resumePendingCashIntent() {
    const intent = pendingCashIntent
    setPendingCashIntent(null)

    if (intent === 'CATALOG_CHECKOUT') {
      setSaleStep('PAYMENT')
      if (settlement === 'PAID' && hasCashCatalogPayment) {
        setChangeModalOpen(true)
      }
      return
    }

    if (intent === 'QUICK_SALE') {
      setQuickSaleDrawerOpen(true)
      return
    }

    if (intent === 'QUICK_EXPENSE') {
      setQuickExpenseDrawerOpen(true)
      return
    }

    if (intent === 'SALES_HISTORY') {
      setSalesHistoryOpen(true)
    }
  }

  const canOpenPayment = cartItems.length > 0

  useEffect(() => {
    if (hasBlockingOverlay) return
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.key === 'F2') {
        event.preventDefault()
        setSaleStep('CATALOG')
        setMobileCartOpen(false)
        window.requestAnimationFrame(() => searchRef.current?.focus())
      } else if (event.key === 'F4' && saleStep === 'CATALOG' && canOpenPayment) {
        event.preventDefault()
        setSaleStep('PAYMENT')
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [hasBlockingOverlay, saleStep, canOpenPayment])

  return (
    <>
      <RetailPageLayout
        className={pos.surface}
        bodyClassName={`${styles.salesBody} ${pos.body}`}
        bodyVariant="flush"
        headerClassName={`${styles.posHeader} ${pos.header}`}
        title={
          <span className={styles.posTitle}>
            <SalesBusinessMark logoUrl={activeBusiness?.logoUrl ?? authUser?.logoUrl} />
            Punto de venta
          </span>
        }
        meta={activeBusiness?.businessName}
        actions={
          <>
            {currentCashRegister ? (
              <button
                className={styles.cashRegisterStatusButton}
                type="button"
                onClick={() => {
                  if (hasCashRegisterPage) {
                    navigate(routePaths.cashRegister)
                  } else {
                    openCashRegisterDrawer('manage')
                  }
                }}
              >
                <Store aria-hidden="true" />
                Caja abierta
              </button>
            ) : (
              <button
                className={`${retailStyles.buttonDark} ${styles.headerCashButton}`}
                type="button"
                onClick={() => openCashRegisterDrawer('manage')}
              >
                <Store aria-hidden="true" />
                Abrir caja
              </button>
            )}
            <button
              className={`${styles.heldSalesButton} ${pos.headerAction}`}
              type="button"
              onClick={() => setHeldSalesOpen(true)}
            >
              <Pause aria-hidden="true" /> En espera
              <span>{heldSales.length}</span>
            </button>
            <details
              className={pos.operations}
              ref={operationsRef}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !event.currentTarget.open) return
                event.stopPropagation()
                event.currentTarget.open = false
                event.currentTarget.querySelector('summary')?.focus()
              }}
            >
              <summary title="Más operaciones"><Ellipsis aria-hidden="true" /><span>Operaciones</span></summary>
              <div className={pos.operationsMenu}>
                <button type="button" onClick={() => { operationsRef.current?.removeAttribute('open'); openSalesHistory() }}>
                  <History aria-hidden="true" /> Historial de ventas
                </button>
                <button type="button" onClick={() => { operationsRef.current?.removeAttribute('open'); handleOpenQuickSaleDrawer() }}>
                  <Plus aria-hidden="true" /> Nueva venta libre
                </button>
                <button type="button" onClick={() => { operationsRef.current?.removeAttribute('open'); handleOpenQuickExpenseDrawer() }}>
                  <ReceiptText aria-hidden="true" /> Nuevo gasto
                </button>
              </div>
            </details>
          </>
        }
      >
        <div className={`${styles.salesNotices} ${pos.notices}`}>
          <OfflineSalesQueuePanel
            isOnline={isOnline}
            isSyncing={offlineSales.isSyncing}
            records={offlineSales.records}
            onRetry={(id) => void offlineSales.retry(id)}
            onSynchronize={() => void offlineSales.synchronize()}
          />

          {offlineConfirmation ? (
            <div className={styles.feedbackBanner} role="status">
              {offlineConfirmation}
            </div>
          ) : null}

          {checkoutErrorMessage ? (
            <div className={styles.feedbackBanner} role="alert">
              {checkoutErrorMessage}
            </div>
          ) : null}
        </div>

        {saleStep === 'CATALOG' && (
          <nav aria-label="Puesto de venta" className={pos.mobileNav}>
            <button type="button" aria-pressed={!mobileCartOpen} onClick={showCatalog}>
              <LayoutGrid aria-hidden="true" /> Catálogo
            </button>
            <button type="button" aria-pressed={mobileCartOpen} onClick={showCart}>
              <ShoppingCart aria-hidden="true" /> Canasta <span>{totalItems}</span>
            </button>
          </nav>
        )}
        <div
          className={`${styles.workspace} ${pos.desk}`}
          data-step={saleStep.toLowerCase()}
          data-mobile-cart={mobileCartOpen || undefined}
        >
          {saleStep === 'CATALOG' && (
          <section aria-labelledby="pos-catalog-heading" className={`${styles.catalogColumn} ${pos.catalog}`}>
            <div className={pos.catalogHeading}>
              <div><h2 id="pos-catalog-heading">Catálogo</h2><p>{catalogEntries.length} {catalogEntries.length === 1 ? 'producto' : 'productos'}</p></div>
              <button className={pos.addProduct} type="button" onClick={() => handleGoToCreateProduct()}>
                <PackagePlus aria-hidden="true" /> Crear producto
              </button>
            </div>
            <div className={`${styles.toolbar} ${pos.searchBar}`}>
              <label className={retailStyles.searchField} htmlFor="retail-sale-search">
                <Search aria-hidden="true" className={styles.catalogSearchIcon} />
                <input
                  aria-keyshortcuts="F2"
                  aria-label="Buscar o escanear código"
                  className={retailStyles.input}
                  data-barcode-scanner="true"
                  id="retail-sale-search"
                  placeholder="Producto, SKU o código"
                  ref={searchRef}
                  type="search"
                  value={searchValue}
                  onChange={(event) => setSearchValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing) return
                    const query = searchValue.trim()
                    if (!query) return
                    const barcode = normalizeBarcode(query)
                    if (products.some((product) => normalizeBarcode(product.barcode ?? '') === barcode) ||
                        /^\d{4,}$/.test(barcode)) {
                      handleBarcodeScan(barcode)
                    } else if (deferredSearchValue === query.toLowerCase() && catalogEntries.length === 1) {
                      const [entry] = catalogEntries
                      if (entry.products.length > 1) setSelectedVariantEntry(entry)
                      else if (canSellProductQuantity(entry.representative,
                        (cartQuantitiesByProductId.get(entry.representative.id) ?? 0) + 1,
                        allowSaleWithoutStock)) addProduct(entry.representative)
                    }
                  }}
                />
                <kbd className={pos.shortcut} aria-hidden="true">F2</kbd>
              </label>
              <button className={styles.iconButton} type="button" aria-label="Ordenar inventario"
                onClick={() => setSortDrawerOpen(true)}>
                <ArrowDownUp aria-hidden="true" />
              </button>
              <button
                aria-label="Escanear código con la cámara"
                className={styles.cameraScanButton}
                type="button"
                onClick={() => {
                  setBarcodeNotice(null)
                  setBarcodeScannerOpen(true)
                }}
              >
                <Camera aria-hidden="true" />
                <span>Escanear</span>
              </button>
            </div>

            {barcodeNotice ? (
              <div
                className={
                  barcodeNotice.tone === 'success'
                    ? `${styles.barcodeNoticeSuccess} ${pos.scanNotice}`
                    : `${styles.barcodeNoticeError} ${pos.scanNotice}`
                }
                role={barcodeNotice.tone === 'error' ? 'alert' : 'status'}
              >
                <ScanBarcode aria-hidden="true" />
                <span>{barcodeNotice.message}</span>
                {barcodeNotice.barcode ? (
                  <button
                    type="button"
                    onClick={() => handleGoToCreateProduct(barcodeNotice.barcode)}
                  >
                    Crear producto
                  </button>
                ) : null}
                <button
                  aria-label="Cerrar mensaje"
                  className={styles.barcodeNoticeClose}
                  type="button"
                  onClick={() => setBarcodeNotice(null)}
                >
                  ×
                </button>
              </div>
            ) : null}

            <ProductCategoryFilter
              activeCategoryId={activeCategoryId}
              categories={visibleCategories}
              favoriteCount={favoriteProductCount}
              favoritesActive={favoritesOnly}
              onChange={setActiveCategoryId}
              onFavoritesChange={setFavoritesOnly}
            />

            {productsQuery.isLoading ? <PosCatalogLoading /> : productsQuery.isError && !productsQuery.data ? (
              <div className={pos.catalogEmpty} role="alert">
                <RetailEmptyState icon={<Search aria-hidden="true" />} title="No pudimos cargar los productos" />
                <AppButton variant="secondary" onClick={() => void productsQuery.refetch()}>Reintentar</AppButton>
              </div>
            ) : visibleCatalogEntries.length === 0 ? (
              <div className={pos.catalogEmpty}>
                <RetailEmptyState icon={<Search aria-hidden="true" />} title="No hay productos para mostrar" />
                {(searchValue || activeCategoryId || favoritesOnly) && (
                  <AppButton variant="secondary" onClick={() => {
                    setSearchValue('')
                    setActiveCategoryId(null)
                    setFavoritesOnly(false)
                    searchRef.current?.focus()
                  }}>Limpiar filtros</AppButton>
                )}
              </div>
            ) : (
              <div className={pos.catalogGrid}>
                {visibleCatalogEntries.map((entry) => (
                  <PosCatalogTile
                    key={entry.id}
                    name={entry.name}
                    product={entry.representative}
                    optionCount={entry.products.length}
                    price={Math.min(...entry.products.map((product) => product.price))}
                    quantity={entry.products.reduce((count, product) => count + (cartQuantitiesByProductId.get(product.id) ?? 0), 0)}
                    available={entry.products.some((product) => product.isActive &&
                      canSellProductQuantity(product, (cartQuantitiesByProductId.get(product.id) ?? 0) + 1, allowSaleWithoutStock))}
                    updatingFavorite={updateFavoriteMutation.isPending}
                    onSelect={() => entry.products.length > 1 ? setSelectedVariantEntry(entry) : addProduct(entry.representative)}
                    onFavorite={() => updateFavoriteMutation.mutate({
                      productId: entry.representative.id, isFavorite: !entry.representative.isFavorite,
                    })}
                  />
                ))}
              </div>
            )}

            {hiddenProductCount > 0 ? (
              <div className={styles.productResultsFooter}>
                <p>
                  Mostrando {visibleCatalogEntries.length.toString()} de{' '}
                  {catalogEntries.length.toString()} productos
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setVisibleProductLimit((currentLimit) =>
                      Math.min(currentLimit + PRODUCT_PAGE_SIZE, catalogEntries.length),
                    )
                  }
                >
                  Mostrar {Math.min(PRODUCT_PAGE_SIZE, hiddenProductCount).toString()} más
                </button>
              </div>
            ) : null}

            <button
              className={`${styles.touchCartBar} ${pos.touchCart}`}
              disabled={cartItems.length === 0}
              type="button"
              onClick={showCart}
            >
              <span className={styles.touchCartIcon}>
                <ShoppingCart aria-hidden="true" />
                <small>{totalItems}</small>
              </span>
              <span>
                <strong>{cartItems.length > 0 ? 'Ver canasta' : 'Canasta vacía'}</strong>
                <small>{cartItems.length > 0 ? 'Revisar productos y cobrar' : 'Agrega un producto para continuar'}</small>
              </span>
              <strong><PosAmount value={totalAmount} /></strong>
            </button>
          </section>
          )}

          <aside aria-label="Canasta y cobro" className={`${styles.checkoutColumn} ${pos.checkout}`}>
            {saleStep === 'CATALOG' ? (
              <section className={`${styles.checkoutPanel} ${pos.cartPanel}`}>
                <button
                  className={`${styles.touchBackToCatalog} ${pos.backToCatalog}`}
                  type="button"
                  onClick={showCatalog}
                >
                  <ArrowLeft aria-hidden="true" /> Seguir agregando productos
                </button>
                <div className={`${styles.panelHeader} ${pos.cartHeader}`}>
                  <div>
                    <h2 className={styles.panelTitle} ref={cartHeadingRef} tabIndex={-1}>
                      <ShoppingCart aria-hidden="true" />
                      Canasta <span className={styles.cartCount} key={totalItems}>{totalItems}</span>
                    </h2>
                    {activeHeldSale ? (
                      <p className={styles.activeHoldLabel}>
                        Editando {activeHeldSale.code} · {activeHeldSale.label}
                      </p>
                    ) : null}
                  </div>
                  <button
                    className={styles.inlineAction}
                    disabled={cartItems.length === 0}
                    type="button"
                    onClick={handleClearCatalogCart}
                  >
                    Vaciar canasta
                  </button>
                </div>

                <div className={styles.panelBody}>
                  {cartItems.length === 0 ? (
                    <RetailEmptyState
                      icon={<ShoppingCart aria-hidden="true" />}
                      title="Tu canasta está vacía"
                      description="Elige un producto del catálogo o escanea su código de barras."
                    />
                  ) : (
                    <div className={styles.cartList}>
                      {cartItems.map((item) => {
                        const productImageUrl = resolveProductImageUrl(
                          item.product.imageUrls,
                        )

                        return (
                          <article className={`${styles.cartItem} ${pos.cartLine}`} key={item.product.id}>
                            <div className={styles.cartItemHead}>
                              <div className={styles.cartItemCopy}>
                                <SalesProductPhoto
                                  compact
                                  src={productImageUrl ?? resolveProductImageUrl(item.product.variantGroup?.imageUrls)}
                                />
                                <div>
                                  <p className={styles.cartItemName}>
                                    {item.product.name}
                                  </p>
                                  <small>{formatCurrency(item.unitPrice)} por unidad</small>
                                </div>
                              </div>
                              <button
                                aria-label={`Quitar ${item.product.name} de la canasta`}
                                className={styles.deleteButton}
                                type="button"
                                onClick={(event) => {
                                  animateCartRemoval(event.currentTarget)
                                  removeProduct(item.product.id)
                                }}
                              >
                                <Trash2 aria-hidden="true" />
                              </button>
                            </div>

                            <div className={styles.cartItemControls}>
                              <div className={styles.quantityControls}>
                                <button
                                  aria-label={`Disminuir cantidad de ${item.product.name}`}
                                  className={styles.quantityButton}
                                  type="button"
                                  onClick={(event) => {
                                    if (item.quantity <= 1) animateCartRemoval(event.currentTarget)
                                    decreaseProductQuantity(item.product.id)
                                  }}
                                >
                                  −
                                </button>
                                <SaleQuantityInput
                                  className={styles.quantityInput}
                                  max={
                                    allowSaleWithoutStock ||
                                    getProductSaleAvailability(item.product) === null
                                      ? undefined
                                      : (getProductSaleAvailability(item.product) ?? undefined)
                                  }
                                  productName={item.product.name}
                                  quantity={item.quantity}
                                  onQuantityChange={(quantity) =>
                                    setProductQuantity(item.product.id, quantity)
                                  }
                                />
                                <button
                                  aria-label={`Aumentar cantidad de ${item.product.name}`}
                                  className={styles.quantityButton}
                                  disabled={
                                    !canSellProductQuantity(
                                      item.product,
                                      item.quantity + 1,
                                      allowSaleWithoutStock,
                                    )
                                  }
                                  type="button"
                                  onClick={() =>
                                    increaseProductQuantity(item.product.id)
                                  }
                                >
                                  +
                                </button>
                              </div>

                              <div className={styles.lineTotalBox}>
                                <PosAmount value={item.lineTotal} />
                              </div>
                            </div>


                          </article>
                        )
                      })}
                    </div>
                  )}
                </div>

                <div className={`${styles.panelFooter} ${styles.catalogPanelFooter} ${pos.cartFooter}`}>
                  <div className={pos.cartTotal}><span>Total de la venta</span><strong><PosAmount value={totalAmount} announce /></strong></div>
                  <button
                    className={styles.holdButton}
                    disabled={
                      cartItems.length === 0 ||
                      createHeldSaleMutation.isPending ||
                      updateHeldSaleMutation.isPending
                    }
                    type="button"
                    onClick={() => setHoldSaleModalOpen(true)}
                  >
                    <Pause aria-hidden="true" />
                    <span>{activeHeldSale ? 'Actualizar espera' : 'Dejar en espera'}</span>
                  </button>
                  <button
                    className={styles.continueButton}
                    disabled={cartItems.length === 0}
                    type="button"
                    onClick={() => setSaleStep('PAYMENT')}
                    aria-keyshortcuts="F4"
                  >
                    <CreditCard aria-hidden="true" />
                    <span>Ir al cobro</span><kbd className={pos.shortcut} aria-hidden="true">F4</kbd><ArrowRight aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : (
              <section aria-labelledby="pos-payment-heading" className={`${styles.checkoutPanel} ${styles.paymentPanel} ${pos.payment}`}>
                <div className={`${styles.panelBody} ${pos.paymentMain}`}>
                  <div className={`${styles.paymentHeader} ${pos.paymentHeading}`}>
                    <button
                      aria-label="Volver al carrito"
                      className={styles.backButton}
                      type="button"
                      onClick={() => {
                        setSaleStep('CATALOG')
                        showCart()
                        window.requestAnimationFrame(() => cartHeadingRef.current?.focus())
                      }}
                    >
                      <ArrowLeft aria-hidden="true" />
                    </button>
                    <div>
                      <h2 className={styles.paymentTitle} id="pos-payment-heading" ref={paymentHeadingRef} tabIndex={-1}>Finalizar venta</h2>
                      <p className={styles.paymentSubtitle}>
                        {totalItems} {totalItems === 1 ? 'unidad' : 'unidades'} en la canasta
                      </p>
                    </div>
                  </div>

                  <section className={`${styles.paymentSection} ${pos.tenderSection}`}>
                    <div className={styles.paymentSectionHeader}>
                      <span className={styles.paymentStepBadge}><Wallet aria-hidden="true" /></span>
                      <div>
                        <h3>Condición de pago</h3>
                      </div>
                    </div>

                    <div className={styles.segmentedControl}>
                      <button
                        className={
                          settlement === 'PAID'
                            ? styles.segmentButtonActiveSuccess
                            : styles.segmentButton
                        }
                        type="button"
                        aria-pressed={settlement === 'PAID'}
                        onClick={() => setSettlement('PAID')}
                      >
                        Pagada ahora
                      </button>
                      <button
                        className={
                          settlement === 'CREDIT'
                            ? styles.segmentButtonActiveDanger
                            : styles.segmentButton
                        }
                        type="button"
                        aria-pressed={settlement === 'CREDIT'}
                        onClick={() => setSettlement('CREDIT')}
                      >
                        Venta a crédito
                      </button>
                    </div>
                  </section>

                  {settlement === 'PAID' && (
                    <section className={styles.paymentSection}>
                      <div className={styles.paymentSectionHeader}>
                        <span className={styles.paymentStepBadge}><CreditCard aria-hidden="true" /></span>
                        <h3>Medios de pago</h3>
                      </div>
                      <div className={styles.fieldGroup}>
                        <p className={styles.helperTitle}>
                          Número de pagos
                        </p>
                        <div className={styles.paymentSplitRow}>
                          {paymentSplitOptions.map((option) => (
                            <button
                              key={option}
                              aria-pressed={paymentSplitCount === option}
                              className={
                                paymentSplitCount === option
                                  ? styles.splitButtonActive
                                  : styles.splitButton
                              }
                              type="button"
                              onClick={() => handlePaymentSplitCountChange(option)}
                            >
                              {option}
                            </button>
                          ))}
                        </div>
                      </div>

                      {usesSplitPayments ? (
                        <div className={styles.paymentSplitFields}>
                          {splitPaymentRows.map((paymentSplit) => (
                            <div className={styles.paymentSplitItem} key={paymentSplit.id}>
                              <label className={styles.splitField}>
                                <span>Monto a pagar</span>
                                <span className={styles.splitAmountInputWrapper}>
                                  <span aria-hidden="true">$</span>
                                  <input
                                    className={styles.splitAmountInput}
                                    inputMode="decimal"
                                    type="text"
                                    value={paymentSplit.amountInput}
                                    onBlur={() =>
                                      handlePaymentSplitAmountBlur(paymentSplit.id)
                                    }
                                    onChange={(event) =>
                                      handlePaymentSplitAmountChange(
                                        paymentSplit.id,
                                        event.target.value,
                                      )
                                    }
                                  />
                                </span>
                              </label>

                              <label className={styles.splitField}>
                                <span>Método de pago</span>
                                <SearchableSelect
                                  className={styles.splitSelect}
                                  value={paymentSplit.paymentOption}
                                  onChange={(event) =>
                                    handlePaymentSplitMethodChange(
                                      paymentSplit.id,
                                      event.target.value as RetailPaymentOption,
                                    )
                                  }
                                >
                                  {paymentOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </SearchableSelect>
                              </label>
                            </div>
                          ))}

                          <div
                            className={
                              areSplitPaymentsBalanced
                                ? styles.paymentSplitStatus
                                : styles.paymentSplitStatusError
                            }
                          >
                            <span className={styles.paymentSplitStatusIcon}>
                              {areSplitPaymentsBalanced ? '✓' : '!'}
                            </span>
                            <div>
                              <strong>
                                {areSplitPaymentsBalanced
                                  ? 'Los pagos suman el total de la orden:'
                                  : 'Los pagos aún no suman el total de la orden:'}
                              </strong>
                              <p>
                                {areSplitPaymentsBalanced
                                  ? formatCurrency(splitPaymentTotal)
                                  : `Diferencia ${formatCurrency(
                                      Math.abs(splitPaymentDifference),
                                    )}`}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className={styles.fieldGroup}>
                          <p className={styles.helperTitle}>
                            Selecciona el método de pago
                            <span className={styles.requiredAsterisk}>*</span>
                          </p>
                          <PaymentMethodSelector
                            value={paymentOption}
                            onChange={setPaymentOption}
                          />
                        </div>
                      )}
                    </section>
                  )}

                  <div className={pos.paymentMeta}>
                    <section className={styles.paymentSection}>
                      <div className={styles.paymentSectionHeader}>
                        <span className={styles.paymentStepBadge}><ReceiptText aria-hidden="true" /></span>
                        <div>
                          <h3>Datos de la venta</h3>
                        </div>
                      </div>

                      <div className={styles.paymentFieldsGrid}>
                        <label className={styles.field}>
                          <span className={styles.fieldLabel}>Fecha de la venta *</span>
                          <input
                            className={styles.input}
                            type="date"
                            value={saleDate}
                            onChange={(event) => setSaleDate(event.target.value)}
                          />
                        </label>

                        <div className={styles.field}>
                          <span className={styles.fieldLabel}>
                            Cliente{settlement === 'CREDIT' ? ' *' : ''}
                          </span>
                          <div className={styles.customerSelectRow}>
                            <SearchableSelect
                              aria-label="Cliente"
                              required={settlement === 'CREDIT'}
                              className={styles.select}
                              value={selectedCustomerId}
                              onChange={(event) => {
                                if (
                                  event.target.value === createCustomerSelectValue
                                ) {
                                  handleOpenQuickCustomerDrawer('CATALOG')
                                  return
                                }

                                checkoutInvoice.select(false)
                                setSelectedCustomerId(event.target.value)
                              }}
                            >
                              <option value="">Selecciona un cliente</option>
                              <option value={createCustomerSelectValue}>
                                ＋ Crear cliente nuevo
                              </option>
                              {customers.map((customer) => (
                                <option key={customer.id} value={customer.id}>
                                  {customer.name}
                                </option>
                              ))}
                            </SearchableSelect>
                            <button
                              aria-label="Crear cliente sin salir de la venta"
                              className={styles.addCustomerButton}
                              title="Crear cliente"
                              type="button"
                              onClick={() =>
                                handleOpenQuickCustomerDrawer('CATALOG')
                              }
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {settlement === 'CREDIT' ? (
                        <div className={styles.creditTermsCard}>
                          <div className={styles.creditTermsSummary}>
                            <div>
                              <strong>Condiciones del crédito</strong>
                              <p>
                                El vencimiento es opcional. Sin fecha, la cuenta
                                seguirá pendiente y no se marcará como vencida.
                              </p>
                            </div>
                            <span>
                              Saldo {formatCurrency(creditPendingBalance)}
                            </span>
                          </div>
                          <CreditInitialPaymentsEditor
                            payments={creditInitialPayments}
                            onChange={setCreditInitialPayments}
                          />
                          <div className={styles.creditPaymentSummary}>
                            <div>
                              <span>Total de la venta</span>
                              <strong>{formatCurrency(totalAmount)}</strong>
                            </div>
                            <div>
                              <span>Abona ahora</span>
                              <strong>{formatCurrency(creditInitialPayment)}</strong>
                            </div>
                            <div className={styles.creditPaymentPendingRow}>
                              <span>Queda debiendo</span>
                              <strong>{formatCurrency(creditPendingBalance)}</strong>
                            </div>
                          </div>
                          <label className={styles.field}>
                            <span className={styles.fieldLabel}>
                              Fecha acordada de pago <em>Opcional</em>
                            </span>
                            <input
                              aria-describedby="credit-due-date-help"
                              className={styles.input}
                              min={saleDate}
                              type="date"
                              value={creditDueDate}
                              onChange={(event) =>
                                setCreditDueDate(event.target.value)
                              }
                            />
                            <span
                              className={styles.fieldHint}
                              id="credit-due-date-help"
                            >
                              Selecciona únicamente una fecha realmente acordada con
                              el cliente.
                            </span>
                          </label>
                        </div>
                      ) : null}
                    </section>

                    <section className={styles.paymentSection}>
                      <div className={styles.paymentSectionHeader}>
                        <span className={styles.paymentStepBadge}><ReceiptText aria-hidden="true" /></span>
                        <h3>Descuento y comprobante</h3>
                      </div>
                      {!discountOpen ? (
                        <button
                          className={styles.linkButton}
                          type="button"
                          onClick={() => setDiscountOpen(true)}
                        >
                          <span aria-hidden="true">%</span>
                          <span>Agregar un descuento</span>
                        </button>
                      ) : (
                        <div className={styles.discountCard}>
                          <div className={styles.discountHeader}>
                            <strong>Descuento</strong>
                            <button
                              aria-label="Quitar descuento"
                              className={styles.discountClose}
                              type="button"
                              onClick={() => setDiscountOpen(false)}
                            >
                              ×
                            </button>
                          </div>
                          <div className={styles.discountFields}>
                            <input
                              aria-label="Porcentaje de descuento"
                              className={styles.input}
                              inputMode="decimal"
                              placeholder="0 %"
                              type="text"
                              value={discountPercentInput}
                              onChange={(event) =>
                                handleDiscountPercentChange(event.target.value)
                              }
                            />
                            <span className={styles.discountEqual}>=</span>
                            <input
                              aria-label="Valor del descuento"
                              className={styles.input}
                              inputMode="decimal"
                              placeholder="0"
                              type="text"
                              value={discountAmountInput}
                              onChange={(event) =>
                                handleDiscountAmountChange(event.target.value)
                              }
                            />
                          </div>
                        </div>
                      )}

                      <CheckoutInvoiceOption
                        checked={checkoutInvoice.selected}
                        sandbox={checkoutInvoice.mode === 'sandbox'}
                        isSubmitting={createSaleMutation.isPending}
                        reason={checkoutInvoiceIssue}
                        onChange={checkoutInvoice.select}
                      />

                      <label className={styles.field}>
                        <span className={styles.fieldLabel}>Nota del comprobante</span>
                        <textarea
                          className={styles.textarea}
                          placeholder="Agregar nota..."
                          rows={2}
                          value={receiptNote}
                          onChange={(event) => setReceiptNote(event.target.value)}
                        />
                      </label>
                    </section>
                  </div>
                </div>

                <div className={`${styles.panelFooter} ${pos.paymentSummary}`}>
                  <div className={pos.summaryHero}>
                    <span>{settlement === 'CREDIT' ? 'Total de la venta a crédito' : 'Total a cobrar'}</span>
                    <strong><PosAmount value={totalAmount} announce /></strong>
                    <small>{totalItems} {totalItems === 1 ? 'unidad' : 'unidades'}</small>
                  </div>
                  <ul aria-label="Productos en esta venta" className={pos.summaryProducts}>
                    {cartItems.map((item) => (
                      <li key={item.product.id}>
                        <span title={item.product.name}>{item.quantity} × {item.product.name}</span>
                        <strong><PosAmount value={item.lineTotal} /></strong>
                      </li>
                    ))}
                  </ul>
                  <div className={styles.paymentDetailCard}>
                    <button
                      className={styles.paymentDetailHeader}
                      aria-expanded={paymentDetailsOpen}
                      type="button"
                      onClick={() => setPaymentDetailsOpen((current) => !current)}
                    >
                      <span>Detalle del pago</span>
                      <span>{paymentDetailsOpen ? '⌃' : '⌄'}</span>
                    </button>

                    {paymentDetailsOpen ? (
                      <div className={styles.paymentDetailBody}>
                        <div className={styles.paymentDetailRow}>
                          <span>Subtotal sin impuestos</span>
                          <strong>
                            {formatCurrency(cartFinancials.subtotalBeforeTax)}
                          </strong>
                        </div>

                        <div className={styles.paymentDetailTaxes}>
                          <p className={styles.paymentDetailSectionTitle}>Impuestos</p>
                          {cartFinancials.breakdown.length > 0 ? (
                            cartFinancials.breakdown.map((line) => (
                              <div className={styles.taxLine} key={line.key}>
                                <div>
                                  <p className={styles.taxLineLabel}>{line.label}</p>
                                  <p className={styles.taxLineMeta}>
                                    Base {formatCurrency(line.baseAmount)}
                                    <br />
                                    {totalItems.toString()} productos
                                  </p>
                                </div>
                                <div className={styles.taxLineAmount}>
                                  <strong>{formatCurrency(line.taxAmount)}</strong>
                                  <span className={styles.taxLineBadge}>
                                    {line.rate.toFixed(0)}%
                                  </span>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className={styles.taxLineMeta}>Sin impuestos aplicados</p>
                          )}
                        </div>

                        {discountOpen && discountTotal > 0 ? (
                          <div className={styles.paymentDetailRow}>
                            <span>Descuento</span>
                            <strong>- {formatCurrency(discountTotal)}</strong>
                          </div>
                        ) : null}

                        <div className={styles.paymentDetailDivider} />

                        <div className={styles.paymentDetailRow}>
                          <span>Total impuestos</span>
                          <strong>{formatCurrency(cartFinancials.totalTaxes)}</strong>
                        </div>
                        <div className={styles.paymentDetailRowStrong}>
                          <span>Subtotal con impuestos</span>
                          <strong>{formatCurrency(totalAmount)}</strong>
                        </div>
                        {settlement === 'CREDIT' ? (
                          <>
                            <div className={styles.paymentDetailRow}>
                              <span>Abono inicial</span>
                              <strong>
                                {formatCurrency(creditInitialPayment)}
                              </strong>
                            </div>
                            <div className={styles.paymentDetailRowStrong}>
                              <span>Saldo pendiente</span>
                              <strong>
                                {formatCurrency(creditPendingBalance)}
                              </strong>
                            </div>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className={`${styles.paymentFooterActions} ${pos.paymentActions}`}>
                    <button
                      aria-label="Imprimir prefactura"
                      className={styles.footerUtilityButton}
                      disabled={cartItems.length === 0 || totalAmount <= 0}
                      type="button"
                      onClick={handlePrintCurrentOrder}
                    >
                      <PrinterIcon />
                    </button>

                    <button
                      className={styles.continueButton}
                      disabled={
                        createSaleMutation.isPending ||
                        cartItems.length === 0 ||
                        totalAmount <= 0
                      }
                      type="button"
                      onClick={handleCatalogSaleSubmit}
                    >
                      <span className={styles.continueText}>
                        {createSaleMutation.isPending
                          ? 'Registrando…'
                          : 'Crear venta'}
                      </span>
                      <strong><PosAmount value={totalAmount} /></strong>
                    </button>
                  </div>
                </div>
              </section>
            )}
          </aside>
        </div>
      </RetailPageLayout>

      <SalesHistoryDrawer
        initialMode={historyInitialMode}
        initialSaleId={historyInitialSaleId}
        isOpen={isSalesHistoryOpen}
        sales={salesHistory}
        onClose={() => {
          setSalesHistoryOpen(false)
          setHistoryInitialSaleId(null)
          setHistoryInitialMode(null)
        }}
        onCashSessionRequired={() => beginCashSessionFlow('SALES_HISTORY')}
      />

      <HeldSalesDrawer
        canRegisterShortages={canRegisterInventoryShortages}
        cancellingId={
          cancelHeldSaleMutation.isPending
            ? (cancelHeldSaleMutation.variables ?? null)
            : null
        }
        registeringShortagesId={
          registerHeldSaleShortagesMutation.isPending
            ? (registerHeldSaleShortagesMutation.variables ?? null)
            : null
        }
        heldSales={heldSales}
        isLoading={heldSalesQuery.isLoading}
        isOpen={isHeldSalesOpen}
        onCancel={handleCancelHeldSale}
        onClose={() => setHeldSalesOpen(false)}
        onResume={handleResumeHeldSale}
        onRegisterShortages={handleRegisterHeldSaleShortages}
      />

      <HoldSaleModal
        customers={customers}
        defaultCustomerId={activeHeldSale?.customer?.id ?? selectedCustomerId}
        defaultLabel={
          activeHeldSale?.label ??
          customers.find((customer) => customer.id === selectedCustomerId)?.name ??
          ''
        }
        defaultNotes={activeHeldSale?.notes ?? receiptNote}
        isEditing={activeHeldSale !== null}
        isOpen={isHoldSaleModalOpen}
        isSaving={
          createHeldSaleMutation.isPending || updateHeldSaleMutation.isPending
        }
        onClose={() => setHoldSaleModalOpen(false)}
        onSave={handleSaveHeldSale}
      />

      {isSortDrawerOpen ? (
        <ProductSortDrawer
          value={sortOption}
          onClose={() => setSortDrawerOpen(false)}
          onApply={(nextValue) => {
            setSortOption(nextValue)
            setSortDrawerOpen(false)
          }}
        />
      ) : null}

      <CashRegisterFlowDrawer
        mode={cashRegisterDrawerMode}
        isOpen={isCashRegisterDrawerOpen}
        onClose={() => setCashRegisterDrawerOpen(false)}
        onOpened={resumePendingCashIntent}
      />

      <QuickCreateCustomerDrawer
        customers={customers}
        isOpen={quickCustomerTarget !== null}
        onClose={() => setQuickCustomerTarget(null)}
        onSelected={handleQuickCustomerSelected}
      />

      {isQuickSaleDrawerOpen ? (
        <DrawerShell
          title="Crear Venta"
          subtitle="Los campos marcados con asterisco (*) son obligatorios"
          icon={<SaleDrawerIcon />}
          onClose={() => setQuickSaleDrawerOpen(false)}
        >
          <div className={styles.drawerForm}>
            <div className={styles.segmentedControl}>
              <button
                className={
                  quickSaleForm.settlement === 'PAID'
                    ? styles.segmentButtonActiveSuccess
                    : styles.segmentButton
                }
                type="button"
                onClick={() =>
                  setQuickSaleForm((currentState) => ({
                    ...currentState,
                    settlement: 'PAID',
                  }))
                }
              >
                Pagada
              </button>
              <button
                className={
                  quickSaleForm.settlement === 'CREDIT'
                    ? styles.segmentButtonActiveDanger
                    : styles.segmentButton
                }
                type="button"
                onClick={() =>
                  setQuickSaleForm((currentState) => ({
                    ...currentState,
                    settlement: 'CREDIT',
                  }))
                }
              >
                A crédito
              </button>
            </div>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Fecha de la venta *</span>
              <input
                className={styles.input}
                type="date"
                value={quickSaleForm.saleDate}
                onChange={(event) =>
                  setQuickSaleForm((currentState) => ({
                    ...currentState,
                    saleDate: event.target.value,
                  }))
                }
              />
            </label>

            {quickSaleForm.settlement === 'CREDIT' ? (
              <div className={styles.creditTermsCard}>
                <div className={styles.creditTermsSummary}>
                  <div>
                    <strong>Condiciones del crédito</strong>
                    <p>
                      Si no hay una fecha acordada, puedes dejar el vencimiento
                      vacío.
                    </p>
                  </div>
                  <span>
                    Saldo {formatCurrency(quickSalePendingBalance)}
                  </span>
                </div>
                <CreditInitialPaymentsEditor
                  payments={quickSaleForm.initialPayments}
                  onChange={(initialPayments) =>
                    setQuickSaleForm((currentState) => ({
                      ...currentState,
                      initialPayments,
                    }))
                  }
                />
                <div className={styles.creditPaymentSummary}>
                  <div>
                    <span>Total de la venta</span>
                    <strong>{formatCurrency(quickSaleAmount)}</strong>
                  </div>
                  <div>
                    <span>Abona ahora</span>
                    <strong>{formatCurrency(quickSaleInitialPayment)}</strong>
                  </div>
                  <div className={styles.creditPaymentPendingRow}>
                    <span>Queda debiendo</span>
                    <strong>{formatCurrency(quickSalePendingBalance)}</strong>
                  </div>
                </div>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>
                    Fecha acordada de pago <em>Opcional</em>
                  </span>
                  <input
                    className={styles.input}
                    min={quickSaleForm.saleDate}
                    type="date"
                    value={quickSaleForm.dueDate}
                    onChange={(event) =>
                      setQuickSaleForm((currentState) => ({
                        ...currentState,
                        dueDate: event.target.value,
                      }))
                    }
                  />
                </label>
              </div>
            ) : null}

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Valor *</span>
              <div className={styles.amountCard}>
                <input
                  className={styles.amountInput}
                  inputMode="decimal"
                  placeholder="0"
                  type="text"
                  value={quickSaleForm.amountInput}
                  onChange={(event) =>
                    setQuickSaleForm((currentState) => ({
                      ...currentState,
                      amountInput: event.target.value,
                    }))
                  }
                />
                <div className={styles.amountSummary}>
                  <span>Valor total</span>
                  <strong>= {formatCurrency(quickSaleAmount)}</strong>
                </div>
              </div>
            </label>

            {quickSaleForm.settlement === 'PAID' ? (
              <div className={styles.fieldGroup}>
                <p className={styles.helperTitle}>
                  Selecciona el método de pago
                  <span className={styles.requiredAsterisk}>*</span>
                </p>
                <PaymentMethodSelector
                  value={quickSaleForm.paymentOption}
                  onChange={(nextValue) =>
                    setQuickSaleForm((currentState) => ({
                      ...currentState,
                      paymentOption: nextValue,
                    }))
                  }
                />
              </div>
            ) : null}

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Agrega un cliente a la venta *</span>
              <div className={styles.customerSelectRow}>
                <SearchableSelect
                  className={styles.select}
                  value={quickSaleForm.customerId}
                  onChange={(event) => {
                    if (event.target.value === createCustomerSelectValue) {
                      handleOpenQuickCustomerDrawer('QUICK_SALE')
                      return
                    }

                    setQuickSaleForm((currentState) => ({
                      ...currentState,
                      customerId: event.target.value,
                    }))
                  }}
                >
                  <option value="">Selecciona un cliente</option>
                  <option value={createCustomerSelectValue}>
                    ＋ Crear cliente nuevo
                  </option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </SearchableSelect>
                <button
                  aria-label="Crear cliente sin salir de la venta"
                  className={styles.addCustomerButton}
                  title="Crear cliente"
                  type="button"
                  onClick={() => handleOpenQuickCustomerDrawer('QUICK_SALE')}
                >
                  +
                </button>
              </div>
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Nota del comprobante</span>
              <textarea
                className={styles.textarea}
                placeholder="Agregar nota..."
                rows={4}
                value={quickSaleForm.note}
                onChange={(event) =>
                  setQuickSaleForm((currentState) => ({
                    ...currentState,
                    note: event.target.value,
                  }))
                }
              />
            </label>

            {checkoutErrorMessage ? (
              <FormValidationAlert message={checkoutErrorMessage} />
            ) : null}

            <button
              className={styles.primaryActionButton}
              disabled={createSaleMutation.isPending}
              type="button"
              onClick={() => {
                prepareCashRegisterSound()
                void handleCreateQuickSale()
              }}
            >
              {createSaleMutation.isPending
                ? 'Registrando venta…'
                : 'Crear venta'}
            </button>
          </div>
        </DrawerShell>
      ) : null}

      {isQuickExpenseDrawerOpen ? (
        <DrawerShell
          title="Nuevo gasto"
          subtitle="Los campos marcados con asterisco (*) son obligatorios"
          icon={<ExpenseDrawerIcon />}
          onClose={() => setQuickExpenseDrawerOpen(false)}
        >
          <div className={styles.drawerForm}>
            <div className={styles.segmentedControl}>
              <button
                className={
                  quickExpenseForm.status === 'PAID'
                    ? styles.segmentButtonActiveSuccess
                    : styles.segmentButton
                }
                type="button"
                onClick={() =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    status: 'PAID',
                  }))
                }
              >
                Pagada
              </button>
              <button
                className={
                  quickExpenseForm.status === 'PENDING'
                    ? styles.segmentButtonActiveDanger
                    : styles.segmentButton
                }
                type="button"
                onClick={() =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    status: 'PENDING',
                  }))
                }
              >
                En deuda
              </button>
            </div>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Fecha del gasto *</span>
              <input
                className={styles.input}
                type="date"
                value={quickExpenseForm.expenseDate}
                onChange={(event) =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    expenseDate: event.target.value,
                  }))
                }
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Categoría del gasto *</span>
              <SearchableSelect
                className={styles.select}
                value={quickExpenseForm.categoryId}
                onChange={(event) =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    categoryId: event.target.value,
                  }))
                }
              >
                <option value="">Selecciona una categoría</option>
                {expenseCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Valor *</span>
              <div className={styles.amountCard}>
                <input
                  className={styles.amountInput}
                  inputMode="decimal"
                  placeholder="0"
                  type="text"
                  value={quickExpenseForm.amountInput}
                  onChange={(event) =>
                    setQuickExpenseForm((currentState) => ({
                      ...currentState,
                      amountInput: event.target.value,
                    }))
                  }
                />
                <div className={styles.amountSummary}>
                  <span>Valor total</span>
                  <strong>= {formatCurrency(quickExpenseAmount)}</strong>
                </div>
              </div>
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                ¿Quieres darle un nombre a este gasto?
              </span>
              <input
                className={styles.input}
                placeholder="Escríbelo aquí"
                type="text"
                value={quickExpenseForm.concept}
                onChange={(event) =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    concept: event.target.value,
                  }))
                }
              />
            </label>

            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                Agrega un proveedor al gasto
                {quickExpenseForm.status === 'PENDING' ? ' *' : ''}
              </span>
              <SearchableSelect
                className={styles.select}
                value={quickExpenseForm.supplierId}
                onChange={(event) =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    supplierId: event.target.value,
                  }))
                }
              >
                <option value="">Selecciona un proveedor</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>

            {quickExpenseForm.status === 'PAID' ? (
              <div className={styles.fieldGroup}>
                <p className={styles.helperTitle}>
                  Selecciona el método de pago
                  <span className={styles.requiredAsterisk}>*</span>
                </p>
                <PaymentMethodSelector
                  value={quickExpenseForm.paymentOption}
                  onChange={(nextValue) =>
                    setQuickExpenseForm((currentState) => ({
                      ...currentState,
                      paymentOption: nextValue,
                    }))
                  }
                />
              </div>
            ) : null}

            <label className={styles.field}>
              <span className={styles.fieldLabel}>Nota del comprobante</span>
              <textarea
                className={styles.textarea}
                placeholder="Agregar nota..."
                rows={4}
                value={quickExpenseForm.note}
                onChange={(event) =>
                  setQuickExpenseForm((currentState) => ({
                    ...currentState,
                    note: event.target.value,
                  }))
                }
              />
            </label>

            {checkoutErrorMessage ? (
              <FormValidationAlert message={checkoutErrorMessage} />
            ) : null}

            <button
              className={styles.primaryActionButton}
              disabled={createExpenseMutation.isPending}
              type="button"
              onClick={() => {
                void handleCreateQuickExpense()
              }}
            >
              Crear gasto
            </button>
          </div>
        </DrawerShell>
      ) : null}

      {completedSale ? (
        <SaleSuccessModal
          invoiceProgress={checkoutInvoice.result?.saleId === completedSale.id ? checkoutInvoice.result.progress : undefined}
          sale={completedSale}
          onClose={() => clearCheckoutFeedback()}
          onCorrectSale={() => openSaleCorrection(completedSale)}
        />
      ) : null}

      <SideDrawer
        description="Selecciona la presentación del combo. Solo se agregará la opción elegida y sus componentes se descontarán al cobrar."
        isOpen={selectedVariantEntry !== null}
        title={selectedVariantEntry?.name ?? 'Elegir opción'}
        titleAccessory={
          <span className={styles.variantDrawerIcon}><Layers3 aria-hidden="true" /></span>
        }
        onClose={() => setSelectedVariantEntry(null)}
      >
        {selectedVariantEntry ? (
          <div className={styles.variantPicker}>
            <div className={styles.variantPickerSummary}>
              <span>{selectedVariantEntry.products.length} opciones disponibles</span>
              <strong>Elige una para agregarla a la venta</strong>
            </div>
            <div className={styles.variantOptionList}>
              {selectedVariantEntry.products.map((variant) => {
                const canSellVariant = canSellProductQuantity(
                  variant,
                  (cartQuantitiesByProductId.get(variant.id) ?? 0) + 1,
                  allowSaleWithoutStock,
                )
                const quantityInCart = cartQuantitiesByProductId.get(variant.id) ?? 0

                return (
                  <button
                    className={styles.variantOptionCard}
                    disabled={!canSellVariant}
                    key={variant.id}
                    type="button"
                    onClick={() => {
                      addProduct(variant)
                      setSelectedVariantEntry(null)
                    }}
                  >
                    <span className={styles.variantOptionMark}>
                      {(variant.variantName ?? variant.name).slice(0, 1).toUpperCase()}
                    </span>
                    <span className={styles.variantOptionCopy}>
                      <strong>{variant.variantName ?? variant.name}</strong>
                      <small>{getProductAvailabilityLabel(variant)}</small>
                    </span>
                    <span className={styles.variantOptionPrice}>
                      <strong>{formatCurrency(variant.price)}</strong>
                      {quantityInCart > 0 ? <small>{quantityInCart} en canasta</small> : null}
                    </span>
                  </button>
                )
              })}
            </div>
            <p className={styles.variantPickerHint}>
              Cada opción puede tener su propio precio, código de barras, receta y disponibilidad.
            </p>
          </div>
        ) : null}
      </SideDrawer>

      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        title="Escanear producto para la venta"
        onClose={() => setBarcodeScannerOpen(false)}
        onDetected={handleBarcodeScan}
      />

      {isChangeModalOpen ? (
        <ChangeCalculatorModal
          saleTotal={cashCatalogPaymentTotal > 0 ? cashCatalogPaymentTotal : totalAmount}
          amountTenderedInput={amountTenderedInput}
          isSubmitting={createSaleMutation.isPending}
          onAmountTenderedChange={setAmountTenderedInput}
          onClose={() => setChangeModalOpen(false)}
          onConfirm={() => {
            prepareCashRegisterSound()
            void handleCreateCatalogSale()
          }}
        />
      ) : null}
    </>
  )
}
