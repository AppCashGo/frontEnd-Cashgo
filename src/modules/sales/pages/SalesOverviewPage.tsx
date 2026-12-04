import {
  BarChart3,
  CalendarDays,
  Eye,
  Plus,
  ReceiptText,
  Search,
  WalletCards,
} from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusiness } from '@/modules/auth/utils/get-active-business'
import {
  SalesBusinessMark,
  SalesCustomerAvatar,
  SalesPaymentIcon,
} from '@/modules/sales/components/SalesVisuals'
import { SaleDetailDrawer } from '@/modules/sales/components/SaleDetailDrawer'
import { CashRegisterFlowDrawer } from '@/modules/cash-register/components/CashRegisterFlowDrawer'
import { useCurrentCashRegisterQuery } from '@/modules/cash-register/hooks/use-cash-register-query'
import { useSalesHistoryQuery } from '@/modules/sales/hooks/use-sales-history-query'
import type {
  SalePaymentMethod,
  SalesHistoryStatus,
} from '@/modules/sales/types/sale'
import { routePaths } from '@/routes/route-paths'
import { RetailEmptyState } from '@/shared/components/retail/RetailEmptyState'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { RetailTableShell } from '@/shared/components/retail/RetailTableShell'
import { MetricCard } from '@/shared/components/ui/MetricCard'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import {
  COLLECTED_PAYMENT_METHOD_OPTIONS,
  getSharedPaymentMethodLabel,
} from '@/shared/payments/payment-methods'
import { toDateInputValue } from '@/shared/utils/date-input'
import { formatCurrency } from '@/shared/utils/format-currency'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './SalesOverviewPage.module.css'

type PeriodPreset = 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM'

function isValidPeriodDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && toDateInputValue(value) === value
}

function periodRange(preset: Exclude<PeriodPreset, 'CUSTOM'>) {
  const today = new Date()
  if (preset === 'TODAY') {
    const value = toDateInputValue(today)
    return { from: value, to: value }
  }
  if (preset === 'WEEK') {
    const start = new Date(today)
    const weekday = today.getDay()
    start.setDate(today.getDate() - (weekday === 0 ? 6 : weekday - 1))
    return { from: toDateInputValue(start), to: toDateInputValue(today) }
  }
  return {
    from: toDateInputValue(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toDateInputValue(today),
  }
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value))
}

const statusLabels: Record<SalesHistoryStatus, string> = {
  PAID: 'Pagada',
  PARTIAL: 'Parcial',
  PENDING: 'Pendiente',
  OVERDUE: 'Vencida',
  CANCELLED: 'Anulada',
}

export function SalesOverviewPage() {
  const navigate = useNavigate()
  const user = useAuthSessionStore((state) => state.user)
  const business = getActiveBusiness(user)
  const businessName = business?.businessName ?? user?.businessName
  const logoUrl = business?.logoUrl ?? user?.logoUrl
  const { saleId } = useParams<{ saleId?: string }>()
  const initialRange = useMemo(() => periodRange('TODAY'), [])
  const [preset, setPreset] = useState<PeriodPreset>('TODAY')
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [search, setSearch] = useState('')
  const [sellerUserId, setSellerUserId] = useState('')
  const [status, setStatus] = useState<'ALL' | SalesHistoryStatus>('ALL')
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod | ''>('')
  const [page, setPage] = useState(1)
  const [isCashRegisterOpen, setCashRegisterOpen] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<
    'NEW_SALE' | string | null
  >(null)
  const currentCashRegisterQuery = useCurrentCashRegisterQuery()
  const deferredSearch = useDeferredValue(search.trim())
  const hasFilters = Boolean(search || sellerUserId || status !== 'ALL' || paymentMethod)
  const invalidFrom = !isValidPeriodDate(from)
  const invalidTo = !isValidPeriodDate(to)
  const reversedRange = !invalidFrom && !invalidTo && from > to
  const periodError = invalidFrom || invalidTo
    ? 'Ingresa una fecha válida en ambos campos.'
    : reversedRange
      ? 'La fecha «Hasta» debe ser igual o posterior a «Desde».'
      : null
  const historyQuery = useSalesHistoryQuery({
    from,
    to,
    search: deferredSearch || undefined,
    sellerUserId: sellerUserId || undefined,
    status,
    paymentMethod,
    page,
    pageSize: 20,
  }, !periodError)
  const data = periodError ? undefined : historyQuery.data

  useEffect(() => {
    setPage(1)
  }, [deferredSearch, sellerUserId, status, paymentMethod, from, to])

  function clearFilters() {
    setSearch('')
    setSellerUserId('')
    setStatus('ALL')
    setPaymentMethod('')
    setPage(1)
  }

  function selectPreset(nextPreset: Exclude<PeriodPreset, 'CUSTOM'>) {
    const range = periodRange(nextPreset)
    setPreset(nextPreset)
    setFrom(range.from)
    setTo(range.to)
  }

  const methodTotals = new Map(
    (data?.summary.paymentMethods ?? []).map((item) => [
      item.method,
      item.amount,
    ]),
  )

  async function handleRegisterSale() {
    const session = await currentCashRegisterQuery.refetch()
    if (session.data) {
      navigate(routePaths.salesNew)
      return
    }

    setPendingNavigation('NEW_SALE')
    setCashRegisterOpen(true)
  }

  function resumePendingNavigation() {
    const destination = pendingNavigation
    setPendingNavigation(null)
    if (destination === 'NEW_SALE') {
      navigate(routePaths.salesNew)
    } else if (destination) {
      navigate(`${routePaths.sales}/${destination}`)
    }
  }

  return (
    <RetailPageLayout
      headerClassName={styles.hero}
      actions={
        <div className={styles.headerActions}>
          <Link
            className={styles.statisticsLink}
            to={`${routePaths.reports}?tab=sales`}
          >
            <BarChart3 /> Ver estadísticas
          </Link>
          <button
            className={styles.primaryLink}
            type="button"
            onClick={() => void handleRegisterSale()}
          >
            <Plus /> Registrar venta
          </button>
        </div>
      }
      bodyClassName={styles.body}
      meta={businessName}
      title={
        <span className={styles.brandTitle}>
          <SalesBusinessMark logoUrl={logoUrl} /> Ventas
        </span>
      }
    >
      <section className={styles.periodBar} aria-label="Período de ventas">
        <span className={styles.periodLabel}>
          <CalendarDays aria-hidden="true" /> Período
        </span>
        <div className={styles.presetButtons}>
          {(
            [
              ['TODAY', 'Hoy'],
              ['WEEK', 'Esta semana'],
              ['MONTH', 'Este mes'],
            ] as const
          ).map(([value, label]) => (
            <button
              aria-pressed={preset === value}
              className={styles.preset}
              key={value}
              type="button"
              onClick={() => selectPreset(value)}
            >
              {label}
            </button>
          ))}
          <button
            aria-pressed={preset === 'CUSTOM'}
            className={styles.preset}
            type="button"
            onClick={() => setPreset('CUSTOM')}
          >
            Personalizado
          </button>
        </div>
        {preset === 'CUSTOM' ? (
          <div className={styles.customDates}>
            <label>
              <span>Desde</span>
              <input
                aria-describedby={invalidFrom ? 'sales-period-error' : undefined}
                aria-invalid={invalidFrom}
                required
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <label>
              <span>Hasta</span>
              <input
                aria-describedby={invalidTo || reversedRange ? 'sales-period-error' : undefined}
                aria-invalid={invalidTo || reversedRange}
                required
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
          </div>
        ) : null}
        {periodError ? (
          <p className={styles.periodError} id="sales-period-error" role="alert">
            {periodError}
          </p>
        ) : null}
      </section>

      <div className={styles.salesWork}>
        <section className={styles.salesInsights} aria-labelledby="sales-insights-heading">
          <section className={styles.salesRollup}>
            <div className={styles.sectionHeading}>
              <BarChart3 aria-hidden="true" />
              <h2 id="sales-insights-heading">Resumen del período</h2>
            </div>
            <div className={styles.metricsGrid}>
              <MetricCard
                density="compact"
                label="Ventas totales"
                value={data ? formatCurrency(data.summary.salesTotal) : '—'}
                hint="Valor neto vendido en el período."
                tone="accent"
              />
              <MetricCard
                density="compact"
                label="Ganancias totales"
                value={data ? formatCurrency(data.summary.grossProfit) : '—'}
                hint="Utilidad bruta de las ventas del período."
                tone="success"
              />
              <MetricCard
                density="compact"
                label="N.º de ventas"
                value={data ? String(data.summary.salesCount) : '—'}
                hint="Ventas activas registradas."
              />
              <MetricCard
                density="compact"
                label="Cobrado"
                value={data ? formatCurrency(data.summary.collectedTotal) : '—'}
                hint="Pagado sobre las ventas del período."
              />
              <MetricCard
                density="compact"
                label="Por cobrar"
                value={data ? formatCurrency(data.summary.outstandingTotal) : '—'}
                hint="Saldo actual de esas ventas."
                tone={(data?.summary.outstandingTotal ?? 0) > 0 ? 'alert' : 'default'}
              />
            </div>
          </section>
          <section className={styles.paymentCard}>
            <div className={styles.sectionHeading}>
              <WalletCards aria-hidden="true" />
              <h2>Medios de pago</h2>
            </div>
            <dl className={styles.paymentGrid}>
              {COLLECTED_PAYMENT_METHOD_OPTIONS.map(({ value, label }) => (
                <div key={value}>
                  <SalesPaymentIcon method={value} />
                  <dt>{label}</dt>
                  <dd>
                    {data ? formatCurrency(methodTotals.get(value) ?? 0) : '—'}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </section>
        <section className={styles.historySection} aria-labelledby="sales-history-heading">
          <div className={styles.historyHeader}>
            <div className={styles.sectionHeading}>
              <ReceiptText aria-hidden="true" />
              <h2 id="sales-history-heading">Historial de ventas</h2>
            </div>
            {hasFilters ? (
              <button className={styles.clearFilters} type="button" onClick={clearFilters}>
                Limpiar filtros
              </button>
            ) : null}
          </div>
          <div className={styles.filters}>
            <label className={styles.filterField}>
              <span className={styles.filterLabel}>Buscar</span>
              <span className={styles.searchField}>
                <Search />
                <input
                  placeholder="Venta, cliente o vendedor…"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </span>
            </label>
            <label className={styles.filterField}>
              <span className={styles.filterLabel}>Vendedor</span>
              <SearchableSelect
                className={styles.filterSelect}
                value={sellerUserId}
                onChange={(event) => setSellerUserId(event.target.value)}
              >
                <option value="">Todos los vendedores</option>
                {(data?.facets.sellers ?? []).map((seller) => (
                  <option key={seller.id} value={seller.id}>
                    {seller.name}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className={styles.filterField}>
              <span className={styles.filterLabel}>Estado</span>
              <SearchableSelect
                className={styles.filterSelect}
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as 'ALL' | SalesHistoryStatus)
                }
              >
                <option value="ALL">Todos los estados</option>
                {Object.entries(statusLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className={styles.filterField}>
              <span className={styles.filterLabel}>Medio de pago</span>
              <SearchableSelect
                className={styles.filterSelect}
                value={paymentMethod}
                onChange={(event) =>
                  setPaymentMethod(event.target.value as SalePaymentMethod | '')
                }
              >
                <option value="">Todos los medios</option>
                <option value="CREDIT">Crédito</option>
                {COLLECTED_PAYMENT_METHOD_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </SearchableSelect>
            </label>
          </div>

          {historyQuery.isError ? (
            <div className={styles.error}>
              <strong>No pudimos cargar las ventas.</strong>
              <span>
                {getErrorMessage(historyQuery.error, 'Intenta nuevamente.')}
              </span>
              <button type="button" onClick={() => void historyQuery.refetch()}>
                Reintentar
              </button>
            </div>
          ) : null}

          <RetailTableShell
            isRefreshing={historyQuery.isFetching}
            title={
              data
                ? `${data.pagination.totalItems} ${data.pagination.totalItems === 1 ? 'venta' : 'ventas'}`
                : undefined
            }
          >
            <table aria-label="Ventas del período" className={styles.table} role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" scope="col">Venta</th>
                  <th role="columnheader" scope="col">Cliente</th>
                  <th role="columnheader" scope="col">Productos</th>
                  <th role="columnheader" scope="col">Vendedor</th>
                  <th role="columnheader" scope="col">Total</th>
                  <th role="columnheader" scope="col">Medio de pago</th>
                  <th role="columnheader" scope="col">Fecha y hora</th>
                  <th role="columnheader" scope="col">Estado</th>
                  <th role="columnheader" scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {(data?.items ?? []).map((sale) => (
                  <tr key={sale.id} role="row">
                    <td role="cell" data-label="Venta">
                      <strong>{sale.saleNumber}</strong>
                      {sale.invoice ? (
                        <small>{sale.invoice.documentNumber}</small>
                      ) : null}
                      {sale.sandboxInvoiceNumber && (
                        <small>
                          <a href={`${routePaths.billing}?sandboxSale=${sale.id}`}>
                            {sale.sandboxInvoiceNumber}
                          </a>
                        </small>
                      )}
                    </td>
                    <td role="cell" data-label="Cliente">
                      <span className={styles.customerCell}>
                        {sale.customer ? (
                            <SalesCustomerAvatar name={sale.customer.name} avatarUrl={sale.customer.avatarUrl} />
                        ) : null}
                        <strong>
                          {sale.customer?.name ?? 'Venta de mostrador'}
                        </strong>
                      </span>
                    </td>
                    <td role="cell" data-label="Productos">
                      {sale.itemCount}{' '}
                      {sale.itemCount === 1 ? 'producto' : 'productos'}
                    </td>
                    <td role="cell" data-label="Vendedor">
                      {sale.seller?.name ?? 'Sin asignar'}
                    </td>
                    <td role="cell" data-label="Total">
                      <strong>{formatCurrency(sale.total)}</strong>
                      {Boolean(sale.adjustedAmount) && (
                        <small>
                          {sale.status === 'CANCELLED' ? 'Anulado' : 'Devuelto'}{' '}
                          {formatCurrency(sale.adjustedAmount ?? 0)}
                        </small>
                      )}
                      {sale.balance > 0 ? (
                        <small>Saldo {formatCurrency(sale.balance)}</small>
                      ) : null}
                    </td>
                    <td role="cell" data-label="Medio de pago">
                      <span className={styles.methodCell}>
                        {sale.paymentMethods.map((method) => (
                          <span key={method}>
                            <SalesPaymentIcon method={method} />{' '}
                            {getSharedPaymentMethodLabel(method)}
                          </span>
                        ))}
                        {!sale.paymentMethods.length ? 'Sin pago' : null}
                      </span>
                    </td>
                    <td role="cell" data-label="Fecha y hora">
                      {formatDateTime(sale.saleDate)}
                    </td>
                    <td role="cell" data-label="Estado">
                      <span
                        className={`${styles.status} ${styles[`status${sale.status}`]}`}
                      >
                        {statusLabels[sale.status]}
                      </span>
                    </td>
                    <td role="cell" data-label="Acciones">
                      <button
                        className={styles.viewButton}
                        type="button"
                        onClick={() => navigate(`${routePaths.sales}/${sale.id}`)}
                      >
                        <Eye aria-hidden="true" /> Ver detalle
                      </button>
                    </td>
                  </tr>
                ))}
                {data?.items.length === 0 && !historyQuery.isError ? (
                  <tr role="row">
                    <td colSpan={9} role="cell">
                      <RetailEmptyState
                        title="No hay ventas para mostrar"
                        description="Cambia el período o los filtros para consultar otros registros."
                      />
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </RetailTableShell>

          {(data?.pagination.totalPages ?? 0) > 1 ? (
            <div className={styles.pagination}>
              <button
                disabled={page <= 1}
                type="button"
                onClick={() => setPage((current) => current - 1)}
              >
                Anterior
              </button>
              <span>
                Página {page} de {data?.pagination.totalPages}
              </span>
              <button
                disabled={page >= (data?.pagination.totalPages ?? 1)}
                type="button"
                onClick={() => setPage((current) => current + 1)}
              >
                Siguiente
              </button>
            </div>
          ) : null}
        </section>
      </div>

      <SaleDetailDrawer
        saleId={saleId ?? null}
        onCashSessionRequired={() => {
          if (!saleId) return
          setPendingNavigation(saleId)
          navigate(routePaths.sales)
          setCashRegisterOpen(true)
        }}
        onClose={() => navigate(routePaths.sales)}
      />
      <CashRegisterFlowDrawer
        isOpen={isCashRegisterOpen}
        onClose={() => setCashRegisterOpen(false)}
        onOpened={resumePendingNavigation}
      />
    </RetailPageLayout>
  )
}
