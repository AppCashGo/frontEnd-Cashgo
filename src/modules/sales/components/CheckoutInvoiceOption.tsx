import { useId } from 'react'
import { ReceiptText, RotateCw } from 'lucide-react'
import { AppButton } from '@/shared/components/ui/AppButton'
import styles from './CheckoutInvoiceOption.module.css'

export function CheckoutInvoiceOption({ checked, reason, isSubmitting, onChange, onRetry }: {
  checked: boolean
  reason: string | null
  isSubmitting: boolean
  onChange: (checked: boolean) => void
  onRetry?: () => void
}) {
  const helpId = useId()
  const label = 'Facturar electrónicamente'
  return (
    <div className={styles.group}>
      <label className={styles.option} data-selected={checked || undefined}>
        <ReceiptText aria-hidden="true" />
        <span>
          <strong>{label}</strong>
          <small id={helpId} aria-live="polite">{reason ?? 'Solicita la emisión al confirmar el pago.'}</small>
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
      {onRetry ? (
        <AppButton
          size="sm"
          variant="secondary"
          startIcon={<RotateCw aria-hidden="true" />}
          disabled={isSubmitting}
          onClick={onRetry}
        >
          Reintentar verificación
        </AppButton>
      ) : null}
    </div>
  )
}
