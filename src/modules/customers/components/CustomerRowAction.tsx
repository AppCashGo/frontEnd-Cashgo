import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from '../pages/CustomersPage.module.css'

type CustomerRowActionProps = {
  label: string
  tooltip?: string
  children: ReactNode
  tone?: 'payment' | 'danger'
  disabledReason?: string
  disabled?: boolean
  onClick: () => void
}

export function CustomerRowAction({
  label,
  tooltip = label,
  children,
  tone,
  disabledReason,
  disabled,
  onClick,
}: CustomerRowActionProps) {
  const descriptionId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const tooltipRef = useRef<HTMLSpanElement>(null)
  const [isOpen, setOpen] = useState(false)

  useLayoutEffect(() => {
    if (!isOpen || disabled) return
    const button = buttonRef.current
    const bubble = tooltipRef.current
    if (!button || !bubble) return

    const updatePosition = () => {
      const { top, bottom, left, right, width } = button.getBoundingClientRect()
      const { clientWidth, clientHeight } = document.documentElement
      if (bottom <= 0 || top >= clientHeight || right <= 0 || left >= clientWidth) {
        setOpen(false)
        return
      }
      const tip = bubble.getBoundingClientRect()
      const edge = 8
      const rightLimit = clientWidth - tip.width - edge
      const bottomLimit = clientHeight - tip.height - edge
      const above = top - tip.height - edge
      bubble.style.left = `${Math.max(edge, Math.min(left + (width - tip.width) / 2, rightLimit))}px`
      bubble.style.top = `${above >= edge ? above : Math.max(edge, Math.min(bottom + edge, bottomLimit))}px`
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    function dismissOnOutsidePress(event: PointerEvent) {
      if (event.target instanceof Node && !buttonRef.current?.contains(event.target)) setOpen(false)
    }

    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)
    document.addEventListener('keydown', dismissOnEscape)
    document.addEventListener('pointerdown', dismissOnOutsidePress)
    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
      document.removeEventListener('keydown', dismissOnEscape)
      document.removeEventListener('pointerdown', dismissOnOutsidePress)
    }
  }, [disabled, isOpen, tooltip, disabledReason])

  return (
    <>
      <button
        aria-describedby={disabledReason || (isOpen && !disabled) ? descriptionId : undefined}
        aria-disabled={disabledReason ? true : undefined}
        aria-label={label}
        className={styles.customerRowAction}
        data-tone={tone}
        disabled={disabled}
        ref={buttonRef}
        type="button"
        onBlur={() => setOpen(false)}
        onClick={() => {
          if (disabledReason) {
            setOpen(true)
            return
          }
          setOpen(false)
          onClick()
        }}
        onFocus={() => setOpen(true)}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'touch') setOpen(true)
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'touch') setOpen(false)
        }}
      >
        {children}
      </button>
      {disabledReason ? <span hidden id={descriptionId}>{disabledReason}</span> : null}
      {isOpen && !disabled
        ? createPortal(
            <span className={styles.customerActionTooltip} id={disabledReason ? undefined : descriptionId} ref={tooltipRef} role="tooltip">
              {disabledReason ?? tooltip}
            </span>,
            document.body,
          )
        : null}
    </>
  )
}
