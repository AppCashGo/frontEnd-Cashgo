import { formatCurrency } from '@/shared/utils/format-currency'
import styles from './PointOfSaleLayout.module.css'

export function PosAmount({ value, announce = false }: { value: number; announce?: boolean }) {
  return (
    <span aria-live={announce ? 'polite' : undefined} aria-atomic={announce || undefined}>
      <span className={styles.amount} key={value}>{formatCurrency(value)}</span>
    </span>
  )
}
