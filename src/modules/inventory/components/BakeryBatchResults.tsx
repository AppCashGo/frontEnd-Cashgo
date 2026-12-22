import { ArrowUpRight, CheckCircle2, ChevronRight, Clock3, LayoutGrid, PackageOpen, Wheat } from 'lucide-react'
import { useId, useState } from 'react'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppDataTable, type AppDataTableColumn } from '@/shared/components/ui/AppDataTable'
import { DrawerTabPanel, DrawerTabs } from '@/shared/components/ui/DrawerTabs'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { DrawerActionFooter } from '@/shared/components/ui/DrawerActionFooter'
import type { Moje, MojeSalesMargin } from '@/modules/inventory/services/bakery-batches-api'
import type { ProductUnit } from '@/modules/products/types/product'
import styles from './BakeryBatchResults.module.css'

const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const number = new Intl.NumberFormat('es-CO')
const date = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' })
const unitLabels: Record<ProductUnit, string> = {
  UNIT: 'unid.', GRAM: 'g', KG: 'kg', MILLILITER: 'ml', LITER: 'L',
  METER: 'm', BOX: 'cajas', PACK: 'paquetes', SERVICE: 'servicio',
}

const cop = (amount: number) => money.format(amount)
const count = (amount: number) => number.format(amount)
const unit = (value: string) => unitLabels[value as ProductUnit] ?? value

function Margin({ amount }: { amount: number }) {
  return <strong className={styles.margin} data-tone={amount < 0 ? 'loss' : amount > 0 ? 'gain' : 'neutral'}>{cop(amount)}</strong>
}

export function MojeSavedNotice({ batch, onOpen }: { batch: Moje; onOpen: () => void }) {
  return (
    <div className={styles.savedNotice}>
      <CheckCircle2 aria-hidden="true" />
      <div role="status">
        <strong>Moje #{batch.id} guardado</strong>
        <p>{count(batch.actualYield)} panes entraron al inventario. Costo total de ingredientes: {cop(batch.totalCost)}.</p>
      </div>
      <AppButton variant="secondary" size="sm" onClick={onOpen}>Ver costos del moje</AppButton>
    </div>
  )
}

export function MojeHistory({ batches, loading, failed, onOpen, onRetry }: {
  batches: Moje[]; loading: boolean; failed: boolean; onOpen: (batch: Moje) => void; onRetry: () => void
}) {
  const listId = useId()
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? batches : batches.slice(0, 4)
  return (
    <section className={styles.history}>
      <header className={styles.heading}>
        <span className={styles.icon}><Clock3 aria-hidden="true" /></span>
        <div><h4>Mojes recientes</h4><p>Abre un registro para ver sus insumos y costos por pan.</p></div>
      </header>
      {loading ? <p className={styles.empty} role="status">Cargando mojes…</p> : null}
      {failed ? <div className={styles.empty} role="alert">No se pudieron cargar los mojes. <AppButton size="sm" variant="secondary" onClick={onRetry}>Reintentar</AppButton></div> : null}
      {!loading && !failed && batches.length === 0 ? (
        <div className={styles.empty}><PackageOpen aria-hidden="true" /><p>Los mojes guardados aparecerán aquí.</p></div>
      ) : null}
      {batches.length > 0 ? <ul id={listId} className={styles.historyList}>
        {visible.map((batch) => (
          <li key={batch.id}>
            <button type="button" className={styles.historyOpen} onClick={() => onOpen(batch)}
              aria-label={`Ver detalle del moje #${batch.id}, ${batch.recipeName}`}>
              <span className={styles.historyCopy}>
                <strong>{batch.recipeName}</strong>
                <span>Moje #{batch.id} · <time dateTime={batch.createdAt}>{date.format(new Date(batch.createdAt))}</time></span>
              </span>
              <span className={styles.historyStats}>
                <span>{count(batch.actualYield)} panes aptos</span><strong>{cop(batch.totalCost)}</strong>
              </span>
              <ChevronRight aria-hidden="true" className={styles.chevron} />
            </button>
          </li>
        ))}
      </ul> : null}
      {batches.length > 4 ? <div className={styles.historyFooter}>
        <AppButton variant="ghost" size="sm" aria-expanded={showAll} aria-controls={listId}
          onClick={() => setShowAll(!showAll)}>{showAll ? 'Mostrar menos' : `Ver los ${batches.length} mojes recientes`}</AppButton>
      </div> : null}
    </section>
  )
}

export function MojeDetailsDrawer({ batch, onClose }: { batch: Moje; onClose: () => void }) {
  const tabsId = useId()
  const [tab, setTab] = useState<'summary' | 'ingredients'>('summary')
  const cents = (amount: number) => Math.round(amount * 100)
  // Use the original recorded costs. Older output snapshots can be reconstructed
  // using the same cumulative allocation used when the batch is saved.
  let cumulativeYield = 0
  let allocatedBaseCost = 0
  const projections = batch.outputs.map(output => {
    cumulativeYield += output.quantity
    const cumulativeBaseCost = batch.actualYield > 0
      ? Math.round(cents(batch.baseCost) * cumulativeYield / batch.actualYield)
      : 0
    const cost = output.totalCost == null
      ? cumulativeBaseCost - allocatedBaseCost + cents(output.extraCost)
      : cents(output.totalCost)
    allocatedBaseCost = cumulativeBaseCost
    const revenue = cents(output.salePrice) * output.quantity
    const netRevenue = (cents(output.unitCost) + cents(output.estimatedMargin)) * output.quantity
    return { output, revenue, cost, netRevenue, profit: netRevenue - cost }
  })
  const totalRevenue = projections.reduce((sum, item) => sum + item.revenue, 0)
  const totalNetRevenue = projections.reduce((sum, item) => sum + item.netRevenue, 0)
  const totalProfit = totalNetRevenue - cents(batch.totalCost)
  const hasTaxes = totalRevenue !== totalNetRevenue
  return (
    <AppDrawer isOpen size="xl" title={`Detalle del moje #${batch.id}`}
      description={`${batch.recipeName} · ${date.format(new Date(batch.createdAt))}`}
      scrollKey={tab}
      navigation={<DrawerTabs id={tabsId} label="Secciones del moje" value={tab} onChange={setTab} tabs={[
        { value: 'summary', label: 'Resumen y rentabilidad', icon: <LayoutGrid aria-hidden="true" /> },
        { value: 'ingredients', label: 'Insumos', icon: <PackageOpen aria-hidden="true" />, count: batch.ingredients.length },
      ]} />}
      titleAccessory={<span className={styles.icon}><Wheat aria-hidden="true" /></span>}
      footer={<DrawerActionFooter layout="inline"><AppButton variant="secondary" onClick={onClose}>Cerrar detalle</AppButton></DrawerActionFooter>}
      onClose={onClose}>
      <div className={styles.detail}>
        <DrawerTabPanel id={tabsId} tab="summary" activeTab={tab}>
        <dl className={styles.metrics}>
          <div><dt>Panes aptos</dt><dd>{count(batch.actualYield)}</dd><small>De {count(batch.expectedYield)} esperados</small></div>
          <div><dt>Masa por unidad</dt><dd>{cop(batch.baseCostPerUnit)}</dd><small>Promedio antes de extras</small></div>
          <div><dt>Costo total</dt><dd>{cop(batch.totalCost)}</dd><small>Masa y extras</small></div>
        </dl>
        <section className={styles.projection} aria-label="Proyección de ventas del moje">
          <div className={styles.projectionHeading}>
            <span className={styles.projectionIcon}><ArrowUpRight aria-hidden="true" /></span>
            <div><h4>Si vendes todos los panes</h4><p>{count(batch.actualYield)} panes aptos al precio registrado.</p></div>
          </div>
          <dl className={styles.projectionMetrics}>
            <div><dt>Ventas estimadas</dt><dd>{cop(totalRevenue / 100)}</dd></div>
            <div><dt>Costo de producción</dt><dd>{cop(batch.totalCost)}</dd></div>
            <div className={styles.projectionProfit}><dt>Ganancia estimada</dt><dd><Margin amount={totalProfit / 100} /></dd></div>
          </dl>
          {hasTaxes && <p className={styles.projectionTax}>Venta neta estimada sin impuestos: <strong>{cop(totalNetRevenue / 100)}</strong></p>}
          <small>Ganancia sobre el costo de los ingredientes, antes de gastos indirectos y descuentos.</small>
        </section>
        {batch.note ? <p className={styles.note}><strong>Nota de producción</strong> {batch.note}</p> : null}
        <section className={styles.detailSection}>
          <header><h4>Rentabilidad por tipo de pan</h4><p>Costos y ventas estimadas de las unidades aptas de cada tipo.</p></header>
          <div className={styles.panGrid}>
            {projections.map(({ output, revenue, cost, profit }) => (
              <article className={styles.pan} key={output.productId}>
                <header><h5>{output.name}</h5><span>{count(output.quantity)} aptos</span></header>
                <dl className={styles.panValues}>
                  <div><dt>Costo por pan</dt><dd>{cop(output.unitCost)}</dd></div>
                  <div><dt>Precio por pan</dt><dd>{cop(output.salePrice)}</dd></div>
                  <div className={styles.marginRow}><dt>Margen estimado por pan</dt><dd><Margin amount={output.estimatedMargin} /></dd></div>
                </dl>
                <dl className={styles.panTotals}>
                  <div><dt>Venta total ({count(output.quantity)})</dt><dd>{cop(revenue / 100)}</dd></div>
                  <div><dt>Costo total</dt><dd>{cop(cost / 100)}</dd></div>
                  <div className={styles.panProfit}><dt>Ganancia total estimada</dt><dd><Margin amount={profit / 100} /></dd></div>
                </dl>
                {output.extras.length ? (
                  <div className={styles.extras}>
                    <strong>Extras de este pan · {cop(output.extraCost)}</strong>
                    <ul>{output.extras.map((extra) => <li key={extra.productId}>{extra.name} · {count(extra.quantity)} {unit(extra.unit)}</li>)}</ul>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>
        </DrawerTabPanel>
        <DrawerTabPanel id={tabsId} tab="ingredients" activeTab={tab}>
        <section className={styles.ingredientDetails}>
          <h4>Insumos del moje · {cop(batch.baseCost)}</h4>
          <ul>{batch.ingredients.map((ingredient) => <li key={ingredient.productId}>
            <strong>{ingredient.name}</strong>
            <span>{count(ingredient.quantity)} {unit(ingredient.unit)}</span>
            <span>{cop(ingredient.cost)}</span>
          </li>)}</ul>
        </section>
        </DrawerTabPanel>
      </div>
    </AppDrawer>
  )
}

const marginColumns: AppDataTableColumn<MojeSalesMargin>[] = [
  { id: 'name', header: 'Pan', cell: (row) => <strong>{row.name}</strong> },
  { id: 'quantity', header: 'Unidades vendidas', align: 'right', cell: (row) => count(row.quantity) },
  { id: 'revenue', header: 'Venta neta estimada', align: 'right', cell: (row) => cop(row.revenue) },
  { id: 'cost', header: 'Costo de los panes vendidos', align: 'right', cell: (row) => cop(row.cost) },
  { id: 'margin', header: 'Margen total', align: 'right', cell: (row) => <Margin amount={row.margin} /> },
  { id: 'marginPerUnit', header: 'Margen promedio por pan', align: 'right', cell: (row) => <Margin amount={row.marginPerUnit} /> },
]

export function MojeSalesResults({ margins, loading, failed, onRetry }: {
  margins: MojeSalesMargin[]; loading: boolean; failed: boolean; onRetry: () => void
}) {
  return (
    <AppDataTable className={styles.sales} tableClassName={styles.salesTable} rows={margins} columns={marginColumns} getRowKey={(row) => row.productId}
      title={<span className={styles.salesTitle}><ArrowUpRight aria-hidden="true" /> Margen de ventas</span>}
      description="Últimos 30 días · El margen total es la venta neta estimada menos el costo registrado al vender. El promedio divide ese margen entre las unidades vendidas. Ambos excluyen gastos indirectos."
      isLoading={loading} loadingLabel="Cargando margen de ventas…"
      errorMessage={failed ? 'No se pudo cargar el margen de ventas.' : undefined} onRetry={onRetry}
      emptyTitle="Todavía no hay ventas de mojes" emptyDescription="Cuando vendas panes producidos por moje, verás aquí cuánto dejó cada tipo." />
  )
}
