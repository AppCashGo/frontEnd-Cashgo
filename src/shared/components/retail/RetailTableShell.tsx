import type { ReactNode } from 'react'
import styles from './RetailUI.module.css'

type RetailTableShellProps = {
  action?: ReactNode
  children: ReactNode
  footer?: ReactNode
  id?: string
  isRefreshing?: boolean
  refreshingLabel?: string
  title?: ReactNode
  toolbar?: ReactNode
}

export function RetailTableShell({
  action,
  children,
  footer,
  id,
  isRefreshing = false,
  refreshingLabel = 'Actualizando...',
  title,
  toolbar,
}: RetailTableShellProps) {
  const hasHeader = title || action || isRefreshing

  return (
    <section className={styles.tableCard} id={id} tabIndex={id ? -1 : undefined}>
      {hasHeader ? (
        <div className={styles.tableHeader}>
          {title ? <h3 className={styles.tableTitle}>{title}</h3> : <span />}
          <div className={styles.tableHeaderActions}>
            {isRefreshing ? (
              <span className={styles.tableRefreshingLabel} role="status">
                {refreshingLabel}
              </span>
            ) : null}
            {action}
          </div>
        </div>
      ) : null}

      {toolbar ? <div className={styles.tableToolbar}>{toolbar}</div> : null}
      <div aria-busy={isRefreshing || undefined} className={styles.tableScroller}>{children}</div>
      {footer ? <div className={styles.tableFooter}>{footer}</div> : null}
    </section>
  )
}
