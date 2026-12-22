import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowLeftRight, Check, ChevronRight, Clock3, History, LayoutGrid, Minus, Plus, Printer, ReceiptText, Search, Settings2, Trash2, Users, Utensils, Wallet, X } from 'lucide-react'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import { SalesProductPhoto } from '@/modules/sales/components/SalesVisuals'
import { matchesProductSearch } from '@/modules/products/utils/matches-product-search'
import { SideDrawer } from '@/shared/components/ui/SideDrawer'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import { useBusinessSettingsQuery } from '@/modules/settings/hooks/use-settings-query'
import { buildPreinvoiceDocument } from '@/modules/sales/utils/preinvoice-document'
import { printSaleTicket } from '@/modules/sales/utils/print-sale-ticket'
import { resolveApiAssetUrl } from '@/shared/services/api-client'
import { toDateInputValue } from '@/shared/utils/date-input'
import { createSaleIdempotencyKey } from '@/modules/sales/services/sales-api'
import { Link, useSearchParams } from 'react-router-dom'
import { useCurrentCashRegisterQuery } from '@/modules/cash-register/hooks/use-cash-register-query'
import { CashRegisterFlowDrawer } from '@/modules/cash-register/components/CashRegisterFlowDrawer'
import { isCashSessionRequiredError } from '@/modules/cash-register/utils/is-cash-session-required-error'
import { useCustomersQuery } from '@/modules/customers/hooks/use-customers-query'
import { useEmployeesQuery } from '@/modules/employees/hooks/use-employees-query'
import { useInventoryCategoriesQuery } from '@/modules/inventory/hooks/use-inventory-query'
import { useProductsQuery } from '@/modules/products/hooks/use-products-query'
import type { Product } from '@/modules/products/types/product'
import type {
  RestaurantOrderItem,
  RestaurantTableOrder,
} from '@/modules/restaurant/types/restaurant'
import {
  restaurantWorkspaceQueryKey,
  useCreateRestaurantTableMutation,
  useCreateRestaurantZoneMutation,
  useDeleteRestaurantTableMutation,
  useDeleteRestaurantTableOrderMutation,
  useDeleteRestaurantZoneMutation,
  useMoveRestaurantTableOrderMutation,
  useRestaurantWorkspaceQuery,
  useRestaurantModifiersQuery,
  useSaveRestaurantTableOrderMutation,
  useUpdateRestaurantTableMutation,
  useUpdateRestaurantZoneMutation,
} from '@/modules/restaurant/hooks/use-restaurant-query'
import {
  buildSaleItemsFromOrderItems,
  calculateOrderItemTotal,
  calculateOrderItemUnitPrice,
  calculateOrderSubtotal,
  createDefaultRestaurantWorkspace,
  createEmptyTableOrder,
  createRestaurantOrderItem,
  getDefaultModifierGroups,
  getRestaurantModifierGroups,
  restaurantPaymentMethods,
} from '@/modules/restaurant/utils/restaurant-workspace'
import { SalesHistoryDrawer } from '@/modules/sales/components/SalesHistoryDrawer'
import { SaleCompletionActions } from '@/modules/sales/components/SaleCompletionActions'
import {
  useCreateSaleMutation,
  useSalesQuery,
} from '@/modules/sales/hooks/use-create-sale-mutation'
import type { SalePaymentMethod, SaleReceipt } from '@/modules/sales/types/sale'
import { routePaths } from '@/routes/route-paths'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import { FormValidationAlert } from '@/shared/components/ui/FormValidationAlert'
import { formatCurrency } from '@/shared/utils/format-currency'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './RestaurantTablesWorkspace.module.css'

type TablePanelMode = 'ORDER' | 'CLOSE'
type GuestOption = '1' | '2' | '3' | '4' | '5' | '6' | '7' | 'OTHER'

const guestOptions: GuestOption[] = ['1', '2', '3', '4', '5', '6', '7', 'OTHER']

type CounterSaleItem = {
  product: Product
  quantity: number
}

function normalizeOptionalText(value: string) {
  const trimmedValue = value.trim()

  return trimmedValue.length > 0 ? trimmedValue : undefined
}

function parseMoneyInput(value: string) {
  const normalizedValue = value.replace(/[^\d.]/g, '')
  const parsedValue = Number(normalizedValue)

  return Number.isFinite(parsedValue) ? Math.max(parsedValue, 0) : 0
}

function getProductCategoryLabel(
  product: Product,
  categoryNameById: Map<string, string>,
) {
  if (!product.categoryId) {
    return 'Sin categoria'
  }

  return categoryNameById.get(product.categoryId) ?? 'Sin categoria'
}

function getItemModifierSummary(item: RestaurantOrderItem) {
  if (item.modifiers.length === 0) {
    return ''
  }

  return item.modifiers
    .map((modifier) => {
      const prefix = modifier.kind === 'REMOVE' ? 'Sin' : '+'
      const amount = modifier.amount > 0 ? ` ${formatCurrency(modifier.amount)}` : ''

      return `${prefix} ${modifier.label}${amount}`
    })
    .join(', ')
}

function createSaleNotes(input: {
  source: string
  location: string
  employeeName: string
  guestCount: number
  comment: string
  items: RestaurantOrderItem[]
  tipAmount: number
}) {
  const itemLines = input.items.map((item) => {
    const modifierSummary = getItemModifierSummary(item)
    const note = normalizeOptionalText(item.note)
    const details = [modifierSummary, note].filter(Boolean).join(' | ')

    return `${item.quantity} x ${item.productName}${details ? ` (${details})` : ''}`
  })

  return [
    `${input.source}: ${input.location}`,
    `Atendido por: ${input.employeeName}`,
    `Personas: ${input.guestCount}`,
    input.comment ? `Comentario: ${input.comment}` : null,
    input.tipAmount > 0 ? `Propina incluida: ${formatCurrency(input.tipAmount)}` : null,
    `Productos: ${itemLines.join('; ')}`,
  ]
    .filter(Boolean)
    .join('\n').slice(0, 500)
}

export function RestaurantTablesWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const currentUser = useAuthSessionStore((state) => state.user)
  const canConfigureRestaurant = ['OWNER', 'ADMIN', 'MANAGER'].includes(currentUser?.role ?? '')
  const canCollect = canConfigureRestaurant || currentUser?.role === 'CASHIER'
  const businessSettingsQuery = useBusinessSettingsQuery(['OWNER', 'ADMIN'].includes(currentUser?.role ?? ''))
  const currentCashRegisterQuery = useCurrentCashRegisterQuery(canCollect)
  const productsQuery = useProductsQuery()
  const customersQuery = useCustomersQuery()
  const employeesQuery = useEmployeesQuery(canConfigureRestaurant)
  const categoriesQuery = useInventoryCategoriesQuery()
  const restaurantWorkspaceQuery = useRestaurantWorkspaceQuery()
  const modifiersQuery = useRestaurantModifiersQuery()
  const createRestaurantZoneMutation = useCreateRestaurantZoneMutation()
  const updateRestaurantZoneMutation = useUpdateRestaurantZoneMutation()
  const deleteRestaurantZoneMutation = useDeleteRestaurantZoneMutation()
  const createRestaurantTableMutation = useCreateRestaurantTableMutation()
  const updateRestaurantTableMutation = useUpdateRestaurantTableMutation()
  const deleteRestaurantTableMutation = useDeleteRestaurantTableMutation()
  const saveRestaurantTableOrderMutation = useSaveRestaurantTableOrderMutation()
  const moveRestaurantTableOrderMutation = useMoveRestaurantTableOrderMutation()
  const deleteRestaurantTableOrderMutation = useDeleteRestaurantTableOrderMutation()
  const createSaleMutation = useCreateSaleMutation()
  const salesQuery = useSalesQuery()

  const [workspace, setWorkspace] = useState(createDefaultRestaurantWorkspace)
  const workspaceRef = useRef(workspace)
  const savedVersions = useRef(new Map<string, string>())
  const queuedOrders = useRef(new Map<string, RestaurantTableOrder>())
  const savingTables = useRef(new Set<string>())
  const [saveStatuses, setSaveStatuses] = useState<Record<string, 'saving' | 'error'>>({})
  const [checkoutBusy, setCheckoutBusy] = useState(false)
  const checkoutLock = useRef(false)
  const checkoutAttempt = useRef<{ signature: string; key: string } | null>(null)
  const [tableFilter, setTableFilter] = useState<'ALL' | 'OPEN' | 'AVAILABLE'>('ALL')
  const [activeZoneId, setActiveZoneId] = useState('')
  const [selectedTableId, setSelectedTableId] = useState('')
  const [tableSearchValue, setTableSearchValue] = useState('')
  const [panelMode, setPanelMode] = useState<TablePanelMode>('ORDER')
  const [isProductBrowserOpen, setIsProductBrowserOpen] = useState(false)
  const [productSearchValue, setProductSearchValue] = useState('')
  const [activeProductCategory, setActiveProductCategory] = useState('ALL')
  const [operationError, setOperationError] = useState<string | null>(null)
  const [isCounterSaleOpen, setIsCounterSaleOpen] = useState(false)
  const [isSalesHistoryOpen, setSalesHistoryOpen] = useState(false)
  const [isCashRegisterFlowOpen, setCashRegisterFlowOpen] = useState(false)
  const [pendingCashIntent, setPendingCashIntent] = useState<
    'COUNTER_SALE' | 'FREE_SALE' | 'TABLE_CLOSE' | 'SALES_HISTORY' | null
  >(null)
  const [counterSaleItems, setCounterSaleItems] = useState<CounterSaleItem[]>([])
  const [counterSaleSearchValue, setCounterSaleSearchValue] = useState('')
  const [counterSaleCategory, setCounterSaleCategory] = useState('ALL')
  const [counterSaleCustomerId, setCounterSaleCustomerId] = useState('')
  const [counterSalePaymentMethod, setCounterSalePaymentMethod] =
    useState<SalePaymentMethod>('CASH')
  const [counterSaleDiscountInput, setCounterSaleDiscountInput] = useState('0')
  const [counterSaleTipPercentInput, setCounterSaleTipPercentInput] = useState('0')
  const [counterSaleCashReceivedInput, setCounterSaleCashReceivedInput] = useState('')
  const [isFreeSaleOpen, setIsFreeSaleOpen] = useState(false)
  const [freeSaleConcept, setFreeSaleConcept] = useState('')
  const [freeSaleAmountInput, setFreeSaleAmountInput] = useState('')
  const [freeSaleCustomerId, setFreeSaleCustomerId] = useState('')
  const [freeSalePaymentMethod, setFreeSalePaymentMethod] =
    useState<SalePaymentMethod>('CASH')
  const [freeSaleCashReceivedInput, setFreeSaleCashReceivedInput] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [guestCountOption, setGuestCountOption] = useState<GuestOption>('1')
  const [customGuestCount, setCustomGuestCount] = useState('')
  const [tableComment, setTableComment] = useState('')
  const [modifierItemId, setModifierItemId] = useState<string | null>(null)
  const [selectedCloseItemIds, setSelectedCloseItemIds] = useState<string[]>([])
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod>('CASH')
  const [customerId, setCustomerId] = useState('')
  const [discountInput, setDiscountInput] = useState('0')
  const [tipPercentInput, setTipPercentInput] = useState('0')
  const [cashReceivedInput, setCashReceivedInput] = useState('')
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false)
  const [moveTargetZoneId, setMoveTargetZoneId] = useState('')
  const [moveTargetTableId, setMoveTargetTableId] = useState('')
  const [isConfigOpen, setIsConfigOpen] = useState(false)
  const [isAddingZone, setIsAddingZone] = useState(false)
  const [isEditingZone, setIsEditingZone] = useState(false)
  const [editingZoneName, setEditingZoneName] = useState('')
  const [newZoneName, setNewZoneName] = useState('')
  const [isAddingTable, setIsAddingTable] = useState(false)
  const [newTableName, setNewTableName] = useState('')
  const [newTableZoneId, setNewTableZoneId] = useState('')
  const [editingTableId, setEditingTableId] = useState<string | null>(null)
  const [editingTableName, setEditingTableName] = useState('')
  const [completedSale, setCompletedSale] = useState<SaleReceipt | null>(null)

  const currentCashRegisterSession = currentCashRegisterQuery.data ?? null
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data])
  const customers = useMemo(() => customersQuery.data ?? [], [customersQuery.data])
  const categories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data],
  )

  const employeeOptions = useMemo(() => {
    const options = new Map<string, string>()

    if (currentUser) {
      options.set(String(currentUser.id), currentUser.name)
    }

    for (const employee of employeesQuery.data ?? []) {
      options.set(String(employee.id), employee.name)
    }

    return [...options.entries()].map(([id, name]) => ({ id, name }))
  }, [currentUser, employeesQuery.data])

  useEffect(() => {
    const saleMode = searchParams.get('sale')

    if (!canCollect || (saleMode !== 'products' && saleMode !== 'free')) {
      return
    }

    if (saleMode === 'products') {
      setIsCounterSaleOpen(true)
    } else {
      setIsFreeSaleOpen(true)
    }

    setOperationError(null)

    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.delete('sale')
    setSearchParams(nextSearchParams, { replace: true })
  }, [searchParams, setSearchParams, canCollect])

  useEffect(() => {
    const remoteWorkspace = restaurantWorkspaceQuery.data

    if (!remoteWorkspace) {
      return
    }

    // A refetch must not replace the comanda while local edits are in flight.
    const orders = { ...remoteWorkspace.orders }
    for (const [tableId, previous] of Object.entries(workspaceRef.current.orders)) {
      if (savingTables.current.has(tableId) || queuedOrders.current.has(tableId)) {
        orders[tableId] = previous
      }
    }
    for (const order of Object.values(remoteWorkspace.orders)) {
      if (!savingTables.current.has(order.tableId) && !queuedOrders.current.has(order.tableId)) {
        savedVersions.current.set(order.tableId, order.updatedAt)
      }
    }
    const nextWorkspace = { ...remoteWorkspace, orders }
    workspaceRef.current = nextWorkspace
    setWorkspace(nextWorkspace)

    setActiveZoneId((currentActiveZoneId) => {
      if (
        currentActiveZoneId &&
        remoteWorkspace.zones.some((zone) => zone.id === currentActiveZoneId)
      ) {
        return currentActiveZoneId
      }

      return remoteWorkspace.zones[0]?.id ?? ''
    })
    setNewTableZoneId((currentZoneId) => {
      if (
        currentZoneId &&
        remoteWorkspace.zones.some((zone) => zone.id === currentZoneId)
      ) {
        return currentZoneId
      }

      return remoteWorkspace.zones[0]?.id ?? ''
    })
  }, [restaurantWorkspaceQuery.data])

  useEffect(() => { workspaceRef.current = workspace }, [workspace])

  useEffect(() => {
    if (employeeId || employeeOptions.length === 0) {
      return
    }

    setEmployeeId(employeeOptions[0].id)
  }, [employeeId, employeeOptions])

  const categoryNameById = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  )

  const productCategories = useMemo(() => {
    const categoryLabels = new Map<string, string>()

    for (const product of products) {
      if (!product.isActive || !product.isVisibleInCatalog) {
        continue
      }

      categoryLabels.set(
        product.categoryId ?? 'UNCATEGORIZED',
        getProductCategoryLabel(product, categoryNameById),
      )
    }

    return [...categoryLabels.entries()].map(([id, label]) => ({ id, label }))
  }, [categoryNameById, products])

  const filteredProducts = useMemo(() => {
    const normalizedSearchValue = productSearchValue.trim().toLowerCase()

    return products
      .filter((product) => product.isActive && product.isVisibleInCatalog && product.productType !== 'VARIANT_PARENT')
      .filter((product) => {
        if (activeProductCategory === 'ALL') {
          return true
        }

        return (product.categoryId ?? 'UNCATEGORIZED') === activeProductCategory
      })
      .filter((product) => {
        if (!normalizedSearchValue) {
          return true
        }

        return matchesProductSearch(product, normalizedSearchValue)
      })
      .sort((firstProduct, secondProduct) =>
        firstProduct.name.localeCompare(secondProduct.name),
      )
  }, [activeProductCategory, productSearchValue, products])

  const filteredCounterSaleProducts = useMemo(() => {
    const normalizedSearchValue = counterSaleSearchValue.trim().toLowerCase()

    return products
      .filter((product) => product.isActive && product.isVisibleInCatalog && product.productType !== 'VARIANT_PARENT')
      .filter((product) => {
        if (counterSaleCategory === 'ALL') {
          return true
        }

        return (product.categoryId ?? 'UNCATEGORIZED') === counterSaleCategory
      })
      .filter((product) => {
        if (!normalizedSearchValue) {
          return true
        }

        return matchesProductSearch(product, normalizedSearchValue)
      })
      .sort((firstProduct, secondProduct) =>
        firstProduct.name.localeCompare(secondProduct.name),
      )
  }, [counterSaleCategory, counterSaleSearchValue, products])

  const activeZone = workspace.zones.find((zone) => zone.id === activeZoneId)
  const selectedTable = workspace.tables.find((table) => table.id === selectedTableId)
  const selectedOrder = selectedTableId ? workspace.orders[selectedTableId] : undefined
  const visibleTables = workspace.tables
    .filter((table) => table.zoneId === activeZoneId)
    .filter((table) => tableFilter === 'ALL' || (tableFilter === 'OPEN' ? Boolean(workspace.orders[table.id]) : !workspace.orders[table.id]))
    .filter((table) =>
      table.name.toLowerCase().includes(tableSearchValue.trim().toLowerCase()),
    )
    .sort((firstTable, secondTable) => firstTable.sortOrder - secondTable.sortOrder)
  const activeZoneTables = workspace.tables
    .filter((table) => table.zoneId === activeZoneId)
    .sort((firstTable, secondTable) => firstTable.sortOrder - secondTable.sortOrder)
  const activeOrderCount = activeZoneTables.filter(table => workspace.orders[table.id]).length
  const activeOrderSubtotal = activeZoneTables.reduce((sum, table) => sum + calculateOrderSubtotal(workspace.orders[table.id]?.items ?? []), 0)
  const selectedSaveStatus = selectedTableId ? saveStatuses[selectedTableId] : undefined
  const selectedEmployeeName =
    employeeOptions.find((employee) => employee.id === employeeId)?.name ??
    currentUser?.name ??
    'Empleado'
  const guestCount =
    guestCountOption === 'OTHER'
      ? Math.max(Math.trunc(parseMoneyInput(customGuestCount)), 0)
      : Number(guestCountOption)
  const closeItems =
    selectedOrder?.items.filter((item) => selectedCloseItemIds.includes(item.id)) ?? []
  const selectedSubtotal = calculateOrderSubtotal(closeItems)
  const discountTotal = Math.min(parseMoneyInput(discountInput), selectedSubtotal)
  const tipPercent = Math.min(parseMoneyInput(tipPercentInput), 100)
  const tipAmount = Math.round((selectedSubtotal * tipPercent) / 100)
  const selectedTotal = Math.round(Math.max(selectedSubtotal + tipAmount - discountTotal, 0) * 100) / 100
  const cashReceived = parseMoneyInput(cashReceivedInput)
  const changeDue =
    paymentMethod === 'CASH' && cashReceived > selectedTotal
      ? cashReceived - selectedTotal
      : 0
  const counterSaleSubtotal = counterSaleItems.reduce(
    (total, item) => total + item.product.price * item.quantity,
    0,
  )
  const counterSaleDiscountTotal = Math.min(
    parseMoneyInput(counterSaleDiscountInput),
    counterSaleSubtotal,
  )
  const counterSaleTipPercent = Math.min(
    parseMoneyInput(counterSaleTipPercentInput),
    100,
  )
  const counterSaleTipAmount = Math.round(
    (counterSaleSubtotal * counterSaleTipPercent) / 100,
  )
  const counterSaleTotal = Math.max(
    counterSaleSubtotal + counterSaleTipAmount - counterSaleDiscountTotal,
    0,
  )
  const counterSaleCashReceived = parseMoneyInput(counterSaleCashReceivedInput)
  const counterSaleChangeDue =
    counterSalePaymentMethod === 'CASH' && counterSaleCashReceived > counterSaleTotal
      ? counterSaleCashReceived - counterSaleTotal
      : 0
  const freeSaleAmount = parseMoneyInput(freeSaleAmountInput)
  const freeSaleCashReceived = parseMoneyInput(freeSaleCashReceivedInput)
  const freeSaleChangeDue =
    freeSalePaymentMethod === 'CASH' && freeSaleCashReceived > freeSaleAmount
      ? freeSaleCashReceived - freeSaleAmount
      : 0
  const modifierItem =
    selectedOrder?.items.find((item) => item.id === modifierItemId) ?? null
  const modifierOptions = modifiersQuery.data
    ? modifiersQuery.data.modifiers ?? getDefaultModifierGroups().flatMap(group => group.options)
    : []
  const visibleModifierOptions = [
    ...modifierOptions.filter(option => !modifierItem?.modifiers.some(selected => selected.id === option.id)),
    ...(modifierItem?.modifiers ?? []),
  ]
  const modifierGroups = getRestaurantModifierGroups(visibleModifierOptions)
  const closedMoveTargets = workspace.tables.filter(
    (table) => table.id !== selectedTableId && !workspace.orders[table.id],
  )

  function handleSelectZone(zoneId: string) {
    setActiveZoneId(zoneId)
    setTableSearchValue('')
    setNewTableZoneId(zoneId)
    setSelectedTableId('')
    setSelectedCloseItemIds([])
    setPanelMode('ORDER')
    setOperationError(null)
  }

  function selectTable(tableId: string) {
    if (checkoutBusy) return
    setSelectedTableId(tableId)
    setPanelMode('ORDER')
    if (window.matchMedia('(max-width: 1020px)').matches) {
      requestAnimationFrame(() => document.getElementById('restaurant-table-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
    resetCloseForm()
    setOperationError(null)
    setTableComment('')
    setGuestCountOption('1')

    const order = workspace.orders[tableId]

    if (order) {
      setSelectedCloseItemIds(order.items.map((item) => item.id))
    } else {
      setSelectedCloseItemIds([])
    }
  }

  function resetCounterSaleForm() {
    setCounterSaleItems([])
    setCounterSaleSearchValue('')
    setCounterSaleCategory('ALL')
    setCounterSaleCustomerId('')
    setCounterSalePaymentMethod('CASH')
    setCounterSaleDiscountInput('0')
    setCounterSaleTipPercentInput('0')
    setCounterSaleCashReceivedInput('')
  }

  function resetFreeSaleForm() {
    setFreeSaleConcept('')
    setFreeSaleAmountInput('')
    setFreeSaleCustomerId('')
    setFreeSalePaymentMethod('CASH')
    setFreeSaleCashReceivedInput('')
  }

  function handleAddCounterSaleProduct(product: Product) {
    setCounterSaleItems((currentItems) => {
      const existingItem = currentItems.find(
        (item) => item.product.id === product.id,
      )

      if (!existingItem) {
        return [...currentItems, { product, quantity: 1 }]
      }

      return currentItems.map((item) =>
        item.product.id === product.id
          ? { ...item, quantity: item.quantity + 1 }
          : item,
      )
    })
    setOperationError(null)
  }

  function handleCounterSaleQuantityChange(productId: string, nextQuantity: number) {
    setCounterSaleItems((currentItems) =>
      currentItems.map((item) =>
        item.product.id === productId
          ? { ...item, quantity: Math.max(nextQuantity, 1) }
          : item,
      ),
    )
  }

  function handleRemoveCounterSaleProduct(productId: string) {
    setCounterSaleItems((currentItems) =>
      currentItems.filter((item) => item.product.id !== productId),
    )
  }

  async function handleCreateCounterSale() {
    if (counterSalePaymentMethod === 'CASH' && counterSaleCashReceivedInput.trim() && counterSaleCashReceived < counterSaleTotal) {
      setOperationError('El efectivo recibido es menor al total.')
      return
    }
    if (counterSaleItems.length === 0) {
      setOperationError('Agrega al menos un producto a la venta.')
      return
    }

    const refreshedSession = await currentCashRegisterQuery.refetch()
    if (!refreshedSession.data) {
      beginCashSessionFlow('COUNTER_SALE')
      return
    }

    try {
      const sale = await createSaleMutation.mutateAsync({
        items: buildSaleItemsFromOrderItems(
          counterSaleItems.map(item => createRestaurantOrderItem(item.product, item.quantity)),
          counterSaleTipAmount,
        ),
        customerId: normalizeOptionalText(counterSaleCustomerId),
        cashRegisterId: currentCashRegisterSession?.id,
        discountTotal: counterSaleDiscountTotal,
        notes: 'Mostrador restaurante',
        payments:
          counterSaleTotal > 0
            ? [
                {
                  method: counterSalePaymentMethod,
                  amount: counterSaleTotal,
                  notes: 'Venta con productos desde mostrador',
                },
              ]
            : [],
      })

      setOperationError(null)
      setCompletedSale(sale)
      resetCounterSaleForm()
      setIsCounterSaleOpen(false)
    } catch (error) {
      if (isCashSessionRequiredError(error)) {
        beginCashSessionFlow('COUNTER_SALE')
        return
      }
      setOperationError(
        getErrorMessage(error, 'No se pudo registrar la venta con productos.'),
      )
    }
  }

  async function handleCreateFreeSale() {
    if (freeSalePaymentMethod === 'CASH' && freeSaleCashReceivedInput.trim() && freeSaleCashReceived < freeSaleAmount) {
      setOperationError('El efectivo recibido es menor al total.')
      return
    }
    if (freeSaleAmount <= 0) {
      setOperationError('Ingresa un valor valido para la venta libre.')
      return
    }

    const refreshedSession = await currentCashRegisterQuery.refetch()
    if (!refreshedSession.data) {
      beginCashSessionFlow('FREE_SALE')
      return
    }

    try {
      const sale = await createSaleMutation.mutateAsync({
        items: [],
        manualSubtotal: freeSaleAmount,
        customerId: normalizeOptionalText(freeSaleCustomerId),
        cashRegisterId: currentCashRegisterSession?.id,
        notes:
          normalizeOptionalText(freeSaleConcept) ?? 'Venta libre restaurante',
        payments:
          freeSaleAmount > 0
            ? [
                {
                  method: freeSalePaymentMethod,
                  amount: freeSaleAmount,
                  notes: 'Venta libre desde restaurante',
                },
              ]
            : [],
      })

      setOperationError(null)
      setCompletedSale(sale)
      resetFreeSaleForm()
      setIsFreeSaleOpen(false)
    } catch (error) {
      if (isCashSessionRequiredError(error)) {
        beginCashSessionFlow('FREE_SALE')
        return
      }
      setOperationError(
        getErrorMessage(error, 'No se pudo registrar la venta libre.'),
      )
    }
  }

  function setOrderStatus(tableId: string, status?: 'saving' | 'error') {
    setSaveStatuses(current => {
      const next = { ...current }
      if (status) next[tableId] = status
      else delete next[tableId]
      return next
    })
  }

  function applyLocalOrder(order: RestaurantTableOrder) {
    const nextWorkspace = {
      ...workspaceRef.current,
      orders: { ...workspaceRef.current.orders, [order.tableId]: order },
    }
    workspaceRef.current = nextWorkspace
    setWorkspace(nextWorkspace)
  }

  function updateRemoteCache(order: RestaurantTableOrder) {
    queryClient.setQueryData<ReturnType<typeof createDefaultRestaurantWorkspace>>(
      restaurantWorkspaceQueryKey,
      previous => previous ? { ...previous, orders: { ...previous.orders, [order.tableId]: order } } : previous,
    )
  }

  async function persistTableOrder(order: RestaurantTableOrder) {
    const tableId = order.tableId
    queuedOrders.current.set(tableId, order)
    if (savingTables.current.has(tableId)) return
    savingTables.current.add(tableId)
    setOrderStatus(tableId, 'saving')
    try {
      while (queuedOrders.current.has(tableId)) {
        const next = queuedOrders.current.get(tableId)!
        queuedOrders.current.delete(tableId)
        try {
          const saved = await saveRestaurantTableOrderMutation.mutateAsync({
            ...next,
            expectedUpdatedAt: savedVersions.current.get(tableId) ?? null,
          })
          savedVersions.current.set(tableId, saved.updatedAt)
          if (!queuedOrders.current.has(tableId)) {
            applyLocalOrder(saved)
            updateRemoteCache(saved)
          }
        } catch (error) {
          if (!queuedOrders.current.has(tableId)) queuedOrders.current.set(tableId, next)
          setOrderStatus(tableId, 'error')
          setOperationError(getErrorMessage(error, 'No se pudo guardar la comanda.'))
          return
        }
      }
      setOrderStatus(tableId)
    } finally {
      savingTables.current.delete(tableId)
    }
  }

  function updateSelectedOrder(updater: (order: RestaurantTableOrder) => RestaurantTableOrder) {
    const order = workspaceRef.current.orders[selectedTableId]
    if (!order || checkoutLock.current) return
    const nextOrder = updater(order)
    applyLocalOrder(nextOrder)
    void persistTableOrder(nextOrder)
  }

  function openProductBrowser() {
    setProductSearchValue('')
    setActiveProductCategory('ALL')
    setIsProductBrowserOpen(true)
  }

  async function handleOpenTable() {
    if (!selectedTable || savingTables.current.has(selectedTable.id)) return
    if (!employeeId || !employeeOptions.length) {
      setOperationError('Selecciona el empleado que atenderá la mesa.')
      return
    }
    if (!Number.isSafeInteger(guestCount) || guestCount <= 0 || guestCount > 500) {
      setOperationError('Indica un número válido de personas.')
      return
    }
    const tableId = selectedTable.id
    const order = createEmptyTableOrder({
      tableId, employeeId: String(employeeId), employeeName: selectedEmployeeName,
      guestCount, comment: tableComment.trim(),
    })
    savingTables.current.add(tableId)
    setOrderStatus(tableId, 'saving')
    setOperationError(null)
    try {
      const saved = await saveRestaurantTableOrderMutation.mutateAsync({ ...order, expectedUpdatedAt: null })
      savedVersions.current.set(tableId, saved.updatedAt)
      applyLocalOrder(saved)
      updateRemoteCache(saved)
      setTableComment('')
      setGuestCountOption('1')
      setCustomGuestCount('')
      setSelectedCloseItemIds([])
      setPanelMode('ORDER')
      setTableFilter('ALL')
      setSelectedTableId(tableId)
      openProductBrowser()
    } catch (error) {
      setOperationError(getErrorMessage(error, 'No fue posible abrir la mesa.'))
      void restaurantWorkspaceQuery.refetch()
    } finally {
      savingTables.current.delete(tableId)
      setOrderStatus(tableId)
    }
  }

  async function recoverTableOrder() {
    if (!selectedOrder) return
    if (!await confirm({ title: 'Recargar comanda', description: 'Se descartarán únicamente los cambios que no pudieron guardarse en esta mesa.', confirmLabel: 'Recargar' })) return
    queuedOrders.current.delete(selectedOrder.tableId)
    setOrderStatus(selectedOrder.tableId)
    setOperationError(null)
    await restaurantWorkspaceQuery.refetch()
  }

  function handleAddProduct(product: Product) {
    if (!selectedOrder) {
      setOperationError('Abre o selecciona una mesa antes de agregar productos.')
      return
    }

    updateSelectedOrder((order) => {
      const existingItem = order.items.find(
        (item) =>
          item.productId === product.id &&
          item.modifiers.length === 0 &&
          item.note.trim().length === 0,
      )

      if (existingItem) {
        return {
          ...order,
          items: order.items.map((item) =>
            item.id === existingItem.id
              ? { ...item, quantity: item.quantity + 1 }
              : item,
          ),
        }
      }

      return {
        ...order,
        items: [...order.items, createRestaurantOrderItem(product)],
      }
    })
    setOperationError(null)
  }

  function handleQuantityChange(itemId: string, nextQuantity: number) {
    updateSelectedOrder((order) => ({
      ...order,
      items: order.items.map((item) =>
        item.id === itemId
          ? { ...item, quantity: Math.max(nextQuantity, 1) }
          : item,
      ),
    }))
  }

  function handleRemoveItem(itemId: string) {
    updateSelectedOrder((order) => ({
      ...order,
      items: order.items.filter((item) => item.id !== itemId),
    }))
    setSelectedCloseItemIds((currentIds) =>
      currentIds.filter((currentId) => currentId !== itemId),
    )
  }

  function handleToggleModifier(itemId: string, modifierId: string) {
    const modifier = visibleModifierOptions.find((option) => option.id === modifierId)

    if (!modifier) {
      return
    }

    updateSelectedOrder((order) => ({
      ...order,
      items: order.items.map((item) => {
        if (item.id !== itemId) {
          return item
        }

        const hasModifier = item.modifiers.some(
          (currentModifier) => currentModifier.id === modifier.id,
        )

        return {
          ...item,
          modifiers: hasModifier
            ? item.modifiers.filter(
                (currentModifier) => currentModifier.id !== modifier.id,
              )
            : [...item.modifiers, modifier],
        }
      }),
    }))
  }

  function handleItemNoteChange(itemId: string, note: string) {
    updateSelectedOrder((order) => ({
      ...order,
      items: order.items.map((item) =>
        item.id === itemId ? { ...item, note } : item,
      ),
    }))
  }

  async function handleMoveTable() {
    if (!selectedOrder || !moveTargetTableId || selectedSaveStatus) return
    try {
      const moved = await moveRestaurantTableOrderMutation.mutateAsync({
        tableId: selectedOrder.tableId,
        targetTableId: moveTargetTableId,
      })
      savedVersions.current.delete(selectedOrder.tableId)
      savedVersions.current.set(moved.tableId, moved.updatedAt)
      const target = workspaceRef.current.tables.find(table => table.id === moved.tableId)
      const nextOrders = { ...workspaceRef.current.orders, [moved.tableId]: moved }
      delete nextOrders[selectedOrder.tableId]
      const next = { ...workspaceRef.current, orders: nextOrders }
      workspaceRef.current = next
      setWorkspace(next)
      if (target) setActiveZoneId(target.zoneId)
      setSelectedTableId(moved.tableId)
      setTableFilter('ALL')
      setIsMoveDialogOpen(false)
      setMoveTargetTableId('')
      setOperationError(null)
    } catch (error) {
      setOperationError(getErrorMessage(error, 'No se pudo mover la comanda de mesa.'))
    }
  }

  async function handleAddZone() {
    const trimmedName = newZoneName.trim()

    if (!trimmedName) {
      return
    }

    const normalizedName = trimmedName.toLowerCase()
    const duplicatedZone = workspace.zones.some(
      (zone) => zone.name.trim().toLowerCase() === normalizedName,
    )

    if (duplicatedZone) {
      setOperationError('Ya existe una sala con ese nombre.')
      return
    }

    try {
      const zone = await createRestaurantZoneMutation.mutateAsync({
        name: trimmedName,
        sortOrder: workspace.zones.length,
      })

      setWorkspace((currentWorkspace) => ({
        ...currentWorkspace,
        zones: [...currentWorkspace.zones, zone],
      }))
      setActiveZoneId(zone.id)
      setNewTableZoneId(zone.id)
      setNewZoneName('')
      setIsAddingZone(false)
      setIsEditingZone(false)
      setEditingZoneName('')
      setOperationError(null)
    } catch (error) {
      setOperationError(
        getErrorMessage(error, 'No se pudo crear la sala en este momento.'),
      )
    }
  }

  function handleStartEditZone() {
    if (!activeZone) {
      return
    }

    setIsAddingTable(false)
    setEditingTableId(null)
    setEditingTableName('')
    setIsAddingZone(false)
    setIsEditingZone(true)
    setEditingZoneName(activeZone.name)
  }

  async function handleSaveZoneName() {
    const trimmedName = editingZoneName.trim()

    if (!activeZone || !trimmedName) {
      return
    }

    const normalizedName = trimmedName.toLowerCase()
    const duplicatedZone = workspace.zones.some(
      (zone) =>
        zone.id !== activeZone.id &&
        zone.name.trim().toLowerCase() === normalizedName,
    )

    if (duplicatedZone) {
      setOperationError('Ya existe una sala con ese nombre.')
      return
    }

    try {
      const updatedZone = await updateRestaurantZoneMutation.mutateAsync({
        zoneId: activeZone.id,
        input: {
          name: trimmedName,
        },
      })

      setWorkspace((currentWorkspace) => ({
        ...currentWorkspace,
        zones: currentWorkspace.zones.map((zone) =>
          zone.id === updatedZone.id ? updatedZone : zone,
        ),
      }))
      setIsEditingZone(false)
      setEditingZoneName('')
      setOperationError(null)
    } catch (error) {
      setOperationError(
        getErrorMessage(error, 'No se pudo actualizar la sala.'),
      )
    }
  }

  async function handleDeleteZone() {
    if (!activeZone) {
      return
    }

    if (workspace.zones.length <= 1) {
      setOperationError('Debes conservar al menos una sala.')
      return
    }

    const tableIdsInZone = workspace.tables
      .filter((table) => table.zoneId === activeZone.id)
      .map((table) => table.id)
    const hasOpenOrders = tableIdsInZone.some((tableId) => workspace.orders[tableId])

    if (hasOpenOrders) {
      setOperationError('Cierra o mueve las mesas abiertas antes de eliminar la sala.')
      return
    }

    const nextZones = workspace.zones
      .filter((zone) => zone.id !== activeZone.id)
      .map((zone, index) => ({ ...zone, sortOrder: index }))
    const nextActiveZoneId = nextZones[0]?.id ?? ''

    try {
      await deleteRestaurantZoneMutation.mutateAsync(activeZone.id)

      setWorkspace((currentWorkspace) => ({
        ...currentWorkspace,
        zones: nextZones,
        tables: currentWorkspace.tables.filter(
          (table) => table.zoneId !== activeZone.id,
        ),
      }))
      setActiveZoneId(nextActiveZoneId)
      setNewTableZoneId(nextActiveZoneId)
      setSelectedTableId('')
      setIsAddingTable(false)
      setEditingTableId(null)
      setIsEditingZone(false)
      setEditingZoneName('')
      setOperationError(null)
    } catch (error) {
      setOperationError(
        getErrorMessage(error, 'No se pudo eliminar la sala.'),
      )
    }
  }

  function handleStartAddTable() {
    const nextNumber = activeZoneTables.length + 1

    setIsAddingTable(true)
    setIsAddingZone(false)
    setIsEditingZone(false)
    setEditingZoneName('')
    setEditingTableId(null)
    setNewTableZoneId(activeZoneId)
    setNewTableName(`Mesa ${nextNumber}`)
    setOperationError(null)
  }

  async function handleAddTable() {
    const trimmedName = newTableName.trim()
    const zoneId = newTableZoneId || activeZoneId || workspace.zones[0]?.id

    if (!trimmedName || !zoneId) {
      return
    }

    const normalizedName = trimmedName.toLowerCase()
    const duplicatedTable = workspace.tables.some(
      (table) =>
        table.zoneId === zoneId &&
        table.name.trim().toLowerCase() === normalizedName,
    )

    if (duplicatedTable) {
      setOperationError('Ya existe una mesa con ese nombre en esta sala.')
      return
    }

    try {
      const tablesInZone = workspace.tables.filter((table) => table.zoneId === zoneId)
      const table = await createRestaurantTableMutation.mutateAsync({
        zoneId,
        name: trimmedName,
        sortOrder: tablesInZone.length,
      })

      setWorkspace((currentWorkspace) => ({
        ...currentWorkspace,
        tables: [...currentWorkspace.tables, table],
      }))
      setActiveZoneId(table.zoneId)
      if (!isConfigOpen) {
        setSelectedTableId(table.id)
      }
      setNewTableName('')
      setIsAddingTable(false)
      setOperationError(null)
    } catch (error) {
      setOperationError(
        getErrorMessage(error, 'No se pudo crear la mesa en este momento.'),
      )
    }
  }

  function handleStartEditTable(tableId: string) {
    const table = workspace.tables.find((currentTable) => currentTable.id === tableId)

    if (!table) {
      return
    }

    setEditingTableId(table.id)
    setEditingTableName(table.name)
    setIsAddingTable(false)
    setIsAddingZone(false)
    setIsEditingZone(false)
    setEditingZoneName('')
    setNewTableZoneId(table.zoneId)
  }

  async function handleSaveTableName() {
    const trimmedName = editingTableName.trim()
    const tableToUpdate = workspace.tables.find((table) => table.id === editingTableId)

    if (!editingTableId || !trimmedName || !tableToUpdate) {
      return
    }

    const normalizedName = trimmedName.toLowerCase()
    const duplicatedTable = workspace.tables.some(
      (table) =>
        table.id !== editingTableId &&
        table.zoneId === tableToUpdate.zoneId &&
        table.name.trim().toLowerCase() === normalizedName,
    )

    if (duplicatedTable) {
      setOperationError('Ya existe una mesa con ese nombre en esta sala.')
      return
    }

    try {
      const updatedTable = await updateRestaurantTableMutation.mutateAsync({
        tableId: editingTableId,
        input: {
          name: trimmedName,
          zoneId: tableToUpdate.zoneId,
        },
      })

      setWorkspace((currentWorkspace) => ({
        ...currentWorkspace,
        tables: currentWorkspace.tables.map((table) =>
          table.id === updatedTable.id ? updatedTable : table,
        ),
      }))
      setEditingTableId(null)
      setEditingTableName('')
      setOperationError(null)
    } catch (error) {
      setOperationError(
        getErrorMessage(error, 'No se pudo actualizar la mesa.'),
      )
    }
  }

  async function handleDeleteTable(tableId: string) {
    if (workspace.orders[tableId]) {
      setOperationError('Cierra o mueve el pedido antes de eliminar la mesa.')
      return
    }

    try {
      await deleteRestaurantTableMutation.mutateAsync(tableId)

      setWorkspace((currentWorkspace) => ({
        ...currentWorkspace,
        tables: currentWorkspace.tables.filter((table) => table.id !== tableId),
      }))

      if (selectedTableId === tableId) {
        setSelectedTableId('')
      }

      if (editingTableId === tableId) {
        setEditingTableId(null)
        setEditingTableName('')
      }

      setOperationError(null)
    } catch (error) {
      setOperationError(
        getErrorMessage(error, 'No se pudo eliminar la mesa.'),
      )
    }
  }

  function handleFinishConfiguration() {
    setIsConfigOpen(false)
    setIsAddingZone(false)
    setIsEditingZone(false)
    setEditingZoneName('')
    setNewZoneName('')
    setIsAddingTable(false)
    setNewTableName('')
    setEditingTableId(null)
    setEditingTableName('')
    setOperationError(null)
  }

  function resetCloseForm() {
    setCustomerId('')
    setDiscountInput('0')
    setTipPercentInput('0')
    setCashReceivedInput('')
    setPaymentMethod('CASH')
  }

  async function handleConfirmClose() {
    if (!canCollect || !selectedOrder || !selectedTable || selectedSaveStatus || checkoutLock.current) return
    if (!closeItems.length) return setOperationError('Selecciona al menos un producto para cobrar.')
    if (paymentMethod === 'CASH' && cashReceivedInput.trim() && cashReceived < selectedTotal) {
      return setOperationError('El efectivo recibido es menor al total de la cuenta.')
    }
    checkoutLock.current = true
    setCheckoutBusy(true)
    setOperationError(null)
    try {
      const refreshedSession = await currentCashRegisterQuery.refetch()
      if (!refreshedSession.data) {
        beginCashSessionFlow('TABLE_CLOSE')
        return
      }
      const checkout = {
        tableId: selectedOrder.tableId,
        expectedUpdatedAt: selectedOrder.updatedAt,
        itemIds: closeItems.map(item => item.id),
      }
      const signature = JSON.stringify([checkout, paymentMethod, customerId, discountTotal, tipAmount])
      if (checkoutAttempt.current?.signature !== signature) {
        checkoutAttempt.current = { signature, key: createSaleIdempotencyKey() }
      }
      const sale = await createSaleMutation.mutateAsync({
        idempotencyKey: checkoutAttempt.current.key,
        restaurantCheckout: checkout,
        items: buildSaleItemsFromOrderItems(closeItems, tipAmount),
        customerId: normalizeOptionalText(customerId),
        cashRegisterId: refreshedSession.data.id,
        discountTotal,
        notes: createSaleNotes({
          source: 'Mesa', location: selectedTable.name,
          employeeName: selectedOrder.employeeName, guestCount: selectedOrder.guestCount,
          comment: selectedOrder.comment, items: closeItems, tipAmount,
        }).slice(0, 500),
        payments: selectedTotal > 0 ? [{ method: paymentMethod, amount: selectedTotal, notes: 'Cierre de mesa' }] : [],
      })
      setCompletedSale(sale)
      checkoutAttempt.current = null
      setPanelMode('ORDER')
      setSelectedCloseItemIds([])
      resetCloseForm()
      const remainingItems = selectedOrder.items.filter(item => !checkout.itemIds.includes(item.id))
      const nextOrders = { ...workspaceRef.current.orders }
      if (remainingItems.length) nextOrders[selectedOrder.tableId] = { ...selectedOrder, items: remainingItems }
      else { delete nextOrders[selectedOrder.tableId]; savedVersions.current.delete(selectedOrder.tableId) }
      const nextWorkspace = { ...workspaceRef.current, orders: nextOrders }
      workspaceRef.current = nextWorkspace
      setWorkspace(nextWorkspace)
      await restaurantWorkspaceQuery.refetch()
    } catch (error) {
      if (isCashSessionRequiredError(error)) {
        beginCashSessionFlow('TABLE_CLOSE')
        return
      }
      setOperationError(getErrorMessage(error, 'No se pudo cobrar la mesa.'))
      await restaurantWorkspaceQuery.refetch()
    } finally {
      checkoutLock.current = false
      setCheckoutBusy(false)
    }
  }

  async function closeEmptyTable() {
    if (!selectedOrder || selectedOrder.items.length || selectedSaveStatus) return
    if (!await confirm({ title: 'Liberar mesa', description: 'La mesa volverá a estar disponible. No hay productos pendientes de cobrar.', confirmLabel: 'Liberar mesa' })) return
    try {
      await deleteRestaurantTableOrderMutation.mutateAsync(selectedOrder.tableId)
      savedVersions.current.delete(selectedOrder.tableId)
      await restaurantWorkspaceQuery.refetch()
    } catch (error) {
      setOperationError(getErrorMessage(error, 'No se pudo liberar la mesa.'))
    }
  }

  async function printTableAccount() {
    if (!selectedOrder || !selectedTable) return
    const settings = businessSettingsQuery.data
    const subtotal = calculateOrderSubtotal(selectedOrder.items)
    try {
      await printSaleTicket(buildPreinvoiceDocument({
        businessName: currentUser?.businessName || 'CashGo',
        logoUrl: resolveApiAssetUrl(currentUser?.logoUrl),
        showLogo: settings?.printShowLogo ?? true,
        contact: [],
        date: toDateInputValue(new Date()),
        documentTitle: 'Cuenta de mesa',
        documentDescription: 'Consumo pendiente de pago',
        customerLabel: 'Mesa',
        customer: selectedTable.name,
        items: selectedOrder.items.map(item => ({
          name: [item.productName, getItemModifierSummary(item), item.note].filter(Boolean).join(' · '),
          quantity: item.quantity,
          unitPrice: calculateOrderItemUnitPrice(item),
        })),
        subtotal, discount: 0, taxes: null, total: subtotal,
        payment: [{ label: 'Pendiente de pago' }],
        note: `Atendido por ${selectedOrder.employeeName}`,
        footer: settings?.printFooterMessage || 'Gracias por tu visita.',
        ticketWidth: settings?.printTicketWidth === '58mm' ? '58mm' : '80mm',
      }, true))
    } catch (error) {
      setOperationError(getErrorMessage(error, 'No se pudo imprimir la cuenta.'))
    }
  }

  function beginCashSessionFlow(
    intent: Exclude<typeof pendingCashIntent, null>,
  ) {
    setPendingCashIntent(intent)
    setOperationError('Debes abrir caja para continuar con esta operación.')
    setIsCounterSaleOpen(false)
    setIsFreeSaleOpen(false)
    setSalesHistoryOpen(false)
    setCashRegisterFlowOpen(true)
  }

  function resumeCashSessionFlow() {
    const intent = pendingCashIntent
    setPendingCashIntent(null)
    setCashRegisterFlowOpen(false)
    if (intent === 'COUNTER_SALE') setIsCounterSaleOpen(true)
    if (intent === 'FREE_SALE') setIsFreeSaleOpen(true)
    if (intent === 'SALES_HISTORY') setSalesHistoryOpen(true)
  }

  function renderOrderItems(order: RestaurantTableOrder, compact = false) {
    if (!order.items.length) {
      return <div className={styles.emptyPanel}><Utensils /><strong>Aún no hay productos</strong><span>Agrega platos o bebidas para iniciar la comanda.</span></div>
    }
    return (
      <div className={`${styles.orderItems} ${compact ? styles.compactItems : ''}`}>
        {order.items.map(item => (
          <article className={styles.orderItem} key={item.id}>
            <div className={styles.orderItemTop}>
              <div><strong>{item.productName}</strong><small>{formatCurrency(calculateOrderItemUnitPrice(item))} c/u</small></div>
              <strong className={styles.lineTotal}>{formatCurrency(calculateOrderItemTotal(item))}</strong>
            </div>
            {(getItemModifierSummary(item) || item.note) && <p className={styles.itemNote}>{[getItemModifierSummary(item), item.note].filter(Boolean).join(' · ')}</p>}
            <div className={styles.itemFooter}>
              <div className={styles.itemControls}>
                <button aria-label={`Quitar una unidad de ${item.productName}`} disabled={checkoutBusy || item.quantity <= 1} type="button" onClick={() => handleQuantityChange(item.id, item.quantity - 1)}><Minus size={15} /></button>
                <span>{item.quantity}</span>
                <button aria-label={`Agregar una unidad de ${item.productName}`} disabled={checkoutBusy} type="button" onClick={() => handleQuantityChange(item.id, item.quantity + 1)}><Plus size={15} /></button>
              </div>
              <div className={styles.inlineControls}>
                <button className={styles.itemEdit} type="button" onClick={() => setModifierItemId(item.id)}>Editar</button>
                <button className={styles.itemRemove} aria-label={`Eliminar ${item.productName}`} disabled={checkoutBusy} type="button" onClick={() => handleRemoveItem(item.id)}><Trash2 size={17} /></button>
              </div>
            </div>
          </article>
        ))}
      </div>
    )
  }

  function renderSaveStatus() {
    if (selectedSaveStatus === 'saving') return <p className={styles.saveMessage} role="status"><Clock3 size={14} /> Guardando comanda…</p>
    if (selectedSaveStatus === 'error' && selectedOrder) {
      return <div className={styles.saveError} role="alert"><span>No se guardaron todos los cambios.</span><div className={styles.inlineControls}>
        <button type="button" onClick={() => void persistTableOrder(selectedOrder)}>Reintentar</button>
        <button type="button" onClick={() => void recoverTableOrder()}>Recargar mesa</button>
      </div></div>
    }
    return <p className={styles.saveMessage} role="status"><Check size={14} /> Comanda guardada</p>
  }

  function renderEmptyTablePanel() {
    return (
      <aside id="restaurant-table-detail" className={`${styles.detailPanel} ${styles.emptySelectionPanel}`}>
        <span className={styles.emptySelectionIcon}><Utensils size={27} /></span>
        <strong>Selecciona una mesa</strong>
        <span>Abre una mesa disponible o consulta la comanda de una mesa en servicio.</span>
      </aside>
    )
  }

  function renderClosedTablePanel() {
    return (
      <aside id="restaurant-table-detail" className={styles.detailPanel}>
        <div className={styles.detailHeading}>
          <span className={styles.availableIndicator}>Disponible</span>
          <div className={styles.panelHeader}><h3>{selectedTable?.name ?? 'Selecciona una mesa'}</h3><span className={styles.detailIcon}><Utensils /></span></div>
          <p>Asigna el servicio y comienza a tomar el pedido.</p>
        </div>
        <label className={styles.field}>
          <span>Empleado encargado</span>
          <SearchableSelect value={employeeId} onChange={event => setEmployeeId(event.target.value)}>
            {employeeOptions.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </SearchableSelect>
        </label>
        <div className={styles.field}>
          <span>Número de personas</span>
          <div className={styles.chipGrid}>
            {guestOptions.map(option => <button className={guestCountOption === option ? styles.activeChip : styles.chip} key={option} aria-pressed={guestCountOption === option} type="button" onClick={() => setGuestCountOption(option)}>{option === 'OTHER' ? 'Otro' : option}</button>)}
          </div>
          {guestCountOption === 'OTHER' && <input aria-label="Cantidad de personas" inputMode="numeric" placeholder="Cantidad" value={customGuestCount} onChange={event => setCustomGuestCount(event.target.value.replace(/\D/g, ''))} />}
        </div>
        <label className={styles.field}><span>Comentario de la mesa <small>(opcional)</small></span><textarea rows={3} maxLength={500} placeholder="Celebración, ubicación, indicaciones…" value={tableComment} onChange={event => setTableComment(event.target.value)} /></label>
        <button className={styles.primaryAction} disabled={selectedSaveStatus === 'saving' || guestCount <= 0 || !employeeId} type="button" onClick={() => void handleOpenTable()}><Utensils size={18} /> {selectedSaveStatus === 'saving' ? 'Abriendo mesa…' : 'Abrir mesa y tomar pedido'}</button>
      </aside>
    )
  }

  function renderOrderPanel() {
    if (!selectedTable) return renderEmptyTablePanel()
    if (!selectedOrder) return renderClosedTablePanel()
    const subtotal = calculateOrderSubtotal(selectedOrder.items)
    if (panelMode === 'CLOSE') {
      const fullAccount = closeItems.length === selectedOrder.items.length
      return (
        <aside id="restaurant-table-detail" className={styles.detailPanel}>
          <div className={styles.detailHeading}>
            <div className={styles.panelHeader}><div><p className={styles.panelEyebrow}>Cobro de mesa</p><h3>{selectedTable.name}</h3></div><button className={styles.backIcon} aria-label="Volver a la comanda" type="button" disabled={checkoutBusy} onClick={() => setPanelMode('ORDER')}><ArrowLeft /></button></div>
            <p>Selecciona qué productos se incluyen en este pago.</p>
          </div>
          {operationError && <FormValidationAlert message={operationError} />}
          <div className={styles.checkoutAmount}><span>Total a cobrar</span><strong>{formatCurrency(selectedTotal)}</strong><small>{fullAccount ? 'Cuenta completa' : 'Pago parcial'}</small></div>
          <div className={styles.panelSectionHeader}><h4>Productos a cobrar</h4><button type="button" className={styles.textButton} disabled={checkoutBusy} onClick={() => setSelectedCloseItemIds(fullAccount ? [] : selectedOrder.items.map(item => item.id))}>{fullAccount ? 'Deseleccionar' : 'Seleccionar todos'}</button></div>
          <div className={styles.closeList}>
            {selectedOrder.items.map(item => (
              <label className={styles.payableItem} key={item.id}>
                <input checked={selectedCloseItemIds.includes(item.id)} disabled={checkoutBusy} type="checkbox" onChange={event => setSelectedCloseItemIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} />
                <span><strong>{item.productName}</strong><small>{item.quantity} unidades</small></span>
                <strong>{formatCurrency(calculateOrderItemTotal(item))}</strong>
              </label>
            ))}
          </div>
          <label className={styles.field}><span>Cliente (opcional)</span><SearchableSelect value={customerId} onChange={event => setCustomerId(event.target.value)}><option value="">Consumidor final</option>{customers.map(customer => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</SearchableSelect></label>
          <div className={styles.twoColumns}>
            <label className={styles.field}><span>Descuento ($)</span><input inputMode="decimal" value={discountInput} onChange={event => setDiscountInput(event.target.value)} /></label>
            <label className={styles.field}><span>Propina (%)</span><input inputMode="decimal" value={tipPercentInput} onChange={event => setTipPercentInput(event.target.value)} /></label>
          </div>
          <div className={styles.field}><span>Medio de pago</span><div className={styles.paymentGrid}>{restaurantPaymentMethods.map(method => <button className={paymentMethod === method.value ? styles.activePaymentMethod : styles.paymentMethod} key={method.value} aria-pressed={paymentMethod === method.value} type="button" onClick={() => setPaymentMethod(method.value)}>{method.label}</button>)}</div></div>
          {paymentMethod === 'CASH' && <label className={styles.field}><span>Efectivo recibido</span><div className={styles.cashInput}><input inputMode="decimal" placeholder={formatCurrency(selectedTotal)} value={cashReceivedInput} onChange={event => setCashReceivedInput(event.target.value)} /><button className={styles.secondaryAction} type="button" onClick={() => setCashReceivedInput(String(selectedTotal))}>Exacto</button></div></label>}
          <div className={styles.totalsBox}>
            <span>Subtotal</span><strong>{formatCurrency(selectedSubtotal)}</strong>
            <span>Propina</span><strong>{formatCurrency(tipAmount)}</strong>
            <span>Descuento</span><strong>−{formatCurrency(discountTotal)}</strong>
            {paymentMethod === 'CASH' && <><span>Cambio</span><strong>{formatCurrency(changeDue)}</strong></>}
          </div>
          <div className={styles.checkoutFooter}>
            <button className={styles.primaryAction} disabled={checkoutBusy || Boolean(selectedSaveStatus) || !closeItems.length || (paymentMethod === 'CASH' && Boolean(cashReceivedInput.trim()) && cashReceived < selectedTotal)} type="button" onClick={() => void handleConfirmClose()}><Wallet size={18} />{checkoutBusy ? 'Registrando cobro…' : fullAccount ? 'Cobrar y liberar mesa' : 'Cobrar selección'}</button>
          </div>
        </aside>
      )
    }
    return (
      <aside id="restaurant-table-detail" className={styles.detailPanel}>
        <div className={styles.detailHeading}>
          <span className={styles.occupiedIndicator}>En servicio</span>
          <div className={styles.panelHeader}><h3>{selectedTable.name}</h3><button className={styles.secondaryAction} disabled={Boolean(selectedSaveStatus) || checkoutBusy} type="button" onClick={() => { setMoveTargetZoneId(activeZoneId); setIsMoveDialogOpen(true) }}><ArrowLeftRight size={15} /> Mover</button></div>
          <div className={styles.orderMeta}><span><Users size={14} /> {selectedOrder.guestCount} personas</span><span><Clock3 size={14} /> {new Date(selectedOrder.openedAt).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}</span></div>
          <p>Atiende {selectedOrder.employeeName}</p>
          {selectedOrder.comment && <p className={styles.tableComment}>{selectedOrder.comment}</p>}
        </div>
        {renderSaveStatus()}
        <div className={styles.panelSectionHeader}><h4>Comanda <span className={styles.itemCount}>{selectedOrder.items.reduce((sum, item) => sum + item.quantity, 0)}</span></h4><button className={styles.secondaryAction} type="button" onClick={openProductBrowser}><Plus size={16} /> Agregar platos</button></div>
        {renderOrderItems(selectedOrder)}
        <div className={styles.orderFooter}>
          <div className={styles.panelFooter}><span>Total de la cuenta</span><strong>{formatCurrency(subtotal)}</strong></div>
          {canCollect ? <button className={styles.primaryAction} disabled={!selectedOrder.items.length || Boolean(selectedSaveStatus) || checkoutBusy} type="button" onClick={() => { resetCloseForm(); setSelectedCloseItemIds(selectedOrder.items.map(item => item.id)); setPanelMode('CLOSE') }}><Wallet size={18} /> Cobrar cuenta</button> : <small>El cobro de la cuenta lo registra el cajero o un administrador.</small>}
          {selectedOrder.items.length > 0 ? <button className={styles.secondaryAction} type="button" onClick={() => void printTableAccount()}><Printer size={16} /> Imprimir cuenta</button> : <button className={styles.secondaryAction} disabled={Boolean(selectedSaveStatus)} type="button" onClick={() => void closeEmptyTable()}>Liberar mesa</button>}
        </div>
      </aside>
    )
  }

  function renderCounterSaleDrawer() {
    return (
      <div className={styles.overlayPanel}>
        <section className={styles.counterSaleDrawer}>
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.panelEyebrow}>Mostrador</p>
              <h3>Nueva venta con productos</h3>
            </div>
            <button
              className={styles.iconButton}
              type="button"
              onClick={() => setIsCounterSaleOpen(false)}
            >
              x
            </button>
          </div>

          <div className={styles.counterSaleLayout}>
            <div className={styles.counterSaleCatalog}>
              <input
                className={styles.searchInput}
                placeholder="Buscar productos"
                value={counterSaleSearchValue}
                onChange={(event) => setCounterSaleSearchValue(event.target.value)}
              />

              <div className={styles.categoryTabs}>
                <button
                  className={
                    counterSaleCategory === 'ALL'
                      ? styles.activeZoneTab
                      : styles.zoneTab
                  }
                  type="button"
                  onClick={() => setCounterSaleCategory('ALL')}
                >
                  Todos
                </button>
                {productCategories.map((category) => (
                  <button
                    className={
                      counterSaleCategory === category.id
                        ? styles.activeZoneTab
                        : styles.zoneTab
                    }
                    key={category.id}
                    type="button"
                    onClick={() => setCounterSaleCategory(category.id)}
                  >
                    {category.label}
                  </button>
                ))}
              </div>

              <div className={styles.productGrid}>
                {filteredCounterSaleProducts.map((product) => (
                  <button
                    className={styles.productCard}
                    key={product.id}
                    type="button"
                    onClick={() => handleAddCounterSaleProduct(product)}
                  >
                    <span className={styles.catalogPhoto}><SalesProductPhoto src={resolveProductImageUrl(product.imageUrls)} /></span>
                    <strong>{formatCurrency(product.price)}</strong>
                    <span>{product.name}</span>
                    <small>{getProductCategoryLabel(product, categoryNameById)}</small>
                  </button>
                ))}
              </div>
            </div>

            <aside className={styles.counterSalePanel}>
              {operationError ? (
                <FormValidationAlert message={operationError} />
              ) : null}

              <div className={styles.panelSectionHeader}>
                <h4>Productos</h4>
                <span>{counterSaleItems.length}</span>
              </div>

              {counterSaleItems.length === 0 ? (
                <div className={styles.emptyPanel}>
                  <strong>Elige productos de la carta.</strong>
                  <span>Esta venta no abre mesa y queda como mostrador.</span>
                </div>
              ) : (
                <div className={styles.orderItems}>
                  {counterSaleItems.map((item) => (
                    <article className={styles.orderItem} key={item.product.id}>
                      <div>
                        <strong>{item.product.name}</strong>
                        <span>{formatCurrency(item.product.price)}</span>
                      </div>
                      <div className={styles.itemControls}>
                        <button
                          type="button"
                          onClick={() =>
                            handleCounterSaleQuantityChange(
                              item.product.id,
                              item.quantity - 1,
                            )
                          }
                        >
                          -
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCounterSaleQuantityChange(
                              item.product.id,
                              item.quantity + 1,
                            )
                          }
                        >
                          +
                        </button>
                      </div>
                      <button
                        className={styles.dangerLink}
                        type="button"
                        onClick={() => handleRemoveCounterSaleProduct(item.product.id)}
                      >
                        Eliminar
                      </button>
                    </article>
                  ))}
                </div>
              )}

              <label className={styles.field}>
                <span>Cliente</span>
                <SearchableSelect
                  value={counterSaleCustomerId}
                  onChange={(event) => setCounterSaleCustomerId(event.target.value)}
                >
                  <option value="">Sin cliente</option>
                  {customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </SearchableSelect>
              </label>

              <div className={styles.twoColumns}>
                <label className={styles.field}>
                  <span>Descuento</span>
                  <input
                    inputMode="decimal"
                    value={counterSaleDiscountInput}
                    onChange={(event) =>
                      setCounterSaleDiscountInput(event.target.value)
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>Propina %</span>
                  <input
                    inputMode="decimal"
                    value={counterSaleTipPercentInput}
                    onChange={(event) =>
                      setCounterSaleTipPercentInput(event.target.value)
                    }
                  />
                </label>
              </div>

              <div className={styles.paymentGrid}>
                {restaurantPaymentMethods.map((method) => (
                  <button
                    className={
                      counterSalePaymentMethod === method.value
                        ? styles.activePaymentMethod
                        : styles.paymentMethod
                    }
                    key={method.value}
                    type="button"
                    onClick={() => setCounterSalePaymentMethod(method.value)}
                  >
                    {method.label}
                  </button>
                ))}
              </div>

              {counterSalePaymentMethod === 'CASH' ? (
                <label className={styles.field}>
                  <span>Con cuanto paga</span>
                  <input
                    inputMode="decimal"
                    placeholder={formatCurrency(counterSaleTotal)}
                    value={counterSaleCashReceivedInput}
                    onChange={(event) =>
                      setCounterSaleCashReceivedInput(event.target.value)
                    }
                  />
                </label>
              ) : null}

              <div className={styles.totalsBox}>
                <span>Subtotal</span>
                <strong>{formatCurrency(counterSaleSubtotal)}</strong>
                <span>Propina</span>
                <strong>{formatCurrency(counterSaleTipAmount)}</strong>
                <span>Descuento</span>
                <strong>-{formatCurrency(counterSaleDiscountTotal)}</strong>
                <span>Cambio</span>
                <strong>{formatCurrency(counterSaleChangeDue)}</strong>
                <span>Total</span>
                <strong>{formatCurrency(counterSaleTotal)}</strong>
              </div>

              <button
                className={styles.primaryAction}
                disabled={createSaleMutation.isPending}
                type="button"
                onClick={() => {
                  void handleCreateCounterSale()
                }}
              >
                {createSaleMutation.isPending ? 'Creando...' : 'Crear venta'}
              </button>
            </aside>
          </div>
        </section>
      </div>
    )
  }

  function renderFreeSaleModal() {
    return (
      <ModalShell
        ariaLabel="Registrar venta libre"
        className={styles.modalBackdrop}
        closeButtonClassName={styles.iconButton}
        closeContent="x"
        closeLabel="Cerrar venta libre"
        isOpen={isFreeSaleOpen}
        panelClassName={styles.freeSaleModal}
        onClose={() => setIsFreeSaleOpen(false)}
      >
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.panelEyebrow}>Venta libre</p>
              <h3>Registrar servicio o venta sin producto</h3>
            </div>
          </div>

          {operationError ? (
            <FormValidationAlert message={operationError} />
          ) : null}

          <label className={styles.field}>
            <span>Concepto</span>
            <input
              placeholder="Ej. Bano, servicio adicional"
              value={freeSaleConcept}
              onChange={(event) => setFreeSaleConcept(event.target.value)}
            />
          </label>

          <label className={styles.field}>
            <span>Valor de la venta</span>
            <input
              inputMode="decimal"
              placeholder="$ 0"
              value={freeSaleAmountInput}
              onChange={(event) => setFreeSaleAmountInput(event.target.value)}
            />
          </label>

          <label className={styles.field}>
            <span>Cliente</span>
            <SearchableSelect
              value={freeSaleCustomerId}
              onChange={(event) => setFreeSaleCustomerId(event.target.value)}
            >
              <option value="">Sin cliente</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </SearchableSelect>
          </label>

          <div className={styles.paymentGrid}>
            {restaurantPaymentMethods.map((method) => (
              <button
                className={
                  freeSalePaymentMethod === method.value
                    ? styles.activePaymentMethod
                    : styles.paymentMethod
                }
                key={method.value}
                type="button"
                onClick={() => setFreeSalePaymentMethod(method.value)}
              >
                {method.label}
              </button>
            ))}
          </div>

          {freeSalePaymentMethod === 'CASH' ? (
            <label className={styles.field}>
              <span>Con cuanto paga</span>
              <input
                inputMode="decimal"
                placeholder={formatCurrency(freeSaleAmount)}
                value={freeSaleCashReceivedInput}
                onChange={(event) => setFreeSaleCashReceivedInput(event.target.value)}
              />
            </label>
          ) : null}

          <div className={styles.totalsBox}>
            <span>Total</span>
            <strong>{formatCurrency(freeSaleAmount)}</strong>
            <span>Cambio</span>
            <strong>{formatCurrency(freeSaleChangeDue)}</strong>
          </div>

          <button
            className={styles.primaryAction}
            disabled={createSaleMutation.isPending}
            type="button"
            onClick={() => {
              void handleCreateFreeSale()
            }}
          >
            {createSaleMutation.isPending ? 'Creando...' : 'Crear venta libre'}
          </button>
      </ModalShell>
    )
  }

  function renderConfigWorkspace() {
    return (
      <main className={styles.configWorkspace}>
        <header className={styles.configHeader}>
          <div className={styles.configTitleGroup}>
            <button
              aria-label="Volver a mesas"
              className={styles.configBackButton}
              type="button"
              onClick={handleFinishConfiguration}
            >
              ←
            </button>
            <h2>Configurar salas y mesas</h2>
            <button
              className={styles.configFinishButton}
              type="button"
              onClick={handleFinishConfiguration}
            >
              Finalizar configuracion
            </button>
          </div>
        </header>

        <section className={styles.configLayout}>
          <div className={styles.configMain}>
            <div className={styles.configToolbar}>
              <div className={styles.zoneTabs}>
                {workspace.zones.map((zone) => (
                  <button
                    className={
                      activeZoneId === zone.id
                        ? styles.activeZoneTab
                        : styles.zoneTab
                    }
                    key={zone.id}
                    type="button"
                    onClick={() => {
                      handleSelectZone(zone.id)
                      setIsAddingTable(false)
                      setEditingTableId(null)
                      setEditingTableName('')
                      setIsEditingZone(false)
                      setEditingZoneName('')
                    }}
                  >
                    {zone.name}
                  </button>
                ))}
              </div>

              <button
                className={styles.configAddZoneButton}
                type="button"
                onClick={() => {
                  setIsAddingZone(true)
                  setIsEditingZone(false)
                  setIsAddingTable(false)
                  setEditingTableId(null)
                  setNewZoneName('')
                }}
              >
                Agregar sala
              </button>
            </div>

            <div className={styles.configTablesGrid}>
              <button
                className={styles.configAddTableCard}
                disabled={!activeZone}
                type="button"
                onClick={handleStartAddTable}
              >
                <span>+</span>
                <strong>Anadir nueva mesa</strong>
              </button>

              {activeZoneTables.map((table) => (
                <article className={styles.configTableCard} key={table.id}>
                  <strong>{table.name}</strong>
                  <button
                    aria-label={`Editar ${table.name}`}
                    className={styles.configEditButton}
                    type="button"
                    onClick={() => handleStartEditTable(table.id)}
                  >
                    Editar
                  </button>
                </article>
              ))}
            </div>

            {activeZoneTables.length === 0 && !isAddingTable ? (
              <div className={styles.emptyState}>
                <strong>No hay mesas en {activeZone?.name ?? 'esta sala'}.</strong>
                <span>Usa Anadir nueva mesa para crear la primera.</span>
              </div>
            ) : null}
          </div>

          <aside className={styles.configSidebar}>
            <h3>{isAddingTable || editingTableId ? 'Mesa' : 'Sala'}</h3>

            {isAddingTable ? (
              <div className={styles.configSidebarCard}>
                <h4>Nueva mesa</h4>
                <label className={styles.field}>
                  <span>Sala</span>
                  <SearchableSelect
                    value={newTableZoneId}
                    onChange={(event) => setNewTableZoneId(event.target.value)}
                  >
                    {workspace.zones.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.name}
                      </option>
                    ))}
                  </SearchableSelect>
                </label>
                <label className={styles.field}>
                  <span>Nombre de la mesa</span>
                  <input
                    autoFocus
                    value={newTableName}
                    onChange={(event) => setNewTableName(event.target.value)}
                  />
                </label>
                <div className={styles.configFormActions}>
                  <button
                    className={styles.configPrimaryButton}
                    disabled={createRestaurantTableMutation.isPending}
                    type="button"
                    onClick={() => {
                      void handleAddTable()
                    }}
                  >
                    {createRestaurantTableMutation.isPending
                      ? 'Guardando...'
                      : 'Guardar mesa'}
                  </button>
                  <button
                    className={styles.configSecondaryButton}
                    type="button"
                    onClick={() => {
                      setIsAddingTable(false)
                      setNewTableName('')
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : editingTableId ? (
              <div className={styles.configSidebarCard}>
                <h4>Editar mesa</h4>
                <label className={styles.field}>
                  <span>Nombre de la mesa</span>
                  <input
                    autoFocus
                    value={editingTableName}
                    onChange={(event) => setEditingTableName(event.target.value)}
                  />
                </label>
                <div className={styles.configFormActions}>
                  <button
                    className={styles.configPrimaryButton}
                    disabled={updateRestaurantTableMutation.isPending}
                    type="button"
                    onClick={() => {
                      void handleSaveTableName()
                    }}
                  >
                    {updateRestaurantTableMutation.isPending
                      ? 'Guardando...'
                      : 'Guardar cambios'}
                  </button>
                  <button
                    className={styles.configSecondaryButton}
                    type="button"
                    onClick={() => {
                      setEditingTableId(null)
                      setEditingTableName('')
                    }}
                  >
                    Cancelar
                  </button>
                  <button
                    className={styles.configDangerButton}
                    disabled={deleteRestaurantTableMutation.isPending}
                    type="button"
                    onClick={() => {
                      void handleDeleteTable(editingTableId)
                    }}
                  >
                    Eliminar mesa
                  </button>
                </div>
              </div>
            ) : isAddingZone ? (
              <div className={styles.configSidebarCard}>
                <h4>Nueva sala</h4>
                <label className={styles.field}>
                  <span>Nombre de la sala</span>
                  <input
                    autoFocus
                    placeholder="Ej. Terraza"
                    value={newZoneName}
                    onChange={(event) => setNewZoneName(event.target.value)}
                  />
                </label>
                <div className={styles.configFormActions}>
                  <button
                    className={styles.configPrimaryButton}
                    disabled={createRestaurantZoneMutation.isPending}
                    type="button"
                    onClick={() => {
                      void handleAddZone()
                    }}
                  >
                    {createRestaurantZoneMutation.isPending
                      ? 'Guardando...'
                      : 'Guardar sala'}
                  </button>
                  <button
                    className={styles.configSecondaryButton}
                    type="button"
                    onClick={() => {
                      setIsAddingZone(false)
                      setNewZoneName('')
                    }}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : activeZone ? (
              <>
                <div className={styles.configSummaryCard}>
                  {isEditingZone ? (
                    <label className={styles.field}>
                      <span>Nombre de la sala</span>
                      <input
                        autoFocus
                        value={editingZoneName}
                        onChange={(event) => setEditingZoneName(event.target.value)}
                      />
                    </label>
                  ) : (
                    <>
                      <span>Nombre de la sala</span>
                      <strong>{activeZone.name}</strong>
                      <div className={styles.configSummaryRow}>
                        <span>Numero de mesas</span>
                        <strong>{activeZoneTables.length}</strong>
                      </div>
                    </>
                  )}
                </div>

                {isEditingZone ? (
                  <div className={styles.configActions}>
                    <button
                      className={styles.configPrimaryButton}
                      disabled={updateRestaurantZoneMutation.isPending}
                      type="button"
                      onClick={() => {
                        void handleSaveZoneName()
                      }}
                    >
                      {updateRestaurantZoneMutation.isPending
                        ? 'Guardando...'
                        : 'Guardar cambios'}
                    </button>
                    <button
                      className={styles.configSecondaryButton}
                      type="button"
                      onClick={() => {
                        setIsEditingZone(false)
                        setEditingZoneName('')
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <div className={styles.configActions}>
                    <button
                      className={styles.configTextButton}
                      type="button"
                      onClick={handleStartEditZone}
                    >
                      Editar
                    </button>
                    <button
                      className={styles.configDangerTextButton}
                      disabled={deleteRestaurantZoneMutation.isPending}
                      type="button"
                      onClick={() => {
                        void handleDeleteZone()
                      }}
                    >
                      Eliminar
                    </button>
                  </div>
                )}
              </>
            ) : (
              <div className={styles.emptyPanel}>
                <strong>No hay salas configuradas.</strong>
                <span>Agrega una sala para poder crear mesas.</span>
              </div>
            )}
          </aside>
        </section>
      </main>
    )
  }

  if (isConfigOpen) {
    return (
      <div className={styles.page}>
        {operationError ? (
          <div className={styles.feedback} role="alert">
            {operationError}
          </div>
        ) : null}

        {renderConfigWorkspace()}
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerTitle}>
          <span className={styles.headerIcon}><Utensils /></span>
          <div><h2>Mesas del restaurante</h2><p>Administra pedidos y cuentas del servicio.</p></div>
        </div>
        <div className={styles.headerActions}>
          {canCollect && <Link className={styles.cashStatus} data-open={Boolean(currentCashRegisterSession)} to={routePaths.cashRegister}><span />{currentCashRegisterSession ? 'Caja abierta' : 'Abrir caja'}</Link>}
          <button className={styles.headerSecondary} type="button" onClick={() => setSalesHistoryOpen(true)}><History size={17} /> Historial de ventas</button>
          {canCollect && <button className={styles.headerSecondary} type="button" onClick={() => { setIsFreeSaleOpen(true); setOperationError(null) }}>Venta libre</button>}
          {canCollect && <Link className={styles.headerSecondary} to={routePaths.expenses}>Nuevo gasto</Link>}
          {canCollect && <button className={styles.headerPrimary} type="button" onClick={() => { setIsCounterSaleOpen(true); setOperationError(null) }}><Plus size={18} /> Venta mostrador</button>}
        </div>
      </header>

      {operationError && <div className={styles.feedback} role="alert"><span>{operationError}</span><button aria-label="Cerrar mensaje" type="button" onClick={() => setOperationError(null)}><X size={16} /></button></div>}

      <main className={styles.workspace}>
        <section className={styles.tablesSection}>
          <div className={styles.floorTop}>
            <div><h3><LayoutGrid size={19} /> Salón</h3><p>Selecciona una mesa para atenderla.</p></div>
            {canConfigureRestaurant && <button className={styles.settingsButton} type="button" onClick={() => setIsConfigOpen(true)}><Settings2 size={16} /> Configurar mesas</button>}
          </div>
          <div className={styles.zoneTabs} aria-label="Zonas del restaurante">
            {workspace.zones.map(zone => <button className={activeZoneId === zone.id ? styles.activeZoneTab : styles.zoneTab} aria-pressed={activeZoneId === zone.id} key={zone.id} type="button" onClick={() => handleSelectZone(zone.id)}>{zone.name}</button>)}
          </div>
          <div className={styles.floorStats}>
            <article><span className={styles.statAvailable}><LayoutGrid /></span><div><strong>{activeZoneTables.length - activeOrderCount}</strong><small>Disponibles</small></div></article>
            <article><span className={styles.statOccupied}><Users /></span><div><strong>{activeOrderCount}</strong><small>En servicio</small></div></article>
            <article><span className={styles.statSales}><ReceiptText /></span><div><strong>{formatCurrency(activeOrderSubtotal)}</strong><small>Por cobrar en la zona</small></div></article>
          </div>
          <div className={styles.floorFilters}>
            <div className={styles.filterTabs} aria-label="Filtrar mesas">
              {([['ALL','Todas'],['AVAILABLE','Disponibles'],['OPEN','En servicio']] as const).map(([value,label]) => <button key={value} aria-pressed={tableFilter === value} type="button" onClick={() => setTableFilter(value)}>{label}</button>)}
            </div>
            <label className={styles.tableSearch}><Search size={18} /><input aria-label="Buscar mesa" placeholder="Buscar mesa" value={tableSearchValue} onChange={event => setTableSearchValue(event.target.value)} /></label>
          </div>
          {restaurantWorkspaceQuery.isLoading ? <div className={styles.emptyState}>Cargando mesas…</div> : restaurantWorkspaceQuery.isError ? <div className={styles.emptyState}><strong>No pudimos consultar las mesas.</strong><button className={styles.secondaryAction} type="button" onClick={() => void restaurantWorkspaceQuery.refetch()}>Reintentar</button></div> :
            <div className={styles.tableGrid}>
              {visibleTables.map(table => {
                const order = workspace.orders[table.id]
                const selected = selectedTableId === table.id
                return <button className={selected ? styles.selectedTableCard : styles.tableCard} data-occupied={Boolean(order)} aria-pressed={selected} key={table.id} type="button" disabled={checkoutBusy} onClick={() => selectTable(table.id)}>
                  <span className={styles.tableCardTop}><span className={styles.tableIcon}><Utensils size={20} /></span><span className={order ? styles.openBadge : styles.closedBadge}><i />{order ? 'En servicio' : 'Disponible'}</span></span>
                  <strong>{table.name}</strong>
                  <span className={styles.tableCardBottom}>{order ? <><span><Users size={14} /> {order.guestCount}</span><b>{formatCurrency(calculateOrderSubtotal(order.items))}</b></> : <><span>Abrir mesa</span><ChevronRight size={16} /></>}</span>
                </button>
              })}
            </div>}
          {!restaurantWorkspaceQuery.isLoading && !restaurantWorkspaceQuery.isError && !visibleTables.length && <div className={styles.emptyState}><LayoutGrid /><strong>{tableSearchValue || tableFilter !== 'ALL' ? 'Ninguna mesa coincide' : `No hay mesas en ${activeZone?.name ?? 'esta sala'}`}</strong><span>{tableSearchValue || tableFilter !== 'ALL' ? 'Cambia el filtro para ver las mesas disponibles.' : 'Agrega mesas desde configuración.'}</span></div>}
        </section>
        {renderOrderPanel()}
      </main>

      {isCounterSaleOpen ? renderCounterSaleDrawer() : null}
      {isFreeSaleOpen ? renderFreeSaleModal() : null}

      <SideDrawer isOpen={isProductBrowserOpen && Boolean(selectedOrder)} title={`Agregar platos · ${selectedTable?.name ?? 'Mesa'}`} description="Selecciona un producto para sumar una unidad a la comanda." panelClassName={styles.catalogDrawer} bodyClassName={styles.catalogDrawerBody} onClose={() => setIsProductBrowserOpen(false)}
        footer={<div className={styles.catalogFooter}><div><small>Total de la comanda</small><strong>{formatCurrency(calculateOrderSubtotal(selectedOrder?.items ?? []))}</strong></div><button className={styles.headerPrimary} type="button" onClick={() => setIsProductBrowserOpen(false)}><Check size={18} /> Listo, ver comanda</button></div>}>
        {operationError && <FormValidationAlert message={operationError} />}
        <div className={styles.catalogLayout}>
          <div className={styles.menuCatalog}>
            <label className={styles.tableSearch}><Search size={18} /><input aria-label="Buscar productos" placeholder="Buscar plato, nombre o código" value={productSearchValue} onChange={event => setProductSearchValue(event.target.value)} /></label>
            <div className={styles.categoryTabs}>
              <button className={activeProductCategory === 'ALL' ? styles.activeZoneTab : styles.zoneTab} type="button" onClick={() => setActiveProductCategory('ALL')}>Todos</button>
              {productCategories.map(category => <button className={activeProductCategory === category.id ? styles.activeZoneTab : styles.zoneTab} key={category.id} type="button" onClick={() => setActiveProductCategory(category.id)}>{category.label}</button>)}
            </div>
            {productsQuery.isLoading ? <div className={styles.emptyState}>Cargando carta…</div> : productsQuery.isError ? <div className={styles.emptyState}><strong>No pudimos cargar la carta.</strong><button className={styles.secondaryAction} onClick={() => void productsQuery.refetch()} type="button">Reintentar</button></div> : <div className={styles.productGrid}>
              {filteredProducts.map(product => {
                const quantity = selectedOrder?.items.filter(item => item.productId === product.id).reduce((sum, item) => sum + item.quantity, 0) ?? 0
                return <button className={styles.productCard} key={product.id} type="button" onClick={() => handleAddProduct(product)} aria-label={`Agregar ${product.name}`}>
                  <span className={styles.catalogPhoto}><SalesProductPhoto src={resolveProductImageUrl(product.imageUrls)} />{quantity > 0 && <span className={styles.productQuantity}>{quantity}</span>}</span>
                  <span className={styles.productName}>{product.name}</span><small>{getProductCategoryLabel(product, categoryNameById)}</small>
                  <span className={styles.productCardBottom}><strong>{formatCurrency(product.price)}</strong><span className={styles.addProductIcon}><Plus size={18} /></span></span>
                </button>
              })}
            </div>}
            {!productsQuery.isLoading && !productsQuery.isError && !filteredProducts.length && <div className={styles.emptyState}>No encontramos productos con esta búsqueda.</div>}
          </div>
          {selectedOrder && <aside className={styles.catalogOrder}><div className={styles.panelSectionHeader}><h4>Pedido actual</h4><span className={styles.itemCount}>{selectedOrder.items.reduce((sum, item) => sum + item.quantity, 0)}</span></div>{renderSaveStatus()}{renderOrderItems(selectedOrder, true)}</aside>}
        </div>
      </SideDrawer>

      {modifierItem ? (
        <ModalShell
          ariaLabel={`Modificar ${modifierItem.productName}`}
          className={styles.modalBackdrop}
          closeButtonClassName={styles.iconButton}
          closeContent="x"
          closeLabel="Cerrar modificadores"
          isOpen
          panelClassName={styles.modifierModal}
          onClose={() => setModifierItemId(null)}
        >
            <div className={styles.panelHeader}>
              <div>
                <p className={styles.panelEyebrow}>Modificar producto</p>
                <h3>{modifierItem.productName}</h3>
              </div>
            </div>

            {modifiersQuery.isLoading && <p>Cargando modificadores…</p>}
            {modifiersQuery.isError && <p role="alert">No se pudieron cargar los modificadores. <button type="button" onClick={() => void modifiersQuery.refetch()}>Reintentar</button></p>}
            {!modifiersQuery.isLoading && !modifiersQuery.isError && !modifierGroups.length && <p>Este negocio aún no tiene modificadores configurados.</p>}
            {modifierGroups.map((group) => (
              <div className={styles.modifierGroup} key={group.title}>
                <h4>{group.title}</h4>
                <div className={styles.modifierOptions}>
                  {group.options.map((option) => {
                    const isSelected = modifierItem.modifiers.some(
                      (modifier) => modifier.id === option.id,
                    )

                    return (
                      <button
                        className={isSelected ? styles.activeChip : styles.chip}
                        key={option.id}
                        type="button"
                        onClick={() => handleToggleModifier(modifierItem.id, option.id)}
                      >
                        {option.label}
                        {option.amount > 0 ? ` ${formatCurrency(option.amount)}` : ''}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            <label className={styles.field}>
              <span>Comentario del producto</span>
              <textarea
                rows={3}
                value={modifierItem.note}
                onChange={(event) =>
                  handleItemNoteChange(modifierItem.id, event.target.value)
                }
              />
            </label>

            <button
              className={styles.primaryAction}
              type="button"
              onClick={() => setModifierItemId(null)}
            >
              Guardar modificadores
            </button>
        </ModalShell>
      ) : null}

      {isMoveDialogOpen ? (
        <ModalShell
          ariaLabel={`Mover ${selectedTable?.name ?? 'mesa'}`}
          className={styles.modalBackdrop}
          closeButtonClassName={styles.iconButton}
          closeContent="x"
          closeLabel="Cerrar mover mesa"
          isOpen={isMoveDialogOpen}
          panelClassName={styles.moveModal}
          onClose={() => setIsMoveDialogOpen(false)}
        >
            <div className={styles.panelHeader}>
              <div>
                <p className={styles.panelEyebrow}>Mover mesa</p>
                <h3>{selectedTable?.name}</h3>
              </div>
            </div>

            <label className={styles.field}>
              <span>Zona</span>
              <SearchableSelect
                value={moveTargetZoneId}
                onChange={(event) => {
                  setMoveTargetZoneId(event.target.value)
                  setMoveTargetTableId('')
                }}
              >
                {workspace.zones.map((zone) => (
                  <option key={zone.id} value={zone.id}>
                    {zone.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>

            <label className={styles.field}>
              <span>Nueva mesa</span>
              <SearchableSelect
                value={moveTargetTableId}
                onChange={(event) => setMoveTargetTableId(event.target.value)}
              >
                <option value="">Selecciona una mesa</option>
                {closedMoveTargets
                  .filter((table) => table.zoneId === moveTargetZoneId)
                  .map((table) => (
                    <option key={table.id} value={table.id}>
                      {table.name}
                    </option>
                  ))}
              </SearchableSelect>
            </label>

            <button
              className={styles.primaryAction}
              disabled={!moveTargetTableId || moveRestaurantTableOrderMutation.isPending}
              type="button"
              onClick={() => void handleMoveTable()}
            >
              Mover mesa
            </button>
        </ModalShell>
      ) : null}

      <SalesHistoryDrawer
        isOpen={isSalesHistoryOpen}
        sales={salesQuery.data ?? []}
        onClose={() => setSalesHistoryOpen(false)}
        onCashSessionRequired={() => beginCashSessionFlow('SALES_HISTORY')}
      />

      <CashRegisterFlowDrawer
        isOpen={isCashRegisterFlowOpen}
        onClose={() => setCashRegisterFlowOpen(false)}
        onOpened={resumeCashSessionFlow}
      />

      {confirmationDialog}

      {completedSale ? (
        <ModalShell
          ariaLabel="Venta registrada correctamente"
          className={styles.modalBackdrop}
          closeButtonClassName={styles.iconButton}
          closeContent="x"
          closeLabel="Cerrar"
          isOpen
          panelClassName={styles.saleSuccessModal}
          onClose={() => setCompletedSale(null)}
        >
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.panelEyebrow}>Venta registrada correctamente</p>
              <h3>{completedSale.saleNumber}</h3>
            </div>
            <strong>{formatCurrency(completedSale.total)}</strong>
          </div>
          <p>La venta y sus movimientos quedaron guardados.</p>
          <SaleCompletionActions
            sale={completedSale}
            onRegisterAnother={() => setCompletedSale(null)}
          />
        </ModalShell>
      ) : null}
    </div>
  )
}
