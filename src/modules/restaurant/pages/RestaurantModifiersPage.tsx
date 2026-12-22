import { useState } from 'react'
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { useRestaurantModifiersQuery, useSaveRestaurantModifiersMutation } from '@/modules/restaurant/hooks/use-restaurant-query'
import type { RestaurantOrderModifier } from '@/modules/restaurant/types/restaurant'
import { getDefaultModifierGroups } from '@/modules/restaurant/utils/restaurant-workspace'
import { routePaths } from '@/routes/route-paths'
import { RetailPageLayout } from '@/shared/components/retail/RetailPageLayout'
import { AppButton } from '@/shared/components/ui/AppButton'
import { PageLoadingState } from '@/shared/components/states/PageLoadingState'
import { useBusinessNavigationPreset } from '@/shared/hooks/use-business-navigation-preset'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { isTeamManagementRole } from '@/shared/constants/user-roles'
import styles from './RestaurantModifiersPage.module.css'

function ModifierEditor({ initial }: { initial: RestaurantOrderModifier[] }) {
  const [options, setOptions] = useState(initial)
  const [savedOptions, setSavedOptions] = useState(initial)
  const save = useSaveRestaurantModifiersMutation()
  const dirty = JSON.stringify(options) !== JSON.stringify(savedOptions)
  const valid = options.every(option => option.label.trim() && Number.isFinite(option.amount) && option.amount >= 0 && option.amount <= 99_999_999.99 && Math.abs(option.amount * 100 - Math.round(option.amount * 100)) < 0.00001)

  function patch(id: string, change: Partial<RestaurantOrderModifier>) {
    save.reset()
    setOptions(current => current.map(option => option.id === id ? { ...option, ...change } : option))
  }

  function add(kind: RestaurantOrderModifier['kind']) {
    save.reset()
    setOptions(current => [...current, { id: crypto.randomUUID(), label: '', amount: 0, kind }])
  }

  async function handleSave() {
    const result = await save.mutateAsync(options.map(option => ({ ...option, label: option.label.trim() })))
    setOptions(result.modifiers)
    setSavedOptions(result.modifiers)
  }

  return (
    <RetailPageLayout title="Adiciones y modificadores"
      meta="Configura las opciones que el equipo puede agregar a las comandas del restaurante."
      actions={<Link to={routePaths.products} className={styles.back}><ArrowLeft size={16} /> Volver a la carta</Link>}>
      <form className={styles.editor} onSubmit={event => { event.preventDefault(); void handleSave().catch(() => undefined) }}>
        <p>Estos modificadores estarán disponibles para todos los platos. Los pedidos guardados conservan sus valores originales.</p>
        <div className={styles.groups}>
          {(['ADD', 'REMOVE'] as const).map(kind => (
            <section key={kind} className={styles.group}>
              <header>
                <div><h2>{kind === 'ADD' ? 'Adiciones' : 'Sin ingredientes'}</h2>
                  <p>{kind === 'ADD' ? 'Complementos y cobros adicionales.' : 'Ingredientes que se pueden retirar y su descuento, si aplica.'}</p>
                </div>
                <AppButton size="sm" variant="secondary" disabled={options.length >= 100 || save.isPending} startIcon={<Plus size={16} />} onClick={() => add(kind)}>Agregar</AppButton>
              </header>
              {options.filter(option => option.kind === kind).map(option => (
                <div className={styles.row} key={option.id}>
                  <label>Nombre<input disabled={save.isPending} maxLength={120} required value={option.label} onChange={event => patch(option.id, { label: event.target.value })} /></label>
                  <label>{kind === 'ADD' ? 'Precio adicional ($)' : 'Descuento ($)'}<input disabled={save.isPending} type="number" required min={0} max={99_999_999.99} step=".01" value={Number.isNaN(option.amount) ? '' : option.amount} onChange={event => patch(option.id, { amount: event.target.valueAsNumber })} /></label>
                  <button className={styles.remove} disabled={save.isPending} aria-label={`Quitar ${option.label || 'modificador'}`} type="button" onClick={() => { save.reset(); setOptions(current => current.filter(item => item.id !== option.id)) }}><Trash2 size={18} /></button>
                </div>
              ))}
              {!options.some(option => option.kind === kind) && <p className={styles.empty}>No hay opciones configuradas.</p>}
            </section>
          ))}
        </div>
        {save.isError && <p role="alert" className={styles.error}>{getErrorMessage(save.error, 'No se pudieron guardar los modificadores.')}</p>}
        {save.isSuccess && <p role="status" className={styles.success}>Modificadores guardados.</p>}
        <div className={styles.actions}>
          <AppButton variant="secondary" disabled={!dirty || save.isPending} onClick={() => { setOptions(savedOptions); save.reset() }}>Descartar cambios</AppButton>
          <AppButton type="submit" disabled={!dirty || !valid} isLoading={save.isPending} startIcon={<Save size={16} />}>Guardar modificadores</AppButton>
        </div>
      </form>
    </RetailPageLayout>
  )
}

function RestaurantModifiersWorkspace() {
  const businessId = useAuthSessionStore(state => state.user?.businessId)
  const query = useRestaurantModifiersQuery()
  if (query.isPending) return <PageLoadingState title="Cargando modificadores…" />
  if (query.isError) return <section role="alert">No se pudieron consultar los modificadores. <AppButton variant="secondary" onClick={() => void query.refetch()}>Reintentar</AppButton></section>
  return <ModifierEditor key={businessId} initial={query.data.modifiers ?? getDefaultModifierGroups().flatMap(group => group.options)} />
}

export function RestaurantModifiersPage() {
  const preset = useBusinessNavigationPreset()
  const role = useAuthSessionStore(state => state.user?.role)
  if (preset !== 'restaurant' || !isTeamManagementRole(role)) return <Navigate replace to={routePaths.products} />
  return <RestaurantModifiersWorkspace />
}
