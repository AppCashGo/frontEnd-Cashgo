import { useId } from 'react'
import { ReceiptText } from 'lucide-react'
import styles from './CheckoutInvoiceOption.module.css'

export function CheckoutInvoiceOption({ checked, reason, isSubmitting, onChange }: {
  checked: boolean
  reason: string | null
  isSubmitting: boolean
  onChange: (checked: boolean) => void
}) {
  const helpId = useId()
  const label = 'Facturar electrónicamente'
  return (
    <label className={styles.option} data-selected={checked || undefined}>
      <ReceiptText aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        <small id={helpId}>{reason ?? 'Solicita la emisión al confirmar el pago.'}</small>
      </span>
      <input
        aria-describedby={helpId}
        aria-label={label}
        checked={checked}
        disabled={isSubmitting || (!checked && Boolean(reason))}
        type="checkbox"
        onChange={event => onChange(event.target.checked)}
      />
    </label>
  )
}
