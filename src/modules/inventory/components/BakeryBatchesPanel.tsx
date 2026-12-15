import { useId, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, ChefHat, Plus, Save, Trash2, Wheat } from 'lucide-react'
import { invalidateInventoryDependencies } from '@/modules/inventory/hooks/use-inventory-query'
import type { InventoryProductCategory } from '@/modules/inventory/types/inventory'
import { MojeDetailsDrawer, MojeHistory, MojeSalesResults, MojeSavedNotice } from '@/modules/inventory/components/BakeryBatchResults'
import {
  getMojeRecipes, getMojes, getMojeSalesMargins, mojeQueryKey, registerMoje, saveMojeRecipe,
  type Moje, type MojeIngredient, type MojeRecipe, type MojeRecipeInput,
} from '@/modules/inventory/services/bakery-batches-api'
import type { Product } from '@/modules/products/types/product'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { DrawerActionFooter } from '@/shared/components/ui/DrawerActionFooter'
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './BakeryBatchesPanel.module.css'

const units: Record<Product['unit'], string> = {
  UNIT: 'unid.', GRAM: 'g', KG: 'kg', MILLILITER: 'ml', LITER: 'L',
  METER: 'm', BOX: 'cajas', PACK: 'paquetes', SERVICE: 'servicio',
}
type Row = { key: string; productId: string; quantity: string }
type OutputRow = Row & { extras: Row[] }
const newRow = (): Row => ({ key: crypto.randomUUID(), productId: '', quantity: '' })
const asRow = ({ productId, quantity }: MojeIngredient): Row => ({ key: crypto.randomUUID(), productId: String(productId), quantity: String(quantity) })
const isCount = (value: string) => Number.isSafeInteger(Number(value)) && Number(value) > 0
const complete = (rows: Row[]) => rows.every((row) => row.productId && isCount(row.quantity)) &&
  new Set(rows.map(({ productId }) => productId)).size === rows.length
const asInput = (rows: Row[]) => rows.map(({ productId, quantity }) => ({ productId: Number(productId), quantity: Number(quantity) }))
const recipesKey = [...mojeQueryKey, 'recipes'] as const
const breadCategories = new Set(['pan', 'panes'])
const breadName = /^(?:pan(?:es|ecillo|ecillos)?|pandebonos?|almojabanas?|mogollas?|croissants?|baguettes?|brioches?)(?:\b|$)/

function normalizeName(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
}

function useDraftClose(onClose: () => void, dirty: boolean, pending: boolean) {
  const { confirm, confirmationDialog } = useConfirmDialog()
  async function close() {
    if (pending) return
    if (!dirty || await confirm({
      title: '¿Descartar los cambios?',
      description: 'Los datos que ingresaste en este panel se perderán.',
      confirmLabel: 'Descartar',
      cancelLabel: 'Continuar editando',
    })) onClose()
  }
  return { close: () => void close(), confirmationDialog }
}

function IngredientRows({ label, addLabel, rows, options, onChange, limit = 50 }: {
  label: string; addLabel: string; rows: Row[]; options: Product[]; onChange: (rows: Row[]) => void; limit?: number
}) {
  function update(key: string, patch: Partial<Row>) {
    onChange(rows.map((row) => row.key === key ? { ...row, ...patch } : row))
  }
  return (
    <div className={styles.stack}>
      {rows.map((row, index) => {
        const product = options.find(({ id }) => id === row.productId)
        return (
          <div className={styles.ingredientRow} key={row.key}>
            <label className={styles.field}>{label} {index + 1}
              <SearchableSelect aria-label={`${label} ${index + 1}`} searchPlaceholder="Buscar insumo…" value={row.productId}
                onChange={(event) => update(row.key, { productId: event.target.value })}>
                <option value="">Selecciona un insumo</option>
                {row.productId && !product ? <option value={row.productId} disabled>Insumo no disponible</option> : null}
                {options.map((item) => <option key={item.id} value={item.id} disabled={rows.some((other) => other.key !== row.key && other.productId === item.id)}>
                  {item.name} · {item.stock} {units[item.unit]} disponibles
                </option>)}
              </SearchableSelect>
            </label>
            <label className={styles.field}>Cantidad {product ? `(${units[product.unit]})` : ''}
              <input type="number" min="1" max="1000000000" step="1" inputMode="numeric" required value={row.quantity}
                onChange={(event) => update(row.key, { quantity: event.target.value })} />
            </label>
            <AppButton variant="ghost" iconOnly startIcon={<Trash2 aria-hidden="true" />}
              aria-label={`Quitar ${label.toLowerCase()} ${index + 1}`} onClick={() => onChange(rows.filter(({ key }) => key !== row.key))} />
          </div>
        )
      })}
      <AppButton variant="secondary" size="sm" className={styles.start} startIcon={<Plus aria-hidden="true" />}
        disabled={rows.length >= Math.min(limit, options.length)} onClick={() => onChange([...rows, newRow()])}>{addLabel}</AppButton>
    </div>
  )
}

function RecipeDrawer({ recipe, ingredients, onSave, onClose, pending, error }: {
  recipe?: MojeRecipe; ingredients: Product[]; onSave: (input: MojeRecipeInput) => void; onClose: () => void; pending: boolean; error?: string
}) {
  const [name, setName] = useState(recipe?.name ?? '')
  const [expected, setExpected] = useState(recipe ? String(recipe.expectedYield) : '')
  const [rows, setRows] = useState<Row[]>(() => recipe?.ingredients.map(asRow) ?? [newRow()])
  const formId = useId()
  const valid = Boolean(name.trim() && isCount(expected) && rows.length && complete(rows) &&
    rows.every(({ productId }) => ingredients.some(({ id }) => id === productId)))
  const dirty = name !== (recipe?.name ?? '') || expected !== (recipe ? String(recipe.expectedYield) : '') ||
    (recipe ? rows.length !== recipe.ingredients.length || rows.some(({ productId, quantity }, index) =>
      productId !== String(recipe.ingredients[index].productId) || quantity !== String(recipe.ingredients[index].quantity))
      : rows.length !== 1 || rows.some(({ productId, quantity }) => productId || quantity))
  const { close, confirmationDialog } = useDraftClose(onClose, dirty, pending)
  function submit(event: FormEvent) {
    event.preventDefault()
    if (valid && !pending) {
      onSave({ name: name.trim(), expectedYield: Number(expected), ingredients: asInput(rows) })
    }
  }
  return (
    <>
      <AppDrawer isOpen size="lg" title={recipe ? 'Editar receta base' : 'Crear receta base'}
        description="Define los ingredientes y cuántos panes esperas obtener de un moje."
        titleAccessory={<span className={styles.icon}><BookOpen aria-hidden="true" /></span>}
        onClose={close} footer={<DrawerActionFooter layout="inline">
          <AppButton variant="secondary" disabled={pending} onClick={close}>Cancelar</AppButton>
          <AppButton type="submit" form={formId} startIcon={<Save aria-hidden="true" />} isLoading={pending}
            loadingLabel="Guardando…" disabled={!valid}>Guardar receta base</AppButton>
        </DrawerActionFooter>}>
        <form id={formId} onSubmit={submit}>
          <fieldset disabled={pending} className={styles.formStack}>
            <section className={styles.sectionCard} aria-labelledby={`${formId}-recipe`}>
              <div className={styles.sectionTitle}><h4 id={`${formId}-recipe`}>Datos de la receta</h4></div>
              <div className={styles.recipeFields}>
                <label className={styles.field}>Nombre de la receta<input required maxLength={120} placeholder="Ej. Masa para pan de leche" value={name} onChange={(event) => setName(event.target.value)} /></label>
                <label className={styles.field}>Panes esperados por moje<input required type="number" min="1" max="1000000" step="1" inputMode="numeric" value={expected} onChange={(event) => setExpected(event.target.value)} /></label>
              </div>
            </section>
            <section className={styles.formSection}>
              <div className={styles.sectionTitle}><h4>Insumos de un moje</h4><p>Escribe la cantidad en la unidad que usa cada insumo en inventario.</p></div>
              <IngredientRows label="Insumo" addLabel="Agregar insumo" rows={rows} options={ingredients} onChange={setRows} />
            </section>
            {error ? <p role="alert" className={styles.error}>{error}</p> : null}
          </fieldset>
        </form>
      </AppDrawer>
      {confirmationDialog}
    </>
  )
}

function BatchDrawer({ recipe, ingredients, breads, onSaved, onClose }: {
  recipe: MojeRecipe; ingredients: Product[]; breads: Product[]; onSaved: (batch: Moje) => void; onClose: () => void
}) {
  const [count, setCount] = useState('1')
  const [outputs, setOutputs] = useState<OutputRow[]>(() => [{ ...newRow(), extras: [] }])
  const [actual, setActual] = useState<Row[] | null>(null)
  const [note, setNote] = useState('')
  const previousRequest = useRef<{ fingerprint: string; id: string }>()
  const formId = useId()
  const mutation = useMutation({ mutationFn: registerMoje, onSuccess: onSaved })
  const expected = Number(count) * recipe.expectedYield
  const total = outputs.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const outputIds = new Set(outputs.map(({ productId }) => productId))
  const inputOptions = ingredients.filter(({ id }) => !outputIds.has(id))
  const validIngredients = (rows: Row[]) => complete(rows) && rows.every(({ productId }) =>
    inputOptions.some(({ id }) => id === productId))
  const baseIds = new Set((actual ?? recipe.ingredients).map(({ productId }) => String(productId)))
  const valid = isCount(count) && outputs.length > 0 && complete(outputs) &&
    outputs.every(({ productId, extras }) => !baseIds.has(productId) && breads.some(({ id }) => id === productId) && validIngredients(extras)) &&
    (actual ? actual.length > 0 && validIngredients(actual) : [...baseIds].every((id) => inputOptions.some((product) => product.id === id)))
  const dirty = count !== '1' || actual !== null || note !== '' || outputs.length !== 1 ||
    outputs.some(({ productId, quantity, extras }) => productId || quantity || extras.length > 0)
  const { close, confirmationDialog } = useDraftClose(onClose, dirty, mutation.isPending)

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

  return (
    <>
      <AppDrawer isOpen size="lg" title="Registrar moje" description={recipe.name}
        titleAccessory={<span className={styles.icon}><ChefHat aria-hidden="true" /></span>} onClose={close}
        footer={<DrawerActionFooter layout="inline">
          <AppButton variant="secondary" onClick={close} disabled={mutation.isPending}>Cancelar</AppButton>
          <AppButton type="submit" form={formId} startIcon={<Save aria-hidden="true" />} isLoading={mutation.isPending}
            loadingLabel="Registrando…" disabled={!valid}>Guardar moje</AppButton>
        </DrawerActionFooter>}>
        <form id={formId} onSubmit={submit}>
          <fieldset disabled={mutation.isPending} className={styles.formStack}>
            <section className={styles.sectionCard} aria-labelledby={`${formId}-yield`}>
              <div className={styles.sectionTitle}><h4 id={`${formId}-yield`}>Rendimiento del moje</h4></div>
              <div className={styles.batchSummary}>
                <label className={styles.field}>Mojes preparados<input type="number" min="1" max="100" step="1" inputMode="numeric" required value={count} onChange={(event) => setCount(event.target.value)} /></label>
                <dl aria-live="polite">
                  <div><dt>Panes esperados</dt><dd>{expected || 0}</dd></div>
                  <div><dt>Panes aptos</dt><dd>{total}</dd></div>
                </dl>
              </div>
              <AppButton size="sm" variant="secondary" className={styles.start} aria-expanded={Boolean(actual)}
                onClick={() => setActual(actual ? null : recipe.ingredients.map((item) => asRow({ ...item, quantity: item.quantity * (Number(count) || 1) })))}>
                {actual ? 'Volver al consumo de la receta' : 'Ajustar insumos usados'}
              </AppButton>
              {actual ? <div className={styles.extraSection}>
                <p className={styles.muted}>Ingresa el consumo total de los mojes preparados.</p>
                <IngredientRows label="Insumo usado" addLabel="Agregar insumo usado" rows={actual} options={inputOptions} onChange={setActual} />
              </div> : null}
            </section>
            <section className={styles.formSection}>
              <div className={styles.sectionTitle}><h4>Panes que salieron</h4><p>Registra las unidades aptas y los extras totales que usaste en cada tipo de pan.</p></div>
              {outputs.map((row, index) => {
                const name = breads.find(({ id }) => id === row.productId)?.name
                return (
                  <div key={row.key} className={styles.output} role="group" aria-labelledby={`${formId}-pan-${row.key}`}>
                    <header className={styles.outputHeading}>
                      <h5 id={`${formId}-pan-${row.key}`}>{name ?? 'Nuevo tipo de pan'}</h5>
                      {outputs.length > 1 ? <AppButton variant="ghost" size="sm" iconOnly startIcon={<Trash2 aria-hidden="true" />}
                        aria-label={`Quitar ${name ?? `pan ${index + 1}`}`} onClick={() => setOutputs((rows) => rows.filter(({ key }) => key !== row.key))} /> : null}
                    </header>
                    <div className={styles.row}>
                      <label className={styles.field}>Tipo de pan
                        <SearchableSelect aria-label={`Tipo de pan ${index + 1}`} searchPlaceholder="Buscar pan…" value={row.productId}
                          onChange={(event) => update(row.key, { productId: event.target.value })}>
                          <option value="" disabled>Selecciona un pan</option>
                          {row.productId && !name ? <option value={row.productId} disabled>Pan no disponible</option> : null}
                          {breads.map((bread) => <option key={bread.id} value={bread.id}
                            disabled={baseIds.has(bread.id) || outputs.some((other) => other.key !== row.key && other.productId === bread.id)}>{bread.name}</option>)}
                        </SearchableSelect>
                      </label>
                      <label className={styles.field}>Unidades aptas<input type="number" min="1" max="1000000000" step="1" inputMode="numeric" required value={row.quantity}
                        onChange={(event) => update(row.key, { quantity: event.target.value })} /></label>
                    </div>
                    {name ? <div className={styles.extraSection}>
                      {row.extras.length ? <p className={styles.extraTitle}>Extras de este pan</p> : null}
                      <IngredientRows label="Extra" addLabel="Agregar extra" limit={30} rows={row.extras}
                        options={inputOptions} onChange={(extras) => update(row.key, { extras })} />
                    </div> : null}
                  </div>
                )
              })}
              <AppButton variant="secondary" size="sm" className={styles.start} startIcon={<Plus aria-hidden="true" />}
                disabled={outputs.length >= Math.min(30, breads.filter(({ id }) => !baseIds.has(id)).length)}
                onClick={() => setOutputs((rows) => [...rows, { ...newRow(), extras: [] }])}>Agregar otro tipo de pan</AppButton>
              <p className={styles.muted}>Si falta un pan, asígnale la categoría «Panes» en Inventario.</p>
            </section>
            <label className={styles.field}>Nota (opcional)<textarea rows={2} maxLength={255} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ej. Salieron menos porque las piezas fueron más grandes" /></label>
            {mutation.isError ? <p role="alert" className={styles.error}>{getErrorMessage(mutation.error, 'No se pudo registrar el moje.')}</p> : null}
          </fieldset>
        </form>
      </AppDrawer>
      {confirmationDialog}
    </>
  )
}

export function BakeryBatchesPanel({ products, categories }: { products: Product[]; categories: InventoryProductCategory[] }) {
  const client = useQueryClient()
  const recipes = useQuery({ queryKey: recipesKey, queryFn: getMojeRecipes })
  const history = useQuery({ queryKey: [...mojeQueryKey, 'history'], queryFn: getMojes })
  const margins = useQuery({ queryKey: [...mojeQueryKey, 'sales'], queryFn: getMojeSalesMargins, refetchOnMount: 'always' })
  const [selectedId, setSelectedId] = useState<number>()
  const [drawer, setDrawer] = useState<
    { kind: 'recipe'; recipe?: MojeRecipe } | { kind: 'batch'; recipe: MojeRecipe } | { kind: 'detail'; batch: Moje }
  >()
  const [receipt, setReceipt] = useState<Moje>()
  const ingredients = products
    .filter((item) => item.isActive && item.productType !== 'VARIANT_PARENT' && item.inventoryBehavior !== 'MADE_TO_ORDER' && item.unit !== 'SERVICE')
    .sort((a, b) => Number(a.inventoryBehavior !== 'PURCHASED') - Number(b.inventoryBehavior !== 'PURCHASED') ||
      a.name.localeCompare(b.name, 'es'))
  const breadCategoryIds = new Set(categories.filter((category) => breadCategories.has(normalizeName(category.name))).map(({ id }) => id))
  const breads = ingredients.filter((item) => item.inventoryBehavior === 'PRODUCED' && item.unit === 'UNIT' &&
    (breadCategoryIds.has(item.categoryId ?? '') || breadName.test(normalizeName(item.variantGroup?.name ?? '')) || breadName.test(normalizeName(item.name))))
  const selected = recipes.data?.find(({ id }) => id === selectedId) ?? recipes.data?.[0]
  const closeDrawer = () => setDrawer(undefined)
  const save = useMutation({
    mutationFn: (input: MojeRecipeInput) => saveMojeRecipe(input, drawer?.kind === 'recipe' ? drawer.recipe?.id : undefined),
    onSuccess: async (recipe) => {
      client.setQueryData<MojeRecipe[]>(recipesKey, (current = []) =>
        [...current.filter(({ id }) => id !== recipe.id), recipe].sort((a, b) => a.name.localeCompare(b.name, 'es')))
      setSelectedId(recipe.id)
      closeDrawer()
      await client.invalidateQueries({ queryKey: recipesKey })
    },
  })
  function onSaved(batch: Moje) {
    setReceipt(batch)
    closeDrawer()
    void client.invalidateQueries({ queryKey: mojeQueryKey })
    void invalidateInventoryDependencies(client)
  }
  function openRecipe(recipe?: MojeRecipe) {
    save.reset()
    setDrawer({ kind: 'recipe', recipe })
  }
  const openDetail = (batch: Moje) => setDrawer({ kind: 'detail', batch })
  return (
    <div className={styles.workspace}>
      {recipes.isError ? <p role="alert" className={styles.error}>{getErrorMessage(recipes.error, 'No se pudieron cargar las recetas.')}</p> : null}
      {recipes.isPending ? <p>Cargando recetas de moje…</p> : null}
      {recipes.isSuccess ? <section className={styles.launcher}>
        <div className={styles.cardHeading}>
          <span className={styles.icon}><Wheat aria-hidden="true" /></span>
          <div className={styles.sectionTitle}><h4>Producción por moje</h4><p>Usa una receta base para registrar los panes que salieron de la misma masa.</p></div>
        </div>
        <div className={styles.launchActions}>
          {selected ? <>
            <label className={styles.field}>Receta base
              <SearchableSelect aria-label="Receta base" searchPlaceholder="Buscar receta…" value={selected.id}
                onChange={(event) => setSelectedId(Number(event.target.value))}>
                {recipes.data.map((recipe) => <option key={recipe.id} value={recipe.id}>{recipe.name}</option>)}
              </SearchableSelect>
            </label>
            <AppButton startIcon={<Plus aria-hidden="true" />} disabled={!breads.length}
              onClick={() => setDrawer({ kind: 'batch', recipe: selected })}>Registrar moje</AppButton>
          </> : <AppButton startIcon={<Plus aria-hidden="true" />} onClick={() => openRecipe()}>Crear receta base</AppButton>}
        </div>
        {selected ? <div className={styles.recipeActions}>
          <p className={styles.muted}>{selected.expectedYield} panes esperados por moje · {selected.ingredients.length} {selected.ingredients.length === 1 ? 'insumo' : 'insumos'}</p>
          <AppButton variant="ghost" size="sm" onClick={() => openRecipe(selected)}>Editar receta</AppButton>
          <AppButton variant="ghost" size="sm" onClick={() => openRecipe()}>Nueva receta</AppButton>
        </div> : null}
        {selected && !breads.length ? <p className={styles.muted}>Para registrar un moje, asigna la categoría «Panes» a un producto elaborado por cantidades y vendido por unidad.</p> : null}
      </section> : null}
      {receipt ? <MojeSavedNotice batch={receipt} onOpen={() => openDetail(receipt)} /> : null}
      <MojeHistory batches={history.data ?? []} loading={history.isPending} failed={history.isError}
        onOpen={openDetail} onRetry={() => void history.refetch()} />
      <MojeSalesResults margins={margins.data ?? []} loading={margins.isPending} failed={margins.isError}
        onRetry={() => void margins.refetch()} />
      {drawer?.kind === 'recipe' ? <RecipeDrawer key={drawer.recipe?.id ?? 'new'} recipe={drawer.recipe} ingredients={ingredients}
        pending={save.isPending} onSave={save.mutate} onClose={closeDrawer}
        error={save.isError ? getErrorMessage(save.error, 'No se pudo guardar la receta.') : undefined} /> : null}
      {drawer?.kind === 'batch' ? <BatchDrawer recipe={drawer.recipe} ingredients={ingredients} breads={breads}
        onSaved={onSaved} onClose={closeDrawer} /> : null}
      {drawer?.kind === 'detail' ? <MojeDetailsDrawer batch={drawer.batch} onClose={closeDrawer} /> : null}
    </div>
  )
}
