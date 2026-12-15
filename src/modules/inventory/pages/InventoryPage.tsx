import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusinessCategory } from '@/modules/auth/utils/get-active-business'
import { isTeamManagementRole } from '@/shared/constants/user-roles'
import { useDeferredValue, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { InventoryAdjustmentPanel } from '@/modules/inventory/components/InventoryAdjustmentPanel'
import { InventoryFiltersBar } from '@/modules/inventory/components/InventoryFiltersBar'
import { InventoryLowStockPanel } from '@/modules/inventory/components/InventoryLowStockPanel'
import { InventoryMovementsTable } from '@/modules/inventory/components/InventoryMovementsTable'
import { RetailInventoryWorkspace } from '@/modules/inventory/components/RetailInventoryWorkspace'
import {
  useCreateInventoryAdjustmentMutation,
  useInventoryMovementsQuery,
  useInventoryLowStockQuery,
} from '@/modules/inventory/hooks/use-inventory-query'
import type {
  InventoryAdjustmentInput,
  InventoryMovementFilters,
} from '@/modules/inventory/types/inventory'
import { filterInventoryMovements } from '@/modules/inventory/utils/filter-inventory-movements'
import { useProductsQuery } from '@/modules/products/hooks/use-products-query'
import { routePaths } from '@/routes/route-paths'
import { useBusinessNavigationPreset } from '@/shared/hooks/use-business-navigation-preset'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './InventoryPage.module.css'

const defaultFilters: InventoryMovementFilters = {
  type: 'ALL',
  startDate: '',
  endDate: '',
}

export function InventoryPage() {
  const navigationPreset = useBusinessNavigationPreset()
  const businessCategory = useAuthSessionStore((state) => getActiveBusinessCategory(state.user))
  const { hash, search } = useLocation()
  const bakeryTab = new URLSearchParams(search).get('bakeryTab')

  if (businessCategory === 'bakery_pastry' && (bakeryTab !== null || hash === '#bakery-operations')) {
    const bakerySearch = bakeryTab ? new URLSearchParams({ bakeryTab }).toString() : ''
    return <Navigate replace to={{ pathname: routePaths.bakery, search: bakerySearch }} />
  }

  return navigationPreset === 'retail' ? <RetailInventoryWorkspace /> : <InventoryMovementsWorkspace />
}

function InventoryMovementsWorkspace() {
  const canManageInventory = useAuthSessionStore((state) => isTeamManagementRole(state.user?.role))
  const [filters, setFilters] = useState<InventoryMovementFilters>(defaultFilters)
  const deferredFilters = useDeferredValue(filters)
  const inventoryMovementsQuery = useInventoryMovementsQuery()
  const inventoryLowStockQuery = useInventoryLowStockQuery()
  const productsQuery = useProductsQuery()
  const createInventoryAdjustmentMutation = useCreateInventoryAdjustmentMutation()
  const movements = inventoryMovementsQuery.data ?? []
  const lowStockAlerts = inventoryLowStockQuery.data ?? []
  const products = productsQuery.data ?? []
  const visibleMovements = filterInventoryMovements(movements, deferredFilters)
  const movementsToday = movements.filter((movement) => {
    const movementDate = new Date(movement.createdAt)
    const today = new Date()

    return movementDate.toDateString() === today.toDateString()
  }).length
  const distinctProducts = new Set(movements.map((movement) => movement.productId))
  const adjustmentMovements = movements.filter(
    (movement) => movement.type === 'ADJUSTMENT',
  ).length

  async function handleSubmitAdjustment(input: InventoryAdjustmentInput) {
    await createInventoryAdjustmentMutation.mutateAsync(input)
  }

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Inventory workspace</p>
          <h2 className={styles.title}>
            Keep stock movements auditable, filtered and easy to adjust.
          </h2>
          <p className={styles.description}>
            Review the movement trail, narrow the feed by type or date and post
            manual adjustments from a single responsive inventory screen.
          </p>
        </div>

        <div className={styles.heroStats}>
          <div className={styles.heroStat}>
            <span className={styles.heroStatLabel}>Total movements</span>
            <strong className={styles.heroStatValue}>
              {movements.length.toString()}
            </strong>
          </div>

          <div className={styles.heroStat}>
            <span className={styles.heroStatLabel}>Movements today</span>
            <strong className={styles.heroStatValue}>
              {movementsToday.toString()}
            </strong>
          </div>

          <div className={styles.heroStat}>
            <span className={styles.heroStatLabel}>Affected products</span>
            <strong className={styles.heroStatValue}>
              {distinctProducts.size.toString()}
            </strong>
          </div>

          <div className={styles.heroStat}>
            <span className={styles.heroStatLabel}>Manual adjustments</span>
            <strong className={styles.heroStatValue}>
              {adjustmentMovements.toString()}
            </strong>
          </div>
        </div>
      </section>

      <InventoryFiltersBar
        endDate={filters.endDate}
        movementType={filters.type}
        startDate={filters.startDate}
        totalCount={movements.length}
        visibleCount={visibleMovements.length}
        onClearFilters={() => setFilters(defaultFilters)}
        onEndDateChange={(value) => {
          setFilters((currentFilters) => ({
            ...currentFilters,
            endDate: value,
          }))
        }}
        onMovementTypeChange={(value) => {
          setFilters((currentFilters) => ({
            ...currentFilters,
            type: value,
          }))
        }}
        onStartDateChange={(value) => {
          setFilters((currentFilters) => ({
            ...currentFilters,
            startDate: value,
          }))
        }}
      />

      <div className={styles.workspace}>
        <div className={styles.primaryColumn}>
          <InventoryMovementsTable
            errorMessage={
              inventoryMovementsQuery.isError
                ? getErrorMessage(
                    inventoryMovementsQuery.error,
                    'Unable to load the inventory movements right now. Please try again.',
                  )
                : null
            }
            isLoading={inventoryMovementsQuery.isLoading}
            isRefreshing={
              inventoryMovementsQuery.isFetching &&
              !inventoryMovementsQuery.isLoading
            }
            movements={visibleMovements}
            totalCount={movements.length}
            onRetry={() => {
              void inventoryMovementsQuery.refetch()
            }}
          />
        </div>

        <aside className={styles.secondaryColumn}>
          {canManageInventory ? (
          <InventoryAdjustmentPanel
            isSubmitting={createInventoryAdjustmentMutation.isPending}
            products={products.filter((product) => product.inventoryBehavior !== 'MADE_TO_ORDER')}
            submitErrorMessage={
              productsQuery.isError
                ? getErrorMessage(
                    productsQuery.error,
                    'No pudimos cargar productos para ajustes manuales.',
                  )
                : null
            }
            onSubmit={handleSubmitAdjustment}
          />
          ) : null}

          <InventoryLowStockPanel
            alerts={lowStockAlerts}
            errorMessage={
              inventoryLowStockQuery.isError
                ? getErrorMessage(
                    inventoryLowStockQuery.error,
                    'Unable to load current low-stock alerts.',
                  )
                : null
            }
            isLoading={inventoryLowStockQuery.isLoading}
          />
        </aside>
      </div>
    </div>
  )
}
