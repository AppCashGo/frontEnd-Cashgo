import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  Boxes,
  CalendarCheck2,
  ChefHat,
  CircleDollarSign,
  ClipboardList,
  FileDown,
  History,
  LockKeyhole,
  PackageCheck,
  Sparkles,
  TrendingUp,
  Wheat,
} from 'lucide-react'
import { BakeryRecipeDrawer } from '@/modules/inventory/components/BakeryRecipeDrawer'
import { BakeryPreparationDrawer } from '@/modules/inventory/components/BakeryPreparationDrawer'
import { BakeryWastePanel } from '@/modules/inventory/components/BakeryWastePanel'
import { BakeryBatchesPanel } from '@/modules/inventory/components/BakeryBatchesPanel'
import {
  useProductRecipesQuery,
  useProductionPlanQuery,
  useBakeryDailySummaryQuery,
  useBakeryCostAnalysisQuery,
} from '@/modules/inventory/hooks/use-inventory-query'
import type { BakeryCostStatus, BakeryDailyProductStatus, InventoryMovement, ProductRecipe } from '@/modules/inventory/types/inventory'
import type { Product } from '@/modules/products/types/product'
import { getProductAvailabilityLabel } from '@/modules/products/utils/product-sale-availability'
import { AppButton } from '@/shared/components/ui/AppButton'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { formatCurrency } from '@/shared/utils/format-currency'
import { formatDateTime } from '@/shared/utils/format-date-time'
import { downloadWorkbook } from '@/shared/utils/download-workbook'
import styles from './BakeryDailyOperationsPanel.module.css'

type Operation = 'PLAN' | 'MOJES' | 'WASTE' | 'RECIPES' | 'CLOSE' | 'COSTS'

const operations = new Set<Operation>([
  'PLAN',
  'MOJES',
  'WASTE',
  'RECIPES',
  'CLOSE',
  'COSTS',
])

function getOperationFromSearch(value: string | null): Operation {
  if (value === 'PRODUCTION') return 'RECIPES'
  return value && operations.has(value as Operation) ? (value as Operation) : 'PLAN'
}

type Props = {
  canManageInventory: boolean
  canOperateBakery: boolean
  movements: InventoryMovement[]
  movementsLoading: boolean
  movementsFailed: boolean
  onRetryMovements: () => void
  products: Product[]
}

const businessDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function getBusinessDate() {
  return businessDate.format(new Date())
}

function getAuthorizedOperation(requested: Operation, canManageInventory: boolean, canOperateBakery: boolean): Operation {
  if (requested === 'WASTE' && !canOperateBakery) return 'PLAN'
  if (requested === 'RECIPES' && !canOperateBakery && !canManageInventory) return 'PLAN'
  if ((requested === 'COSTS' || requested === 'MOJES') && !canManageInventory) return 'PLAN'
  return requested
}

function getCloseStatus(status: BakeryDailyProductStatus) {
  const statuses = {
    NO_ACTIVITY: { label: 'Sin movimiento', detail: 'No registró producción, ventas ni merma.', className: styles.statusNeutral },
    BALANCED: { label: 'En equilibrio', detail: 'La producción y las salidas están dentro de un rango saludable.', className: styles.statusBalanced },
    SELLING_WELL: { label: 'Buena salida', detail: 'Se vendió la mayor parte de lo producido.', className: styles.statusGood },
    OVERPRODUCTION: { label: 'Revisar producción', detail: 'Quedó más producto del esperado frente a las ventas.', className: styles.statusWarning },
    WASTE_ALERT: { label: 'Merma alta', detail: 'Conviene revisar cantidades o manipulación del producto.', className: styles.statusDanger },
    SOLD_FROM_STOCK: { label: 'Ventas de inventario previo', detail: 'Se vendieron productos que ya estaban en inventario.', className: styles.statusInfo },
  }
  return statuses[status]
}

function formatInventoryChange(change: number) {
  if (change === 0) return 'Sin cambio'
  return `${Math.abs(change).toLocaleString('es-CO')} ${change < 0 ? 'menos' : 'más'}`
}

function getCostStatus(status: BakeryCostStatus) {
  const statuses = {
    NO_RECIPE: { label: 'Sin receta', detail: 'Configura la receta para calcular el costo real.', className: styles.statusWarning },
    NO_COST: { label: 'Sin costo', detail: 'Registra un costo para medir la rentabilidad.', className: styles.statusNeutral },
    BELOW_COST: { label: 'Genera pérdida', detail: 'El precio no alcanza a cubrir el costo estimado.', className: styles.statusDanger },
    LOW_MARGIN: { label: 'Margen bajo', detail: 'El margen es menor al 30%. Revisa precio o costos.', className: styles.statusWarning },
    HEALTHY: { label: 'Margen saludable', detail: 'El precio cubre el costo con un margen adecuado.', className: styles.statusGood },
  }
  return statuses[status]
}

function RecipeProductList({ products, recipes, onSelect }: {
  products: Product[]
  recipes: Map<string, ProductRecipe>
  onSelect: (productId: string) => void
}) {
  return (
    <div className={styles.recipeList}>
      {products.map((product) => {
        const recipe = recipes.get(product.id)
        return (
          <button key={product.id} type="button" onClick={() => onSelect(product.id)}>
            <span className={recipe ? styles.recipeReadyIcon : styles.recipePendingIcon}>
              {recipe ? <Wheat aria-hidden="true" /> : <ChefHat aria-hidden="true" />}
            </span>
            <span>
              <strong>{product.name}</strong>
              <small>{recipe ? `${recipe.ingredients.length} insumos` : 'Sin receta'} · {getProductAvailabilityLabel(product)}</small>
              {recipe ? <small>Última edición: {recipe.updatedByUser?.name ?? 'Sin usuario registrado'} · {formatDateTime(recipe.updatedAt)}</small> : null}
            </span>
            <b>{recipe ? 'Editar' : 'Crear receta'}</b>
          </button>
        )
      })}
    </div>
  )
}

export function BakeryDailyOperationsPanel({
  canManageInventory, canOperateBakery, movements, movementsLoading, movementsFailed, onRetryMovements, products,
}: Props) {
  const [searchParams] = useSearchParams()
  const requestedOperation = getOperationFromSearch(searchParams.get('bakeryTab'))
  const [operation, setOperation] = useState<Operation>(() => getAuthorizedOperation(requestedOperation, canManageInventory, canOperateBakery))
  const [isExportingClose, setIsExportingClose] = useState(false)
  const [closeExportError, setCloseExportError] = useState<string | null>(null)
  const [recipeProductId, setRecipeProductId] = useState<string | null>(null)
  const [preparationProductId, setPreparationProductId] = useState<string | null>(null)
  const [preparationNotice, setPreparationNotice] = useState<string | null>(null)
  const [closeDate, setCloseDate] = useState(getBusinessDate)
  const [costHistoryDays, setCostHistoryDays] = useState(7)
  const [indirectCostPerUnit, setIndirectCostPerUnit] = useState('0')
  const [targetMarginPercent, setTargetMarginPercent] = useState('35')
  const recipesQuery = useProductRecipesQuery()
  const planQuery = useProductionPlanQuery(1)
  const dailySummaryQuery = useBakeryDailySummaryQuery(closeDate)
  const costAnalysisQuery = useBakeryCostAnalysisQuery(costHistoryDays, canManageInventory)
  const recipeProducts = products.filter((product) => product.isActive && product.productType !== 'VARIANT_PARENT')
  const preparedProducts = recipeProducts.filter((product) => product.inventoryBehavior === 'MADE_TO_ORDER')
  const producedProducts = recipeProducts.filter((product) => product.inventoryBehavior === 'PRODUCED')
  const recipes = new Map(recipesQuery.data?.map((recipe) => [recipe.productId, recipe]))
  const individualPreparations = producedProducts.filter((product) => recipes.has(product.id))
  const availableRecipeProducts = producedProducts.filter((product) => !recipes.has(product.id))
  const preparationProduct = producedProducts.find((product) => product.id === preparationProductId)
  const preparationRecipe = preparationProduct ? recipes.get(preparationProduct.id) : undefined
  const recipeProduct = recipeProducts.find((product) => product.id === recipeProductId &&
    (product.inventoryBehavior === 'MADE_TO_ORDER' || product.inventoryBehavior === 'PRODUCED')) ?? null
  const recipe = recipeProduct ? recipes.get(recipeProduct.id) ?? null : null
  const today = getBusinessDate()
  const todayMovements = movements.filter((movement) => businessDate.format(new Date(movement.createdAt)) === today)
  const todayWaste = todayMovements.filter((movement) => movement.type === 'WASTE_OUT' || movement.type === 'DAMAGED_OUT')
  const closeAuditMovements = movements
    .filter((movement) => businessDate.format(new Date(movement.createdAt)) === closeDate)
    .filter((movement) => ['PRODUCTION_IN', 'WASTE_OUT', 'DAMAGED_OUT', 'ADJUSTMENT'].includes(movement.type))
    .slice(0, 8)
  const summary = {
    produced: todayMovements.filter((movement) => movement.type === 'PRODUCTION_IN').reduce((total, movement) => total + Math.abs(movement.quantity), 0),
    sold: todayMovements.filter((movement) => movement.type === 'SALE_OUT').reduce((total, movement) => total + Math.abs(movement.quantity), 0),
  }
  const plan = planQuery.data
  const suggestedProducts = plan?.products.filter((product) => product.suggestedProduction > 0) ?? []

  useEffect(() => {
    setOperation(getAuthorizedOperation(requestedOperation, canManageInventory, canOperateBakery))
  }, [canManageInventory, canOperateBakery, requestedOperation])

  function selectOperation(nextOperation: Operation) {
    setOperation(nextOperation)
    setPreparationNotice(null)
  }

  async function downloadDailyClose() {
    const summary = dailySummaryQuery.data
    if (!summary) return
    setCloseExportError(null)
    setIsExportingClose(true)
    try {
      await downloadWorkbook({
        title: `Cierre de panadería · ${closeDate}`,
        filename: `cierre-panaderia-${closeDate}.xlsx`,
        headers: ['Producto', 'Elaborados', 'Vendidos netos', 'Devueltos', 'Merma', 'Existencias actuales', 'Cambio de inventario', 'Estado'],
        rows: summary.products.map((product) => [
          product.name, product.produced, product.sold, product.returned,
          product.waste, product.stock, product.netDailyFlow, getCloseStatus(product.status).label,
        ]),
        formats: { 1: 'number', 2: 'number', 3: 'number', 4: 'number', 5: 'number', 6: 'number' },
        totals: ['Totales', summary.totals.produced, summary.totals.sold, summary.totals.returned,
          summary.totals.waste, '', summary.totals.netDailyFlow, `Merma ${summary.totals.wasteRate}%`],
      })
    } catch {
      setCloseExportError('No pudimos descargar el cierre en Excel.')
    } finally {
      setIsExportingClose(false)
    }
  }

  return (
    <section className={styles.panel}>
      <div className={styles.heading}>
        <div className={styles.headingCopy}>
          <span className={styles.headingIcon}><ChefHat aria-hidden="true" /></span>
          <div>
            <p className={styles.eyebrow}>Control de panadería</p>
            <h3>Producción, recetas e insumos</h3>
            <p>Calcula qué producir y descuenta ingredientes sin registrar compras ficticias.</p>
          </div>
        </div>
        <div className={styles.summary}>
          <span><PackageCheck aria-hidden="true" /><strong>{summary.produced}</strong><small>producidas hoy</small></span>
          <span><TrendingUp aria-hidden="true" /><strong>{summary.sold}</strong><small>vendidas hoy</small></span>
          <span><AlertTriangle aria-hidden="true" /><strong>{movementsFailed || movementsLoading ? '—' : todayWaste.length}</strong><small>{todayWaste.length === 1 ? 'registro de merma hoy' : 'registros de merma hoy'}</small></span>
        </div>
      </div>

      <div className={styles.tabs} role="tablist" aria-label="Operación de panadería">
        <button className={operation === 'PLAN' ? styles.activeTab : undefined} type="button" onClick={() => selectOperation('PLAN')}><Sparkles aria-hidden="true" /> Plan sugerido</button>
        {canManageInventory ? <button className={operation === 'MOJES' ? styles.activeTab : undefined} type="button" onClick={() => selectOperation('MOJES')}><Wheat aria-hidden="true" /> Mojes</button> : null}
        {canOperateBakery ? <button className={operation === 'WASTE' ? styles.activeTab : undefined} type="button" onClick={() => selectOperation('WASTE')}><AlertTriangle aria-hidden="true" /> Merma</button> : null}
        {canManageInventory || canOperateBakery ? <button className={operation === 'RECIPES' ? styles.activeTab : undefined} type="button" onClick={() => selectOperation('RECIPES')}><ClipboardList aria-hidden="true" /> Recetas</button> : null}
        <button className={operation === 'CLOSE' ? styles.activeTab : undefined} type="button" onClick={() => selectOperation('CLOSE')}><CalendarCheck2 aria-hidden="true" /> Cierre diario</button>
        {canManageInventory ? (<button className={operation === 'COSTS' ? styles.activeTab : undefined} type="button" onClick={() => selectOperation('COSTS')}><CircleDollarSign aria-hidden="true" /> Rentabilidad</button>) : null}
      </div>

      {!canOperateBakery ? <div className={styles.readOnlyNotice}><LockKeyhole aria-hidden="true" /><span><strong>Consulta habilitada</strong><small>Tu rol puede revisar planes y cierres. La producción, merma y recetas requieren permisos operativos.</small></span></div> : null}

      {operation === 'MOJES' && canManageInventory ? <BakeryBatchesPanel products={products} /> : null}

      {operation === 'PLAN' ? (
        <div className={styles.planWorkspace}>
          <div className={styles.sectionIntro}>
            <div><strong>Necesidad estimada para hoy</strong><span>Pronóstico inteligente con {plan?.historyDays ?? 28} días de historia, días de semana comparables, merma, pedidos pendientes y stock de seguridad.</span></div>
            {canOperateBakery && suggestedProducts.length > 0 ? <button type="button" onClick={() => selectOperation('RECIPES')}>Ir a Recetas</button> : null}
          </div>
          {planQuery.isLoading ? <p className={styles.empty}>Calculando el plan de producción…</p> : null}
          {planQuery.isError ? <p className={styles.feedback}>No pudimos calcular el plan. Intenta actualizar la página.</p> : null}
          {plan && suggestedProducts.length === 0 ? (
            <div className={styles.readyState}><PackageCheck aria-hidden="true" /><div><strong>Inventario suficiente</strong><span>Con las ventas recientes no hace falta producir más unidades por ahora.</span></div></div>
          ) : null}
          <div className={styles.planGrid}>
            {(plan?.products ?? []).map((product) => (
              <article className={styles.planCard} key={product.productId}>
                <div className={styles.planCardTop}><span>{product.hasRecipe ? <Wheat aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}</span><small>{product.confidence === 'HIGH' ? 'Confianza alta' : product.confidence === 'MEDIUM' ? 'Confianza media' : 'Poca historia'}</small></div>
                <strong>{product.name}</strong>
                <div className={styles.planNumbers}>
                  <span><small>Stock</small><b>{product.stock}</b></span>
                  <span><small>Demanda prevista</small><b>{product.forecastDemand}</b></span>
                  <span className={styles.suggestion}><small>Producir</small><b>{product.suggestedProduction}</b></span>
                </div>
                <div className={styles.planBreakdown}>
                  <span><small>Mismo día</small><b>{product.weekdayAverageDailySales}</b></span>
                  <span><small>Seguridad</small><b>+{product.safetyStock}</b></span>
                  <span><small>Merma</small><b>+{product.wasteBuffer}</b></span>
                  <span><small>Pedidos</small><b>+{product.pendingDemand}</b></span>
                </div>
                <p className={styles.planExplanation}>{product.comparableDays} días comparables · promedio general {product.generalAverageDailySales}/día{product.hasRecipe ? '' : ' · configura la receta para descontar insumos'}</p>
              </article>
            ))}
          </div>
          {plan?.ingredients.length ? (
            <div className={styles.ingredientSummary}>
              <div className={styles.sectionIntro}><div><strong>Insumos para el plan</strong><span>Cantidades totales necesarias para las recetas configuradas.</span></div></div>
              <div className={styles.ingredientList}>
                {plan.ingredients.map((ingredient) => (
                  <div className={ingredient.missing > 0 ? styles.missingIngredient : undefined} key={ingredient.productId}>
                    <span><strong>{ingredient.name}</strong><small>Disponible: {ingredient.stock} {ingredient.unit.toLowerCase()}</small></span>
                    <span><b>{ingredient.required}</b> requeridos{ingredient.missing > 0 ? <em>Faltan {ingredient.missing}</em> : <em>Completo</em>}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {operation === 'RECIPES' ? (
        <div className={styles.recipeWorkspace}>
          <div className={styles.sectionIntro}>
            <div><strong>Preparaciones por porciones</strong><span>Registra lo que rindió cada olla o tanda y consulta las porciones que quedan.</span></div>
            {canManageInventory ? <AppButton size="sm" startIcon={<Wheat aria-hidden="true" />} onClick={() => selectOperation('MOJES')}>Ir a Mojes</AppButton> : null}
          </div>
          {recipesQuery.isLoading ? <p role="status" className={styles.empty}>Cargando recetas…</p> : null}
          {recipesQuery.isError ? <p role="alert" className={styles.feedback}>No pudimos cargar las recetas. <AppButton size="sm" variant="secondary" onClick={() => void recipesQuery.refetch()}>Reintentar</AppButton></p> : null}
          {preparationNotice ? <p role="status" className={styles.feedback}>{preparationNotice}</p> : null}
          {recipesQuery.isSuccess && individualPreparations.length === 0 ? <p className={styles.empty}>Aquí aparecerán las preparaciones que tengan una receta por cantidades.</p> : null}
          <div className={styles.recipeList}>
            {individualPreparations.map((product) => (
              <article className={styles.preparationCard} key={product.id}>
                <div><strong>{product.name}</strong><small>{product.stock} porciones disponibles</small></div>
                <div className={styles.preparationActions}>
                  {canManageInventory ? <AppButton size="sm" variant="secondary" aria-label={`Editar receta de ${product.name}`} onClick={() => setRecipeProductId(product.id)}>Editar receta</AppButton> : null}
                  {canOperateBakery ? <AppButton size="sm" aria-label={`Registrar olla o tanda de ${product.name}`} onClick={() => {
                    setPreparationNotice(null)
                    setPreparationProductId(product.id)
                  }}>Registrar olla o tanda</AppButton> : null}
                </div>
              </article>
            ))}
          </div>
          {canManageInventory && recipesQuery.isSuccess && availableRecipeProducts.length > 0 ? (
            <details className={styles.preparationSetup}>
              <summary>Agregar receta por cantidades</summary>
              <SearchableSelect aria-label="Producto para la receta por cantidades" value="" onChange={(event) => {
                if (event.target.value) setRecipeProductId(event.target.value)
              }}>
                <option value="">Selecciona un producto</option>
                {availableRecipeProducts.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </SearchableSelect>
            </details>
          ) : null}
          {canManageInventory ? (
            <>
              <div className={styles.sectionIntro}>
                <div><strong>Recetas de preparaciones al momento</strong><span>Consulta cuántas puedes preparar. CashGo descuenta sus ingredientes al registrar la venta.</span></div>
              </div>
              {preparedProducts.length === 0
                ? <p className={styles.empty}>Crea un producto con la opción «Lo preparamos cuando lo piden» para configurar su receta aquí.</p>
                : <RecipeProductList products={preparedProducts} recipes={recipes} onSelect={setRecipeProductId} />}
            </>
          ) : null}
        </div>
      ) : null}

      {operation === 'CLOSE' ? (
        <div className={styles.closeWorkspace}>
          <div className={styles.closeToolbar}>
            <div><strong>Resumen del día</strong><span>Revisa la actividad de la fecha seleccionada y las existencias actuales de cada producto.</span></div>
            <div className={styles.closeActions}>
              <label><span>Fecha</span><input aria-label="Fecha del cierre diario" max={getBusinessDate()} type="date" value={closeDate} onChange={(event) => setCloseDate(event.target.value)} /></label>
              <button disabled={!dailySummaryQuery.data || isExportingClose} type="button" onClick={() => void downloadDailyClose()}><FileDown aria-hidden="true" /> {isExportingClose ? 'Preparando Excel…' : 'Descargar Excel'}</button>
            </div>
          </div>
          {dailySummaryQuery.isLoading ? <p className={styles.empty}>Preparando el cierre del día…</p> : null}
          {dailySummaryQuery.isError ? <p className={styles.feedback}>No pudimos preparar el cierre. Intenta actualizar la página.</p> : null}
          {closeExportError && <p className={styles.feedback} role="alert">{closeExportError}</p>}
          {dailySummaryQuery.data ? (
            <>
              <div className={styles.closeMetrics}>
                <article><PackageCheck aria-hidden="true" /><span><small>Elaborados</small><strong>{dailySummaryQuery.data.totals.produced}</strong></span></article>
                <article><TrendingUp aria-hidden="true" /><span><small>Vendidos netos</small><strong>{dailySummaryQuery.data.totals.sold}</strong></span></article>
                <article><AlertTriangle aria-hidden="true" /><span><small>Merma</small><strong>{dailySummaryQuery.data.totals.waste}</strong></span></article>
                <article><Boxes aria-hidden="true" /><span><small>Cambio de inventario</small><strong>{formatInventoryChange(dailySummaryQuery.data.totals.netDailyFlow)}</strong></span></article>
              </div>
              <p className={styles.closeExplanation}><strong>Cambio de inventario</strong> = elaborados − vendidos netos de devoluciones − merma. Los ajustes manuales se muestran en el historial de abajo.</p>
              {dailySummaryQuery.data.products.some((product) => product.produced || product.sold || product.waste) ? (
                <div className={styles.closeProductList}>
                  {dailySummaryQuery.data.products.filter((product) => product.produced || product.sold || product.waste).map((product) => {
                    const status = getCloseStatus(product.status)
                    return (
                      <article key={product.productId}>
                        <div className={styles.closeProductHeading}><span><strong>{product.name}</strong><small>Existencias actuales <b>{product.stock.toLocaleString('es-CO')}</b></small></span><em className={status.className}>{status.label}</em></div>
                        <div className={styles.closeProductNumbers}>
                          <span><small>Elaborados</small><b>{product.produced}</b></span>
                          <span><small>Vendidos netos</small><b>{product.sold}</b></span>
                          <span><small>Merma</small><b>{product.waste}</b></span>
                          <span><small>Cambio de inventario</small><b>{formatInventoryChange(product.netDailyFlow)}</b></span>
                        </div>
                        <p>{status.detail}</p>
                      </article>
                    )
                  })}
                </div>
              ) : <div className={styles.readyState}><CalendarCheck2 aria-hidden="true" /><div><strong>Aún no hay actividad para cerrar</strong><span>Cuando registres producción, ventas o merma aparecerá aquí el resumen del día.</span></div></div>}
              {closeDate === getBusinessDate() ? (
                <div className={styles.tomorrowCard}>
                  <span><Sparkles aria-hidden="true" /></span>
                  <div><strong>Preparación para mañana</strong><p>{suggestedProducts.length ? `${suggestedProducts.length} ${suggestedProducts.length === 1 ? 'producto necesita' : 'productos necesitan'} producción según ventas e inventario. Revisa el Plan sugerido antes de iniciar.` : 'El inventario actual cubre la demanda estimada. No hace falta programar producción adicional por ahora.'}</p></div>
                  <button type="button" onClick={() => selectOperation('PLAN')}>Ver plan</button>
                </div>
              ) : null}
              <div className={styles.auditTrail}>
                <div className={styles.auditHeading}><History aria-hidden="true" /><span><strong>Historial de producción, merma y ajustes</strong><small>Movimientos recientes de la fecha seleccionada.</small></span></div>
                {closeAuditMovements.length ? <div className={styles.auditList}>{closeAuditMovements.map((movement) => <article key={movement.id}><span><strong>{movement.product.name}</strong><small>{formatDateTime(movement.createdAt)}</small></span><span><b>{movement.type === 'PRODUCTION_IN' ? 'Producción' : movement.type === 'ADJUSTMENT' ? 'Ajuste' : 'Merma'} · {Math.abs(movement.quantity)} unidades</b><small>{movement.performedByUser?.name ?? 'Proceso automático'}{movement.reason ? ` · ${movement.reason}` : ''}</small></span></article>)}</div> : <p className={styles.empty}>No se registraron producciones, mermas ni ajustes en esta fecha.</p>}
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {operation === 'COSTS' ? (
        <div className={styles.costWorkspace}>
          <div className={styles.costToolbar}>
            <div><strong>Costos y margen estimado</strong><span>Usa el costo de la receta cuando existe; para los demás productos toma el costo registrado.</span></div>
            <div className={styles.periodButtons} aria-label="Periodo de rentabilidad"><button className={costHistoryDays === 7 ? styles.activePeriod : undefined} type="button" onClick={() => setCostHistoryDays(7)}>7 días</button><button className={costHistoryDays === 30 ? styles.activePeriod : undefined} type="button" onClick={() => setCostHistoryDays(30)}>30 días</button></div>
          </div>
          <div className={styles.simulatorControls}>
            <div><CircleDollarSign aria-hidden="true" /><span><strong>Simulador de precio</strong><small>Agrega un costo indirecto estimado y define el margen que deseas obtener.</small></span></div>
            <label><span>Costo indirecto por unidad</span><input aria-label="Costo indirecto por unidad" inputMode="decimal" min="0" type="number" value={indirectCostPerUnit} onChange={(event) => setIndirectCostPerUnit(event.target.value)} /></label>
            <label><span>Margen objetivo</span><span className={styles.percentInput}><input aria-label="Margen objetivo" inputMode="decimal" max="95" min="0" type="number" value={targetMarginPercent} onChange={(event) => setTargetMarginPercent(event.target.value)} /><b>%</b></span></label>
          </div>
          {costAnalysisQuery.isLoading ? <p className={styles.empty}>Calculando costos y márgenes…</p> : null}
          {costAnalysisQuery.isError ? <p className={styles.feedback}>No pudimos calcular la rentabilidad. Intenta actualizar la página.</p> : null}
          {costAnalysisQuery.data ? (
            <>
              <div className={styles.costMetrics}>
                <article><span><small>Ventas estimadas</small><strong>{formatCurrency(costAnalysisQuery.data.totals.estimatedRevenue)}</strong></span></article>
                <article><span><small>Utilidad bruta estimada</small><strong>{formatCurrency(costAnalysisQuery.data.totals.estimatedGrossProfit)}</strong></span></article>
                <article><span><small>Margen promedio</small><strong>{costAnalysisQuery.data.totals.averageMarginPercent}%</strong></span></article>
                <article><span><small>Costo de merma</small><strong>{formatCurrency(costAnalysisQuery.data.totals.estimatedWasteCost)}</strong></span></article>
              </div>
              <div className={styles.costProductList}>
                {costAnalysisQuery.data.products.filter((product) => product.price > 0).map((product) => {
                  const status = getCostStatus(product.status)
                  const indirectCost = Math.max(0, Number(indirectCostPerUnit) || 0)
                  const targetMargin = Math.min(95, Math.max(0, Number(targetMarginPercent) || 0))
                  const simulatedUnitCost = product.unitCost + indirectCost
                  const suggestedPrice = targetMargin < 100
                    ? simulatedUnitCost / (1 - targetMargin / 100)
                    : simulatedUnitCost
                  const latestCost = product.costHistory[0]
                  const bestSupplierCost = product.supplierCosts.find((cost) => cost.ingredientId === latestCost?.ingredientId)
                    ?? product.supplierCosts[0]
                  const yieldPerformance = product.yieldPerformance
                  return (
                    <article key={product.productId}>
                      <div className={styles.costProductHeading}><span><strong>{product.name}</strong><small>{product.recipeUnitCost !== null ? 'Costo calculado desde receta' : 'Costo registrado en el producto'}</small></span><em className={status.className}>{status.label}</em></div>
                      <div className={styles.costNumbers}><span><small>Precio</small><b>{formatCurrency(product.price)}</b></span><span><small>Costo unitario</small><b>{formatCurrency(product.unitCost)}</b></span><span><small>Margen</small><b>{product.marginPercent}%</b></span></div>
                      <div className={styles.costActivity}><span>{product.soldUnits} vendidos</span><span>{formatCurrency(product.estimatedGrossProfit)} de utilidad estimada</span>{product.wasteUnits > 0 ? <span>{formatCurrency(product.estimatedWasteCost)} en merma</span> : null}</div>
                      <div className={styles.priceSimulation}>
                        <span><small>Costo con indirectos</small><strong>{formatCurrency(simulatedUnitCost)}</strong></span>
                        <span><small>Precio sugerido al {targetMargin}%</small><strong>{formatCurrency(Math.ceil(suggestedPrice / 50) * 50)}</strong></span>
                      </div>
                      {latestCost || bestSupplierCost || yieldPerformance.expectedYield ? (
                        <div className={styles.costInsights}>
                          {latestCost ? <span><small>Última compra</small><strong>{latestCost.ingredientName} · {formatCurrency(latestCost.unitCost)}</strong><em>{latestCost.supplierName}{latestCost.changePercent === null ? '' : ` · ${latestCost.changePercent > 0 ? '+' : ''}${latestCost.changePercent}%`}</em></span> : null}
                          {bestSupplierCost ? <span><small>Mejor costo de {bestSupplierCost.ingredientName}</small><strong>{bestSupplierCost.supplierName}</strong><em>{formatCurrency(bestSupplierCost.averageUnitCost)} en {bestSupplierCost.purchaseCount} compra{bestSupplierCost.purchaseCount === 1 ? '' : 's'}</em></span> : null}
                          {yieldPerformance.expectedYield ? <span><small>Rendimiento por lote</small><strong>Esperado: {yieldPerformance.expectedYield}</strong><em>{yieldPerformance.actualAverageYield === null ? 'Sin lotes registrados en el periodo' : `Real: ${yieldPerformance.actualAverageYield} · ${yieldPerformance.variancePercent && yieldPerformance.variancePercent > 0 ? '+' : ''}${yieldPerformance.variancePercent ?? 0}%`}</em></span> : null}
                        </div>
                      ) : null}
                      <p>{status.detail}</p>
                      {product.status === 'NO_RECIPE' ? <button type="button" onClick={() => setRecipeProductId(product.productId)}>Configurar receta</button> : null}
                    </article>
                  )
                })}
              </div>
              <p className={styles.costDisclaimer}>Los precios sugeridos incluyen el costo indirecto indicado y redondean al siguiente múltiplo de $50. El rendimiento real usa el promedio de los lotes registrados durante el período.</p>
            </>
          ) : null}
        </div>
      ) : null}

      {operation === 'WASTE' && canOperateBakery ? (
        <BakeryWastePanel products={products} movements={todayWaste} canSeeCost={canManageInventory}
          historyLoading={movementsLoading} historyFailed={movementsFailed} onRetryHistory={onRetryMovements} />
      ) : null}

      <BakeryRecipeDrawer isOpen={Boolean(recipeProduct)} product={recipeProduct} products={products} recipe={recipe} onClose={() => setRecipeProductId(null)} />
      {canOperateBakery && preparationProduct && preparationRecipe ? (
        <BakeryPreparationDrawer key={preparationProduct.id} product={preparationProduct} recipe={preparationRecipe}
          onClose={() => setPreparationProductId(null)}
          onSaved={(quantity) => {
            setPreparationProductId(null)
            setPreparationNotice(`${preparationProduct.name}: ${quantity} ${quantity === 1 ? 'porción agregada' : 'porciones agregadas'} al inventario.`)
          }} />
      ) : null}
    </section>
  )
}
