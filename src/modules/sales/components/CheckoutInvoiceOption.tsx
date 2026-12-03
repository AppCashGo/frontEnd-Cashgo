import { useId } from 'react'
import { ReceiptText } from 'lucide-react'
import styles from './CheckoutInvoiceOption.module.css'

export function CheckoutInvoiceOption({ checked, reason, isSubmitting, sandbox, onChange }: {
  checked: boolean
  reason: string | null
  isSubmitting: boolean
  sandbox: boolean
  onChange: (checked: boolean) => void
}) {
  const helpId = useId()
  const label = sandbox ? 'Facturar electrónicamente en modo de prueba' : 'Facturar electrónicamente'
  return (
    <label className={styles.option} data-selected={checked || undefined}>
      <ReceiptText aria-hidden="true" />
      <span>
        <strong>{label}</strong>
        <small id={helpId}>{reason ?? (sandbox ? 'Envía la venta al sandbox de Alanube.' : 'Solicita la emisión al confirmar el pago.')}</small>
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
