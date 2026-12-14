import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { invalidateInventoryDependencies } from '@/modules/inventory/hooks/use-inventory-query'
import {
  getMojeRecipes, getMojes, getMojeSalesMargins, mojeQueryKey, registerMoje, saveMojeRecipe,
  type Moje, type MojeIngredient, type MojeRecipe, type MojeRecipeInput,
} from '@/modules/inventory/services/bakery-batches-api'
import type { Product } from '@/modules/products/types/product'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { formatDateTime } from '@/shared/utils/format-date-time'
import styles from './BakeryBatchesPanel.module.css'

const units: Record<Product['unit'], string> = {
  UNIT: 'unid.', GRAM: 'g', KG: 'kg', MILLILITER: 'ml', LITER: 'L',
  METER: 'm', BOX: 'cajas', PACK: 'paquetes', SERVICE: 'servicio',
}
const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2, minimumFractionDigits: 0 })
const cop = (amount: number) => money.format(amount)
type Row = { key: string; productId: string; quantity: string }
type OutputRow = Row & { extras: Row[] }
const newRow = (): Row => ({ key: crypto.randomUUID(), productId: '', quantity: '' })
const asRow = ({ productId, quantity }: MojeIngredient): Row => ({ key: crypto.randomUUID(), productId: String(productId), quantity: String(quantity) })
const isCount = (value: string) => Number.isSafeInteger(Number(value)) && Number(value) > 0
const complete = (rows: Row[]) => rows.every((row) => row.productId && isCount(row.quantity)) &&
  new Set(rows.map(({ productId }) => productId)).size === rows.length
const asInput = (rows: Row[]) => rows.map(({ productId, quantity }) => ({ productId: Number(productId), quantity: Number(quantity) }))
const recipesKey = [...mojeQueryKey, 'recipes'] as const

function IngredientRows({ label, addLabel, rows, options, onChange }: {
  label: string; addLabel: string; rows: Row[]; options: Product[]; onChange: (rows: Row[]) => void
}) {
  function update(key: string, patch: Partial<Row>) {
    onChange(rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }
  return (
    <div className={styles.stack}>
      {rows.map((row, index) => {
        const product = options.find(({ id }) => id === row.productId)
        return (
          <div className={styles.row} key={row.key}>
            <label>{label} {index + 1}
              <select value={row.productId} required onChange={(event) => update(row.key, { productId: event.target.value })}>
                <option value="">Selecciona</option>
                {row.productId && !product ? <option value={row.productId}>Insumo no disponible</option> : null}
                {options.map((item) => <option key={item.id} value={item.id} disabled={rows.some((other) => other.key !== row.key && other.productId === item.id)}>
                  {item.name} ({units[item.unit]})
                </option>)}
              </select>
            </label>
            <label>Cantidad {product ? `(${units[product.unit]})` : ''}
              <input type="number" min="1" max="1000000000" step="1" required value={row.quantity}
                onChange={(event) => update(row.key, { quantity: event.target.value })} />
            </label>
            <button type="button" aria-label={`Quitar ${label.toLowerCase()} ${index + 1}`} onClick={() => onChange(rows.filter(({ key }) => key !== row.key))}>Quitar</button>
          </div>
        )
      })}
      <button type="button" className={styles.secondary} onClick={() => onChange([...rows, newRow()])}>{addLabel}</button>
    </div>
  )
}

function RecipeForm({ recipe, ingredients, onSave, pending }: {
  recipe?: MojeRecipe; ingredients: Product[]; onSave: (input: MojeRecipeInput) => void; pending: boolean
}) {
  const [name, setName] = useState(recipe?.name ?? '')
  const [expected, setExpected] = useState(recipe ? String(recipe.expectedYield) : '')
  const [rows, setRows] = useState<Row[]>(() => recipe?.ingredients.map(asRow) ?? [newRow()])
  function submit(event: FormEvent) {
    event.preventDefault()
    if (name.trim() && isCount(expected) && rows.length && complete(rows)) {
      onSave({ name: name.trim(), expectedYield: Number(expected), ingredients: asInput(rows) })
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={pending} className={styles.stack}>
        <legend>{recipe ? 'Editar receta' : 'Crear receta base'}</legend>
        <div className={styles.pair}>
          <label>Nombre de la receta<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Panes esperados por moje<input required type="number" min="1" max="1000000" step="1" value={expected} onChange={(event) => setExpected(event.target.value)} /></label>
        </div>
        <IngredientRows label="Insumo" addLabel="Agregar insumo" rows={rows} options={ingredients} onChange={setRows} />
        <button type="submit" className={styles.primary} disabled={!rows.length || !complete(rows)}>{pending ? 'Guardando…' : 'Guardar receta base'}</button>
      </fieldset>
    </form>
  )
}

function BatchForm({ recipe, ingredients, breads, onSaved }: {
  recipe: MojeRecipe; ingredients: Product[]; breads: Product[]; onSaved: (batch: Moje) => void
}) {
  const [count, setCount] = useState('1')
  const [outputs, setOutputs] = useState<OutputRow[]>(() => [{ ...newRow(), extras: [] }])
  const [actual, setActual] = useState<Row[] | null>(null)
  const [note, setNote] = useState('')
  const previousRequest = useRef<{ fingerprint: string; id: string }>()
  const mutation = useMutation({ mutationFn: registerMoje, onSuccess: onSaved })
  const expected = Number(count) * recipe.expectedYield
  const total = outputs.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const valid = isCount(count) && outputs.length > 0 && complete(outputs) &&
    outputs.every(({ extras }) => complete(extras)) && (!actual || Boolean(actual.length && complete(actual)))

  function update(key: string, patch: Partial<OutputRow>) {
    setOutputs((rows) => rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!valid || mutation.isPending) return
    const data = {
      recipeId: recipe.id, batchCount: Number(count),
      actualIngredients: actual ? asInput(actual) : undefined,
      outputs: outputs.map(({ productId, quantity, extras }) => ({ productId: Number(productId), quantity: Number(quantity), extras: asInput(extras) })),
      note: note.trim() || undefined,
    }
    const fingerprint = JSON.stringify(data)
    if (previousRequest.current?.fingerprint !== fingerprint) previousRequest.current = { fingerprint, id: crypto.randomUUID() }
    mutation.mutate({ ...data, requestId: previousRequest.current.id })
  }

  const outputIds = new Set(outputs.map(({ productId }) => productId))
  const inputOptions = ingredients.filter(({ id }) => !outputIds.has(id))
  return (
    <form onSubmit={submit}>
      <fieldset disabled={mutation.isPending} className={styles.stack}>
        <legend>Registrar moje</legend>
        <div className={styles.pair}>
          <label>Mojes preparados<input type="number" min="1" max="100" step="1" required value={count} onChange={(event) => setCount(event.target.value)} /></label>
          <p>Rendimiento esperado: <strong>{expected || 0}</strong> panes. Aptos registrados: <strong>{total}</strong>.</p>
        </div>
        <button type="button" className={styles.secondary} aria-expanded={Boolean(actual)}
          onClick={() => setActual(actual ? null : recipe.ingredients.map((item) => asRow({ ...item, quantity: item.quantity * (Number(count) || 1) })))}>
          {actual ? 'Volver al consumo de la receta' : 'Ajustar insumos usados en el moje'}
        </button>
        {actual ? <IngredientRows label="Insumo usado" addLabel="Agregar insumo usado" rows={actual} options={inputOptions} onChange={setActual} /> : null}
        {outputs.map((row, index) => {
          const name = breads.find(({ id }) => id === row.productId)?.name
          return (
            <fieldset key={row.key} className={styles.stack}>
              <legend>{name ?? `Pan ${index + 1}`}</legend>
              <div className={styles.row}>
                <label>Tipo de pan
                  <select required value={row.productId} onChange={(event) => update(row.key, { productId: event.target.value })}>
                    <option value="">Selecciona</option>
                    {breads.map((bread) => <option key={bread.id} value={bread.id}
                      disabled={outputs.some((other) => other.key !== row.key && other.productId === bread.id)}>{bread.name}</option>)}
                  </select>
                </label>
                <label>Unidades aptas<input type="number" min="1" max="1000000000" step="1" required value={row.quantity}
                  onChange={(event) => update(row.key, { quantity: event.target.value })} /></label>
                <button type="button" aria-label={`Quitar ${name ?? `pan ${index + 1}`}`} onClick={() => setOutputs((rows) => rows.filter(({ key }) => key !== row.key))}>Quitar</button>
              </div>
              <IngredientRows label="Extra" addLabel="Agregar extra" rows={row.extras} options={inputOptions} onChange={(extras) => update(row.key, { extras })} />
            </fieldset>
          )
        })}
        <button type="button" className={styles.secondary} onClick={() => setOutputs((rows) => [...rows, { ...newRow(), extras: [] }])}>Agregar otro tipo de pan</button>
        <p>Agrega solo los tipos que salieron aptos. Registra los extras totales de cada tipo.</p>
        <label>Nota (opcional)<input maxLength={255} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ej. salieron menos porque las piezas fueron más grandes" /></label>
        {mutation.isError ? <p role="alert" className={styles.error}>{getErrorMessage(mutation.error, 'No se pudo registrar el moje.')}</p> : null}
        <button type="submit" className={styles.primary} disabled={!valid}>{mutation.isPending ? 'Registrando…' : 'Guardar moje y actualizar inventario'}</button>
      </fieldset>
    </form>
  )
}

function BatchDetail({ batch }: { batch: Moje }) {
  return (
    <div className={styles.stack}>
      <p>{batch.actualYield} panes aptos de {batch.expectedYield} esperados. Masa por pan: <strong>{cop(batch.baseCostPerUnit)}</strong>. Costo del moje con extras: <strong>{cop(batch.totalCost)}</strong>.</p>
      {batch.note ? <p>{batch.note}</p> : null}
      <ul>{batch.ingredients.map((item) => <li key={item.productId}>{item.name}: {item.quantity} {units[item.unit as Product['unit']]} · {cop(item.cost)}</li>)}</ul>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead><tr><th>Pan</th><th>Aptos</th><th>Extras de este pan</th><th>Costo unitario</th><th>Precio</th><th>Margen estimado por unidad</th></tr></thead>
          <tbody>{batch.outputs.map((output) => <tr key={output.productId}>
            <th scope="row">{output.name}</th><td>{output.quantity}</td>
            <td>{output.extras.length ? output.extras.map((item) => `${item.name} ${item.quantity} ${units[item.unit as Product['unit']]}`).join(', ') : '—'}{output.extras.length ? ` · ${cop(output.extraCost)}` : ''}</td>
            <td>{cop(output.unitCost)}</td><td>{cop(output.salePrice)}</td><td>{cop(output.estimatedMargin)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  )
}

export function BakeryBatchesPanel({ products }: { products: Product[] }) {
  const client = useQueryClient()
  const recipes = useQuery({ queryKey: recipesKey, queryFn: getMojeRecipes })
  const history = useQuery({ queryKey: [...mojeQueryKey, 'history'], queryFn: getMojes })
  const margins = useQuery({ queryKey: [...mojeQueryKey, 'sales'], queryFn: getMojeSalesMargins, refetchOnMount: 'always' })
  const [selectedId, setSelectedId] = useState<number>()
  const [editing, setEditing] = useState<number | 'new'>()
  const [receipt, setReceipt] = useState<Moje>()
  const [formVersion, setFormVersion] = useState(0)
  const ingredients = products.filter((item) => item.isActive && item.productType !== 'VARIANT_PARENT' && item.inventoryBehavior !== 'MADE_TO_ORDER' && item.unit !== 'SERVICE')
  const breads = ingredients.filter((item) => item.inventoryBehavior === 'PRODUCED' && item.unit === 'UNIT')
  const selected = recipes.data?.find(({ id }) => id === selectedId) ?? recipes.data?.[0]
  const save = useMutation({
    mutationFn: (input: MojeRecipeInput) => saveMojeRecipe(input, typeof editing === 'number' ? editing : undefined),
    onSuccess: async (recipe) => {
      await client.invalidateQueries({ queryKey: recipesKey })
      setSelectedId(recipe.id)
      setEditing(undefined)
    },
  })
  function onSaved(batch: Moje) {
    setReceipt(batch)
    setFormVersion((version) => version + 1)
    void client.invalidateQueries({ queryKey: mojeQueryKey })
    void invalidateInventoryDependencies(client)
  }
  return (
    <div className={styles.stack}>
      {recipes.isError ? <p role="alert" className={styles.error}>{getErrorMessage(recipes.error, 'No se pudieron cargar las recetas.')}</p> : null}
      {recipes.isPending ? <p>Cargando recetas de moje…</p> : null}
      <div className={styles.actions}>
        {selected ? <label>Receta base<select value={selected.id} onChange={(event) => { setSelectedId(Number(event.target.value)); setEditing(undefined) }}>
          {recipes.data?.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}
        </select></label> : null}
        <button type="button" onClick={() => { save.reset(); setEditing('new') }} disabled={save.isPending}>Crear receta base</button>
        {selected ? <button type="button" onClick={() => { save.reset(); setEditing(selected.id) }} disabled={save.isPending}>Editar receta</button> : null}
      </div>
      {editing !== undefined ? <>
        <RecipeForm key={editing} recipe={recipes.data?.find(({ id }) => id === editing)} ingredients={ingredients} pending={save.isPending} onSave={save.mutate} />
        {save.isError ? <p role="alert" className={styles.error}>{getErrorMessage(save.error, 'No se pudo guardar la receta.')}</p> : null}
        <button type="button" className={styles.secondary} disabled={save.isPending} onClick={() => setEditing(undefined)}>Volver al registro</button>
      </> : selected && breads.length ? <BatchForm key={`${selected.id}:${formVersion}`} recipe={selected} ingredients={ingredients} breads={breads} onSaved={onSaved} /> : null}
      {selected && !breads.length ? <p>Crea al menos un pan con la opción «Lo producimos por cantidades» y unidad «Unidad».</p> : null}
      {receipt ? <section className={styles.stack} role="status"><h4>Moje #{receipt.id} guardado</h4><BatchDetail batch={receipt} /></section> : null}
      <section className={styles.stack}>
        <h4>Mojes recientes</h4>
        {history.isError ? <p role="alert">No se pudieron cargar los mojes.</p> : null}
        {history.data?.length === 0 ? <p>Aún no hay mojes registrados.</p> : null}
        {history.data?.map((batch) => <details key={batch.id}><summary>#{batch.id} · {batch.recipeName} · {formatDateTime(batch.createdAt)}</summary><BatchDetail batch={batch} /></details>)}
      </section>
      <section className={styles.stack}>
        <h4>Margen de ventas · últimos 30 días</h4>
        <p>Usa el costo guardado al vender. La venta se reparte entre los productos después de descuentos, devoluciones, domicilio e impuestos estimados. El margen excluye gastos indirectos.</p>
        {margins.isError ? <p role="alert">No se pudo cargar el margen de ventas.</p> : null}
        {margins.data?.length === 0 ? <p>Aún no hay ventas de panes producidos por moje en este periodo.</p> : null}
        {margins.data?.length ? <div className={styles.tableWrap}><table className={styles.table}>
          <thead><tr><th>Pan</th><th>Vendidos</th><th>Venta asignada</th><th>Costo vendido</th><th>Margen total</th><th>Margen por unidad</th></tr></thead>
          <tbody>{margins.data.map((row) => <tr key={row.productId}><th scope="row">{row.name}</th>
            <td>{row.quantity}</td><td>{cop(row.revenue)}</td><td>{cop(row.cost)}</td><td>{cop(row.margin)}</td><td>{cop(row.marginPerUnit)}</td>
          </tr>)}</tbody>
        </table></div> : null}
      </section>
    </div>
  )
}
