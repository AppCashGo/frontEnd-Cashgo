import { useQuery } from '@tanstack/react-query'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { ConfirmationArtwork } from '@/shared/components/ui/ConfirmationArtwork'
import {
  useCurrentCashRegisterQuery,
  useReserveSummaryQuery,
} from '@/modules/cash-register/hooks/use-cash-register-query'
import type { PaymentFundSource } from '@/modules/cash-register/types/cash-register'
import type { KeyboardEvent, ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  Camera,
  ChevronDown,
  CircleDollarSign,
  ClipboardCheck,
  FileUp,
  FileText,
  Save,
  Layers3,
  Pencil,
  Plus,
  RotateCcw,
  ScanBarcode,
  SlidersHorizontal,
  Store,
  Tags,
  Trash2,
  Truck,
} from 'lucide-react'
import { PurchaseProductPicker } from '@/modules/inventory/components/PurchaseProductPicker'
import { InventoryCountDrawer } from '@/modules/inventory/components/InventoryCountDrawer'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getAuthWorkspaceVersion } from '@/shared/services/auth-session'
import {
  getActiveBusinessCategory,
  getActiveBusinessRole,
} from '@/modules/auth/utils/get-active-business'
import { isAdminWorkspaceRole, isTeamManagementRole } from '@/shared/constants/user-roles'
import {
  RetailProductCreateWorkspace,
  type RetailProductCreateWorkspaceTab,
} from '@/modules/inventory/components/RetailProductCreateWorkspace'
import {
  useProductsQuery,
  useUpdateProductMutation,
} from '@/modules/products/hooks/use-products-query'
import { matchesProductSearch } from '@/modules/products/utils/matches-product-search'
import { getProductAvailabilityLabel } from '@/modules/products/utils/product-sale-availability'
import {
  useCreateInventoryCategoryMutation,
  useDeleteInventoryCategoryMutation,
  useInventoryCategoriesQuery,
  useInventoryLowStockQuery,
  useCreateInventoryAdjustmentMutation,
  useRegisterInventoryPurchaseMutation,
  useUploadInventoryPurchaseInvoiceMutation,
  useUpdateInventoryCategoryMutation,
  useUpdateInventoryProductTaxesMutation,
} from '@/modules/inventory/hooks/use-inventory-query'
import { getInventoryCopy } from '@/modules/inventory/i18n/inventory-copy'
import { exportInventoryReport } from '@/modules/inventory/services/inventory-api'
import { inventoryTaxOptions } from '@/modules/inventory/constants/inventory-tax-options'
import type { ExpensePaymentMethod } from '@/modules/expenses/types/expense'
import {
  toExpenseDateInputValue,
  toExpenseRequestDate,
} from '@/modules/expenses/utils/format-expense'
import { toDateOnlyRequestDate } from '@/shared/utils/date-input'
import type {
  InventoryAdjustmentInput,
  InventoryProductCategory,
  InventoryProductCategoryInput,
  ManualInventoryAdjustmentType,
} from '@/modules/inventory/types/inventory'
import type {
  Product,
  ProductMutationInput,
} from '@/modules/products/types/product'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import { getProductStockStatus } from '@/modules/products/utils/product-stock-status'
import { SalesProductPhoto } from '@/modules/sales/components/SalesVisuals'
import {
  useBusinessSettingsQuery,
  useUpdateBusinessSettingsMutation,
} from '@/modules/settings/hooks/use-settings-query'
import { buildConfiguredCatalogUrl } from '@/modules/settings/utils/virtual-catalog'
import { useSuppliersQuery } from '@/modules/suppliers/hooks/use-suppliers-query'
import { QuickCreateSupplierDrawer } from '@/modules/suppliers/components/QuickCreateSupplierDrawer'
import { routePaths, routeSegments } from '@/routes/route-paths'
import { getModuleNavigationRoutes } from '@/routes/module-navigation-routes'
import { useAppTranslation } from '@/shared/i18n/use-app-translation'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import retailStyles from '@/shared/components/retail/RetailUI.module.css'
import { RetailEmptyState } from '@/shared/components/retail/RetailEmptyState'
import { PageLoadingState } from '@/shared/components/states/PageLoadingState'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { WorkspaceBusinessTitle } from '@/shared/components/retail/WorkspaceBusinessTitle'
import workspaceVisual from '@/shared/components/retail/WorkspaceVisual.module.css'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import { DrawerActionFooter } from '@/shared/components/ui/DrawerActionFooter'
import { FormValidationAlert } from '@/shared/components/ui/FormValidationAlert'
import { SideDrawer } from '@/shared/components/ui/SideDrawer'
import { downloadCsvAsWorkbook } from '@/shared/utils/download-workbook'
import { formatCurrency } from '@/shared/utils/format-currency'
import { playWorkspaceSound, prepareWorkspaceSound } from '@/shared/hooks/use-workspace-sound'
import { ApiError } from '@/shared/services/api-client'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { BarcodeScannerModal } from '@/shared/barcode/BarcodeScannerModal'
import { normalizeBarcode } from '@/shared/barcode/normalize-barcode'
import { useHardwareBarcodeScanner } from '@/shared/barcode/use-hardware-barcode-scanner'
import { invoiceDate, matchInvoiceSupplier, parseEditableDecimal, purchaseCurrency, roundMonetaryAmount } from '@/modules/inventory/utils/purchase-invoice-review'
import { COLLECTED_PAYMENT_METHOD_OPTIONS, getSharedPaymentMethodLabel } from '@/shared/payments/payment-methods'
import { PurchaseInvoiceWizard, type InvoicePurchaseDraft, type InvoiceReviewDraft } from './PurchaseInvoiceWizard'
import { getJson, postFormData, deleteJson, getBlob } from '@/shared/services/api-client'
import { AppModal } from '@/shared/components/ui/AppModal'
import styles from './RetailInventoryWorkspace.module.css'

type PurchaseDraftSnapshot = {
  stage: 'form' | 'review'
  form: PurchaseFormState
  invoice: InvoicePurchaseDraft['invoice'] | null
  productLinks: InvoicePurchaseDraft['productLinks']
  review?: InvoiceReviewDraft
}

type PurchaseDraftRecord = {
  id: string
  revision: number
  updatedAt: string
  snapshot: PurchaseDraftSnapshot
  invoiceImageUrl: string | null
  invoiceImageName: string | null
}

type PurchaseDraftSummary = {
  id: string
  revision: number
  updatedAt: string
  reference: string
  supplierId: string
  supplierName: string | null
  itemCount: number
}


type InventoryFilter = 'ALL' | 'LOW'
type InventorySort = 'STOCK_ASC' | 'STOCK_DESC'

const CREATE_SUPPLIER_VALUE = '__create_supplier__'
const MAX_PURCHASE_INVOICE_SIZE_BYTES = 5 * 1024 * 1024
const PURCHASE_INVOICE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
])

type FeedbackTone = 'success' | 'info' | 'error'

type FeedbackMessage = {
  tone: FeedbackTone
  text: string
  purchaseId?: string
}

type InlineProductField = 'price' | 'cost' | 'stock'

type InlineProductDraft = Record<InlineProductField, string>

type InlineProductDrafts = Record<string, InlineProductDraft>

type CategoryEditorState = {
  id: string | null
  name: string
  isVisibleInCatalog: boolean
  productIds: string[]
}

type PurchaseFormState = {
  supplierId: string
  items: PurchaseLineState[]
  returnItems: Array<{ productId: string; quantity: string }>
  reference: string
  paymentMethod: ExpensePaymentMethod
  fundSource: PaymentFundSource
  status: 'PAID' | 'PENDING' | 'PARTIAL'
  amountPaid: string
  splitPayment: Record<PurchasePaymentPart, PurchasePaymentDraft> | null
  purchaseDate: string
  dueDate: string
  reason: string
}

type PurchasePaymentPart = 'first' | 'second'

type PurchasePaymentDraft = {
  method: Exclude<ExpensePaymentMethod, 'CREDIT'>
  fundSource: PaymentFundSource
  amount: string
}

const englishPurchasePaymentLabels: Record<ExpensePaymentMethod, string> = {
  CASH: 'Cash',
  CARD: 'Card',
  TRANSFER: 'Bank transfer',
  DIGITAL_WALLET: 'Nequi / Daviplata',
  BANK_DEPOSIT: 'Bank deposit',
  CREDIT: 'Credit',
  OTHER: 'Other',
}

function getPurchasePaymentMethodLabel(method: ExpensePaymentMethod, isEnglish: boolean) {
  return isEnglish ? englishPurchasePaymentLabels[method] : getSharedPaymentMethodLabel(method)
}

type PurchaseLineState = {
  id: number
  productId: string
  quantity: string
  unitCost: string
  lineTotal?: number
  isGift: boolean
  salePrice?: string
}

type AdjustmentFormState = {
  productId: string
  type: ManualInventoryAdjustmentType
  quantity: string
  reason: string
}

type TaxFormState = {
  selectedOptionId: string
  productIds: string[]
}

type DrawerShellProps = {
  title: string
  titleAccessory?: ReactNode
  panelClassName?: string
  isBusy?: boolean
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

type InventoryActionProps = {
  label: string
  primary?: boolean
  onClick: () => void
  children: ReactNode
}

function createDefaultCategoryEditorState(): CategoryEditorState {
  return {
    id: null,
    name: '',
    isVisibleInCatalog: true,
    productIds: [],
  }
}

let purchaseLineSequence = 0

function createPurchaseLineState(product: Product): PurchaseLineState {
  purchaseLineSequence += 1

  return {
    id: purchaseLineSequence,
    productId: product.id,
    quantity: '1',
    unitCost: product.cost > 0 ? String(product.cost) : '',
    isGift: false,
  }
}

function createDefaultPurchaseFormState(): PurchaseFormState {
  return {
    supplierId: '',
    items: [],
    returnItems: [],
    reference: '',
    paymentMethod: 'CASH',
    fundSource: 'REGISTER',
    status: 'PAID',
    amountPaid: '',
    splitPayment: null,
    purchaseDate: toExpenseDateInputValue(new Date()),
    dueDate: '',
    reason: '',
  }
}

function createDefaultAdjustmentFormState(): AdjustmentFormState {
  return {
    productId: '',
    type: 'OUT',
    quantity: '1',
    reason: '',
  }
}

function createDefaultTaxFormState(): TaxFormState {
  return {
    selectedOptionId: '',
    productIds: [],
  }
}

function normalizeOptionalText(value: string) {
  const trimmedValue = value.trim()

  return trimmedValue.length > 0 ? trimmedValue : undefined
}

function parsePositiveNumber(value: string) {
  const normalizedValue = value.replace(',', '.')
  const parsedValue = Number(normalizedValue)

  return Number.isFinite(parsedValue) && parsedValue > 0 ? parsedValue : 0
}

function parseNonNegativeNumber(value: string) {
  const normalizedValue = value.replace(',', '.')
  const parsedValue = Number(normalizedValue)

  return Number.isFinite(parsedValue) && parsedValue >= 0 ? parsedValue : -1
}

function formatEditableNumber(value: number) {
  const roundedValue = Math.round((value + Number.EPSILON) * 100) / 100

  return Number.isInteger(roundedValue)
    ? roundedValue.toString()
    : roundedValue.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
}

function getPurchaseUnitCost(item: PurchaseLineState) {
  return item.isGift ? 0 : roundMonetaryAmount(parseEditableDecimal(item.unitCost))
}

function getPurchaseLineTotal(item: PurchaseLineState) {
  const unitCost = getPurchaseUnitCost(item)
  const quantity = parsePositiveNumber(item.quantity)
  if (!Number.isFinite(unitCost)) return 0
  return item.lineTotal ?? roundMonetaryAmount(unitCost * quantity)
}

function parsePurchaseSalePrice(value?: string) {
  if (!value?.trim()) return undefined

  const price = roundMonetaryAmount(parseEditableDecimal(value))
  return price <= 99_999_999.99 ? price : Number.NaN
}

function getPurchaseMargin(price: number, cost: number) {
  return price > 0 ? (price - cost) / price : null
}

function getProjectedPurchaseCost(
  product: Product,
  quantity: number,
  unitCost: number,
  useWeightedAverageCost: boolean,
  incomingSubtotal = quantity * unitCost,
) {
  if (!useWeightedAverageCost || product.stock <= 0) return unitCost

  return roundMonetaryAmount(
    (product.stock * product.cost + incomingSubtotal) / (product.stock + quantity),
  )
}

function createInlineProductDraft(product: Product): InlineProductDraft {
  return {
    price: formatEditableNumber(product.price),
    cost: formatEditableNumber(product.cost),
    stock: product.stock.toString(),
  }
}

function createProductUpdateInput(
  product: Product,
  overrides: Partial<Pick<ProductMutationInput, InlineProductField>>,
): ProductMutationInput {
  return {
    barcode: product.barcode ?? undefined,
    categoryId: product.categoryId,
    cost: product.cost,
    description: product.description ?? undefined,
    isActive: product.isActive,
    isVisibleInCatalog: product.isVisibleInCatalog,
    minStock: product.minStock,
    name: product.name,
    price: product.price,
    sku: product.sku ?? undefined,
    stock: product.stock,
    taxLabel: product.taxLabel ?? undefined,
    taxRate: product.taxRate,
    unit: product.unit,
    ...overrides,
  }
}

function normalizePhone(value: string) {
  return value.replace(/\D/g, '')
}

function isProductLowStock(product: Product, defaultThreshold?: number) {
  const status = getProductStockStatus(product, defaultThreshold)
  return status === 'low' || status === 'out'
}

function clampPercentage(value: number) {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.max(0, Math.min(999, value))
}

function DrawerShell({
  title,
  titleAccessory,
  panelClassName = styles.drawer,
  isBusy = false,
  onClose,
  children,
  footer,
}: DrawerShellProps) {
  return (
    <SideDrawer
      bodyClassName={styles.drawerBody}
      className={styles.drawerBackdrop}
      closeButtonClassName={styles.drawerClose}
      closeLabel="Cerrar"
      confirmClose
      footer={footer}
      footerClassName={styles.drawerFooter}
      isOpen
      isCloseDisabled={isBusy}
      panelClassName={panelClassName}
      title={title}
      titleAccessory={titleAccessory}
      onClose={onClose}
    >
      {children}
    </SideDrawer>
  )
}

function InventoryAction({ label, primary = false, onClick, children }: InventoryActionProps) {
  return (
    <button
      className={styles.inventoryAction}
      data-primary={primary}
      type="button"
      onClick={onClick}
    >
      {children}
      <span>{label}</span>
    </button>
  )
}

function BoxIcon() {
  return (
    <svg aria-hidden="true" className={styles.iconSvg} viewBox="0 0 24 24">
      <path d="M4 7.5 12 4l8 3.5-8 3.5-8-3.5Zm2 3.15v5.35L11 18.2v-5.37l-5-2.18Zm7 7.55 5-2.2v-5.35l-5 2.18v5.37Z" />
    </svg>
  )
}

function TagsIcon() {
  return (
    <svg aria-hidden="true" className={styles.iconSvg} viewBox="0 0 24 24">
      <path d="M4 12.3V6.8c0-.99.81-1.8 1.8-1.8h5.5l8.7 8.7a1.8 1.8 0 0 1 0 2.55l-3.75 3.75a1.8 1.8 0 0 1-2.55 0L4 12.3Zm4.3-4.8a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z" />
    </svg>
  )
}

function TaxIcon() {
  return (
    <svg aria-hidden="true" className={styles.iconSvg} viewBox="0 0 24 24">
      <path d="M6 4h9l5 5v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm8 1.5V10h4.5" />
      <path d="M8 15h8M8 18h5M8 11h2" />
    </svg>
  )
}

function AdjustmentIcon() {
  return (
    <svg aria-hidden="true" className={styles.iconSvg} viewBox="0 0 24 24">
      <path d="M7 7h11m0 0-3-3m3 3-3 3M17 17H6m0 0 3 3m-3-3 3-3" />
      <path d="M4 4v16m16-16v16" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg aria-hidden="true" className={styles.iconSvg} viewBox="0 0 24 24">
      <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg aria-hidden="true" className={styles.chevronIcon} viewBox="0 0 24 24">
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}

function AlertIcon() {
  return (
    <svg aria-hidden="true" className={styles.alertIcon} viewBox="0 0 24 24">
      <path d="M12 3 2.8 20h18.4L12 3Z" />
      <path d="M12 9v5m0 3h.01" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" className={styles.searchIcon} viewBox="0 0 24 24">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 4 4" />
    </svg>
  )
}

export function RetailInventoryWorkspace() {
  const { languageCode } = useAppTranslation()
  const copy = getInventoryCopy(languageCode)
  const marginFormatter = useMemo(() => new Intl.NumberFormat(languageCode, {
    style: 'percent',
    maximumFractionDigits: 2,
  }), [languageCode])
  const { confirm, confirmationDialog } = useConfirmDialog()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const productsQuery = useProductsQuery()
  const authUser = useAuthSessionStore((state) => state.user)
  const workspaceVersion = getAuthWorkspaceVersion()
  const businessCategory = getActiveBusinessCategory(authUser)
  const isBakery = businessCategory === 'bakery_pastry'
  const activeBusinessRole = getActiveBusinessRole(authUser)
  const canManageInventory = isTeamManagementRole(activeBusinessRole)
  const canOpenProductImport = getModuleNavigationRoutes(
    languageCode,
    businessCategory,
    activeBusinessRole,
  ).some((route) => route.segment === routeSegments.products && route.isVisible)
  const suppliersQuery = useSuppliersQuery(canManageInventory)
  const categoriesQuery = useInventoryCategoriesQuery()
  const lowStockQuery = useInventoryLowStockQuery()
  const currentCashRegisterQuery = useCurrentCashRegisterQuery()
  const reserveSummaryQuery = useReserveSummaryQuery()
  const createCategoryMutation = useCreateInventoryCategoryMutation()
  const deleteCategoryMutation = useDeleteInventoryCategoryMutation()
  const updateCategoryMutation = useUpdateInventoryCategoryMutation()
  const createAdjustmentMutation = useCreateInventoryAdjustmentMutation()
  const updateProductTaxesMutation = useUpdateInventoryProductTaxesMutation()
  const updateProductMutation = useUpdateProductMutation()
  const registerPurchaseMutation = useRegisterInventoryPurchaseMutation()
  const uploadPurchaseInvoiceMutation =
    useUploadInventoryPurchaseInvoiceMutation()
  const businessSettingsQuery = useBusinessSettingsQuery(isAdminWorkspaceRole(activeBusinessRole))
  const updateBusinessSettingsMutation = useUpdateBusinessSettingsMutation()
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const trackedProducts = useMemo(
    () => products.filter((product) => product.inventoryBehavior !== 'MADE_TO_ORDER'),
    [products],
  )
  const purchasableProducts = useMemo(
    () => products.filter((product) => product.inventoryBehavior === 'PURCHASED'),
    [products],
  )
  const purchasableById = useMemo(
    () => new Map(purchasableProducts.map((product) => [product.id, product])),
    [purchasableProducts],
  )
  const suppliers = useMemo(
    () => suppliersQuery.data ?? [],
    [suppliersQuery.data],
  )
  const categories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  )
  const businessSettings = businessSettingsQuery.data
  const defaultStockThreshold = businessSettings?.defaultLowStockThreshold
  const lowStockCount = useMemo(
    () => products.filter((product) => isProductLowStock(product, defaultStockThreshold)).length,
    [defaultStockThreshold, products],
  )
  const [isPremiumBannerVisible, setPremiumBannerVisible] = useState(true)
  const [feedbackMessage, setFeedbackMessage] =
    useState<FeedbackMessage | null>(null)
  const [isPurchasePickerOpen, setPurchasePickerOpen] = useState(false)
  const [isPurchaseReturnPickerOpen, setPurchaseReturnPickerOpen] = useState(false)
  const [purchaseFormError, setPurchaseFormError] = useState<string | null>(
    null,
  )
  const [purchaseInvoiceFile, setPurchaseInvoiceFile] = useState<File | null>(
    null,
  )
  const [productDrafts, setProductDrafts] = useState<InlineProductDrafts>({})
  const [savingProductField, setSavingProductField] = useState<string | null>(
    null,
  )
  const [searchTerm, setSearchTerm] = useState('')
  const [isBarcodeScannerOpen, setBarcodeScannerOpen] = useState(false)
  const [barcodeScannerPurpose, setBarcodeScannerPurpose] =
    useState<'INVENTORY' | 'PURCHASE'>('INVENTORY')
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null)
  const [categorySearchTerm, setCategorySearchTerm] = useState('')
  const [assignedProductSearchTerm, setAssignedProductSearchTerm] = useState('')
  const [taxProductSearchTerm, setTaxProductSearchTerm] = useState('')
  const [isCreateMenuOpen, setCreateMenuOpen] = useState(false)
  const createMenuRef = useRef<HTMLDivElement>(null)
  const purchaseInvoiceInputRef = useRef<HTMLInputElement>(null)
  const purchaseSubmissionRef = useRef(false)
  const tableSectionRef = useRef<HTMLElement>(null)
  const [isCategoriesDrawerOpen, setCategoriesDrawerOpen] = useState(false)
  const [isCategoryEditorOpen, setCategoryEditorOpen] = useState(false)
  const [isSharePhoneModalOpen, setSharePhoneModalOpen] = useState(false)
  const [isTaxesDrawerOpen, setTaxesDrawerOpen] = useState(false)
  const [isTaxPickerOpen, setTaxPickerOpen] = useState(false)
  const [isTaxOptionsOpen, setTaxOptionsOpen] = useState(false)
  const [isDraftsOpen, setDraftsOpen] = useState(false)
  const [activeDraft, setActiveDraft] = useState<PurchaseDraftRecord | null>(null)
  const [reviewDraft, setReviewDraft] = useState<InvoiceReviewDraft | undefined>()
  const [savingDraft, setSavingDraft] = useState(false)
  const [draftListError, setDraftListError] = useState('')
  const [loadingDraftId, setLoadingDraftId] = useState<string | null>(null)
  const savedAttachment = useRef<File | null>(null)
  const draftSaveLock = useRef(false)
  const preparedDraft = useRef<{ record: PurchaseDraftRecord; signature: string; file: File | null } | null>(null)
  const draftsQuery = useQuery({
    queryKey: ['inventory-purchase-drafts', authUser?.businessId],
    queryFn: () => getJson<PurchaseDraftSummary[]>('/inventory/purchase-drafts'),
    enabled: canManageInventory && Boolean(authUser?.businessId),
  })
  const [isPurchaseDrawerOpen, setPurchaseDrawerOpen] = useState(false)
  const [isPurchaseSourceOpen, setPurchaseSourceOpen] = useState(false)
  const [invoicePurchaseData, setInvoicePurchaseData] = useState<InvoicePurchaseDraft['invoice'] | null>(null)
  const [invoiceProductLinks, setInvoiceProductLinks] = useState<InvoicePurchaseDraft['productLinks']>([])
  const isInvoicePurchase = invoicePurchaseData !== null
  const [isQuickSupplierOpen, setQuickSupplierOpen] = useState(false)
  const [isAdjustmentDrawerOpen, setAdjustmentDrawerOpen] = useState(false)
  const [isInventoryCountOpen, setInventoryCountOpen] = useState(false)
  const [shareCatalogPhone, setShareCatalogPhone] = useState('')
  const requestedStockFilter = searchParams.get('stock')
  const [activeInventoryFilter, setActiveInventoryFilter] =
    useState<InventoryFilter>(() => requestedStockFilter === 'low' ? 'LOW' : 'ALL')

  useEffect(() => {
    if (requestedStockFilter === 'low') {
      setActiveInventoryFilter('LOW')
      tableSectionRef.current?.scrollIntoView({ block: 'start' })
    }
  }, [requestedStockFilter])
  const [inventorySort, setInventorySort] = useState<InventorySort>('STOCK_ASC')
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null)
  const [taxPickerCategoryId, setTaxPickerCategoryId] = useState<string | null>(
    null,
  )
  const [categoryEditorState, setCategoryEditorState] =
    useState<CategoryEditorState>(createDefaultCategoryEditorState())
  const [purchaseFormState, setPurchaseFormState] = useState<PurchaseFormState>(
    createDefaultPurchaseFormState(),
  )
  const purchaseInvoicePreviewUrl = useMemo(
    () =>
      purchaseInvoiceFile ? URL.createObjectURL(purchaseInvoiceFile) : null,
    [purchaseInvoiceFile],
  )

  useEffect(() => {
    return () => {
      if (purchaseInvoicePreviewUrl) {
        URL.revokeObjectURL(purchaseInvoicePreviewUrl)
      }
    }
  }, [purchaseInvoicePreviewUrl])
  const [adjustmentFormState, setAdjustmentFormState] =
    useState<AdjustmentFormState>(createDefaultAdjustmentFormState())
  const [taxFormState, setTaxFormState] = useState<TaxFormState>(
    createDefaultTaxFormState(),
  )
  const productId = searchParams.get('productId')
  const initialProductBarcode = searchParams.get('barcode') ?? ''
  const rawTab = searchParams.get('tab')
  const productWorkspaceReturnPath =
    searchParams.get('returnTo') === routeSegments.sales
      ? routePaths.salesNew
      : null
  const productWorkspaceTab: RetailProductCreateWorkspaceTab =
    rawTab === 'variants' || rawTab === 'measures' ? rawTab : 'basic'
  const isManualCreateDrawerOpen = searchParams.get('create') === 'manual'
  const isProductWorkspaceOpen = isManualCreateDrawerOpen || Boolean(productId)
  const handleInventoryBarcodeScan = useCallback(
    (rawBarcode: string) => {
      const barcode = normalizeBarcode(rawBarcode)
      const product = trackedProducts.find(
        (candidate) => normalizeBarcode(candidate.barcode ?? '') === barcode,
      )

      setBarcodeScannerOpen(false)
      setActiveCategoryId(null)
      setActiveInventoryFilter('ALL')

      if (!product) {
        setUnknownBarcode(barcode)
        setFeedbackMessage({
          tone: 'error',
          text: `No encontramos un producto con el código ${barcode}.`,
        })
        return
      }

      setUnknownBarcode(null)
      setSearchTerm(barcode)
      setFeedbackMessage({
        tone: 'success',
        text: `Encontramos ${product.name}.`,
      })
      window.requestAnimationFrame(() => tableSectionRef.current?.focus())
    },
    [trackedProducts],
  )

  const handlePurchaseBarcodeScan = useCallback(
    (rawBarcode: string) => {
      const barcode = normalizeBarcode(rawBarcode)
      const product = purchasableProducts.find(
        (candidate) => normalizeBarcode(candidate.barcode ?? '') === barcode,
      )

      setBarcodeScannerOpen(false)
      if (!product) {
        setPurchaseFormError(
          `No encontramos un producto con el código ${barcode}. Créalo antes de registrar la compra.`,
        )
        return
      }

      setPurchaseFormError(null)
      setPurchaseFormState((currentState) => {
        const existingItem = currentState.items.find(
          (item) => item.productId === product.id,
        )
        if (existingItem) {
          return {
            ...currentState,
            items: currentState.items.map((item) =>
              item.id === existingItem.id
                ? {
                    ...item,
                    quantity: String(parsePositiveNumber(item.quantity) + 1),
                    lineTotal: undefined,
                  }
                : item,
            ),
          }
        }

        return {
          ...currentState,
          items: [...currentState.items, createPurchaseLineState(product)],
        }
      })
    },
    [purchasableProducts],
  )

  useHardwareBarcodeScanner({
    enabled:
      !isProductWorkspaceOpen &&
      !isBarcodeScannerOpen &&
      !isAdjustmentDrawerOpen &&
      !isInventoryCountOpen &&
      !isPurchaseSourceOpen,
    onScan: isPurchaseDrawerOpen
      ? handlePurchaseBarcodeScan
      : handleInventoryBarcodeScan,
  })
  const activeTaxOption = inventoryTaxOptions.find(
    (option) => option.id === taxFormState.selectedOptionId,
  )
  const selectedAdjustmentProduct = products.find(
    (product) => product.id === adjustmentFormState.productId,
  )
  const grossPurchaseTotal = roundMonetaryAmount(
    purchaseFormState.items.reduce((total, item) => total + getPurchaseLineTotal(item), 0),
  )
  const returnItems = purchaseFormState.returnItems.map((item) => {
    const product = purchasableById.get(item.productId)
    return { ...item, product, units: parsePositiveNumber(item.quantity) }
  })
  const invalidReturn = returnItems.some(({ product, units }) =>
    !product?.isActive || !Number.isSafeInteger(units) ||
    units < 1 || units > product.stock || product.cost <= 0,
  )
  const returnTotal = roundMonetaryAmount(
    returnItems.reduce((total, { product, units }) =>
      total + (product && Number.isSafeInteger(units) ? units * product.cost : 0), 0),
  )
  const returnValidationError = invalidReturn
    ? languageCode === 'en' ? 'Review the quantities and stock of the returned products.' : 'Revisa las cantidades y existencias de los productos devueltos.'
    : returnTotal > grossPurchaseTotal
      ? languageCode === 'en' ? 'The return cannot exceed the purchase total.' : 'La devolución no puede superar el total de la compra.'
      : null
  const estimatedPurchaseTotal = Math.max(roundMonetaryAmount(grossPurchaseTotal - returnTotal), 0)
  const returnUnitsByProduct = new Map(returnItems.map(({ productId, units }) => [productId, units]))
  const purchaseLineMargins = purchaseFormState.items.map((item) => {
    const product = purchasableById.get(item.productId)
    const quantity = parsePositiveNumber(item.quantity)
    const unitCost = getPurchaseUnitCost(item)
    const projectedCost = product && Number.isSafeInteger(quantity) && quantity > 0 &&
      Number.isFinite(unitCost) && (item.isGift || unitCost > 0)
      ? getProjectedPurchaseCost(
        { ...product, stock: Math.max(0, product.stock - (returnUnitsByProduct.get(product.id) ?? 0)) },
        quantity,
        unitCost,
        businessSettings?.useWeightedAverageCost ?? true,
        getPurchaseLineTotal(item),
      )
      : null
    const currentMargin = product ? getPurchaseMargin(product.price, product.cost) : null
    const unchangedPriceMargin = product && projectedCost !== null
      ? getPurchaseMargin(product.price, projectedCost)
      : null
    const marginDrops = currentMargin !== null && unchangedPriceMargin !== null &&
      unchangedPriceMargin < currentMargin &&
      marginFormatter.format(unchangedPriceMargin) !== marginFormatter.format(currentMargin)
    return { currentMargin, unchangedPriceMargin, projectedCost, marginDrops }
  })
  const hasPurchaseMarginDrops = purchaseLineMargins.some((line) => line.marginDrops)

  const purchaseProductIds = purchaseFormState.items
    .map((item) => item.productId)
    .filter(Boolean)
  const hasDuplicatePurchaseProducts =
    new Set(purchaseProductIds).size !== purchaseProductIds.length
  const duplicatePurchaseProductIds = new Set(
    purchaseProductIds.filter(
      (productId, index) => purchaseProductIds.indexOf(productId) !== index,
    ),
  )
  const splitPayment = purchaseFormState.status === 'PENDING' ? null : purchaseFormState.splitPayment
  const firstSplitPaymentAmount = splitPayment ? parsePositiveNumber(splitPayment.first.amount) : 0
  const splitPayments = splitPayment
    ? (['first', 'second'] as const).map((part) => {
        const draft = splitPayment[part]
        const amount = part === 'second' && purchaseFormState.status === 'PAID'
          ? (firstSplitPaymentAmount > 0
              ? Math.max(roundMonetaryAmount(estimatedPurchaseTotal - firstSplitPaymentAmount), 0)
              : 0)
          : parsePositiveNumber(draft.amount)
        return { method: draft.method, fundSource: draft.fundSource, amount }
      })
    : null
  const splitPaymentAmount = splitPayments
    ? roundMonetaryAmount(splitPayments.reduce((total, payment) => total + payment.amount, 0))
    : 0
  const invalidSplitPayment = splitPayments?.some(({ amount }) =>
    amount <= 0 || amount !== roundMonetaryAmount(amount),
  ) ?? false
  const partialPurchaseAmount = splitPayments
    ? splitPaymentAmount
    : roundMonetaryAmount(parsePositiveNumber(purchaseFormState.amountPaid))
  const purchasePaymentAmount = splitPayments
    ? splitPaymentAmount
    : purchaseFormState.status === 'PAID'
      ? estimatedPurchaseTotal
      : purchaseFormState.status === 'PARTIAL'
        ? partialPurchaseAmount
        : 0
  const paymentsByBalance = new Map<string, { method: ExpensePaymentMethod; fundSource: PaymentFundSource; amount: number }>()
  for (const payment of splitPayments ?? [{
    method: purchaseFormState.paymentMethod,
    fundSource: purchaseFormState.fundSource,
    amount: purchasePaymentAmount,
  }]) {
    if (payment.method === 'CREDIT' || payment.amount <= 0) continue
    const key = `${payment.fundSource}:${payment.method}`
    const previous = paymentsByBalance.get(key)
    paymentsByBalance.set(key, { ...payment, amount: roundMonetaryAmount((previous?.amount ?? 0) + payment.amount) })
  }
  const purchaseBalanceWarnings = [...paymentsByBalance.values()].flatMap((payment) => {
    if (payment.fundSource === 'REGISTER' && payment.method === 'CASH') return []
    const available = payment.fundSource === 'RESERVE'
      ? reserveSummaryQuery.data?.balances?.find((balance) => balance.method === payment.method)?.amount ?? 0
      : currentCashRegisterQuery.data?.paymentMethods?.find((balance) => balance.method === payment.method)?.expectedAmount ?? 0
    const shortfall = roundMonetaryAmount(payment.amount - available)
    return shortfall >= 0.01 ? [{ ...payment, available, shortfall }] : []
  })
  const registerCashPayment = paymentsByBalance.get('REGISTER:CASH')?.amount ?? 0
  const currentRegister = currentCashRegisterQuery.data
  const availableCash = roundMonetaryAmount(currentRegister?.cashExpectedTotal ?? 0)
  let purchaseCashError: string | null = null
  if (registerCashPayment > 0) {
    if (currentCashRegisterQuery.isError || currentRegister === undefined) {
      purchaseCashError = languageCode === 'en'
        ? 'The register balance could not be verified yet.'
        : 'Aún no se pudo verificar el saldo de caja.'
    } else if (currentRegister === null) {
      purchaseCashError = languageCode === 'en'
        ? 'Open a cash register before paying for this purchase in cash.'
        : 'Abre una caja antes de pagar esta compra en efectivo.'
    } else if (registerCashPayment > availableCash) {
      purchaseCashError = languageCode === 'en'
        ? `Insufficient cash in the register. Available ${formatCurrency(availableCash)}. Cash payment ${formatCurrency(registerCashPayment)}.`
        : `Saldo insuficiente en caja. Disponible ${formatCurrency(availableCash)}. Pago en efectivo ${formatCurrency(registerCashPayment)}.`
    }
  }
  const splitPaymentError = invalidSplitPayment
    ? languageCode === 'en'
      ? 'Enter two positive amounts with up to two decimal places.'
      : 'Ingresa dos montos mayores que cero, con máximo dos decimales.'
    : splitPayments && purchaseFormState.status === 'PAID' && splitPaymentAmount !== estimatedPurchaseTotal
      ? languageCode === 'en'
        ? 'The two payments must cover the purchase total.'
        : 'Los dos pagos deben cubrir el total de la compra.'
      : null
  const tracksPurchaseDueDate = purchaseFormState.status !== 'PAID'
  const purchaseDueDate = tracksPurchaseDueDate ? purchaseFormState.dueDate : ''
  const hasInvalidPurchaseDueDate = Boolean(
    purchaseDueDate &&
    purchaseFormState.purchaseDate &&
    purchaseDueDate < purchaseFormState.purchaseDate,
  )
  const invalidPurchaseItemIndex = purchaseFormState.items.findIndex((item) => {
    const quantity = parsePositiveNumber(item.quantity)
    const unitCost = getPurchaseUnitCost(item)
    return !purchasableById.has(item.productId) || !Number.isSafeInteger(quantity) ||
      quantity <= 0 || !Number.isFinite(unitCost) || (!item.isGift && unitCost <= 0)
  })
  const invalidPurchasePriceIndex = purchaseFormState.items.findIndex((item) =>
    Number.isNaN(parsePurchaseSalePrice(item.salePrice)),
  )
  const purchaseValidationError = !purchaseFormState.supplierId
    ? languageCode === 'en'
      ? 'Select a supplier.'
      : 'Selecciona un proveedor.'
    : !purchaseFormState.purchaseDate
      ? languageCode === 'en'
        ? 'Select the purchase date.'
        : 'Selecciona la fecha de compra.'
      : purchaseFormState.items.length === 0
        ? languageCode === 'en'
          ? 'Add at least one product.'
          : 'Agrega al menos un producto.'
        : invalidPurchaseItemIndex >= 0
          ? languageCode === 'en'
            ? `Review product ${invalidPurchaseItemIndex + 1}: select a product and enter a valid quantity and unit cost, or mark it as a gift.`
            : `Revisa el producto ${invalidPurchaseItemIndex + 1}: selecciona el producto e ingresa una cantidad y un costo unitario válidos, o márcalo como obsequio.`
          : hasDuplicatePurchaseProducts
            ? languageCode === 'en'
              ? 'Each product must appear only once in the purchase.'
              : 'Hay productos repetidos. Cada producto debe aparecer una sola vez en la compra.'
            : purchaseFormState.status === 'PARTIAL' &&
                (partialPurchaseAmount <= 0 ||
                  partialPurchaseAmount >= estimatedPurchaseTotal)
              ? languageCode === 'en'
                ? 'The partial payment must be greater than zero and less than the purchase total.'
                : 'El abono debe ser mayor que cero y menor que el total de la compra.'
              : hasInvalidPurchaseDueDate
                ? languageCode === 'en'
                  ? 'The due date cannot be earlier than the purchase date.'
                  : 'La fecha de vencimiento no puede ser anterior a la fecha de compra.'
                : null

  useEffect(() => {
    setPurchaseFormError(null)
  }, [purchaseFormState])

  useEffect(() => {
    const mode = searchParams.get('mode')
    if (mode !== 'purchase' && mode !== 'count') return
    if (canManageInventory) {
      if (mode === 'count') setInventoryCountOpen(true)
      else setPurchaseSourceOpen(true)
    }
    setSearchParams(
      (currentParams) => {
        const nextParams = new URLSearchParams(currentParams)
        nextParams.delete('mode')
        return nextParams
      },
      { replace: true },
    )
  }, [canManageInventory, searchParams, setSearchParams])

  useEffect(() => {
    setShareCatalogPhone(businessSettings?.phone ?? '')
  }, [businessSettings?.phone])

  useEffect(() => {
    setProductDrafts(
      Object.fromEntries(
        products.map((product) => [
          product.id,
          createInlineProductDraft(product),
        ]),
      ),
    )
  }, [products])

  useEffect(() => {
    if (!isCreateMenuOpen) {
      return undefined
    }

    function handlePointerDown(event: PointerEvent) {
      if (!createMenuRef.current?.contains(event.target as Node)) {
        setCreateMenuOpen(false)
      }
    }

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setCreateMenuOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isCreateMenuOpen])

  const categoryNameById = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  )

  const totalInventoryCost = useMemo(
    () =>
      products.reduce(
        (totalCost, product) => totalCost + product.cost * product.stock,
        0,
      ),
    [products],
  )

  const visibleProducts = useMemo(() => {
    const normalizedSearchTerm = searchTerm.trim().toLowerCase()

    return products
      .filter((product) => matchesProductSearch(product, normalizedSearchTerm))
      .filter((product) =>
        activeCategoryId ? product.categoryId === activeCategoryId : true,
      )
      .filter((product) =>
        activeInventoryFilter === 'LOW' ? isProductLowStock(product, defaultStockThreshold) : true,
      )
      .sort((firstProduct, secondProduct) => {
        const stockDifference = firstProduct.stock - secondProduct.stock

        if (stockDifference !== 0) {
          return inventorySort === 'STOCK_ASC'
            ? stockDifference
            : -stockDifference
        }

        return firstProduct.name.localeCompare(secondProduct.name)
      })
  }, [
    activeCategoryId,
    activeInventoryFilter,
    defaultStockThreshold,
    inventorySort,
    products,
    searchTerm,
  ])

  const filteredCategories = useMemo(() => {
    const normalizedSearchTerm = categorySearchTerm.trim().toLowerCase()

    return categories.filter((category) =>
      category.name.toLowerCase().includes(normalizedSearchTerm),
    )
  }, [categories, categorySearchTerm])

  const categoryEditorProducts = useMemo(() => {
    const normalizedSearchTerm = assignedProductSearchTerm.trim().toLowerCase()

    return products
      .filter((product) => matchesProductSearch(product, normalizedSearchTerm))
      .sort((firstProduct, secondProduct) =>
        firstProduct.name.localeCompare(secondProduct.name),
      )
  }, [assignedProductSearchTerm, products])

  const taxPickerProducts = useMemo(() => {
    const normalizedSearchTerm = taxProductSearchTerm.trim().toLowerCase()

    return products
      .filter((product) => matchesProductSearch(product, normalizedSearchTerm))
      .filter((product) =>
        taxPickerCategoryId ? product.categoryId === taxPickerCategoryId : true,
      )
      .sort((firstProduct, secondProduct) =>
        firstProduct.name.localeCompare(secondProduct.name),
      )
  }, [products, taxPickerCategoryId, taxProductSearchTerm])

  function resetFeedback() {
    setFeedbackMessage(null)
  }

  function handleOpenManualCreateDrawer() {
    setCreateMenuOpen(false)
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.set('create', 'manual')
      nextParams.delete('productId')
      nextParams.delete('tab')
      nextParams.delete('returnTo')
      return nextParams
    })
  }

  function handleOpenEditProduct(nextProductId: string) {
    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.delete('create')
      nextParams.delete('returnTo')
      nextParams.set('productId', nextProductId)
      nextParams.set('tab', 'basic')
      return nextParams
    })
  }

  function handleProductWorkspaceTabChange(
    nextTab: RetailProductCreateWorkspaceTab,
  ) {
    if (!productId) {
      return
    }

    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.set('productId', productId)
      nextParams.set('tab', nextTab)
      return nextParams
    })
  }

  function handleCloseProductWorkspace() {
    if (productWorkspaceReturnPath) {
      navigate(productWorkspaceReturnPath, { replace: true })
      return
    }

    setSearchParams((currentParams) => {
      const nextParams = new URLSearchParams(currentParams)
      nextParams.delete('create')
      nextParams.delete('productId')
      nextParams.delete('tab')
      nextParams.delete('returnTo')
      return nextParams
    })
  }

  function handleCloseCategoryEditor() {
    setCategoryEditorOpen(false)
    setCategoryEditorState(createDefaultCategoryEditorState())
    setAssignedProductSearchTerm('')
  }

  function addPurchaseProducts(selected: Product[]) {
    setPurchaseFormError(null)
    setPurchaseFormState((state) => {
      const included = new Set(state.items.map((item) => item.productId))
      const additions = selected.filter((product) => !included.has(product.id))
      return {
        ...state,
        items: [...state.items, ...additions.map(createPurchaseLineState)],
      }
    })
    setPurchasePickerOpen(false)
  }

  function updatePurchaseLine(
    id: number,
    change: Partial<Omit<PurchaseLineState, 'id' | 'productId'>>,
  ) {
    setPurchaseFormError(null)
    setPurchaseFormState((state) => ({
      ...state,
      items: state.items.map((item) =>
        item.id === id ? { ...item, ...change, ...((change.quantity !== undefined || change.unitCost !== undefined || change.isGift !== undefined) ? { lineTotal: undefined } : {}) } : item,
      ),
    }))
  }

  async function persistPurchaseDraft(snapshot: PurchaseDraftSnapshot, file: File | null) {
    if (getAuthWorkspaceVersion() !== workspaceVersion) throw new Error('El negocio activo cambió. Abre nuevamente el borrador.')
    const previous = activeDraft
    const id = previous?.id ?? crypto.randomUUID()
    const body = new FormData()
    body.set('revision', String(previous?.revision ?? 0))
    body.set('snapshot', JSON.stringify(snapshot))
    if (file && file !== savedAttachment.current) body.set('file', file)
    if (!file && previous?.invoiceImageUrl) body.set('removeAttachment', 'true')
    const record = await postFormData<PurchaseDraftRecord>(`/inventory/purchase-drafts/${id}`, body, { businessId: authUser?.businessId })
    setActiveDraft(record)
    savedAttachment.current = file
    void draftsQuery.refetch()
    return record
  }

  function makeDraftSnapshot(stage: 'form' | 'review', review = reviewDraft): PurchaseDraftSnapshot {
    return { stage, form: purchaseFormState, invoice: invoicePurchaseData, productLinks: invoiceProductLinks, review }
  }

  async function saveAndCloseDraft(stage: 'form' | 'review', review = reviewDraft, file = purchaseInvoiceFile) {
    if (draftSaveLock.current || purchaseSubmissionRef.current) return
    draftSaveLock.current = true
    setSavingDraft(true)
    setPurchaseFormError(null)
    try {
      await persistPurchaseDraft(makeDraftSnapshot(stage, review), file)
      handleClosePurchaseDrawer()
      setFeedbackMessage({ tone: 'success', text: languageCode === 'en' ? 'Purchase draft saved.' : 'Borrador de compra guardado. Puedes retomarlo cuando quieras.' })
    } finally {
      draftSaveLock.current = false
      setSavingDraft(false)
    }
  }

  async function resumePurchaseDraft(id: string) {
    setLoadingDraftId(id)
    setDraftListError('')
    try {
      const draft = await getJson<PurchaseDraftRecord>(`/inventory/purchase-drafts/${id}`)
      let photo: File | null = null
      if (draft.invoiceImageUrl) {
        const filename = draft.invoiceImageUrl.split('/').pop()!
        const { blob } = await getBlob(`/private-media/staff/supplier-invoices/${encodeURIComponent(filename)}`, { accept: 'image/*' })
        photo = new File([blob], draft.invoiceImageName ?? filename, { type: blob.type })
      }
      const { snapshot } = draft
      purchaseLineSequence = Math.max(purchaseLineSequence, ...snapshot.form.items.map(item => item.id))
      setActiveDraft(draft)
      savedAttachment.current = photo
      setPurchaseFormState(snapshot.form)
      setInvoicePurchaseData(snapshot.invoice)
      setInvoiceProductLinks(snapshot.productLinks)
      setPurchaseInvoiceFile(photo)
      setReviewDraft(snapshot.review)
      setDraftsOpen(false)
      setPurchaseDrawerOpen(snapshot.stage === 'form')
      setPurchaseSourceOpen(snapshot.stage === 'review')
    } catch (error) {
      setDraftListError(getErrorMessage(error, 'No fue posible abrir el borrador.'))
    } finally {
      setLoadingDraftId(null)
    }
  }

  async function discardPurchaseDraft(draft: PurchaseDraftSummary) {
    if (!await confirm({
      title: 'Eliminar borrador de compra',
      description: 'Se perderán los datos que guardaste en este borrador.',
      confirmLabel: 'Eliminar borrador',
      tone: 'danger',
    })) return
    if (getAuthWorkspaceVersion() !== workspaceVersion) return
    setLoadingDraftId(draft.id)
    setDraftListError('')
    try {
      await deleteJson(`/inventory/purchase-drafts/${draft.id}?revision=${draft.revision}`, { businessId: authUser?.businessId })
      await draftsQuery.refetch()
    } catch (error) {
      setDraftListError(getErrorMessage(error, 'No fue posible eliminar el borrador.'))
    } finally {
      setLoadingDraftId(null)
    }
  }

  function handleClosePurchaseDrawer() {
    setActiveDraft(null)
    setReviewDraft(undefined)
    savedAttachment.current = null
    preparedDraft.current = null
    setPurchaseReturnPickerOpen(false)
    setPurchasePickerOpen(false)
    setQuickSupplierOpen(false)
    setPurchaseDrawerOpen(false)
    setPurchaseSourceOpen(false)
    setInvoicePurchaseData(null)
    setInvoiceProductLinks([])
    setPurchaseFormError(null)
    setPurchaseInvoiceFile(null)
    if (purchaseInvoiceInputRef.current) {
      purchaseInvoiceInputRef.current.value = ''
    }
    setPurchaseFormState(createDefaultPurchaseFormState())
  }

  function openManualPurchase(photo: File | null) {
    setPurchaseSourceOpen(false)
    setPurchaseInvoiceFile(photo)
    setPurchaseDrawerOpen(true)
  }

  function applyInvoicePurchase({ invoice, items, productLinks, attachment, review }: InvoicePurchaseDraft) {
    setReviewDraft(review)
    setPurchaseFormState((current) => {
      const paymentMethod = invoice.paymentMethod === 'UNKNOWN' ? 'CREDIT' : invoice.paymentMethod
      const status = invoice.paymentStatus === 'PAID' && paymentMethod !== 'CREDIT' ? 'PAID' : 'PENDING'
      const purchaseDate = invoiceDate(invoice.purchaseDate) || current.purchaseDate
      const dueDate = invoiceDate(invoice.dueDate)
      return {
        ...current,
        ...(!isInvoicePurchase && {
          supplierId: matchInvoiceSupplier(invoice, suppliers),
          reference: invoice.reference?.trim().slice(0, 120) ?? '',
          paymentMethod,
          status,
          purchaseDate,
          dueDate: status !== 'PAID' && dueDate >= purchaseDate ? dueDate : '',
        }),
        items: items.map(({ productId, quantity, unitCost, lineTotal }) => ({
          id: ++purchaseLineSequence,
          productId,
          quantity: String(quantity),
          unitCost: String(unitCost),
          lineTotal,
          isGift: unitCost === 0,
        })),
      }
    })
    setPurchaseInvoiceFile(attachment)
    setInvoicePurchaseData(invoice)
    setInvoiceProductLinks(productLinks)
    setPurchaseSourceOpen(false)
    setPurchaseDrawerOpen(true)
  }

  function handlePurchaseInvoiceSelection(file: File | undefined) {
    if (!file) {
      return
    }

    if (!PURCHASE_INVOICE_MIME_TYPES.has(file.type)) {
      setPurchaseFormError(
        languageCode === 'en'
          ? 'The invoice photo must be a JPG, PNG, or WEBP image.'
          : 'La foto de la factura debe ser una imagen JPG, PNG o WEBP.',
      )
      return
    }

    if (file.size > MAX_PURCHASE_INVOICE_SIZE_BYTES) {
      setPurchaseFormError(
        languageCode === 'en'
          ? 'The invoice photo must be 5 MB or less.'
          : 'La foto de la factura debe pesar máximo 5 MB.',
      )
      return
    }

    setPurchaseInvoiceFile(file)
    setPurchaseFormError(null)
  }

  function handleCloseAdjustmentDrawer() {
    setAdjustmentDrawerOpen(false)
    setAdjustmentFormState(createDefaultAdjustmentFormState())
  }

  function handleCloseTaxesDrawer() {
    setTaxesDrawerOpen(false)
    setTaxPickerOpen(false)
    setTaxOptionsOpen(false)
    setTaxPickerCategoryId(null)
    setTaxProductSearchTerm('')
    setTaxFormState(createDefaultTaxFormState())
  }

  function handleOpenCreateCategory() {
    resetFeedback()
    setCategoryEditorState(createDefaultCategoryEditorState())
    setCategoryEditorOpen(true)
  }

  function handleOpenEditCategory(category: InventoryProductCategory) {
    resetFeedback()
    setCategoryEditorState({
      id: category.id,
      name: category.name,
      isVisibleInCatalog: category.isVisibleInCatalog,
      productIds: products
        .filter((product) => product.categoryId === category.id)
        .map((product) => product.id),
    })
    setCategoryEditorOpen(true)
  }

  function handleToggleCategoryProduct(productId: string) {
    setCategoryEditorState((currentState) => ({
      ...currentState,
      productIds: currentState.productIds.includes(productId)
        ? currentState.productIds.filter(
            (currentProductId) => currentProductId !== productId,
          )
        : [...currentState.productIds, productId],
    }))
  }

  function handleProductDraftChange(
    productId: string,
    field: InlineProductField,
    value: string,
  ) {
    setProductDrafts((currentDrafts) => ({
      ...currentDrafts,
      [productId]: {
        ...(currentDrafts[productId] ?? {
          price: '',
          cost: '',
          stock: '',
        }),
        [field]: value,
      },
    }))
  }

  function resetProductDraftField(product: Product, field: InlineProductField) {
    const nextDraft = createInlineProductDraft(product)

    setProductDrafts((currentDrafts) => ({
      ...currentDrafts,
      [product.id]: {
        ...(currentDrafts[product.id] ?? nextDraft),
        [field]: nextDraft[field],
      },
    }))
  }

  async function handleCommitProductDraft(
    product: Product,
    field: InlineProductField,
  ) {
    const currentDraft =
      productDrafts[product.id] ?? createInlineProductDraft(product)
    const parsedValue = parseEditableDecimal(currentDraft[field])

    if (!Number.isFinite(parsedValue) || (field === 'stock' && !Number.isInteger(parsedValue))) {
      resetProductDraftField(product, field)
      setFeedbackMessage({
        tone: 'error',
        text: field === 'stock'
          ? 'Ingresa una cantidad entera para actualizar las existencias.'
          : 'Ingresa un valor válido para actualizar el producto.',
      })
      return
    }

    const normalizedValue =
      field === 'stock'
        ? parsedValue
        : roundMonetaryAmount(parsedValue)
    const currentValue = product[field]

    setProductDrafts((currentDrafts) => ({
      ...currentDrafts,
      [product.id]: {
        ...currentDraft,
        [field]: formatEditableNumber(normalizedValue),
      },
    }))

    if (Math.abs(currentValue - normalizedValue) < 0.005) {
      return
    }

    const mutationKey = `${product.id}:${field}`
    setSavingProductField(mutationKey)
    resetFeedback()

    try {
      await updateProductMutation.mutateAsync({
        productId: product.id,
        input: createProductUpdateInput(product, {
          [field]: normalizedValue,
        }),
      })
      setFeedbackMessage({
        tone: 'success',
        text: 'Producto actualizado.',
      })
    } catch (error) {
      resetProductDraftField(product, field)
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(error, 'No fue posible actualizar el producto.'),
      })
    } finally {
      setSavingProductField((currentKey) =>
        currentKey === mutationKey ? null : currentKey,
      )
    }
  }

  function handleInlineProductKeyDown(
    event: KeyboardEvent<HTMLInputElement>,
    product: Product,
    field: InlineProductField,
  ) {
    event.stopPropagation()

    if (event.key === 'Enter') {
      event.preventDefault()
      event.currentTarget.blur()
      return
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      resetProductDraftField(product, field)
      event.currentTarget.blur()
    }
  }

  async function handleSaveCategory() {
    resetFeedback()

    const input: InventoryProductCategoryInput = {
      name: categoryEditorState.name.trim(),
      isVisibleInCatalog: categoryEditorState.isVisibleInCatalog,
      productIds: categoryEditorState.productIds,
    }

    try {
      if (categoryEditorState.id) {
        await updateCategoryMutation.mutateAsync({
          categoryId: categoryEditorState.id,
          input,
        })
      } else {
        await createCategoryMutation.mutateAsync(input)
      }

      setFeedbackMessage({
        tone: 'success',
        text:
          categoryEditorState.id === null
            ? copy.createCategorySubmit
            : copy.updateCategorySubmit,
      })
      handleCloseCategoryEditor()
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(error, 'No fue posible guardar la categoría.'),
      })
    }
  }

  async function handleDeleteCategory() {
    if (!categoryEditorState.id) {
      return
    }

    const shouldDelete = await confirm({
      cancelLabel: copy.cancel,
      confirmLabel: copy.deleteCategory,
      description: copy.deleteCategoryDescription.replace(
        '{name}',
        categoryEditorState.name,
      ),
      title: copy.deleteCategoryTitle,
      tone: 'danger',
    })

    if (!shouldDelete) {
      return
    }

    resetFeedback()

    try {
      await deleteCategoryMutation.mutateAsync(categoryEditorState.id)
      if (activeCategoryId === categoryEditorState.id) {
        setActiveCategoryId(null)
      }
      setFeedbackMessage({
        tone: 'success',
        text: copy.deleteCategorySuccess,
      })
      handleCloseCategoryEditor()
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(error, 'No fue posible eliminar la categoría.'),
      })
    }
  }

  async function handleDownloadInventory() {
    resetFeedback()

    try {
      await downloadCsvAsWorkbook(exportInventoryReport({
        search: searchTerm,
        categoryId: activeCategoryId ?? undefined,
        lowStockOnly: activeInventoryFilter === 'LOW',
      }), {
        title: languageCode === 'en' ? 'Inventory report' : 'Reporte de inventario',
        filename: 'inventory-report.xlsx',
        formats: { 3: 'money', 4: 'money', 5: 'number', 6: 'money', 7: 'percent', 9: 'percent' },
      })
      setFeedbackMessage({
        tone: 'success',
        text: copy.exportSuccess,
      })
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(error, 'No fue posible descargar el inventario.'),
      })
    }
  }

  async function handleShareCatalog() {
    resetFeedback()

    if (!businessSettings?.phone) {
      setShareCatalogPhoneModalOpen()
      return
    }

    await handleCopyCatalogLink()
  }

  function setShareCatalogPhoneModalOpen() {
    setShareCatalogPhone(normalizePhone(businessSettings?.phone ?? ''))
    setSharePhoneModalOpen(true)
  }

  async function handleCopyCatalogLink() {
    try {
      const catalogUrl = buildConfiguredCatalogUrl({
        businessName: businessSettings?.businessName,
        businessId: businessSettings?.id,
        catalogSlug: businessSettings?.catalogSlug,
      })
      await navigator.clipboard.writeText(catalogUrl)
      setFeedbackMessage({
        tone: 'info',
        text: copy.shareSuccess,
      })
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(error, 'No fue posible copiar el catálogo.'),
      })
    }
  }

  async function handleUpdatePhoneAndShareCatalog() {
    resetFeedback()

    const normalizedPhone = normalizePhone(shareCatalogPhone)

    if (normalizedPhone.length < 7) {
      setFeedbackMessage({
        tone: 'error',
        text: 'Escribe un número de teléfono válido.',
      })
      return
    }

    try {
      await updateBusinessSettingsMutation.mutateAsync({
        phone: normalizedPhone,
      })
      setSharePhoneModalOpen(false)
      await handleCopyCatalogLink()
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(
          error,
          'No fue posible actualizar el número del negocio.',
        ),
      })
    }
  }

  async function handleRegisterPurchase() {
    if (purchaseSubmissionRef.current || draftSaveLock.current) return
    if (purchaseCashError) return
    resetFeedback()

    const purchaseItems = purchaseFormState.items.map((item) => {
      const product = purchasableById.get(item.productId)
      const salePrice = parsePurchaseSalePrice(item.salePrice)

      return {
        productId: item.productId,
        quantity: parsePositiveNumber(item.quantity),
        unitCost: getPurchaseUnitCost(item),
        ...(item.lineTotal !== undefined ? { lineTotal: item.lineTotal } : {}),
        ...(product && salePrice !== undefined && salePrice !== product.price
          ? { salePrice, expectedProductUpdatedAt: product.updatedAt }
          : {}),
      }
    })
    const hasDuplicateProduct = hasDuplicatePurchaseProducts
    const amountPaid = purchasePaymentAmount

    if (
      purchaseValidationError ||
      splitPaymentError ||
      returnValidationError ||
      returnItems.length > 100 ||
      invalidPurchasePriceIndex >= 0 ||
      amountPaid > estimatedPurchaseTotal
    ) {
      setPurchaseFormError(
        purchaseValidationError ??
          splitPaymentError ??
          returnValidationError ??
          (returnItems.length > 100
            ? (languageCode === 'en' ? 'Select up to 100 products to return.' : 'Selecciona hasta 100 productos para devolver.')
            : null) ??
          (invalidPurchasePriceIndex >= 0 ? copy.purchaseInvalidPrice : languageCode === 'en'
            ? 'Review the products, quantities, costs, and amount paid.'
            : 'Revisa los productos, las cantidades, los costos y el valor pagado.'),
      )
      const duplicateItemIndex = purchaseFormState.items.findIndex((item) =>
        duplicatePurchaseProductIds.has(item.productId),
      )
      const targetId = !purchaseFormState.supplierId
        ? 'purchase-supplier'
        : invalidPurchaseItemIndex >= 0
          ? `purchase-line-${purchaseFormState.items[invalidPurchaseItemIndex]?.id}`
          : duplicateItemIndex >= 0
            ? `purchase-line-${purchaseFormState.items[duplicateItemIndex]?.id}`
            : !purchaseFormState.purchaseDate
              ? 'purchase-date'
              : invalidPurchasePriceIndex >= 0
                ? `purchase-sale-price-${purchaseFormState.items[invalidPurchasePriceIndex].id}`
                : 'purchase-validation-alert'

      window.requestAnimationFrame(() => {
        const target = document.getElementById(targetId)
        const products = target?.closest('details')
        if (products) products.open = true
        target?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        })
      })
      return
    }

    if (hasDuplicateProduct) {
      setPurchaseFormError(
        languageCode === 'en'
          ? 'Each product must appear only once in the purchase.'
          : 'Hay productos repetidos. Cada producto debe aparecer una sola vez en la compra.',
      )
      return
    }

    setPurchaseFormError(null)
    purchaseSubmissionRef.current = true
    prepareWorkspaceSound()

    try {
      const purchasedProductIds = new Set(purchaseItems.map(({ productId }) => productId))
      const productLinks = invoiceProductLinks.filter(({ productId }) => purchasedProductIds.has(productId))
      let finalDraft = activeDraft
      if (finalDraft) {
        const snapshot = makeDraftSnapshot('form')
        const signature = JSON.stringify(snapshot)
        const prepared = preparedDraft.current
        if (prepared?.record.id === finalDraft.id && prepared.signature === signature && prepared.file === purchaseInvoiceFile) {
          finalDraft = prepared.record
        } else {
          setSavingDraft(true)
          try {
            finalDraft = await persistPurchaseDraft(snapshot, purchaseInvoiceFile)
            preparedDraft.current = { record: finalDraft, signature, file: purchaseInvoiceFile }
          } finally {
            setSavingDraft(false)
          }
        }
      }
      const purchase = await registerPurchaseMutation.mutateAsync({
        ...(finalDraft ? { draftId: finalDraft.id, draftRevision: finalDraft.revision } : {}),
        supplierId: purchaseFormState.supplierId,
        items: purchaseItems,
        ...(isInvoicePurchase && productLinks.length ? { invoiceProductLinks: productLinks } : {}),
        ...(returnItems.length ? {
          returnItems: returnItems.map(({ productId, units, product }) => ({
            productId,
            quantity: units,
            unitCost: product?.cost ?? 0,
          })),
        } : {}),
        reference: normalizeOptionalText(purchaseFormState.reference),
        ...(splitPayments ? { payments: splitPayments } : {
          paymentMethod: purchaseFormState.paymentMethod,
          fundSource: purchaseFormState.fundSource,
          amountPaid,
        }),
        status: purchaseFormState.status === 'PAID' ? 'PAID' : 'PENDING',
        purchaseDate: toExpenseRequestDate(purchaseFormState.purchaseDate),
        ...(purchaseDueDate ? { dueDate: toDateOnlyRequestDate(purchaseDueDate) } : {}),
        reason: normalizeOptionalText(purchaseFormState.reason),
      })
      playWorkspaceSound('purchase')

      if (finalDraft) void draftsQuery.refetch()
      if (purchaseInvoiceFile && !finalDraft) {
        try {
          await uploadPurchaseInvoiceMutation.mutateAsync({
            supplierId: purchase.supplierId,
            purchaseId: purchase.id,
            file: purchaseInvoiceFile,
          })
        } catch (error) {
          const uploadError = getErrorMessage(
            error,
            languageCode === 'en'
              ? 'The server rejected the image.'
              : 'El servidor rechazó la imagen.',
          )
          handleClosePurchaseDrawer()
          setFeedbackMessage({
            tone: 'error',
            text:
              languageCode === 'en'
                ? `The purchase was registered, but the invoice photo could not be attached. Do not register the purchase again. Detail: ${uploadError}`
                : `La compra quedó registrada, pero no fue posible adjuntar la foto de la factura. No vuelvas a registrar la compra. Detalle: ${uploadError}`,
          })
          return
        }
      }

      handleClosePurchaseDrawer()
      setFeedbackMessage({
        tone: 'success',
        text: copy.purchaseSuccess(purchaseItems.length),
        purchaseId: purchase.id,
      })
    } catch (error) {
      if (error instanceof ApiError && error.code === 'PURCHASE_PRODUCT_CHANGED') {
        setPurchaseFormError(copy.purchaseProductChanged)
        await Promise.all([productsQuery.refetch(), businessSettingsQuery.refetch()])
        return
      }
      if (error instanceof ApiError && error.code === 'PURCHASE_RETURN_COST_CHANGED') {
        await productsQuery.refetch()
      }
      if (error instanceof ApiError && (error.code === 'INSUFFICIENT_PURCHASE_CASH_BALANCE' || error.code === 'CASH_SESSION_REQUIRED')) {
        await currentCashRegisterQuery.refetch()
      }
      setPurchaseFormError(
        getErrorMessage(error, 'No fue posible registrar la compra.'),
      )
    } finally {
      purchaseSubmissionRef.current = false
    }
  }

  async function handleRegisterAdjustment() {
    resetFeedback()

    const quantity =
      adjustmentFormState.type === 'ADJUSTMENT'
        ? parseNonNegativeNumber(adjustmentFormState.quantity)
        : parsePositiveNumber(adjustmentFormState.quantity)

    const hasInvalidQuantity =
      adjustmentFormState.type === 'ADJUSTMENT' ? quantity < 0 : quantity <= 0

    if (!adjustmentFormState.productId || hasInvalidQuantity) {
      setFeedbackMessage({
        tone: 'error',
        text: copy.adjustmentValidation,
      })
      return
    }

    const input: InventoryAdjustmentInput = {
      productId: adjustmentFormState.productId,
      type: adjustmentFormState.type,
      quantity,
      reason: normalizeOptionalText(adjustmentFormState.reason),
    }

    try {
      await createAdjustmentMutation.mutateAsync(input)

      setAdjustmentDrawerOpen(false)
      setAdjustmentFormState(createDefaultAdjustmentFormState())
      setFeedbackMessage({
        tone: 'success',
        text: copy.adjustmentSuccess,
      })
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(error, 'No fue posible ajustar el inventario.'),
      })
    }
  }

  async function handleSaveTaxes() {
    resetFeedback()

    if (!activeTaxOption || taxFormState.productIds.length === 0) {
      setFeedbackMessage({
        tone: 'error',
        text: 'Selecciona productos y un impuesto base.',
      })
      return
    }

    try {
      await updateProductTaxesMutation.mutateAsync({
        productIds: taxFormState.productIds,
        taxLabel: activeTaxOption.label,
        taxRate: activeTaxOption.rate,
      })

      setTaxesDrawerOpen(false)
      setTaxOptionsOpen(false)
      setTaxPickerOpen(false)
      setTaxFormState(createDefaultTaxFormState())
      setFeedbackMessage({
        tone: 'success',
        text: copy.saveChanges,
      })
    } catch (error) {
      setFeedbackMessage({
        tone: 'error',
        text: getErrorMessage(
          error,
          'No fue posible actualizar los impuestos.',
        ),
      })
    }
  }

  const categoryEditorFooter = isCategoryEditorOpen ? (
    <div className={styles.categoryEditorFooter}>
      <DrawerActionFooter>
        <button
          className={retailStyles.buttonOutline}
          disabled={
            createCategoryMutation.isPending ||
            updateCategoryMutation.isPending ||
            deleteCategoryMutation.isPending
          }
          type="button"
          onClick={handleCloseCategoryEditor}
        >
          {copy.cancel}
        </button>
        <button
          className={retailStyles.buttonDark}
          disabled={
            categoryEditorState.name.trim().length < 2 ||
            createCategoryMutation.isPending ||
            updateCategoryMutation.isPending ||
            deleteCategoryMutation.isPending
          }
          type="button"
          onClick={() => {
            void handleSaveCategory()
          }}
        >
          {createCategoryMutation.isPending || updateCategoryMutation.isPending
            ? copy.saving
            : categoryEditorState.id
              ? copy.updateCategorySubmit
              : copy.createCategorySubmit}
        </button>
      </DrawerActionFooter>
      {categoryEditorState.id ? (
        <button
          className={retailStyles.buttonDanger}
          disabled={
            createCategoryMutation.isPending ||
            updateCategoryMutation.isPending ||
            deleteCategoryMutation.isPending
          }
          type="button"
          onClick={() => {
            void handleDeleteCategory()
          }}
        >
          {deleteCategoryMutation.isPending
            ? copy.deleting
            : copy.deleteCategory}
        </button>
      ) : null}
    </div>
  ) : undefined

  if (isProductWorkspaceOpen) {
    return (
      <RetailProductCreateWorkspace
        initialBarcode={initialProductBarcode}
        initialTab={productWorkspaceTab}
        productId={productId}
        onBack={handleCloseProductWorkspace}
        onSaved={(product) => {
          if (productWorkspaceReturnPath) {
            const barcode = product.barcode ?? initialProductBarcode
            navigate(
              barcode
                ? `${productWorkspaceReturnPath}?barcode=${encodeURIComponent(barcode)}`
                : productWorkspaceReturnPath,
              { replace: true },
            )
            return
          }
          handleCloseProductWorkspace()
        }}
        onTabChange={handleProductWorkspaceTabChange}
      />
    )
  }

  if (productsQuery.isLoading) {
    return <PageLoadingState brand="business" layout="workspace" title="Cargando inventario…" />
  }

  return (
    <RetailPageLayout
      bodyClassName={styles.dashboardBody}
      headerClassName={`${workspaceVisual.hero} ${workspaceVisual.catalogHeader} ${styles.inventoryHeader}`}
      title={<WorkspaceBusinessTitle>{copy.title}</WorkspaceBusinessTitle>}
      meta={<span>{copy.pageDescription}</span>}
      actions={canManageInventory ? (
        <div className={styles.inventoryActions}>
          <button
            className={`${retailStyles.buttonOutline} ${styles.headerCoreButton} ${workspaceVisual.catalogAction}`}
            type="button"
            onClick={() => navigate(routePaths.inventoryPurchaseOrders)}
          >
            <Truck aria-hidden="true" />
            <span>{copy.purchaseOrders}</span>
          </button>
          <button
            className={`${retailStyles.buttonOutline} ${styles.headerCoreButton} ${workspaceVisual.catalogAction}`}
            type="button"
            onClick={() => setInventoryCountOpen(true)}
          >
            <ClipboardCheck aria-hidden="true" />
            <span>{copy.physicalInventory}</span>
          </button>
          <button
            className={`${retailStyles.buttonOutline} ${styles.headerCoreButton} ${workspaceVisual.catalogAction}`}
            type="button"
            onClick={() => {
              resetFeedback()
              setCategoriesDrawerOpen(true)
            }}
          >
            <TagsIcon />
            <span>{copy.categories}</span>
          </button>

          <div className={styles.dropdownGroup} ref={createMenuRef}>
            <button
              aria-expanded={isCreateMenuOpen}
              aria-haspopup="menu"
              className={`${retailStyles.buttonDark} ${styles.headerCoreButton} ${workspaceVisual.catalogAction} ${workspaceVisual.catalogPrimary}`}
              type="button"
              onClick={() => setCreateMenuOpen((currentValue) => !currentValue)}
            >
              <Plus aria-hidden="true" />
              <span>{copy.createProduct}</span>
              <ChevronDown aria-hidden="true" />
            </button>

            {isCreateMenuOpen ? (
              <div className={styles.dropdownMenu} role="menu">
                <button
                  className={styles.dropdownButton}
                  role="menuitem"
                  type="button"
                  onClick={handleOpenManualCreateDrawer}
                >
                  <Plus aria-hidden="true" />
                  {copy.createProductsManual}
                </button>
                {canOpenProductImport ? (
                  <button
                    className={styles.dropdownButton}
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setCreateMenuOpen(false)
                      navigate(`${routePaths.products}?mode=import`)
                    }}
                  >
                    <FileUp aria-hidden="true" />
                    {copy.uploadProductsExcel}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null
      }
    >
      {feedbackMessage ? (
        <div
          aria-live={feedbackMessage.tone === 'error' ? 'assertive' : 'polite'}
          className={
            feedbackMessage.tone === 'error'
              ? styles.feedbackError
              : feedbackMessage.tone === 'info'
                ? styles.feedbackInfo
                : styles.feedbackSuccess
          }
          role={feedbackMessage.tone === 'error' ? 'alert' : 'status'}
        >
          <div className={styles.feedbackContent}>
            {feedbackMessage.purchaseId ? (
              <ConfirmationArtwork key={feedbackMessage.purchaseId} kind="inventory" />
            ) : null}
            <span>{feedbackMessage.text}</span>
          </div>
          <button
            aria-label="Cerrar mensaje"
            className={styles.feedbackClose}
            type="button"
            onClick={() => setFeedbackMessage(null)}
          >
            ×
          </button>
        </div>
      ) : null}

      {isBakery ? (
        <nav className={styles.stockNavigation} aria-label={languageCode === 'en' ? 'Inventory views' : 'Áreas de inventario'}>
          <a href="#inventory-stock"><Layers3 aria-hidden="true" /> {languageCode === 'en' ? 'Available stock' : 'Ver existencias'}</a>
          <Link to={routePaths.bakery}>{languageCode === 'en' ? 'Go to Bakery' : 'Ir a Panadería'} <ArrowRight aria-hidden="true" /></Link>
        </nav>
      ) : null}

      <section className={styles.inventoryInsights} aria-labelledby="inventory-summary">
        <h2 id="inventory-summary">{languageCode === 'en' ? 'Inventory summary' : 'Resumen de existencias'}</h2>
        <section className={styles.summaryGrid}>
          <article className={styles.summaryCard}>
            <div className={styles.summaryCardHeader}>
              <span className={styles.summaryIcon}>
                <Layers3 aria-hidden="true" />
              </span>
              <span>{copy.totalReferences}</span>
            </div>
            <strong>{products.length.toLocaleString(languageCode)}</strong>
            <small>{copy.referencesHint}</small>
          </article>

          {canManageInventory ? (<article className={styles.summaryCard}>
            <div className={styles.summaryCardHeader}>
              <span
                className={`${styles.summaryIcon} ${styles.summaryIconGreen}`}
              >
                <CircleDollarSign aria-hidden="true" />
              </span>
              <span>{copy.totalInventoryCost}</span>
            </div>
            <strong>{formatCurrency(totalInventoryCost)}</strong>
            <small>{copy.inventoryValuationHint}</small>
          </article>) : null}

          <article className={styles.promoCard}>
            <h2>{copy.auditTitle}</h2>
            <p>{copy.auditDescription}</p>
            {canManageInventory ? (
              <button
                className={styles.auditButton}
                type="button"
                onClick={() => setInventoryCountOpen(true)}
              >
                <ClipboardCheck aria-hidden="true" />
                {copy.startCount}
              </button>
            ) : null}
          </article>
        </section>
      </section>

      {isPremiumBannerVisible && lowStockCount > 0 && Boolean(lowStockQuery.data?.length) ? (
        <section className={styles.banner}>
          <div className={styles.bannerLead}>
            <span className={styles.bannerIcon}><AlertIcon /></span>
            <div className={styles.bannerCopy}>
              <p className={styles.bannerTitle}>{copy.lowStockAlertTitle}</p>
              <p className={styles.bannerDescription}>
                {lowStockCount === 1
                  ? copy.lowStockSingleDescription
                  : copy.lowStockAlertDescription.replace('{count}', lowStockCount.toLocaleString(languageCode))}
              </p>
            </div>
          </div>

          <button
            className={styles.restockButton}
            type="button"
            onClick={() => {
              setActiveInventoryFilter('LOW')
              setActiveCategoryId(null)
              setSearchTerm('')
              window.requestAnimationFrame(() => {
                tableSectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                })
                tableSectionRef.current?.focus({ preventScroll: true })
              })
            }}
          >
            {copy.viewProducts}
            <ArrowRight aria-hidden="true" />
          </button>
          <button
            aria-label="Cerrar alerta"
            className={styles.bannerClose}
            type="button"
            onClick={() => setPremiumBannerVisible(false)}
          >
            ×
          </button>
        </section>
      ) : null}

      <div className={styles.stockWorkspace}>
        <section
          className={`${retailStyles.tableCard} ${styles.inventoryJumpTarget}`}
          ref={tableSectionRef}
          tabIndex={-1}
          aria-labelledby="inventory-stock"
        >
          <div className={styles.stockHeading}>
            <Layers3 aria-hidden="true" />
            <h2 id="inventory-stock" tabIndex={-1}>{languageCode === 'en' ? 'Available stock' : 'Existencias de productos'}</h2>
          </div>
          <div className={styles.tableToolbar}>
            <div className={styles.tableFilters}>
              <label className={styles.tableSearch}>
                <SearchIcon />
                <input
                  data-barcode-scanner="true"
                  aria-label={copy.inventorySearch}
                  placeholder={copy.inventorySearchHint}
                  type="search"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.defaultPrevented || event.nativeEvent.isComposing) return
                    const barcode = normalizeBarcode(searchTerm)
                    if (barcode) handleInventoryBarcodeScan(barcode)
                  }}
                />
              </label>
              <button
                aria-label="Buscar producto con la cámara"
                className={styles.inventoryScanButton}
                type="button"
                onClick={() => {
                  setUnknownBarcode(null)
                  setBarcodeScannerPurpose('INVENTORY')
                  setBarcodeScannerOpen(true)
                }}
              >
                <Camera aria-hidden="true" />
                <span>Escanear</span>
              </button>
              <label className={styles.compactSelectWrap}>
                <Tags aria-hidden="true" />
                <SearchableSelect
                  aria-label={copy.categories}
                  className={styles.compactSelect}
                  value={activeCategoryId ?? ''}
                  onChange={(event) => {
                    setActiveCategoryId(event.target.value || null)
                    setActiveInventoryFilter('ALL')
                  }}
                >
                  <option value="">{copy.allCategories}</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </SearchableSelect>
              </label>

              <label className={styles.compactSelectWrap}>
                <SlidersHorizontal aria-hidden="true" />
                <SearchableSelect
                  aria-label={copy.stockStatus}
                  className={styles.compactSelect}
                  value={activeInventoryFilter}
                  onChange={(event) =>
                    setActiveInventoryFilter(
                      event.target.value as InventoryFilter,
                    )
                  }
                >
                  <option value="ALL">{copy.allProducts}</option>
                  <option value="LOW">{copy.lowStockOnly}</option>
                </SearchableSelect>
              </label>

              <label className={styles.compactSelectWrap}>
                <ArrowDownUp aria-hidden="true" />
                <SearchableSelect
                  aria-label={copy.stockOrder}
                  className={styles.compactSelect}
                  value={inventorySort}
                  onChange={(event) =>
                    setInventorySort(event.target.value as InventorySort)
                  }
                >
                  <option value="STOCK_ASC">{copy.stockAscending}</option>
                  <option value="STOCK_DESC">{copy.stockDescending}</option>
                </SearchableSelect>
              </label>
            </div>
            {unknownBarcode && canManageInventory ? (
              <div className={styles.unknownBarcodeCard}>
                <ScanBarcode aria-hidden="true" />
                <span>¿Este es un producto nuevo?</span>
                <button
                  type="button"
                  onClick={() => {
                    setSearchParams((currentParams) => {
                      const nextParams = new URLSearchParams(currentParams)
                      nextParams.set('create', 'manual')
                      nextParams.set('barcode', unknownBarcode)
                      nextParams.delete('productId')
                      return nextParams
                    })
                  }}
                >
                  Crear con este código
                </button>
              </div>
            ) : null}

            <div className={styles.tableToolbarRight}>
              <span className={styles.resultsCount}>
                {copy.showingCount
                  .replace('{visible}', visibleProducts.length.toString())
                  .replace('{total}', products.length.toString())}
              </span>
              <div className={styles.tableActions}>
                <InventoryAction
                  label={copy.virtualCatalog}
                  onClick={() => {
                    void handleShareCatalog()
                  }}
                >
                  <Store aria-hidden="true" />
                </InventoryAction>
                {canManageInventory ? <InventoryAction
                  label={copy.registerPurchase}
                  primary
                  onClick={() => setPurchaseSourceOpen(true)}
                >
                  <BoxIcon />
                </InventoryAction> : null}
                {canManageInventory ? <InventoryAction
                  label={`${languageCode === 'en' ? 'Purchase drafts' : 'Borradores de compra'}${draftsQuery.data?.length ? ` (${draftsQuery.data.length})` : ''}`}
                  onClick={() => { setDraftListError(''); setDraftsOpen(true); void draftsQuery.refetch() }}
                >
                  <FileText aria-hidden="true" />
                </InventoryAction> : null}
                {canManageInventory ? <InventoryAction
                  label={copy.adjustInventory}
                  onClick={() => setAdjustmentDrawerOpen(true)}
                >
                  <AdjustmentIcon />
                </InventoryAction> : null}
                {canManageInventory ? <InventoryAction
                  label={copy.productTaxes}
                  onClick={() => setTaxesDrawerOpen(true)}
                >
                  <TaxIcon />
                </InventoryAction> : null}
                {canManageInventory ? (<InventoryAction
                  label={copy.downloadInventory}
                  onClick={() => {
                    void handleDownloadInventory()
                  }}
                >
                  <DownloadIcon />
                </InventoryAction>) : null}
              </div>
            </div>
          </div>
          <div className={styles.tableScroller}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{copy.productColumn}</th>
                  <th>{copy.priceColumn}</th>
                  {canManageInventory ? <th>{copy.costColumn}</th> : null}
                  <th>{copy.stockColumn}</th>
                  {canManageInventory ? <th>{copy.marginColumn}</th> : null}
                  <th aria-label={copy.actionsColumn} />
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map((product) => {
                  const productDraft =
                    productDrafts[product.id] ?? createInlineProductDraft(product)
                  const productImageUrl = resolveProductImageUrl(product.imageUrls) ??
                    resolveProductImageUrl(product.variantGroup?.imageUrls)
                  const gain = product.price - product.cost
                  const margin =
                    product.price > 0
                      ? clampPercentage((gain / product.price) * 100)
                      : 0
                  const isLowStock = isProductLowStock(product, defaultStockThreshold)

                  return (
                    <tr key={product.id}>
                      <td data-label={copy.productColumn}>
                        <div className={styles.productCell}>
                          <SalesProductPhoto compact src={productImageUrl} />
                          <div className={styles.productCopy}>
                            <p className={styles.productName}>{product.name}</p>
                            <p className={styles.productMeta}>
                              {categoryNameById.get(product.categoryId ?? '') ??
                                copy.uncategorized}
                              {product.taxLabel ? ` · ${product.taxLabel}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td data-label={copy.priceColumn}>
                        {canManageInventory ? <label
                          className={styles.inlineEditBox}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <span className={styles.inlineCurrencyPrefix}>$</span>
                          <input
                            aria-label={`Precio de ${product.name}`}
                            autoComplete="off"
                            autoCorrect="off"
                            className={styles.inlineEditInput}
                            disabled={
                              savingProductField === `${product.id}:price`
                            }
                            spellCheck={false}
                            type="text"
                            value={productDraft.price}
                            onBlur={() => {
                              void handleCommitProductDraft(product, 'price')
                            }}
                            onChange={(event) =>
                              handleProductDraftChange(
                                product.id,
                                'price',
                                event.target.value,
                              )
                            }
                            onFocus={(event) => event.stopPropagation()}
                            onKeyDown={(event) =>
                              handleInlineProductKeyDown(event, product, 'price')
                            }
                          />
                        </label> : <span>{formatCurrency(product.price)}</span>}
                      </td>
                      {canManageInventory ? (<td data-label={copy.costColumn}>
                        {canManageInventory ? <label
                          className={styles.inlineEditBox}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <span className={styles.inlineCurrencyPrefix}>$</span>
                          <input
                            aria-label={`Costo de ${product.name}`}
                            autoComplete="off"
                            autoCorrect="off"
                            className={styles.inlineEditInput}
                            disabled={savingProductField === `${product.id}:cost`}
                            spellCheck={false}
                            type="text"
                            value={productDraft.cost}
                            onBlur={() => {
                              void handleCommitProductDraft(product, 'cost')
                            }}
                            onChange={(event) =>
                              handleProductDraftChange(
                                product.id,
                                'cost',
                                event.target.value,
                              )
                            }
                            onFocus={(event) => event.stopPropagation()}
                            onKeyDown={(event) =>
                              handleInlineProductKeyDown(event, product, 'cost')
                            }
                          />
                        </label> : <span>{formatCurrency(product.cost)}</span>}
                      </td>) : null}
                      <td data-label={copy.stockColumn}>
                        <div className={styles.stockCell}>
                          {product.inventoryBehavior === 'MADE_TO_ORDER' ? (
                            <span className={styles.stockNotApplicable}>
                              {getProductAvailabilityLabel(product)}
                            </span>
                          ) : canManageInventory ? (
                            <label
                              className={`${styles.inlineEditBox} ${styles.stockInput}`}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <input
                                aria-label={`Cantidad disponible de ${product.name}`}
                                autoComplete="off"
                                autoCorrect="off"
                                className={styles.inlineEditInput}
                                disabled={
                                  savingProductField === `${product.id}:stock`
                                }
                                spellCheck={false}
                                type="text"
                                value={productDraft.stock}
                                onBlur={() => {
                                  void handleCommitProductDraft(product, 'stock')
                                }}
                                onChange={(event) =>
                                  handleProductDraftChange(
                                    product.id,
                                    'stock',
                                    event.target.value,
                                  )
                                }
                                onFocus={(event) => event.stopPropagation()}
                                onKeyDown={(event) =>
                                  handleInlineProductKeyDown(event, product, 'stock')
                                }
                              />
                            </label>
                          ) : <span>{product.stock}</span>}
                          {isLowStock ? (
                            <span
                              className={styles.stockBadge}
                              data-empty={product.stock <= 0 || undefined}
                            >
                              {product.stock <= 0 ? copy.outOfStock : copy.lowStockChip}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      {canManageInventory ? (<td data-label={copy.marginColumn}>
                        <div className={styles.gainCell}>
                          <span className={styles.marginPill}>
                            {`${margin.toFixed(1)}%`}
                          </span>
                        </div>
                      </td>) : null}
                      <td data-label={copy.actionsColumn}>
                        {canManageInventory ? <button
                          aria-label={`${copy.editProduct}: ${product.name}`}
                          className={styles.rowActionButton}
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation()
                            handleOpenEditProduct(product.id)
                          }}
                        >
                          <Pencil aria-hidden="true" />
                          {copy.editAction}
                        </button> : <span>Solo lectura</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {visibleProducts.length === 0 ? (
            <div className={styles.emptyState}>
              {products.length === 0 ? (
                <>
                  <RetailEmptyState
                    description={copy.emptyDescription}
                    title={copy.emptyTitle}
                  />
                  {canManageInventory ? <div className={styles.emptyActions}>
                    <button
                      className={retailStyles.buttonOutline}
                      type="button"
                      onClick={handleOpenManualCreateDrawer}
                    >
                      {copy.createManual}
                    </button>
                  </div> : null}
                </>
              ) : (
                <RetailEmptyState
                  description={copy.noResults}
                  title={copy.title}
                />
              )}
            </div>
          ) : null}
        </section>
      </div>

      {isCategoriesDrawerOpen ? (
        <DrawerShell
          footer={categoryEditorFooter}
          isBusy={
            createCategoryMutation.isPending ||
            updateCategoryMutation.isPending ||
            deleteCategoryMutation.isPending
          }
          title={copy.categories}
          onClose={() => {
            setCategoriesDrawerOpen(false)
            handleCloseCategoryEditor()
          }}
        >
          {isCategoryEditorOpen ? (
            <div className={styles.drawerStack}>
              <button
                className={styles.backButton}
                type="button"
                onClick={handleCloseCategoryEditor}
              >
                ← {copy.categories}
              </button>

              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>{copy.categoryName}</span>
                <input
                  className={styles.textInput}
                  placeholder={copy.categoryNamePlaceholder}
                  type="text"
                  value={categoryEditorState.name}
                  onChange={(event) =>
                    setCategoryEditorState((currentState) => ({
                      ...currentState,
                      name: event.target.value,
                    }))
                  }
                />
              </label>

              <button
                className={styles.toggleCard}
                type="button"
                onClick={() =>
                  setCategoryEditorState((currentState) => ({
                    ...currentState,
                    isVisibleInCatalog: !currentState.isVisibleInCatalog,
                  }))
                }
              >
                <div>
                  <p className={styles.toggleTitle}>{copy.showInStore}</p>
                  <p className={styles.toggleHint}>{copy.showInStoreHint}</p>
                </div>
                <span
                  className={
                    categoryEditorState.isVisibleInCatalog
                      ? styles.toggleActive
                      : styles.toggleInactive
                  }
                >
                  <span className={styles.toggleThumb} />
                </span>
              </button>

              <label className={styles.searchFieldDrawer}>
                <SearchIcon />
                <input
                  className={styles.searchInput}
                  placeholder={copy.searchProduct}
                  type="search"
                  value={assignedProductSearchTerm}
                  onChange={(event) =>
                    setAssignedProductSearchTerm(event.target.value)
                  }
                />
              </label>

              <div className={styles.selectionList}>
                {categoryEditorProducts.map((product) => (
                  <label className={styles.selectionRow} key={product.id}>
                    <input
                      checked={categoryEditorState.productIds.includes(
                        product.id,
                      )}
                      type="checkbox"
                      onChange={() => handleToggleCategoryProduct(product.id)}
                    />
                    <span className={styles.selectionName}>{product.name}</span>
                    <span className={styles.selectionPrice}>
                      {formatCurrency(product.price)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.drawerStack}>
              <button
                className={styles.createCategoryCard}
                type="button"
                onClick={handleOpenCreateCategory}
              >
                <span className={styles.createCategoryIcon}>+</span>
                <span>
                  <strong>{copy.createCategory}</strong>
                  <small>{copy.createCategoryHint}</small>
                </span>
              </button>

              <label className={styles.searchFieldDrawer}>
                <SearchIcon />
                <input
                  className={styles.searchInput}
                  placeholder={copy.searchCategory}
                  type="search"
                  value={categorySearchTerm}
                  onChange={(event) =>
                    setCategorySearchTerm(event.target.value)
                  }
                />
              </label>

              <div className={styles.categoryList}>
                {filteredCategories.map((category) => (
                  <button
                    className={styles.categoryCard}
                    key={category.id}
                    type="button"
                    onClick={() => handleOpenEditCategory(category)}
                  >
                    <div className={styles.categoryCardCopy}>
                      <span className={styles.categoryCardTitle}>
                        {category.name}
                      </span>
                      <span className={styles.categoryCardMeta}>
                        <span
                          className={
                            category.isVisibleInCatalog
                              ? styles.statusDotVisible
                              : styles.statusDotHidden
                          }
                        />
                        {category.isVisibleInCatalog
                          ? copy.visibilityYes
                          : copy.visibilityNo}
                      </span>
                    </div>
                    <ChevronRightIcon />
                  </button>
                ))}
              </div>
            </div>
          )}
        </DrawerShell>
      ) : null}

      <ModalShell
        ariaLabel={copy.shareCatalogPhoneTitle}
        className={styles.centeredModalBackdrop}
        closeButtonClassName={styles.drawerClose}
        closeLabel="Cerrar"
        isOpen={isSharePhoneModalOpen}
        isCloseDisabled={updateBusinessSettingsMutation.isPending}
        panelClassName={styles.centeredModal}
        onClose={() => setSharePhoneModalOpen(false)}
      >
        <div className={styles.drawerHeader}>
          <h3 className={styles.drawerTitle}>{copy.shareCatalogPhoneTitle}</h3>
        </div>

        <p className={styles.drawerDescription}>
          {copy.shareCatalogPhoneDescription}
        </p>

        <label className={styles.fieldGroup}>
          <span className={styles.fieldLabel}>
            {copy.shareCatalogPhoneLabel}
          </span>
          <div className={styles.phoneInputWrap}>
            <span className={styles.phonePrefix}>CO</span>
            <input
              className={styles.textInput}
              inputMode="tel"
              placeholder={copy.shareCatalogPhonePlaceholder}
              type="tel"
              value={shareCatalogPhone}
              onChange={(event) => setShareCatalogPhone(event.target.value)}
            />
          </div>
        </label>

        <div className={styles.phoneModalActions}>
          <button
            className={retailStyles.buttonDark}
            disabled={
              normalizePhone(shareCatalogPhone).length < 7 ||
              updateBusinessSettingsMutation.isPending
            }
            type="button"
            onClick={() => {
              void handleUpdatePhoneAndShareCatalog()
            }}
          >
            {updateBusinessSettingsMutation.isPending
              ? copy.updating
              : copy.shareCatalogPhoneSubmit}
          </button>
        </div>
      </ModalShell>

      {isTaxesDrawerOpen ? (
        <DrawerShell
          footer={
            <DrawerActionFooter>
              <button
                className={retailStyles.buttonOutline}
                disabled={updateProductTaxesMutation.isPending}
                type="button"
                onClick={handleCloseTaxesDrawer}
              >
                {copy.cancel}
              </button>
              <button
                className={retailStyles.buttonDark}
                disabled={
                  !activeTaxOption ||
                  taxFormState.productIds.length === 0 ||
                  updateProductTaxesMutation.isPending
                }
                type="button"
                onClick={() => {
                  void handleSaveTaxes()
                }}
              >
                {updateProductTaxesMutation.isPending
                  ? copy.updating
                  : copy.saveChanges}
              </button>
            </DrawerActionFooter>
          }
          isBusy={updateProductTaxesMutation.isPending}
          title={copy.productTaxes}
          onClose={handleCloseTaxesDrawer}
        >
          <div className={styles.drawerStack}>
            <div className={styles.taxSelectionCard}>
              <span className={styles.taxSelectionIcon}>□</span>
              <div>
                <strong>{copy.selectedProductsTitle}</strong>
                <p>
                  {copy.selectedProductsDescription.replace(
                    '{count}',
                    taxFormState.productIds.length.toString(),
                  )}
                </p>
                <button
                  className={styles.taxSelectionLink}
                  type="button"
                  onClick={() => {
                    setTaxPickerCategoryId(activeCategoryId)
                    setTaxPickerOpen(true)
                  }}
                >
                  {copy.selectProductsInTable} →
                </button>
              </div>
            </div>

            <div className={styles.separator} />

            <span className={styles.sectionEyebrow}>
              {copy.taxConfiguration}
            </span>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>{copy.taxBase}</span>
              <button
                className={styles.selectionTrigger}
                type="button"
                onClick={() =>
                  setTaxOptionsOpen((currentValue) => !currentValue)
                }
              >
                <span>{activeTaxOption?.label ?? copy.selectOption}</span>
                <ChevronRightIcon />
              </button>
              <small className={styles.fieldHint}>{copy.taxBaseHint}</small>
            </label>

            {isTaxOptionsOpen ? (
              <div className={styles.taxOptionsList}>
                {inventoryTaxOptions.map((option) => (
                  <button
                    className={styles.taxOptionButton}
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setTaxFormState((currentState) => ({
                        ...currentState,
                        selectedOptionId: option.id,
                      }))
                      setTaxOptionsOpen(false)
                    }}
                  >
                    <span
                      className={
                        taxFormState.selectedOptionId === option.id
                          ? styles.taxCheckboxActive
                          : styles.taxCheckbox
                      }
                    />
                    <div className={styles.taxOptionCopy}>
                      <span>{option.label}</span>
                      <small>{`${option.rate.toString()}%`}</small>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}

            <div className={styles.taxIncludedCard}>
              <TaxIcon />
              <span className={styles.taxIncludedCopy}>
                <span>{copy.taxIncludedInPrice}</span>
                <small>{copy.taxIncludedCoreHint}</small>
              </span>
              <span
                aria-checked="true"
                aria-disabled="true"
                aria-label={copy.enabled}
                className={styles.staticToggle}
                role="switch"
                tabIndex={0}
                title={copy.taxIncludedCoreHint}
              >
                <span />
              </span>
            </div>
          </div>

          <ModalShell
            ariaLabel={copy.selectProductsToModify}
            className={styles.selectorBackdrop}
            isOpen={isTaxPickerOpen}
            panelClassName={styles.selectorPanel}
            showCloseButton={false}
            onClose={() => setTaxPickerOpen(false)}
          >
            <div className={styles.selectorHeader}>
              <button
                className={styles.backButton}
                type="button"
                onClick={() => setTaxPickerOpen(false)}
              >
                ← {copy.selectProductsToModify}
              </button>
            </div>

            <div className={styles.selectorFilters}>
              <label className={styles.searchFieldDrawer}>
                <SearchIcon />
                <input
                  className={styles.searchInput}
                  placeholder={copy.searchProduct}
                  type="search"
                  value={taxProductSearchTerm}
                  onChange={(event) =>
                    setTaxProductSearchTerm(event.target.value)
                  }
                />
              </label>

              <div className={styles.chipsRow}>
                <button
                  className={
                    taxPickerCategoryId === null
                      ? styles.chipActive
                      : styles.chip
                  }
                  type="button"
                  onClick={() => setTaxPickerCategoryId(null)}
                >
                  {copy.allChip}
                </button>
                {categories.map((category) => (
                  <button
                    className={
                      taxPickerCategoryId === category.id
                        ? styles.chipActive
                        : styles.chip
                    }
                    key={category.id}
                    type="button"
                    onClick={() => setTaxPickerCategoryId(category.id)}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.selectorTable}>
              <table className={styles.selectionTable}>
                <thead>
                  <tr>
                    <th />
                    <th>{copy.productColumn}</th>
                    <th>{copy.priceColumn}</th>
                    <th>{copy.costColumn}</th>
                    <th>{copy.taxBase}</th>
                  </tr>
                </thead>
                <tbody>
                  {taxPickerProducts.map((product) => (
                    <tr key={product.id}>
                      <td>
                        <input
                          checked={taxFormState.productIds.includes(product.id)}
                          type="checkbox"
                          onChange={() =>
                            setTaxFormState((currentState) => ({
                              ...currentState,
                              productIds: currentState.productIds.includes(
                                product.id,
                              )
                                ? currentState.productIds.filter(
                                    (currentProductId) =>
                                      currentProductId !== product.id,
                                  )
                                : [...currentState.productIds, product.id],
                            }))
                          }
                        />
                      </td>
                      <td>{product.name}</td>
                      <td>{formatCurrency(product.price)}</td>
                      <td>{formatCurrency(product.cost)}</td>
                      <td>{product.taxLabel ?? copy.selectOption}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className={styles.selectorFooter}>
              <button
                className={retailStyles.buttonDark}
                type="button"
                onClick={() => setTaxPickerOpen(false)}
              >
                {copy.continue}
              </button>
            </div>
          </ModalShell>
        </DrawerShell>
      ) : null}

      {isAdjustmentDrawerOpen ? (
        <DrawerShell
          footer={
            <DrawerActionFooter>
              <button
                className={retailStyles.buttonOutline}
                disabled={createAdjustmentMutation.isPending}
                type="button"
                onClick={handleCloseAdjustmentDrawer}
              >
                {copy.cancel}
              </button>
              <button
                className={retailStyles.buttonDark}
                disabled={createAdjustmentMutation.isPending}
                type="button"
                onClick={() => {
                  void handleRegisterAdjustment()
                }}
              >
                {createAdjustmentMutation.isPending
                  ? copy.saving
                  : copy.adjustmentSubmit}
              </button>
            </DrawerActionFooter>
          }
          isBusy={createAdjustmentMutation.isPending}
          title={copy.adjustmentTitle}
          onClose={handleCloseAdjustmentDrawer}
        >
          <div className={styles.drawerStack}>
            <p className={styles.drawerDescription}>
              {copy.adjustmentDescription}
            </p>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>{copy.purchaseProduct}</span>
              <SearchableSelect
                className={styles.selectInput}
                value={adjustmentFormState.productId}
                onChange={(event) =>
                  setAdjustmentFormState((currentState) => ({
                    ...currentState,
                    productId: event.target.value,
                  }))
                }
              >
                <option value="">{copy.selectOption}</option>
                {trackedProducts.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>
                {copy.adjustmentMovementType}
              </span>
              <SearchableSelect
                className={styles.selectInput}
                value={adjustmentFormState.type}
                onChange={(event) =>
                  setAdjustmentFormState((currentState) => ({
                    ...currentState,
                    type: event.target.value as ManualInventoryAdjustmentType,
                  }))
                }
              >
                <option value="OUT">{copy.adjustmentTypeOut}</option>
                <option value="ADJUSTMENT">
                  {copy.adjustmentTypeAdjustment}
                </option>
                <option value="IN">{copy.adjustmentTypeIn}</option>
              </SearchableSelect>
            </label>

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>
                {adjustmentFormState.type === 'ADJUSTMENT'
                  ? copy.adjustmentTargetStock
                  : copy.adjustmentQuantity}
              </span>
              <input
                className={styles.textInput}
                inputMode="numeric"
                min={adjustmentFormState.type === 'ADJUSTMENT' ? '0' : '1'}
                type="number"
                value={adjustmentFormState.quantity}
                onChange={(event) =>
                  setAdjustmentFormState((currentState) => ({
                    ...currentState,
                    quantity: event.target.value,
                  }))
                }
              />
            </label>

            {selectedAdjustmentProduct ? (
              <div className={styles.adjustmentSummary}>
                <span>{copy.adjustmentCurrentStock}</span>
                <strong>
                  {selectedAdjustmentProduct.stock.toString()}{' '}
                  {copy.adjustmentStockUnit}
                </strong>
              </div>
            ) : null}

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>{copy.adjustmentReason}</span>
              <textarea
                className={styles.textareaInput}
                placeholder={copy.adjustmentReasonPlaceholder}
                rows={4}
                value={adjustmentFormState.reason}
                onChange={(event) =>
                  setAdjustmentFormState((currentState) => ({
                    ...currentState,
                    reason: event.target.value,
                  }))
                }
              />
            </label>

            {feedbackMessage?.tone === 'error' ? (
              <FormValidationAlert message={feedbackMessage.text} />
            ) : null}
          </div>
        </DrawerShell>
      ) : null}

      {isDraftsOpen && createPortal(
        <AppModal isOpen title={languageCode === 'en' ? 'Purchase drafts' : 'Borradores de compra'} onClose={() => setDraftsOpen(false)} isCloseDisabled={Boolean(loadingDraftId)}>
          <div className={styles.purchaseDraftList}>
            <p>Continúa registrando tus compras pendientes. Los borradores todavía no afectan el inventario ni la caja.</p>
            {draftListError && <FormValidationAlert message={draftListError} />}
            {draftsQuery.isLoading ? <p>Cargando borradores…</p> : draftsQuery.isError ? <p>No fue posible consultar los borradores. <button type="button" className={retailStyles.buttonOutline} onClick={() => void draftsQuery.refetch()}>Reintentar</button></p> : !draftsQuery.data?.length ? <p>No tienes borradores guardados.</p> : draftsQuery.data.map(draft => (
              <article key={draft.id} className={styles.purchaseDraftCard}>
                <div>
                  <strong>{draft.reference || 'Compra sin referencia'}</strong>
                  <p>{suppliers.find(supplier => supplier.id === draft.supplierId)?.name ?? draft.supplierName ?? 'Sin proveedor'} · {draft.itemCount} productos</p>
                  <small>{new Date(draft.updatedAt).toLocaleString(languageCode === 'en' ? 'en-US' : 'es-CO')}</small>
                </div>
                <div className={styles.purchaseDraftActions}>
                  <button className={retailStyles.buttonOutline} type="button" disabled={Boolean(loadingDraftId)} onClick={() => void discardPurchaseDraft(draft)} aria-label="Eliminar borrador"><Trash2 size={16} /></button>
                  <button className={retailStyles.buttonDark} type="button" disabled={Boolean(loadingDraftId)} onClick={() => void resumePurchaseDraft(draft.id)}>Continuar <ArrowRight size={16} /></button>
                </div>
              </article>
            ))}
          </div>
        </AppModal>, document.body
      )}

      {(isPurchaseSourceOpen || isInvoicePurchase) && (
        <PurchaseInvoiceWizard
          isOpen={isPurchaseSourceOpen}
          isEnglish={languageCode === 'en'}
          products={purchasableProducts}
          isLoadingProducts={productsQuery.isLoading}
          initialReview={reviewDraft}
          initialAttachment={purchaseInvoiceFile}
          onSaveDraft={(review, photo) => saveAndCloseDraft('review', review, photo)}
          onManual={openManualPurchase}
          onReady={applyInvoicePurchase}
          onClose={handleClosePurchaseDrawer}
        />
      )}

      {isPurchaseDrawerOpen ? createPortal(
        <DrawerShell
          panelClassName={`${styles.drawer} ${styles.purchaseDrawer}`}
          titleAccessory={
            <span className={styles.drawerTitleIcon}>
              <BoxIcon />
            </span>
          }
          footer={
            <div className={styles.purchaseFooter}>
              {purchaseCashError && <p id="purchase-cash-error" className={styles.purchaseBalanceWarning} role="alert">{purchaseCashError}</p>}
              <dl className={styles.purchaseFooterSummary}>
                <div>
                  <dt>{copy.estimatedTotal}</dt>
                  <dd>{purchaseCurrency.format(grossPurchaseTotal)}</dd>
                </div>
                {returnItems.length > 0 ? (
                  <>
                    <div>
                      <dt>{languageCode === 'en' ? 'Return applied' : 'Devolución aplicada'}</dt>
                      <dd>−{purchaseCurrency.format(returnTotal)}</dd>
                    </div>
                    <div>
                      <dt>{languageCode === 'en' ? 'Total to pay' : 'Total a pagar'}</dt>
                      <dd>{purchaseCurrency.format(estimatedPurchaseTotal)}</dd>
                    </div>
                  </>
                ) : null}
                <div>
                  <dt>{copy.purchaseBalance}</dt>
                  <dd>{purchaseCurrency.format(Math.max(estimatedPurchaseTotal - purchasePaymentAmount, 0))}</dd>
                </div>
              </dl>
              <DrawerActionFooter layout="inline">
                <button
                  className={retailStyles.buttonOutline}
                  disabled={
                    savingDraft || registerPurchaseMutation.isPending ||
                    uploadPurchaseInvoiceMutation.isPending
                  }
                  type="button"
                  onClick={handleClosePurchaseDrawer}
                >
                  {copy.cancel}
                </button>
                <button
                  className={retailStyles.buttonOutline}
                  disabled={savingDraft || registerPurchaseMutation.isPending || uploadPurchaseInvoiceMutation.isPending}
                  type="button"
                  onClick={() => void saveAndCloseDraft('form').catch(error => setPurchaseFormError(getErrorMessage(error, 'No fue posible guardar el borrador.')))}
                >
                  <Save size={16} aria-hidden="true" />
                  {savingDraft ? 'Guardando…' : languageCode === 'en' ? 'Save draft' : 'Guardar borrador'}
                </button>
                <button
                  className={retailStyles.buttonDark}
                  disabled={
                    savingDraft ||
                    Boolean(purchaseCashError) ||
                    isPurchasePickerOpen ||
                    productsQuery.isFetching ||
                    registerPurchaseMutation.isPending ||
                    uploadPurchaseInvoiceMutation.isPending
                  }
                  aria-describedby={purchaseCashError ? 'purchase-cash-error' : undefined}
                  type="button"
                  onClick={() => {
                    void handleRegisterPurchase()
                  }}
                >
                  {registerPurchaseMutation.isPending ||
                  uploadPurchaseInvoiceMutation.isPending
                    ? uploadPurchaseInvoiceMutation.isPending
                      ? languageCode === 'en'
                        ? 'Uploading invoice...'
                        : 'Subiendo factura...'
                      : copy.registering
                    : copy.purchaseSubmit}
                </button>
              </DrawerActionFooter>
            </div>
          }
          isBusy={
            savingDraft || registerPurchaseMutation.isPending ||
            uploadPurchaseInvoiceMutation.isPending
          }
          title={activeDraft ? (languageCode === "en" ? "Continue purchase draft" : "Continuar borrador de compra") : copy.purchaseTitle}
          onClose={handleClosePurchaseDrawer}
        >
          <div className={styles.drawerStack}>
            {isInvoicePurchase && (
              <div className={styles.invoicePurchaseStep}>
                <div>
                  <strong>{languageCode === 'en' ? 'Step 2 of 2 · Supplier and payment' : 'Paso 2 de 2 · Proveedor y pago'}</strong>
                  <p>{languageCode === 'en' ? 'Verify the supplier, date and payment before adding stock.' : 'Verifica proveedor, fecha y pago antes de ingresar existencias.'}</p>
                  {invoicePurchaseData.supplierName && (
                    <p>{languageCode === 'en' ? 'Supplier on invoice' : 'Proveedor en la factura'} · {invoicePurchaseData.supplierName}</p>
                  )}
                </div>
                <button
                  className={styles.inlineFieldAction}
                  disabled={registerPurchaseMutation.isPending || uploadPurchaseInvoiceMutation.isPending}
                  type="button"
                  onClick={() => {
                    setPurchasePickerOpen(false)
                    setPurchaseDrawerOpen(false)
                    setPurchaseSourceOpen(true)
                  }}
                >
                  {languageCode === 'en' ? 'Back to products' : 'Volver a productos'}
                </button>
              </div>
            )}
            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>
                {copy.purchaseSupplier} *
              </span>
              <div className={styles.supplierPickerRow}>
                <SearchableSelect
                  id="purchase-supplier"
                  className={styles.selectInput}
                  disabled={suppliersQuery.isLoading}
                  value={purchaseFormState.supplierId}
                  onChange={(event) => {
                    if (event.target.value === CREATE_SUPPLIER_VALUE) {
                      setQuickSupplierOpen(true)
                      return
                    }

                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      supplierId: event.target.value,
                    }))
                  }}
                >
                  <option value="">{copy.selectOption}</option>
                  <option value={CREATE_SUPPLIER_VALUE}>
                    {languageCode === 'en'
                      ? '＋ Create new supplier'
                      : '＋ Crear proveedor nuevo'}
                  </option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </SearchableSelect>
                <button
                  aria-label={
                    languageCode === 'en'
                      ? 'Create a new supplier'
                      : 'Crear un proveedor nuevo'
                  }
                  className={styles.quickCreateSupplierButton}
                  title={
                    languageCode === 'en'
                      ? 'Create supplier'
                      : 'Crear proveedor'
                  }
                  type="button"
                  onClick={() => setQuickSupplierOpen(true)}
                >
                  <span aria-hidden="true">＋</span>
                </button>
              </div>
              <small className={styles.fieldHint}>
                {suppliers.length > 0
                  ? copy.purchaseSupplierHint
                  : copy.purchaseSupplierEmpty}{' '}
                <button
                  className={styles.inlineFieldAction}
                  type="button"
                  onClick={() => setQuickSupplierOpen(true)}
                >
                  {languageCode === 'en'
                    ? 'Create one without leaving this purchase.'
                    : 'Créalo sin salir de esta compra.'}
                </button>
              </small>
            </label>

            {purchaseFormError ? (
              <FormValidationAlert
                className={styles.purchaseValidationAlert}
                id="purchase-validation-alert"
                message={purchaseFormError}
              />
            ) : null}

            <details className={isInvoicePurchase ? styles.invoiceProducts : undefined} open={isInvoicePurchase ? undefined : true}>
              <summary hidden={!isInvoicePurchase}>
                {languageCode === 'en' ? 'Review purchase lines' : 'Ver productos de la compra'} · {purchaseFormState.items.length}
                {hasPurchaseMarginDrops && (
                  <span className={styles.invoiceMarginNotice}>
                    {languageCode === 'en' ? 'Margin drops on some products' : 'Hay productos con menor margen'}
                  </span>
                )}
              </summary>
            <section
              className={styles.purchaseItemsSection}
              aria-label={copy.purchaseProducts}
            >
              <div className={styles.purchaseItemsHeader}>
                <h3 className={styles.fieldLabel}>
                  {copy.purchaseProducts} · {purchaseFormState.items.length}
                </h3>
                <div className={styles.purchaseHeaderActions}>
                  <button
                    className={styles.scanPurchaseButton}
                    type="button"
                    onClick={() => {
                      setBarcodeScannerPurpose('PURCHASE')
                      setBarcodeScannerOpen(true)
                    }}
                  >
                    <ScanBarcode aria-hidden="true" />
                    {languageCode === 'en' ? 'Scan product' : 'Escanear'}
                  </button>
                  {!isPurchasePickerOpen ? (
                    <button
                      className={styles.addPurchaseItemButton}
                      type="button"
                      onClick={() => setPurchasePickerOpen(true)}
                    >
                      <Plus aria-hidden="true" />
                      {languageCode === 'en' ? 'Add products' : 'Agregar productos'}
                    </button>
                  ) : null}
                </div>
              </div>
              {isPurchasePickerOpen ? (
                <PurchaseProductPicker
                  label={languageCode === 'en' ? 'Select products for purchase' : 'Seleccionar productos para la compra'}
                  products={purchasableProducts}
                  includedIds={new Set(purchaseProductIds)}
                  isEnglish={languageCode === 'en'}
                  onAdd={addPurchaseProducts}
                  onCancel={() => setPurchasePickerOpen(false)}
                />
              ) : !purchaseFormState.items.length ? (
                <p className={styles.purchaseEmpty}>
                  {languageCode === 'en' ? 'Choose several products at once or scan them.' : 'Selecciona varios productos de una vez o escanéalos.'}
                </p>
              ) : null}

              {purchaseFormState.items.map((item, index) => {
                const product = purchasableById.get(item.productId)
                const name =
                  product?.name ?? copy.purchaseLine.replace('{number}', String(index + 1))
                const isInvalid =
                  Boolean(purchaseFormError) && index === invalidPurchaseItemIndex
                const lineTotal = getPurchaseLineTotal(item)
                const isEditingPrice = item.salePrice !== undefined
                const adjustedPrice = parsePurchaseSalePrice(item.salePrice)
                const isInvalidPrice = Number.isNaN(adjustedPrice)
                const { currentMargin, unchangedPriceMargin, projectedCost, marginDrops } = purchaseLineMargins[index]
                const adjustedMargin = product && projectedCost !== null && !isInvalidPrice
                  ? getPurchaseMargin(adjustedPrice ?? product.price, projectedCost)
                  : null
                const adjustPriceAction = product && !isEditingPrice ? (
                  <button
                    aria-label={`${copy.purchaseAdjustPrice}: ${name}`}
                    className={styles.purchasePriceAction}
                    type="button"
                    onClick={() => updatePurchaseLine(item.id, { salePrice: '' })}
                  >
                    <Pencil aria-hidden="true" /> {copy.purchaseAdjustPrice}
                  </button>
                ) : null
                return (
                  <article
                    className={`${styles.purchaseLine} ${isInvalid ? styles.purchaseItemCardInvalid : ''}`}
                    id={`purchase-line-${item.id}`}
                    key={item.id}
                  >
                    <div className={styles.purchaseLineHeader}>
                      <div className={styles.purchaseLineIdentity}>
                        <strong>{name}</strong>
                        {product?.sku || product?.barcode ? (
                          <small>{product.sku || product.barcode}</small>
                        ) : null}
                      </div>
                      <div className={styles.purchaseLineAmount}>
                        <span>{copy.purchaseSubtotal}</span>
                        <strong>{purchaseCurrency.format(lineTotal)}</strong>
                      </div>
                      <button
                        aria-label={`${copy.remove}: ${name}`}
                        className={styles.removePurchaseItemButton}
                        type="button"
                        onClick={() => {
                          setPurchaseFormError(null)
                          setPurchaseFormState((state) => ({
                            ...state,
                            items: state.items.filter((line) => line.id !== item.id),
                          }))
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </div>
                    <label className={styles.purchaseLineField}>
                      <span>{copy.purchaseQuantity}</span>
                      <input
                        aria-label={`${copy.purchaseQuantity}: ${name}`}
                        className={styles.textInput}
                        inputMode="numeric"
                        min="1"
                        step="1"
                        type="number"
                        value={item.quantity}
                        onChange={(event) =>
                          updatePurchaseLine(item.id, { quantity: event.target.value })
                        }
                      />
                    </label>
                    <label className={styles.purchaseLineField}>
                      <span>{copy.purchaseUnitCost}</span>
                      <input
                        aria-label={`${copy.purchaseUnitCost}: ${name}`}
                        autoComplete="off"
                        autoCorrect="off"
                        className={styles.textInput}
                        disabled={item.isGift}
                        placeholder="0.00"
                        spellCheck={false}
                        type="text"
                        value={item.isGift ? '0' : item.unitCost}
                        onChange={(event) =>
                          updatePurchaseLine(item.id, { unitCost: event.target.value })
                        }
                      />
                    </label>
                    <div className={styles.purchaseLineOptions}>
                      <label className={styles.purchaseLineGift}>
                        <input
                          aria-label={`${languageCode === 'en' ? 'Gift' : 'Obsequio'}: ${name}`}
                          checked={item.isGift}
                          type="checkbox"
                          onChange={(event) =>
                            updatePurchaseLine(item.id, { isGift: event.target.checked })
                          }
                        />
                        {languageCode === 'en' ? 'Gift' : 'Obsequio'}
                      </label>
                      {marginDrops ? null : adjustPriceAction}
                    </div>
                    {marginDrops && currentMargin !== null && unchangedPriceMargin !== null ? (
                      <div className={styles.purchaseMarginWarning}>
                        <AlertTriangle aria-hidden="true" size={17} />
                        <div>
                          <strong>{copy.purchaseMarginDrop}</strong>
                          <span>{marginFormatter.format(currentMargin)} → {marginFormatter.format(unchangedPriceMargin)}</span>
                        </div>
                        {adjustPriceAction}
                      </div>
                    ) : null}
                    {isEditingPrice ? (
                      <div className={styles.purchasePriceEditor}>
                        <label className={styles.purchaseLineField}>
                          <span>{copy.purchaseSalePrice}</span>
                          <input
                            aria-describedby={isInvalidPrice ? `purchase-price-error-${item.id}` : undefined}
                            aria-invalid={isInvalidPrice}
                            aria-label={`${copy.purchaseSalePrice}: ${name}`}
                            autoComplete="off"
                            autoCorrect="off"
                            className={styles.textInput}
                            id={`purchase-sale-price-${item.id}`}
                            placeholder={product ? formatEditableNumber(product.price) : undefined}
                            spellCheck={false}
                            type="text"
                            value={item.salePrice}
                            onChange={(event) => updatePurchaseLine(item.id, { salePrice: event.target.value })}
                          />
                        </label>
                        <p className={styles.purchaseMarginPreview} aria-live="polite">
                          <span>{copy.purchaseNewMargin}</span>
                          <strong>{adjustedMargin === null ? '—' : marginFormatter.format(adjustedMargin)}</strong>
                        </p>
                        <button
                          className={styles.purchasePriceAction}
                          type="button"
                          onClick={() => updatePurchaseLine(item.id, { salePrice: undefined })}
                        >
                          {copy.purchaseKeepPrice}
                        </button>
                        {isInvalidPrice ? (
                          <p className={styles.purchaseItemError} id={`purchase-price-error-${item.id}`}>{copy.purchaseInvalidPrice}</p>
                        ) : null}
                      </div>
                    ) : null}
                    {isInvalid ? (
                      <p className={styles.purchaseItemError}>{purchaseValidationError}</p>
                    ) : null}
                  </article>
                )
              })}
            </section>
            </details>

            <section className={styles.purchaseItemsSection} aria-labelledby="purchase-returns-title">
              <div className={styles.purchaseItemsHeader}>
                <h3 className={styles.fieldLabel} id="purchase-returns-title">
                  {languageCode === 'en' ? 'Supplier return' : 'Devolución al proveedor'}
                </h3>
                {!isPurchaseReturnPickerOpen ? (
                  <button
                    className={styles.addPurchaseItemButton}
                    disabled={!purchaseFormState.supplierId}
                    type="button"
                    onClick={() => setPurchaseReturnPickerOpen(true)}
                  >
                    <RotateCcw aria-hidden="true" />
                    {languageCode === 'en' ? 'Apply return' : 'Aplicar devolución'}
                  </button>
                ) : null}
              </div>
              {isPurchaseReturnPickerOpen || returnItems.length > 0 ? (
                <p className={styles.fieldHint}>
                  {languageCode === 'en'
                    ? 'The return uses the current inventory cost and reduces the amount payable to this supplier.'
                    : 'La devolución se calcula al costo actual del inventario y reduce lo que le pagas a este proveedor.'}
                </p>
              ) : null}
              {isPurchaseReturnPickerOpen ? (
                <PurchaseProductPicker
                  label={languageCode === 'en' ? 'Select products to return' : 'Seleccionar productos para devolver'}
                  products={purchasableProducts.filter((product) => product.isActive && product.stock > 0 && product.cost > 0)}
                  includedIds={new Set(returnItems.map(({ productId }) => productId))}
                  isEnglish={languageCode === 'en'}
                  onAdd={(selected) => {
                    setPurchaseFormState((state) => ({
                      ...state,
                      returnItems: [
                        ...state.returnItems,
                        ...selected.map(({ id }) => ({ productId: id, quantity: '1' })),
                      ],
                    }))
                    setPurchaseReturnPickerOpen(false)
                  }}
                  onCancel={() => setPurchaseReturnPickerOpen(false)}
                />
              ) : null}
              {returnItems.map(({ productId, product, quantity, units }) => (
                <div className={styles.purchaseReturnLine} key={productId}>
                  <div>
                    <strong>{product?.name ?? productId}</strong>
                    <small className={styles.fieldHint}>
                      {languageCode === 'en' ? 'Available' : 'Disponible'} {product?.stock ?? 0}
                      {' · '}{formatCurrency(product?.cost ?? 0)}
                    </small>
                  </div>
                  <label className={styles.fieldGroup}>
                    <span className={styles.fieldLabel}>{languageCode === 'en' ? 'Quantity' : 'Cantidad'}</span>
                    <input
                      aria-label={languageCode === 'en'
                        ? `Return quantity: ${product?.name ?? productId}`
                        : `Cantidad a devolver: ${product?.name ?? productId}`}
                      className={styles.textInput}
                      inputMode="numeric"
                      min={1}
                      max={product?.stock}
                      step={1}
                      type="number"
                      value={quantity}
                      onChange={(event) => {
                        const value = event.target.value
                        setPurchaseFormState((state) => ({
                          ...state,
                          returnItems: state.returnItems.map((item) =>
                            item.productId === productId ? { ...item, quantity: value } : item,
                          ),
                        }))
                      }}
                    />
                  </label>
                  <strong>{formatCurrency(units * (product?.cost ?? 0))}</strong>
                  <button
                    aria-label={languageCode === 'en' ? 'Remove returned product' : 'Quitar producto de la devolución'}
                    className={styles.purchasePriceAction}
                    type="button"
                    onClick={() => setPurchaseFormState((state) => ({
                      ...state,
                      returnItems: state.returnItems.filter((item) => item.productId !== productId),
                    }))}
                  >
                    <Trash2 aria-hidden="true" size={16} />
                  </button>
                </div>
              ))}
              {returnValidationError ? <p className={styles.purchaseItemError}>{returnValidationError}</p> : null}
            </section>

            <div className={styles.purchaseFieldsRow}>
              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>{copy.purchaseDate} *</span>
                <input
                  className={styles.textInput}
                  id="purchase-date"
                  type="date"
                  value={purchaseFormState.purchaseDate}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      purchaseDate: event.target.value,
                    }))
                  }
                />
              </label>

              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  {copy.purchaseReference}
                </span>
                <input
                  className={styles.textInput}
                  maxLength={120}
                  placeholder={copy.purchaseReferencePlaceholder}
                  value={purchaseFormState.reference}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      reference: event.target.value,
                    }))
                  }
                />
              </label>
            </div>

            <div className={styles.purchaseFieldsRow}>
              {!splitPayment ? <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  {copy.purchasePaymentMethod}
                </span>
                <SearchableSelect
                  className={styles.selectInput}
                  value={purchaseFormState.paymentMethod}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      paymentMethod: event.target.value as ExpensePaymentMethod,
                    }))
                  }
                >
                  <option value="CASH">
                    {languageCode === 'en' ? 'Cash' : 'Efectivo'}
                  </option>
                  <option value="CARD">
                    {languageCode === 'en' ? 'Card' : 'Tarjeta'}
                  </option>
                  <option value="TRANSFER">
                    {languageCode === 'en'
                      ? 'Bank transfer'
                      : 'Transferencia bancaria'}
                  </option>
                  <option value="DIGITAL_WALLET">Nequi / Daviplata</option>
                  <option value="BANK_DEPOSIT">
                    {languageCode === 'en'
                      ? 'Bank deposit'
                      : 'Consignación bancaria'}
                  </option>
                  <option value="CREDIT">
                    {languageCode === 'en' ? 'Credit' : 'Crédito'}
                  </option>
                  <option value="OTHER">
                    {languageCode === 'en' ? 'Other' : 'Otro'}
                  </option>
                </SearchableSelect>
              </label> : null}

              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>{copy.purchaseStatus}</span>
                <SearchableSelect
                  className={styles.selectInput}
                  value={purchaseFormState.status}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      status: event.target.value as PurchaseFormState['status'],
                    }))
                  }
                >
                  <option value="PAID">{copy.purchaseStatusPaid}</option>
                  <option value="PARTIAL">{copy.purchaseStatusPartial}</option>
                  <option value="PENDING">{copy.purchaseStatusPending}</option>
                </SearchableSelect>
              </label>
            </div>

            {purchaseFormState.status !== 'PENDING' && !splitPayment ? (
              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  ¿De dónde sale el dinero?
                </span>
                <SearchableSelect
                  className={styles.selectInput}
                  value={purchaseFormState.fundSource}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      fundSource: event.target.value as PaymentFundSource,
                    }))
                  }
                >
                  <option value="REGISTER">Caja abierta del turno</option>
                  <option value="RESERVE">Reserva del negocio</option>
                </SearchableSelect>
                <small className={styles.fieldHint}>
                  La reserva no modifica el saldo de la caja abierta.
                </small>
              </label>
            ) : null}

            {purchaseFormState.status !== 'PENDING' ? (
              <button
                aria-controls={splitPayment ? 'split-purchase-payments' : undefined}
                aria-expanded={Boolean(splitPayment)}
                className={styles.scanPurchaseButton}
                type="button"
                onClick={() => setPurchaseFormState((state) => {
                  if (state.splitPayment) return { ...state, splitPayment: null }
                  const method = state.paymentMethod === 'CREDIT' ? 'CASH' : state.paymentMethod
                  return {
                    ...state,
                    splitPayment: {
                      first: { method, fundSource: state.fundSource, amount: '' },
                      second: {
                        method: method === 'CASH' ? 'TRANSFER' : 'CASH',
                        fundSource: state.fundSource,
                        amount: '',
                      },
                    },
                  }
                })}
              >
                {splitPayment
                  ? (languageCode === 'en' ? 'Use a single payment' : 'Usar un solo pago')
                  : (languageCode === 'en' ? 'Split payment' : 'Dividir pago')}
              </button>
            ) : null}

            {splitPayment && splitPayments ? (
              <div className={styles.splitPurchasePayments} id="split-purchase-payments">
                {(['first', 'second'] as const).map((part, index) => {
                  const draft = splitPayment[part]
                  const autoAmount = part === 'second' && purchaseFormState.status === 'PAID'
                  const title = languageCode === 'en' ? `Payment ${index + 1}` : `Pago ${index + 1}`

                  function updatePayment(patch: Partial<PurchasePaymentDraft>) {
                    setPurchaseFormState((state) => state.splitPayment ? {
                      ...state,
                      splitPayment: {
                        ...state.splitPayment,
                        [part]: { ...state.splitPayment[part], ...patch },
                      },
                    } : state)
                  }

                  return (
                    <fieldset className={styles.splitPurchasePayment} key={part}>
                      <legend>{title}</legend>
                      <label className={styles.fieldGroup}>
                        <span className={styles.fieldLabel}>{copy.purchasePaymentMethod}</span>
                        <SearchableSelect
                          className={styles.selectInput}
                          value={draft.method}
                          onChange={(event) => updatePayment({ method: event.target.value as PurchasePaymentDraft['method'] })}
                        >
                          {COLLECTED_PAYMENT_METHOD_OPTIONS.map(({ value, label }) => (
                            <option key={value} value={value}>
                              {languageCode === 'en' ? getPurchasePaymentMethodLabel(value, true) : label}
                            </option>
                          ))}
                        </SearchableSelect>
                      </label>
                      <label className={styles.fieldGroup}>
                        <span className={styles.fieldLabel}>{languageCode === 'en' ? 'Money source' : 'Origen del dinero'}</span>
                        <SearchableSelect
                          className={styles.selectInput}
                          value={draft.fundSource}
                          onChange={(event) => updatePayment({ fundSource: event.target.value as PaymentFundSource })}
                        >
                          <option value="REGISTER">{languageCode === 'en' ? 'Open register' : 'Caja abierta del turno'}</option>
                          <option value="RESERVE">{languageCode === 'en' ? 'Business reserve' : 'Reserva del negocio'}</option>
                        </SearchableSelect>
                      </label>
                      <label className={styles.fieldGroup}>
                        <span className={styles.fieldLabel}>
                          {autoAmount
                            ? (languageCode === 'en' ? 'Remaining amount' : 'Monto restante')
                            : (languageCode === 'en' ? 'Amount' : 'Monto')}
                        </span>
                        <input
                          className={styles.textInput}
                          inputMode="decimal"
                          min="0.01"
                          readOnly={autoAmount}
                          step="0.01"
                          type="number"
                          value={autoAmount ? (firstSplitPaymentAmount > 0 ? splitPayments[index].amount : '') : draft.amount}
                          onChange={(event) => updatePayment({ amount: event.target.value })}
                        />
                      </label>
                    </fieldset>
                  )
                })}
              </div>
            ) : null}

            {purchaseFormState.status === 'PARTIAL' && !splitPayment ? (
              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  {copy.purchaseAmountPaid} *
                </span>
                <input
                  className={styles.textInput}
                  inputMode="decimal"
                  max={estimatedPurchaseTotal || undefined}
                  min="0.01"
                  step="0.01"
                  type="number"
                  value={purchaseFormState.amountPaid}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      amountPaid: event.target.value,
                    }))
                  }
                />
              </label>
            ) : null}

            {tracksPurchaseDueDate ? (
              <label className={styles.fieldGroup}>
                <span className={styles.fieldLabel}>
                  {copy.purchaseDueDate}
                </span>
                <input
                  className={styles.textInput}
                  min={purchaseFormState.purchaseDate}
                  type="date"
                  value={purchaseFormState.dueDate}
                  onChange={(event) =>
                    setPurchaseFormState((currentState) => ({
                      ...currentState,
                      dueDate: event.target.value,
                    }))
                  }
                />
              </label>
            ) : null}

            {purchaseBalanceWarnings.map(({ method, fundSource, available, amount, shortfall }) => (
              <div className={styles.purchaseBalanceWarning} key={`${fundSource}:${method}`} role="alert">
                <strong>
                  {languageCode === 'en' ? 'Insufficient balance' : 'Saldo insuficiente'} · {getPurchasePaymentMethodLabel(method, languageCode === 'en')}
                </strong>
                <span>
                  {fundSource === 'RESERVE'
                    ? (languageCode === 'en' ? 'Reserve' : 'Reserva')
                    : (languageCode === 'en' ? 'Register' : 'Caja del turno')}{' '}
                  · {languageCode === 'en' ? 'Available' : 'Disponible'} {formatCurrency(available)}
                  {' · '}{languageCode === 'en' ? 'Payment' : 'Pago'} {formatCurrency(amount)}
                  {' · '}{languageCode === 'en' ? 'Remaining balance' : 'Saldo después del pago'} {formatCurrency(-shortfall)}
                </span>
                <small>
                  {languageCode === 'en'
                    ? 'Review the balance or choose another payment method or source.'
                    : 'Revisa el saldo o cambia el medio o el origen del pago.'}
                </small>
              </div>
            ))}

            <div className={styles.invoiceUploadSection}>
              <div className={styles.invoiceUploadHeading}>
                <div>
                  <span className={styles.fieldLabel}>
                    {languageCode === 'en'
                      ? 'Invoice photo (optional)'
                      : 'Foto de la factura (opcional)'}
                  </span>
                  <small>
                    {languageCode === 'en'
                      ? 'JPG, PNG, or WEBP · maximum 5 MB'
                      : 'JPG, PNG o WEBP · máximo 5 MB'}
                  </small>
                </div>
                {purchaseInvoiceFile ? (
                  <button
                    className={styles.invoiceRemoveButton}
                    type="button"
                    onClick={() => {
                      setPurchaseInvoiceFile(null)
                      if (purchaseInvoiceInputRef.current) {
                        purchaseInvoiceInputRef.current.value = ''
                      }
                    }}
                  >
                    {languageCode === 'en' ? 'Remove' : 'Quitar'}
                  </button>
                ) : null}
              </div>

              <input
                ref={purchaseInvoiceInputRef}
                className={styles.visuallyHiddenFileInput}
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                type="file"
                onChange={(event) =>
                  handlePurchaseInvoiceSelection(event.target.files?.[0])
                }
              />

              <button
                className={styles.invoiceUploadButton}
                type="button"
                onClick={() => purchaseInvoiceInputRef.current?.click()}
              >
                {purchaseInvoicePreviewUrl ? (
                  <img
                    src={purchaseInvoicePreviewUrl}
                    alt={
                      languageCode === 'en'
                        ? 'Selected invoice preview'
                        : 'Vista previa de la factura seleccionada'
                    }
                  />
                ) : (
                  <span className={styles.invoiceUploadIcon} aria-hidden="true">
                    +
                  </span>
                )}
                <span>
                  <strong>
                    {purchaseInvoiceFile
                      ? languageCode === 'en'
                        ? 'Change invoice photo'
                        : 'Cambiar foto de la factura'
                      : languageCode === 'en'
                        ? 'Take or select a photo'
                        : 'Tomar o seleccionar una foto'}
                  </strong>
                  <small>
                    {purchaseInvoiceFile?.name ??
                      (languageCode === 'en'
                        ? 'The photo will be saved with this purchase.'
                        : 'La foto quedará guardada con esta compra.')}
                  </small>
                </span>
              </button>
            </div>

            <div className={styles.separator} />

            <label className={styles.fieldGroup}>
              <span className={styles.fieldLabel}>
                {copy.purchaseReasonSupplier}
              </span>
              <textarea
                className={styles.textareaInput}
                placeholder={copy.purchaseReasonPlaceholder}
                rows={4}
                value={purchaseFormState.reason}
                onChange={(event) =>
                  setPurchaseFormState((currentState) => ({
                    ...currentState,
                    reason: event.target.value,
                  }))
                }
              />
            </label>
          </div>
        </DrawerShell>,
        document.body,
      ) : null}

      {createPortal(<QuickCreateSupplierDrawer
        initialName={invoicePurchaseData?.supplierName?.slice(0, 120)}
        initialDocumentNumber={invoicePurchaseData?.supplierDocument?.slice(0, 80)}
        description={
          languageCode === 'en'
            ? 'Create it without leaving the purchase and it will be selected automatically.'
            : 'Créalo sin salir de la compra y quedará seleccionado automáticamente.'
        }
        isOpen={isQuickSupplierOpen}
        suppliers={suppliers}
        onClose={() => setQuickSupplierOpen(false)}
        onCreated={(supplier) => {
          setPurchaseFormState((currentState) => ({
            ...currentState,
            supplierId: supplier.id,
          }))
          setQuickSupplierOpen(false)
          setFeedbackMessage({
            tone: 'success',
            text:
              languageCode === 'en'
                ? `${supplier.name} was created and selected for this purchase.`
                : `${supplier.name} fue creado y seleccionado para esta compra.`,
          })
        }}
      />, document.body)}

      <InventoryCountDrawer
        categories={categories}
        isOpen={isInventoryCountOpen}
        persistenceKey={`cashgo:inventory-count:${authUser?.businessId ?? 'unknown'}`}
        onApplied={(result) => {
          setFeedbackMessage({
            tone: 'success',
            text:
              result.adjustedCount > 0
                ? `Conteo aplicado: ${result.countedCount} productos revisados y ${result.adjustedCount} existencias corregidas.`
                : `Conteo aplicado: los ${result.countedCount} productos coinciden con el sistema.`,
          })
        }}
        onClose={() => setInventoryCountOpen(false)}
      />

      {createPortal(<BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        title={
          barcodeScannerPurpose === 'PURCHASE'
            ? 'Agregar producto a la compra'
            : 'Buscar producto por código de barras'
        }
        onClose={() => setBarcodeScannerOpen(false)}
        onDetected={
          barcodeScannerPurpose === 'PURCHASE'
            ? handlePurchaseBarcodeScan
            : handleInventoryBarcodeScan
        }
      />, document.body)}

      {confirmationDialog}
    </RetailPageLayout>
  )
}
