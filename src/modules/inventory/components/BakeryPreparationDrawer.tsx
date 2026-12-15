import { useId, useState } from 'react'
import { ChefHat } from 'lucide-react'
import { useRegisterInventoryProductionMutation } from '@/modules/inventory/hooks/use-inventory-query'
import type { ProductRecipe } from '@/modules/inventory/types/inventory'
import type { Product } from '@/modules/products/types/product'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { DrawerActionFooter } from '@/shared/components/ui/DrawerActionFooter'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './BakeryDailyOperationsPanel.module.css'

type Props = {
  product: Product
  recipe: ProductRecipe
  onClose: () => void
  onSaved: (quantity: number) => void
}

export function BakeryPreparationDrawer({ product, recipe, onClose, onSaved }: Props) {
  const formId = useId()
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mutation = useRegisterInventoryProductionMutation()
  const portions = Number(quantity)
  const valid = Number.isSafeInteger(portions) && portions > 0

  async function save() {
    if (!valid || mutation.isPending) return
    setError(null)
    try {
      const result = await mutation.mutateAsync({
        items: [{ productId: product.id, quantity: portions }],
        useFullRecipe: true,
        reason: note.trim() || 'Preparación registrada desde Recetas.',
      })
      onSaved(result.totalUnits)
    } catch (error) {
      setError(getErrorMessage(error, 'No pudimos registrar la preparación.'))
    }
  }

  return (
    <AppDrawer isOpen size="md" title="Registrar olla o tanda" description={product.name}
      onClose={() => { if (!mutation.isPending) onClose() }}
      footer={<DrawerActionFooter layout="inline">
        <AppButton variant="secondary" disabled={mutation.isPending} onClick={onClose}>Cancelar</AppButton>
        <AppButton type="submit" form={formId} disabled={!valid} isLoading={mutation.isPending} loadingLabel="Guardando…">
          Guardar preparación
        </AppButton>
      </DrawerActionFooter>}>
      <form id={formId} className={styles.operationWorkspace} onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}>
        <div className={styles.readyState}>
          <ChefHat aria-hidden="true" />
          <div><strong>{product.stock} porciones disponibles</strong><span>La receta rinde aproximadamente {recipe.yieldQuantity} porciones.</span></div>
        </div>
        <label className={styles.reason}>
          <span>¿Cuántas porciones salieron?</span>
          <input type="number" min="1" step="1" inputMode="numeric" required value={quantity}
            onChange={(event) => setQuantity(event.target.value)} disabled={mutation.isPending} />
        </label>
        <label className={styles.reason}>
          <span>Nota opcional</span>
          <input maxLength={255} value={note} onChange={(event) => setNote(event.target.value)} disabled={mutation.isPending} />
        </label>
        <p className={styles.empty}>Se descontarán los insumos de una receta completa y se sumarán las porciones que salieron.</p>
        {error ? <p role="alert" className={styles.feedback}>{error}</p> : null}
      </form>
    </AppDrawer>
  )
}
