import { Boxes, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getActiveBusinessRole } from '@/modules/auth/utils/get-active-business'
import { BakeryDailyOperationsPanel } from '@/modules/inventory/components/BakeryDailyOperationsPanel'
import { useInventoryCategoriesQuery, useInventoryMovementsQuery } from '@/modules/inventory/hooks/use-inventory-query'
import { useProductsQuery } from '@/modules/products/hooks/use-products-query'
import { routePaths } from '@/routes/route-paths'
import { RetailEmptyState } from '@/shared/components/retail/RetailEmptyState'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { WorkspaceBusinessTitle } from '@/shared/components/retail/WorkspaceBusinessTitle'
import retailStyles from '@/shared/components/retail/RetailUI.module.css'
import workspaceVisual from '@/shared/components/retail/WorkspaceVisual.module.css'
import { PageLoadingState } from '@/shared/components/states/PageLoadingState'
import { AppButton } from '@/shared/components/ui/AppButton'
import { isTeamManagementRole } from '@/shared/constants/user-roles'
import { useAppTranslation } from '@/shared/i18n/use-app-translation'

export function BakeryPage() {
  const role = useAuthSessionStore((state) => getActiveBusinessRole(state.user))
  const { languageCode } = useAppTranslation()
  const inEnglish = languageCode === 'en'
  const canManageInventory = isTeamManagementRole(role)
  const productsQuery = useProductsQuery()
  const categoriesQuery = useInventoryCategoriesQuery()
  const movementsQuery = useInventoryMovementsQuery()

  return (
    <RetailPageLayout
      headerClassName={`${workspaceVisual.hero} ${workspaceVisual.catalogHeader}`}
      title={<WorkspaceBusinessTitle>{inEnglish ? 'Bakery' : 'Panadería'}</WorkspaceBusinessTitle>}
      meta={inEnglish ? 'Manage dough batches, recipes and waste, and review your daily results.' : 'Registra mojes, preparaciones y merma. Consulta el cierre y los márgenes.'}
      actions={
        <Link className={`${retailStyles.buttonOutline} ${workspaceVisual.catalogAction}`} to={routePaths.inventory}>
          <Boxes aria-hidden="true" />
          {inEnglish ? 'View inventory' : 'Ver inventario'}
        </Link>
      }
    >
      {productsQuery.isLoading || categoriesQuery.isLoading ? (
        <PageLoadingState brand="business" layout="inline" title={inEnglish ? 'Loading bakery' : 'Cargando panadería'} />
      ) : (productsQuery.isError && !productsQuery.data) || (categoriesQuery.isError && !categoriesQuery.data) ? (
        <div role="alert">
          <RetailEmptyState
            title={inEnglish ? 'We could not load bakery data' : 'No pudimos cargar los productos de panadería'}
            action={<AppButton size="sm" variant="secondary" startIcon={<RefreshCw aria-hidden="true" />}
              onClick={() => void Promise.all([productsQuery.refetch(), categoriesQuery.refetch()])}>
              {inEnglish ? 'Try again' : 'Reintentar'}
            </AppButton>}
          />
        </div>
      ) : (
        <BakeryDailyOperationsPanel
          canManageInventory={canManageInventory}
          canOperateBakery={canManageInventory || role === 'STAFF'}
          products={productsQuery.data ?? []}
          categories={categoriesQuery.data ?? []}
          movements={movementsQuery.data ?? []}
          movementsLoading={movementsQuery.isLoading}
          movementsFailed={movementsQuery.isError}
          onRetryMovements={() => void movementsQuery.refetch()}
        />
      )}
    </RetailPageLayout>
  )
}
