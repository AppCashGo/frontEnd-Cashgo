import { useId, useState } from 'react'
import { useRegisterInventoryWasteMutation } from '@/modules/inventory/hooks/use-inventory-query'
import type { InventoryMovement } from '@/modules/inventory/types/inventory'
import type { Product } from '@/modules/products/types/product'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppDataTable, type AppDataTableColumn } from '@/shared/components/ui/AppDataTable'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './BakeryWastePanel.module.css'

type Props = {
  products: Product[]
  movements: InventoryMovement[]
  canSeeCost: boolean
  historyLoading: boolean
  historyFailed: boolean
  onRetryHistory: () => void
}

const units: Record<Product['unit'], string> = {
  UNIT: 'unid.', GRAM: 'g', KG: 'kg', MILLILITER: 'ml', LITER: 'L',
  METER: 'm', BOX: 'cajas', PACK: 'paquetes', SERVICE: 'servicios',
}
const number = new Intl.NumberFormat('es-CO')
const money = new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2,
})
const time = new Intl.DateTimeFormat('es-CO', { timeStyle: 'short', timeZone: 'America/Bogota' })

function formatQuantity(amount: number, unit: Product['unit']) {
  return `${number.format(amount)} ${units[unit]}`
}

function getMovementCost(movement: InventoryMovement) {
  return movement.unitCost === null ? null : Math.abs(movement.quantity) * movement.unitCost
}

const historyColumns: AppDataTableColumn<InventoryMovement>[] = [
  { id: 'time', header: 'Hora', cell: (movement) => <time dateTime={movement.createdAt}>{time.format(new Date(movement.createdAt))}</time> },
  { id: 'product', header: 'Producto', cell: (movement) => <strong>{movement.product.name}</strong> },
  { id: 'quantity', header: 'Cantidad descartada', align: 'right', cell: (movement) => formatQuantity(Math.abs(movement.quantity), movement.product.unit) },
  { id: 'reason', header: 'Motivo', cell: (movement) => movement.reason || 'Sin motivo registrado' },
]

const costColumn: AppDataTableColumn<InventoryMovement> = {
  id: 'cost',
  header: 'Costo de la merma',
  align: 'right',
  cell: (movement) => {
    const cost = getMovementCost(movement)
    return cost === null ? 'Sin costo registrado' : money.format(cost)
  },
}

export function BakeryWastePanel({ products, movements, canSeeCost, historyLoading, historyFailed, onRetryHistory }: Props) {
  const id = useId()
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const mutation = useRegisterInventoryWasteMutation()
  const candidates = products.filter((product) => product.isActive && product.stock > 0 &&
    product.productType !== 'VARIANT_PARENT' && product.inventoryBehavior !== 'MADE_TO_ORDER')
  const product = candidates.find((candidate) => candidate.id === productId)
  const amount = Number(quantity)
  const hasValidAmount = Number.isSafeInteger(amount) && amount > 0
  const exceedsStock = Boolean(product && hasValidAmount && amount > product.stock)
  const canSave = Boolean(product && hasValidAmount && !exceedsStock && reason.trim())
  const totalCost = canSeeCost && movements.length > 0 && movements.every((movement) => movement.unitCost !== null)
    ? movements.reduce((total, movement) => total + (getMovementCost(movement) ?? 0), 0)
    : null

  async function save() {
    if (!product || !canSave || mutation.isPending) return
    setError(null)
    setNotice(null)
    try {
      await mutation.mutateAsync({ items: [{ productId: product.id, quantity: amount }], reason: reason.trim() })
      setNotice(`Merma registrada para ${product.name}: ${formatQuantity(amount, product.unit)}.`)
      setProductId('')
      setQuantity('')
      setReason('')
    } catch (error) {
      setError(getErrorMessage(error, 'No pudimos registrar la merma.'))
    }
  }

  return (
    <div className={styles.workspace}>
      <form className={styles.form} onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}>
        <header><h4>Registrar merma</h4><p>Registra únicamente lo que se descartó del inventario.</p></header>
        <fieldset disabled={mutation.isPending} className={styles.fields}>
          <div className={styles.field}>
            <label id={`${id}-product-label`} htmlFor={`${id}-product`}>Producto con existencias</label>
            <SearchableSelect id={`${id}-product`} aria-labelledby={`${id}-product-label`} value={product?.id ?? ''} disabled={mutation.isPending || candidates.length === 0}
              searchPlaceholder="Buscar por nombre o SKU" onChange={(event) => {
                setProductId(event.target.value)
                setQuantity('')
                setError(null)
                setNotice(null)
              }}>
              <option value="">{candidates.length ? 'Buscar producto' : 'Sin productos con existencias'}</option>
              {candidates.map((candidate) => (
                <option value={candidate.id} key={candidate.id}>
                  {`${candidate.name} · ${formatQuantity(candidate.stock, candidate.unit)} disponibles${candidate.sku ? ` · ${candidate.sku}` : ''}`}
                </option>
              ))}
            </SearchableSelect>
          </div>
          <label className={styles.field}>
            <span>Cantidad descartada{product ? ` (${units[product.unit]})` : ''}</span>
            <input type="number" min="1" max={product?.stock} step="1" inputMode="numeric" required
              disabled={!product} value={quantity} aria-invalid={exceedsStock}
              aria-describedby={product ? `${id}-balance` : undefined} onChange={(event) => setQuantity(event.target.value)} />
          </label>
          <label className={styles.field}>
            <span>Motivo</span>
            <input type="text" required maxLength={255} disabled={!product} value={reason}
              placeholder="Ej. Vencimiento o producto quemado" onChange={(event) => setReason(event.target.value)} />
          </label>
        </fieldset>
        {product ? <div className={styles.balance} id={`${id}-balance`} aria-live="polite">
          <span>Disponible <strong>{formatQuantity(product.stock, product.unit)}</strong></span>
          {exceedsStock ? <span className={styles.error}>La cantidad supera las existencias.</span> : null}
          {hasValidAmount && !exceedsStock ? <span>Queda después de guardar <strong>{formatQuantity(product.stock - amount, product.unit)}</strong></span> : null}
        </div> : null}
        <div className={styles.actions}>
          <AppButton type="submit" disabled={!canSave} isLoading={mutation.isPending} loadingLabel="Guardando…">Guardar merma</AppButton>
          {notice ? <span role="status">{notice}</span> : null}
          {error ? <span className={styles.error} role="alert">{error}</span> : null}
        </div>
      </form>
      <AppDataTable className={styles.history} tableClassName={styles.historyTable}
        title="Mermas de hoy" description={canSeeCost ? 'Los costos se calculan con el valor por unidad registrado al descartar.' : undefined}
        actions={totalCost === null || historyFailed ? undefined : <span className={styles.total}>Costo del día <strong>{money.format(totalCost)}</strong></span>}
        columns={canSeeCost ? [...historyColumns, costColumn] : historyColumns} rows={movements} getRowKey={(movement) => movement.id}
        isLoading={historyLoading} errorMessage={historyFailed ? 'No pudimos cargar las mermas del día.' : undefined} onRetry={onRetryHistory}
        emptyTitle="Todavía no hay mermas hoy" emptyDescription="Los productos descartados aparecerán aquí." />
    </div>
  )
}
