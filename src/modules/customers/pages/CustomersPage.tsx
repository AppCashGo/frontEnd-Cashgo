import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ConfirmationArtwork } from '@/shared/components/ui/ConfirmationArtwork'
import {
  Banknote,
  BellRing,
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheckBig,
  CircleDollarSign,
  Crown,
  Download,
  Eye,
  History,
  Pencil,
  ReceiptText,
  Search,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react'
import { CustomerDetailPanel } from '@/modules/customers/components/CustomerDetailPanel'
import { CustomerMetricCard } from '@/modules/customers/components/CustomerMetricCard'
import { CustomerRowAction } from '@/modules/customers/components/CustomerRowAction'
import { CustomerQuickPaymentDrawer } from '@/modules/customers/components/CustomerQuickPaymentDrawer'
import { CustomerPurchaseHistoryPanel } from '@/modules/customers/components/CustomerPurchaseHistoryPanel'
import { CustomersListPanel } from '@/modules/customers/components/CustomersListPanel'
import {
  RetailCustomerDrawer,
  type RetailCustomerDrawerMode,
} from '@/modules/customers/components/RetailCustomerDrawer'
import {
  useCustomerDetailQuery,
  useCustomerCollectionAgendaQuery,
  useCreateCustomerCollectionActivityMutation,
  useCreateCustomerGeneralReminderMutation,
  useCreateCustomerMutation,
  useCustomersQuery,
  useDeleteCustomerMutation,
  useRegisterCustomerOldestPaymentMutation,
  useRegisterCustomerPaymentMutation,
  useUpdateCustomerPaymentMethodMutation,
  useSendCustomerReminderEmailMutation,
  useUpdateCustomerMutation,
  useUpdateCustomerReceivableTermsMutation,
  useUploadCustomerAvatarMutation,
} from '@/modules/customers/hooks/use-customers-query'
import type {
  CustomerMutationInput,
  CustomerCollectionActivityInput,
  CustomerPaymentInput,
  CustomerPaymentMethodCorrectionInput,
  CustomerReceivableTermsInput,
  CustomerSummary,
} from '@/modules/customers/types/customer'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusinessRole } from '@/modules/auth/utils/get-active-business'
import { canManageCustomerRecords, isTeamManagementRole } from '@/shared/constants/user-roles'
import { useCurrentCashRegisterQuery } from '@/modules/cash-register/hooks/use-cash-register-query'
import { CashRegisterFlowDrawer } from '@/modules/cash-register/components/CashRegisterFlowDrawer'
import { SalesHistoryDrawer } from '@/modules/sales/components/SalesHistoryDrawer'
import { useSalesQuery } from '@/modules/sales/hooks/use-create-sale-mutation'
import { RetailStatCard } from '@/shared/components/retail/RetailStatCard'
import { SalesCustomerAvatar } from '@/modules/sales/components/SalesVisuals'
import { WorkspaceBusinessTitle } from '@/shared/components/retail/WorkspaceBusinessTitle'
import workspaceVisual from '@/shared/components/retail/WorkspaceVisual.module.css'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { RetailTableShell } from '@/shared/components/retail/RetailTableShell'
import { TableStateRow } from '@/shared/components/retail/TableStateRow'
import { ModalShell } from '@/shared/components/ui/ModalShell'
import retailStyles from '@/shared/components/retail/RetailUI.module.css'
import listPageStyles from '@/shared/components/retail/RetailListPage.module.css'
import { useBusinessNavigationPreset } from '@/shared/hooks/use-business-navigation-preset'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import { matchesCustomerSearch } from '@/modules/customers/utils/matches-customer-search'
import { exportCustomerAgingReport } from '@/modules/customers/services/customers-api'
import { formatCurrency } from '@/shared/utils/format-currency'
import { playWorkspaceSound, prepareWorkspaceSound } from '@/shared/hooks/use-workspace-sound'
import { downloadCsvAsWorkbook } from '@/shared/utils/download-workbook'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './CustomersPage.module.css'

type CustomerPortfolioFilter =
  | 'ALL'
  | 'OVERDUE'
  | 'PENDING'
  | 'CURRENT'
  | 'DUE_SOON'
  | 'OVERDUE_1_30'
  | 'OVERDUE_31_60'
  | 'OVERDUE_OVER_60'
  | 'UNDATED'

type CollectionAgendaFilter = 'UPCOMING' | 'BROKEN' | 'FULFILLED' | 'REMINDERS'

const CUSTOMER_PAGE_SIZE = 10

const CUSTOMER_PORTFOLIO_FILTERS: Array<{
  value: CustomerPortfolioFilter
  label: string
}> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'OVERDUE', label: 'Vencidos' },
  { value: 'PENDING', label: 'Por cobrar' },
  { value: 'CURRENT', label: 'Al día' },
]

const AGING_BUCKETS = [
  {
    filter: 'DUE_SOON',
    label: 'Por vencer',
    field: 'currentBalance',
    tone: 'current',
  },
  {
    filter: 'OVERDUE_1_30',
    label: '1–30 días',
    field: 'overdue1To30Balance',
    tone: 'warning',
  },
  {
    filter: 'OVERDUE_31_60',
    label: '31–60 días',
    field: 'overdue31To60Balance',
    tone: 'danger',
  },
  {
    filter: 'OVERDUE_OVER_60',
    label: 'Más de 60 días',
    field: 'overdueOver60Balance',
    tone: 'critical',
  },
  {
    filter: 'UNDATED',
    label: 'Sin fecha',
    field: 'undatedBalance',
    tone: 'neutral',
  },
] as const

function formatPortfolioDate(value: string | null) {
  if (!value) {
    return 'Sin fecha'
  }

  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value))
}

function getCollectionPriority(customer: CustomerSummary) {
  if (customer.overdueOver60Balance > 0) {
    return { label: 'Crítica', className: styles.statusCritical }
  }

  if (customer.overdue31To60Balance > 0) {
    return { label: 'Alta', className: styles.statusOverdue }
  }

  if (customer.overdue1To30Balance > 0) {
    return { label: 'Media', className: styles.statusPending }
  }

  if (customer.balance > 0) {
    return { label: 'Baja', className: styles.statusLow }
  }

  return { label: 'Al día', className: styles.statusOk }
}

export function CustomersPage() {
  const navigationPreset = useBusinessNavigationPreset()
  const isRetailPreset = navigationPreset === 'retail'
  const user = useAuthSessionStore((state) => state.user)
  const role = getActiveBusinessRole(user)
  const canManageCustomers = canManageCustomerRecords(role)
  const canOpenCash = isTeamManagementRole(role) || role === 'CASHIER'
  const canRegisterPayment = canOpenCash || role === 'ACCOUNTANT'
  const [quickPaymentCustomerId, setQuickPaymentCustomerId] = useState<string | null>(null)
  const [quickPaymentFeedback, setQuickPaymentFeedback] = useState<string | null>(null)
  const [searchValue, setSearchValue] = useState('')
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const [retailDrawerMode, setRetailDrawerMode] = useState<RetailCustomerDrawerMode>('detail')
  const [isRetailDrawerOpen, setRetailDrawerOpen] = useState(false)
  const [isCashRegisterFlowOpen, setCashRegisterFlowOpen] = useState(false)
  const [managedSaleId, setManagedSaleId] = useState<string | null>(null)
  const [resumeManagedSaleId, setResumeManagedSaleId] = useState<string | null>(null)
  const customerListRef = useRef<HTMLDivElement>(null)
  const [isPremiumModalOpen, setPremiumModalOpen] = useState(false)
  const [searchParams] = useSearchParams()
  const requestedPortfolio = searchParams.get('portfolio')
  const [portfolioFilter, setPortfolioFilter] = useState<CustomerPortfolioFilter>(
    () => requestedPortfolio === 'overdue' ? 'OVERDUE' : 'ALL',
  )
  const [customerPage, setCustomerPage] = useState(1)
  const [isExporting, setIsExporting] = useState(false)
  const [agendaFilter, setAgendaFilter] = useState<CollectionAgendaFilter>('UPCOMING')
  const [exportFeedback, setExportFeedback] = useState<string | null>(null)
  const [deleteFeedback, setDeleteFeedback] = useState<string | null>(null)
  const deferredSearchValue = useDeferredValue(searchValue.trim().toLowerCase())
  const customersQuery = useCustomersQuery()
  const collectionAgendaQuery = useCustomerCollectionAgendaQuery()
  const createCustomerMutation = useCreateCustomerMutation()
  const deleteCustomerMutation = useDeleteCustomerMutation()
  const { confirm, confirmationDialog } = useConfirmDialog()
  const createCollectionActivityMutation = useCreateCustomerCollectionActivityMutation()
  const createGeneralReminderMutation = useCreateCustomerGeneralReminderMutation()
  const updateCustomerMutation = useUpdateCustomerMutation()
  const uploadCustomerAvatarMutation = useUploadCustomerAvatarMutation()
  const registerPaymentMutation = useRegisterCustomerPaymentMutation()
  const updatePaymentMethodMutation = useUpdateCustomerPaymentMethodMutation()
  const registerOldestPaymentMutation = useRegisterCustomerOldestPaymentMutation()
  const sendReminderEmailMutation = useSendCustomerReminderEmailMutation()
  const updateReceivableTermsMutation = useUpdateCustomerReceivableTermsMutation()
  const currentCashRegisterQuery = useCurrentCashRegisterQuery()
  const salesQuery = useSalesQuery()
  const customerRecords = customersQuery.data
  const customers = customerRecords ?? []
  const visibleCustomers = customers.filter((customer) => {
    if (!matchesCustomerSearch(customer, deferredSearchValue)) {
      return false
    }

    if (portfolioFilter === 'OVERDUE') {
      return customer.overdueReceivablesCount > 0
    }

    if (portfolioFilter === 'PENDING') {
      return customer.balance > 0
    }

    if (portfolioFilter === 'CURRENT') {
      return customer.balance <= 0
    }

    const agingBucket = AGING_BUCKETS.find((bucket) => bucket.filter === portfolioFilter)

    if (agingBucket) {
      return customer[agingBucket.field] > 0
    }

    return true
  }).sort((left, right) => {
    const leftOverdue = left.overdueReceivablesCount > 0
    const rightOverdue = right.overdueReceivablesCount > 0
    if (leftOverdue !== rightOverdue) return leftOverdue ? -1 : 1
    if (!leftOverdue) return 0
    return (right.oldestOverdueDays ?? 0) - (left.oldestOverdueDays ?? 0) ||
      right.overdueBalance - left.overdueBalance
  })
  const quickPaymentCustomer = canRegisterPayment
    ? customers.find((customer) => customer.id === quickPaymentCustomerId)
    : undefined
  const customerPageCount = Math.max(1, Math.ceil(visibleCustomers.length / CUSTOMER_PAGE_SIZE))
  const resolvedCustomerPage = Math.min(customerPage, customerPageCount)
  const paginatedCustomers = visibleCustomers.slice(
    (resolvedCustomerPage - 1) * CUSTOMER_PAGE_SIZE,
    resolvedCustomerPage * CUSTOMER_PAGE_SIZE,
  )
  const firstVisibleCustomer =
    visibleCustomers.length === 0 ? 0 : (resolvedCustomerPage - 1) * CUSTOMER_PAGE_SIZE + 1
  const lastVisibleCustomer = Math.min(
    resolvedCustomerPage * CUSTOMER_PAGE_SIZE,
    visibleCustomers.length,
  )
  const selectedCustomerSummary =
    customers.find((customer) => customer.id === selectedCustomerId) ?? null
  const customerDetailQuery = useCustomerDetailQuery(selectedCustomerId)
  const selectedCustomer = customerDetailQuery.data ?? null
  const totalBalance = customers.reduce((sum, customer) => sum + customer.balance, 0)
  const customersWithBalance = customers.filter((customer) => customer.balance > 0).length
  const overdueBalance = customers.reduce((sum, customer) => sum + customer.overdueBalance, 0)
  const overdueCustomers = customers.filter(
    (customer) => customer.overdueReceivablesCount > 0,
  ).length
  const agingTotals = AGING_BUCKETS.map((bucket) => ({
    ...bucket,
    value: customers.reduce((sum, customer) => sum + customer[bucket.field], 0),
    customerCount: customers.filter((customer) => customer[bucket.field] > 0).length,
  }))
  const selectedAgingBucket = agingTotals.find((bucket) => bucket.filter === portfolioFilter)
  const totalPurchases = customers.reduce((sum, customer) => sum + customer.purchaseCount, 0)
  const collectionAgenda = collectionAgendaQuery.data
  const visibleAgendaPromises = (collectionAgenda?.promises ?? []).filter((promise) => {
    if (agendaFilter === 'UPCOMING') {
      if (promise.status !== 'PENDING' || !promise.promisedDate) {
        return false
      }

      const now = new Date()
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      const upcomingLimit = new Date(today)
      upcomingLimit.setUTCDate(upcomingLimit.getUTCDate() + 7)
      const promisedDate = new Date(promise.promisedDate)

      return promisedDate >= today && promisedDate <= upcomingLimit
    }

    if (agendaFilter === 'BROKEN') {
      return promise.status === 'BROKEN'
    }

    if (agendaFilter === 'FULFILLED') {
      return promise.status === 'FULFILLED'
    }

    return false
  })
  useEffect(() => {
    const availableCustomers = customerRecords ?? []

    if (availableCustomers.length === 0) {
      if (selectedCustomerId !== null) {
        setSelectedCustomerId(null)
      }

      return
    }

    const hasSelectedCustomer = availableCustomers.some(
      (customer) => customer.id === selectedCustomerId,
    )

    if (!hasSelectedCustomer) {
      setSelectedCustomerId(availableCustomers[0]?.id ?? null)
    }
  }, [customerRecords, selectedCustomerId])

  useEffect(() => {
    if (requestedPortfolio === 'overdue') {
      setPortfolioFilter('OVERDUE')
    }
  }, [requestedPortfolio])

  useEffect(() => {
    if (requestedPortfolio === 'overdue' && !customersQuery.isLoading) {
      customerListRef.current?.scrollIntoView({ block: 'start' })
      customerListRef.current?.focus({ preventScroll: true })
    }
  }, [customersQuery.isLoading, requestedPortfolio])

  useEffect(() => {
    setCustomerPage(1)
  }, [searchValue, portfolioFilter])

  useEffect(() => {
    setCustomerPage((currentPage) => Math.min(currentPage, customerPageCount))
  }, [customerPageCount])

  function openCreateCustomer() {
    setSelectedCustomerId(null)
    setRetailDrawerMode('create')
    setRetailDrawerOpen(true)
  }

  function openCustomerDetail(customerId: string) {
    setSelectedCustomerId(customerId)
    setRetailDrawerMode('detail')
    setRetailDrawerOpen(true)
  }

  function openEditCustomer(customerId: string) {
    setSelectedCustomerId(customerId)
    setRetailDrawerMode('edit')
    setRetailDrawerOpen(true)
  }

  function closeRetailCustomerDrawer() {
    setRetailDrawerOpen(false)
    deleteCustomerMutation.reset()
  }

  async function handleDeleteCustomer(customer: CustomerSummary) {
    if (customer.openReceivablesCount > 0) return

    deleteCustomerMutation.reset()
    setDeleteFeedback(null)

    const confirmed = await confirm({
      title: 'Eliminar cliente',
      description: `¿Quieres eliminar a ${customer.name}? Dejará de aparecer en Clientes y en los selectores. Sus ventas, pagos y notas crédito permanecerán en el historial contable.`,
      confirmLabel: 'Eliminar cliente',
      tone: 'danger',
    })

    if (!confirmed) {
      return
    }

    try {
      await deleteCustomerMutation.mutateAsync(customer.id)

      if (selectedCustomerId === customer.id) {
        setRetailDrawerOpen(false)
        setSelectedCustomerId(null)
      }
    } catch (error) {
      setDeleteFeedback(getErrorMessage(error, 'No fue posible eliminar el cliente.'))
    }
  }

  async function handleExportAgingReport() {
    setIsExporting(true)
    setExportFeedback(null)

    try {
      await downloadCsvAsWorkbook(exportCustomerAgingReport(), {
        title: 'Cartera por antigüedad',
        filename: 'cartera-por-antiguedad.xlsx',
        formats: { 3: 'money', 4: 'money', 5: 'money', 6: 'money', 7: 'money', 8: 'money', 9: 'date' },
      })
      setExportFeedback('Reporte de cartera descargado correctamente.')
    } catch (error) {
      setExportFeedback(getErrorMessage(error, 'No fue posible descargar el reporte de cartera.'))
    } finally {
      setIsExporting(false)
    }
  }

  async function handleSubmitCustomer(input: CustomerMutationInput, avatarFile?: File | null) {
    const { balance, ...profile } = input
    const changes = isTeamManagementRole(role) ? { ...profile, balance } : profile
    if (retailDrawerMode === 'edit' && selectedCustomerId) {
      const updatedCustomer = await updateCustomerMutation.mutateAsync({
        customerId: selectedCustomerId,
        input: changes,
      })

      if (avatarFile) {
        await uploadCustomerAvatarMutation.mutateAsync({
          customerId: updatedCustomer.id,
          file: avatarFile,
        })
      }

      setRetailDrawerMode('detail')
      return
    }

    const createdCustomer = await createCustomerMutation.mutateAsync(changes)

    if (avatarFile) {
      await uploadCustomerAvatarMutation.mutateAsync({
        customerId: createdCustomer.id,
        file: avatarFile,
      })
    }

    setSelectedCustomerId(createdCustomer.id)
    setRetailDrawerMode('detail')
  }

  async function handleRegisterCustomerPayment(receivableId: string, input: CustomerPaymentInput) {
    prepareWorkspaceSound()
    const result = await registerPaymentMutation.mutateAsync({
      receivableId,
      input,
    })
    playWorkspaceSound('payment')

    await Promise.allSettled([customersQuery.refetch(), customerDetailQuery.refetch()])

    return result
  }

  async function handleRegisterCustomerOldestPayment(
    customerId: string,
    input: CustomerPaymentInput,
  ) {
    prepareWorkspaceSound()
    const result = await registerOldestPaymentMutation.mutateAsync({
      customerId,
      input,
    })
    playWorkspaceSound('payment')

    await Promise.allSettled([customersQuery.refetch(), customerDetailQuery.refetch()])

    return result
  }

  async function handleUpdateCustomerPaymentMethod(
    paymentId: string,
    input: CustomerPaymentMethodCorrectionInput,
  ) {
    const result = await updatePaymentMethodMutation.mutateAsync({
      paymentId,
      input,
    })

    await Promise.allSettled([
      customersQuery.refetch(),
      customerDetailQuery.refetch(),
      currentCashRegisterQuery.refetch(),
    ])

    return result
  }

  async function handleUpdateCustomerReceivableTerms(
    receivableId: string,
    input: CustomerReceivableTermsInput,
  ) {
    await updateReceivableTermsMutation.mutateAsync({ receivableId, input })

    await Promise.allSettled([customersQuery.refetch(), customerDetailQuery.refetch()])
  }

  async function handleCreateCollectionActivity(
    receivableId: string,
    input: CustomerCollectionActivityInput,
  ) {
    await createCollectionActivityMutation.mutateAsync({ receivableId, input })

    await Promise.allSettled([customersQuery.refetch(), customerDetailQuery.refetch()])
  }

  async function handleCreateGeneralReminder(
    customerId: string,
    input: CustomerCollectionActivityInput,
  ) {
    await createGeneralReminderMutation.mutateAsync({ customerId, input })

    await Promise.allSettled([customersQuery.refetch(), customerDetailQuery.refetch()])
  }

  async function handleSendReminderEmail(customerId: string, message: string) {
    await sendReminderEmailMutation.mutateAsync({
      customerId,
      input: { message },
    })

    await Promise.allSettled([collectionAgendaQuery.refetch(), customerDetailQuery.refetch()])
  }

  function openQuickPayment(customer: CustomerSummary) {
    setQuickPaymentFeedback(null)
    setQuickPaymentCustomerId(customer.id)
  }

  const quickPaymentDrawer = quickPaymentCustomer ? (
    <CustomerQuickPaymentDrawer
      key={quickPaymentCustomer.id}
      customer={quickPaymentCustomer}
      cashRegisterId={currentCashRegisterQuery.data?.id ?? null}
      cashRegisterLoading={currentCashRegisterQuery.isFetching}
      cashRegisterError={currentCashRegisterQuery.isError}
      isSuspended={isCashRegisterFlowOpen}
      onClose={() => setQuickPaymentCustomerId(null)}
      onOpenCash={canOpenCash ? () => setCashRegisterFlowOpen(true) : undefined}
      onRefreshCash={currentCashRegisterQuery.refetch}
      onRecorded={(name, amount, remaining) => {
        setQuickPaymentCustomerId(null)
        setQuickPaymentFeedback(`Abono registrado para ${name} por ${amount}. Saldo de facturas: ${remaining}.`)
      }}
    />
  ) : null

  const paymentStatus = quickPaymentFeedback ? (
    <div className={styles.quickPaymentFeedback} role="status">
      <ConfirmationArtwork kind="payment" />
      <span>{quickPaymentFeedback}</span>
    </div>
  ) : null

  if (isRetailPreset) {
    return (
      <>
        <RetailPageLayout
          headerClassName={`${workspaceVisual.hero} ${workspaceVisual.catalogHeader} ${styles.customersHeader}`}
          title={<WorkspaceBusinessTitle>Clientes</WorkspaceBusinessTitle>}
          meta={<span>Consulta compras, saldos y compromisos de pago.</span>}
          actions={
            <>
              <button
                className={`${retailStyles.buttonOutline} ${workspaceVisual.catalogAction}`}
                disabled={isExporting}
                type="button"
                onClick={() => void handleExportAgingReport()}
              >
                <Download aria-hidden="true" />
                {isExporting ? 'Exportando...' : 'Exportar cartera'}
              </button>
              {canManageCustomers ? (<button
                className={`${retailStyles.buttonDark} ${workspaceVisual.catalogAction} ${workspaceVisual.catalogPrimary}`}
                type="button"
                onClick={openCreateCustomer}
              >
                <UserPlus aria-hidden="true" size={18} />
                Crear cliente
              </button>) : null}
            </>
          }
        >
          <section className={styles.retailWorkspace}>
            <nav className={workspaceVisual.sectionLinks} aria-label="Áreas de clientes">
              <a href="#customers-directory">Clientes registrados</a>
              <a href="#aging-title">Cartera</a>
              <a href="#collection-agenda-title">Agenda de cobranza</a>
            </nav>
            <section className={styles.retailMetricsGrid} aria-label="Resumen de clientes y cartera">
              {([
                { label: 'Total clientes', value: customers.length.toLocaleString('es-CO'), icon: Users, tone: 'contacts' },
                { label: 'Total por cobrar', value: formatCurrency(totalBalance), icon: CircleDollarSign, tone: 'balance' },
                { label: 'Cartera vencida', value: formatCurrency(overdueBalance), icon: CircleAlert, tone: 'overdue' },
                { label: 'Clientes con deuda vencida', value: overdueCustomers.toLocaleString('es-CO'), icon: CalendarClock, tone: 'review' },
              ] as const).map(({ label, value, icon: Icon, tone }) => (
                <div className={styles.portfolioMetric} data-tone={tone} key={label}>
                  <RetailStatCard icon={<Icon aria-hidden="true" />} label={label} value={value} />
                </div>
              ))}
            </section>

            <section className={styles.agingSection} aria-labelledby="aging-title">
              <div className={styles.agingHeading}>
                <div>
                  <h2 id="aging-title" className={workspaceVisual.anchorTarget} tabIndex={-1}>Antigüedad de cartera</h2>
                  <p>Selecciona un rango para identificar los clientes que requieren gestión.</p>
                </div>
                <button className={styles.benefitsButton} type="button" onClick={() => setPremiumModalOpen(true)}>
                  <Crown aria-hidden="true" size={16} /> Ver beneficios
                </button>
              </div>
              <div className={styles.agingGrid}>
                {agingTotals.map((bucket) => (
                  <button
                    aria-pressed={portfolioFilter === bucket.filter}
                    className={`${styles.agingCard} ${styles[`agingCard_${bucket.tone}`]} ${
                      portfolioFilter === bucket.filter ? styles.agingCardActive : ''
                    }`}
                    key={bucket.filter}
                    type="button"
                    onClick={() => {
                      setPortfolioFilter(bucket.filter)
                      customerListRef.current?.scrollIntoView({ block: 'start' })
                      customerListRef.current?.focus({ preventScroll: true })
                    }}
                  >
                    <span>{bucket.label}</span>
                    <strong>{formatCurrency(bucket.value)}</strong>
                    <small>
                      {bucket.customerCount} cliente
                      {bucket.customerCount === 1 ? '' : 's'}
                    </small>
                  </button>
                ))}
              </div>
            </section>

            <section className={styles.collectionAgenda} aria-labelledby="collection-agenda-title">
              <div className={styles.agendaHeading}>
                <div>
                  <h2 id="collection-agenda-title" className={workspaceVisual.anchorTarget} tabIndex={-1}><CalendarCheck aria-hidden="true" /> Agenda de cobranza</h2>
                  <p>Revisa compromisos de pago y clientes que necesitan un nuevo recordatorio.</p>
                </div>
                <button
                  type="button"
                  disabled={collectionAgendaQuery.isFetching}
                  onClick={() => void collectionAgendaQuery.refetch()}
                >
                  {collectionAgendaQuery.isFetching ? 'Actualizando…' : 'Actualizar'}
                </button>
              </div>

              <div className={styles.agendaSummary}>
                <button
                  aria-pressed={agendaFilter === 'UPCOMING'}
                  className={
                    agendaFilter === 'UPCOMING' ? styles.agendaCardActive : styles.agendaCard
                  }
                  type="button"
                  onClick={() => setAgendaFilter('UPCOMING')}
                >
                  <CalendarCheck aria-hidden="true" />
                  <span>Próximos 7 días</span>
                  <strong>{collectionAgenda?.summary.upcoming ?? 0}</strong>
                  <small>{collectionAgenda?.summary.dueToday ?? 0} para hoy</small>
                </button>
                <button
                  aria-pressed={agendaFilter === 'REMINDERS'}
                  className={
                    agendaFilter === 'REMINDERS' ? styles.agendaCardActive : styles.agendaCard
                  }
                  type="button"
                  onClick={() => setAgendaFilter('REMINDERS')}
                >
                  <BellRing aria-hidden="true" />
                  <span>Recordatorios pendientes</span>
                  <strong>{collectionAgenda?.summary.remindersPending ?? 0}</strong>
                  <small>Sin contacto reciente</small>
                </button>
                <button
                  aria-pressed={agendaFilter === 'BROKEN'}
                  className={
                    agendaFilter === 'BROKEN' ? styles.agendaCardActive : styles.agendaCard
                  }
                  type="button"
                  onClick={() => setAgendaFilter('BROKEN')}
                >
                  <CircleAlert aria-hidden="true" />
                  <span>Incumplidos</span>
                  <strong>{collectionAgenda?.summary.broken ?? 0}</strong>
                  <small>Requieren seguimiento</small>
                </button>
                <button
                  aria-pressed={agendaFilter === 'FULFILLED'}
                  className={
                    agendaFilter === 'FULFILLED' ? styles.agendaCardActive : styles.agendaCard
                  }
                  type="button"
                  onClick={() => setAgendaFilter('FULFILLED')}
                >
                  <CircleCheckBig aria-hidden="true" />
                  <span>Cumplidos</span>
                  <strong>{collectionAgenda?.summary.fulfilled ?? 0}</strong>
                  <small>Confirmados por abonos</small>
                </button>
              </div>

              <div className={styles.agendaList}>
                {collectionAgendaQuery.isLoading ? (
                  <p className={styles.agendaEmpty}>Cargando agenda…</p>
                ) : null}
                {collectionAgendaQuery.isError ? (
                  <div className={styles.agendaError} role="alert">
                    <strong>No pudimos cargar la agenda.</strong>
                    <button type="button" onClick={() => void collectionAgendaQuery.refetch()}>
                      Reintentar
                    </button>
                  </div>
                ) : null}
                {!collectionAgendaQuery.isLoading &&
                !collectionAgendaQuery.isError &&
                agendaFilter === 'REMINDERS'
                  ? (collectionAgenda?.remindersPending ?? []).map((reminder) => (
                      <article className={styles.agendaItem} key={reminder.receivableId}>
                        <div className={styles.agendaItemIcon}>
                          <BellRing aria-hidden="true" />
                        </div>
                        <div>
                          <strong>{reminder.customerName}</strong>
                          <span>
                            Venta {reminder.saleNumber} · {formatCurrency(reminder.balance)}
                          </span>
                        </div>
                        <div className={styles.agendaItemMeta}>
                          <span className={styles.agendaStatusReminder}>Recordar</span>
                          <small>Venció {formatPortfolioDate(reminder.dueDate)}</small>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCustomerDetail(reminder.customerId)}
                        >
                          Gestionar
                        </button>
                      </article>
                    ))
                  : null}
                {!collectionAgendaQuery.isLoading &&
                !collectionAgendaQuery.isError &&
                agendaFilter !== 'REMINDERS'
                  ? visibleAgendaPromises.map((promise) => (
                      <article className={styles.agendaItem} key={promise.id}>
                        <div className={styles.agendaItemIcon}>
                          {promise.status === 'FULFILLED' ? (
                            <CircleCheckBig aria-hidden="true" />
                          ) : promise.status === 'BROKEN' ? (
                            <CircleAlert aria-hidden="true" />
                          ) : (
                            <CalendarCheck aria-hidden="true" />
                          )}
                        </div>
                        <div>
                          <strong>{promise.customerName}</strong>
                          <span>
                            Prometió {formatCurrency(promise.promisedAmount ?? 0)} · Venta{' '}
                            {promise.saleNumber}
                          </span>
                        </div>
                        <div className={styles.agendaItemMeta}>
                          <span
                            className={
                              promise.status === 'FULFILLED'
                                ? styles.agendaStatusFulfilled
                                : promise.status === 'BROKEN'
                                  ? styles.agendaStatusBroken
                                  : styles.agendaStatusPending
                            }
                          >
                            {promise.status === 'FULFILLED'
                              ? 'Cumplido'
                              : promise.status === 'BROKEN'
                                ? 'Incumplido'
                                : 'Pendiente'}
                          </span>
                          <small>{formatPortfolioDate(promise.promisedDate)}</small>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCustomerDetail(promise.customerId)}
                        >
                          Ver cuenta
                        </button>
                      </article>
                    ))
                  : null}
                {!collectionAgendaQuery.isLoading &&
                !collectionAgendaQuery.isError &&
                ((agendaFilter === 'REMINDERS' &&
                  (collectionAgenda?.remindersPending.length ?? 0) === 0) ||
                  (agendaFilter !== 'REMINDERS' && visibleAgendaPromises.length === 0)) ? (
                  <p className={styles.agendaEmpty}>No hay gestiones en esta categoría.</p>
                ) : null}
              </div>
            </section>

            {exportFeedback ? (
              <p className={styles.exportFeedback} role="status">
                {exportFeedback}
              </p>
            ) : null}

            {deleteFeedback ? (
              <p className={styles.deleteFeedback} role="alert">
                {deleteFeedback}
              </p>
            ) : null}

            {paymentStatus}
            <RetailTableShell
              footer={
                !customersQuery.isLoading && !customersQuery.isError ? (
                  <div className={styles.customersPagination}>
                    <span>
                      Mostrando {firstVisibleCustomer}–{lastVisibleCustomer} de{' '}
                      {visibleCustomers.length.toLocaleString('es-CO')} clientes
                    </span>
                    <div>
                      <button
                        aria-label="Página anterior"
                        disabled={resolvedCustomerPage <= 1}
                        type="button"
                        onClick={() =>
                          setCustomerPage((currentPage) => Math.max(1, currentPage - 1))
                        }
                      >
                        <ChevronLeft aria-hidden="true" />
                      </button>
                      <span>
                        Página {resolvedCustomerPage} de {customerPageCount}
                      </span>
                      <button
                        aria-label="Página siguiente"
                        disabled={resolvedCustomerPage >= customerPageCount}
                        type="button"
                        onClick={() =>
                          setCustomerPage((currentPage) =>
                            Math.min(customerPageCount, currentPage + 1),
                          )
                        }
                      >
                        <ChevronRight aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : null
              }
              isRefreshing={customersQuery.isFetching && !customersQuery.isLoading}
              title={`Clientes registrados · ${visibleCustomers.length.toLocaleString('es-CO')}`}
              id="customers-directory"
              toolbar={
                <div className={styles.retailSearchRow} ref={customerListRef} tabIndex={-1}>
                  <label className={styles.customerSearch}>
                    <Search aria-hidden="true" size={18} />
                    <input
                      aria-label="Buscar cliente"
                      placeholder="Nombre, celular o documento"
                      type="search"
                      value={searchValue}
                      onChange={(event) => setSearchValue(event.target.value)}
                    />
                  </label>
                  <div className={styles.portfolioFilters} aria-label="Filtrar cartera">
                    {CUSTOMER_PORTFOLIO_FILTERS.map((filter) => (
                      <button
                        aria-pressed={portfolioFilter === filter.value}
                        className={
                          portfolioFilter === filter.value
                            ? styles.portfolioFilterActive
                            : styles.portfolioFilter
                        }
                        key={filter.value}
                        type="button"
                        onClick={() => setPortfolioFilter(filter.value)}
                      >
                        {filter.label}
                      </button>
                    ))}
                  </div>
                  {selectedAgingBucket ? (
                    <button className={styles.appliedBucket} type="button" onClick={() => setPortfolioFilter('ALL')}>
                      {selectedAgingBucket.label} · Quitar filtro
                    </button>
                  ) : null}
                </div>
              }
            >
              <table className={`${retailStyles.table} ${styles.customersTable}`}>
                <thead>
                  <tr>
                    <th scope="col">Nombre</th>
                    <th scope="col">Celular</th>
                    <th scope="col">Documento</th>
                    <th scope="col">Total por cobrar</th>
                    <th scope="col">Próximo vencimiento</th>
                    <th scope="col">Compras</th>
                    <th scope="col">Prioridad</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {customersQuery.isLoading ? (
                    <TableStateRow colSpan={8} tone="feedback" title="Cargando clientes..." />
                  ) : null}

                  {customersQuery.isError ? (
                    <TableStateRow
                      action={
                        <button
                          className={retailStyles.tableAction}
                          type="button"
                          onClick={() => {
                            void customersQuery.refetch()
                          }}
                        >
                          Reintentar
                        </button>
                      }
                      colSpan={8}
                      description="Intenta nuevamente para consultar la lista de clientes."
                      tone="error"
                      title="No pudimos cargar los clientes."
                    />
                  ) : null}

                  {!customersQuery.isLoading &&
                  !customersQuery.isError &&
                  visibleCustomers.length > 0
                    ? paginatedCustomers.map((customer) => {
                        const priority = getCollectionPriority(customer)
                        const cannotDelete = customer.openReceivablesCount > 0

                        return (
                          <tr key={customer.id}>
                            <td data-label="Cliente">
                              <span className={styles.customerIdentity}>
                                <SalesCustomerAvatar name={customer.name} avatarUrl={customer.avatarUrl} />
                                <strong className={styles.customerName}>{customer.name}</strong>
                              </span>
                            </td>
                            <td data-label="Celular">{customer.phone ?? 'Sin celular'}</td>
                            <td data-label="Documento">
                              {customer.documentNumber
                                ? `${customer.documentType ?? 'Doc.'} ${customer.documentNumber}`
                                : 'Sin documento'}
                            </td>
                            <td
                              data-label="Por cobrar"
                              className={
                                customer.balance > 0
                                  ? listPageStyles.statusNegative
                                  : listPageStyles.statusPositive
                              }
                            >
                              <span className={styles.overdueInfo}>
                                {formatCurrency(customer.balance)}
                                {customer.overdueBalance > 0 ? (
                                  <small>{formatCurrency(customer.overdueBalance)} vencido</small>
                                ) : null}
                              </span>
                            </td>
                            <td data-label="Vencimiento">
                              {customer.overdueReceivablesCount > 0 ? (
                                <span className={styles.overdueInfo}>
                                  {customer.oldestOverdueDays ? (
                                    <strong>{customer.oldestOverdueDays} {customer.oldestOverdueDays === 1 ? 'día' : 'días'} de atraso</strong>
                                  ) : null}
                                  <small>{customer.overdueReceivablesCount} {customer.overdueReceivablesCount === 1 ? 'cuenta vencida' : 'cuentas vencidas'}</small>
                                </span>
                              ) : formatPortfolioDate(customer.nextDueDate)}
                            </td>
                            <td data-label="Compras">{customer.purchaseCount.toString()}</td>
                            <td data-label="Prioridad">
                              <span className={priority.className}>
                                {priority.label}
                              </span>
                            </td>
                            <td data-label="Acciones">
                              <div className={styles.rowActions}>
                                {canRegisterPayment && customer.openReceivablesCount > 0 ? (
                                  <CustomerRowAction
                                    label={`Registrar abono a ${customer.name}`}
                                    tooltip="Registrar abono"
                                    tone="payment"
                                    onClick={() => openQuickPayment(customer)}
                                  >
                                    <Banknote aria-hidden="true" />
                                  </CustomerRowAction>
                                ) : null}
                                <CustomerRowAction
                                  label="Detalle"
                                  tooltip="Ver detalle"
                                  onClick={() => openCustomerDetail(customer.id)}
                                >
                                  <Eye aria-hidden="true" />
                                </CustomerRowAction>
                                {canManageCustomers ? (<>
<CustomerRowAction
                                  label="Editar"
                                  tooltip="Editar cliente"
                                  onClick={() => openEditCustomer(customer.id)}
                                >
                                  <Pencil aria-hidden="true" />
                                </CustomerRowAction>
                                <CustomerRowAction
                                  disabled={deleteCustomerMutation.isPending}
                                  disabledReason={cannotDelete ? 'No se puede eliminar mientras tenga deudas pendientes. Registra el pago o una nota crédito primero.' : undefined}
                                  label={`Eliminar cliente ${customer.name}`}
                                  tooltip="Eliminar cliente"
                                  tone="danger"
                                  onClick={() => void handleDeleteCustomer(customer)}
                                >
                                  <Trash2 aria-hidden="true" />
                                </CustomerRowAction>
</>) : null}
                              </div>
                            </td>
                          </tr>
                        )
                      })
                    : null}

                  {!customersQuery.isLoading &&
                  !customersQuery.isError &&
                  visibleCustomers.length === 0 ? (
                    <TableStateRow
                      colSpan={8}
                      description="Crea un cliente o limpia los filtros para ver más resultados."
                      title="No encontramos clientes con estos filtros."
                    />
                  ) : null}
                </tbody>
              </table>
            </RetailTableShell>
          </section>
        </RetailPageLayout>

        <RetailCustomerDrawer
          canCorrectPayments={canRegisterPayment}
          currentCashRegisterId={currentCashRegisterQuery.data?.id ?? null}
          customer={selectedCustomer}
          errorMessage={
            customerDetailQuery.isError
              ? getErrorMessage(customerDetailQuery.error, 'No pudimos cargar este cliente.')
              : null
          }
          isLoading={customerDetailQuery.isLoading}
          isOpen={isRetailDrawerOpen}
          isSuspended={isCashRegisterFlowOpen || Boolean(managedSaleId)}
          isPaymentSubmitting={
            registerPaymentMutation.isPending || registerOldestPaymentMutation.isPending
          }
          isPaymentCorrectionSubmitting={updatePaymentMethodMutation.isPending}
          isActivitySubmitting={
            createCollectionActivityMutation.isPending || createGeneralReminderMutation.isPending
          }
          isEmailSubmitting={sendReminderEmailMutation.isPending}
          canSendConfirmedEmail={collectionAgenda?.deliveryCapabilities.email ?? false}
          isTermsSubmitting={updateReceivableTermsMutation.isPending}
          isSubmitting={
            createCustomerMutation.isPending ||
            updateCustomerMutation.isPending ||
            uploadCustomerAvatarMutation.isPending
          }
          mode={retailDrawerMode}
          submitError={
            createCustomerMutation.error ??
            updateCustomerMutation.error ??
            uploadCustomerAvatarMutation.error ??
            registerPaymentMutation.error ??
            registerOldestPaymentMutation.error ??
            updatePaymentMethodMutation.error ??
            updateReceivableTermsMutation.error
          }
          onClose={closeRetailCustomerDrawer}
          onModeChange={canManageCustomers ? setRetailDrawerMode : undefined}
          onRefresh={() => {
            void customerDetailQuery.refetch()
          }}
          onRegisterPayment={handleRegisterCustomerPayment}
          onRegisterOldestPayment={handleRegisterCustomerOldestPayment}
          onUpdatePaymentMethod={handleUpdateCustomerPaymentMethod}
          onCreateCollectionActivity={handleCreateCollectionActivity}
          onCreateGeneralReminder={handleCreateGeneralReminder}
          onSendReminderEmail={handleSendReminderEmail}
          onUpdateReceivableTerms={handleUpdateCustomerReceivableTerms}
          onManageSale={setManagedSaleId}
          onSubmitCustomer={handleSubmitCustomer}
          onCashSessionRequired={() => setCashRegisterFlowOpen(true)}
        />

        {quickPaymentDrawer}

        <SalesHistoryDrawer
          initialSaleId={managedSaleId}
          isOpen={Boolean(managedSaleId)}
          sales={salesQuery.data ?? []}
          onClose={() => setManagedSaleId(null)}
          onCashSessionRequired={() => {
            setResumeManagedSaleId(managedSaleId)
            setManagedSaleId(null)
            setCashRegisterFlowOpen(true)
          }}
        />

        <CashRegisterFlowDrawer
          isOpen={isCashRegisterFlowOpen}
          onClose={() => setCashRegisterFlowOpen(false)}
          onOpened={() => {
            setCashRegisterFlowOpen(false)
            if (resumeManagedSaleId) {
              setManagedSaleId(resumeManagedSaleId)
              setResumeManagedSaleId(null)
            }
          }}
        />

        {isPremiumModalOpen ? (
          <CustomerPremiumModal onClose={() => setPremiumModalOpen(false)} />
        ) : null}
        {confirmationDialog}
      </>
    )
  }

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>CRM del negocio</p>
          <h2 className={styles.title}>
            Mira todo el contexto del cliente sin salir de una sola pantalla.
          </h2>
          <p className={styles.description}>
            Revisa saldos pendientes, abre la ficha del cliente y mira su historial de compras en un
            flujo ligero para el dia a dia.
          </p>
        </div>

        <div className={styles.heroActions}>
          <button
            className={styles.heroButton}
            type="button"
            onClick={() => {
              void customersQuery.refetch()

              if (selectedCustomerId) {
                void customerDetailQuery.refetch()
              }
            }}
          >
            Actualizar CRM
          </button>

          <button
            className={styles.heroGhostButton}
            type="button"
            onClick={() => setSearchValue('')}
          >
            Limpiar busqueda
          </button>
        </div>
      </section>

      <div className={styles.metricsGrid}>
        <CustomerMetricCard
          label="Clientes"
          value={customers.length.toString()}
          hint="Total de clientes disponibles actualmente en el CRM."
        />
        <CustomerMetricCard
          label="Saldo pendiente"
          value={formatCurrency(totalBalance)}
          hint="Saldo por cobrar consolidado entre todas las cuentas de cliente."
          tone={totalBalance > 0 ? 'accent' : 'default'}
        />
        <CustomerMetricCard
          label="Requieren seguimiento"
          value={customersWithBalance.toString()}
          hint={`Ventas registradas en historial: ${totalPurchases.toString()}.`}
          tone={customersWithBalance > 0 ? 'alert' : 'default'}
        />
      </div>

      {paymentStatus}
      <div className={styles.workspace} ref={customerListRef} tabIndex={-1}>
        <CustomersListPanel
          customers={visibleCustomers}
          errorMessage={
            customersQuery.isError
              ? getErrorMessage(
                  customersQuery.error,
                  'No pudimos cargar los clientes en este momento. Intenta otra vez.',
                )
              : null
          }
          isLoading={customersQuery.isLoading}
          isRefreshing={customersQuery.isFetching && !customersQuery.isLoading}
          searchValue={searchValue}
          selectedCustomerId={selectedCustomerId}
          totalCount={customers.length}
          onRetry={() => {
            void customersQuery.refetch()
          }}
          onSearchChange={setSearchValue}
          onSelectCustomer={setSelectedCustomerId}
          onRegisterPayment={canRegisterPayment ? openQuickPayment : undefined}
        />

        <div className={styles.secondaryColumn}>
          <CustomerDetailPanel
            customer={selectedCustomer}
            errorMessage={
              customerDetailQuery.isError
                ? getErrorMessage(
                    customerDetailQuery.error,
                    'No pudimos cargar este perfil de cliente en este momento.',
                  )
                : null
            }
            isLoading={customerDetailQuery.isLoading}
            selectedCustomerName={selectedCustomerSummary?.name ?? null}
            onRetry={() => {
              void customerDetailQuery.refetch()
            }}
          />

          <CustomerPurchaseHistoryPanel
            customerName={selectedCustomer?.name ?? selectedCustomerSummary?.name ?? null}
            isLoading={customerDetailQuery.isLoading}
            purchaseHistory={selectedCustomer?.purchaseHistory ?? []}
          />
        </div>
      </div>
      {quickPaymentDrawer}
      {isCashRegisterFlowOpen && quickPaymentCustomer ? (
        <CashRegisterFlowDrawer
          isOpen
          onClose={() => setCashRegisterFlowOpen(false)}
          onOpened={() => setCashRegisterFlowOpen(false)}
        />
      ) : null}
    </div>
  )
}

const CUSTOMER_PREMIUM_FEATURES = [
  {
    icon: Users,
    title: 'Lleva el control de lo que te deben',
    description:
      'Visualiza facilmente cuanto dinero tienes pendiente por cobrar y quienes te deben.',
  },
  {
    icon: History,
    title: 'Revisa el historial de cada cliente',
    description:
      'Consulta informacion de contacto, documentos, correos y direccion de cada cliente, todo desde un solo lugar.',
  },
  {
    icon: TrendingUp,
    title: 'Conoce el comportamiento de tus clientes',
    description:
      'Detecta patrones de pago y frecuencia de compras para tomar mejores decisiones de cobro.',
  },
  {
    icon: ReceiptText,
    title: 'Genera comprobantes de pago',
    description: 'Comparte recibos con tus clientes y deja todo bien registrado.',
  },
]

function CustomerPremiumModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell
      ariaLabelledBy="customer-premium-title"
      className={styles.premiumBackdrop}
      closeButtonClassName={styles.premiumCloseButton}
      closeLabel="Cerrar beneficios de clientes"
      isOpen
      panelClassName={styles.premiumModal}
      onClose={onClose}
    >
      <div className={styles.premiumIntro}>
        <h2 id="customer-premium-title" className={styles.premiumTitle}>
          Clientes premium, <span>control total en un solo lugar.</span>
        </h2>
        <p className={styles.premiumLead}>
          Registra deudas, envia recordatorios y manten todo bajo control.
        </p>
      </div>

      <div className={styles.premiumFeatures}>
        {CUSTOMER_PREMIUM_FEATURES.map((feature) => {
          const FeatureIcon = feature.icon

          return (
            <article key={feature.title} className={styles.premiumFeature}>
              <span className={styles.premiumIcon}>
                <FeatureIcon aria-hidden="true" />
              </span>
              <div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </div>
            </article>
          )
        })}
      </div>

      <button className={styles.premiumCta} type="button" onClick={onClose}>
        <Crown aria-hidden="true" />
        Quiero mi plan ya
      </button>
    </ModalShell>
  )
}
