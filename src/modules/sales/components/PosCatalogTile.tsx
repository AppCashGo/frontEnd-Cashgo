import { Layers3, Plus, Star } from 'lucide-react'
import type { Product } from '@/modules/products/types/product'
import { getProductAvailabilityLabel, getProductSaleAvailability } from '@/modules/products/utils/product-sale-availability'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import { formatCurrency } from '@/shared/utils/format-currency'
import { SalesProductPhoto } from './SalesVisuals'
import styles from './PointOfSaleLayout.module.css'

export function PosCatalogTile({
  name, product, optionCount, price, quantity, available, updatingFavorite, onSelect, onFavorite,
}: {
  name: string
  product: Product
  optionCount: number
  price: number
  quantity: number
  available: boolean
  updatingFavorite: boolean
  onSelect: () => void
  onFavorite: () => void
}) {
  const grouped = optionCount > 1
  const stock = getProductSaleAvailability(product)
  const image = resolveProductImageUrl(product.variantGroup?.imageUrls) ??
    resolveProductImageUrl(product.imageUrls)
  const stockTone = grouped || stock === null ? 'neutral'
    : stock === 0 ? 'empty' : stock <= Math.max(product.minStock, 5) ? 'low' : 'ready'

  return (
    <article className={styles.tile} data-selected={quantity > 0 || undefined}>
      <button className={styles.tileButton} disabled={!available} type="button" onClick={onSelect}>
        <span className={styles.tileMedia}>
          <SalesProductPhoto src={image} />
          {quantity > 0 && <span className={styles.tileCount} key={quantity}>{quantity} en canasta</span>}
        </span>
        <span className={styles.tileInfo}>
          <strong className={styles.tileName}>{name}</strong>
          <span className={styles.stock} data-tone={stockTone}>
            {grouped ? <><Layers3 aria-hidden="true" /> {optionCount} opciones</> : getProductAvailabilityLabel(product)}
          </span>
          <span className={styles.tilePriceRow}>
            <span>{grouped && <small>Desde </small>}{formatCurrency(price)}</span>
            <span className={styles.addMark} aria-hidden="true"><Plus /></span>
          </span>
        </span>
      </button>
      {!grouped && (
        <button
          aria-label={`${product.isFavorite ? 'Quitar de' : 'Agregar a'} favoritos: ${product.name}`}
          aria-pressed={product.isFavorite}
          className={styles.favorite}
          disabled={updatingFavorite}
          type="button"
          onClick={onFavorite}
        >
          <Star aria-hidden="true" fill={product.isFavorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </article>
  )
}

export function PosCatalogLoading() {
  return (
    <div className={styles.catalogGrid} role="status" aria-label="Cargando productos">
      {Array.from({ length: 8 }, (_, index) => (
        <div className={styles.skeleton} key={index} aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  )
}
