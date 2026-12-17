import type { ReactNode } from "react";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./RetailUI.module.css";

type RetailTableShellProps = {
  action?: ReactNode;
  className?: string;
  children: ReactNode;
  footer?: ReactNode;
  id?: string;
  isRefreshing?: boolean;
  refreshingLabel?: string;
  title?: ReactNode;
  toolbar?: ReactNode;
};

export function RetailTableShell({
  action,
  className,
  children,
  footer,
  id,
  isRefreshing = false,
  refreshingLabel = "Actualizando...",
  title,
  toolbar,
}: RetailTableShellProps) {
  const hasHeader = title || action || isRefreshing;

  return (
    <section
      className={joinClassNames(styles.tableCard, className)}
      id={id}
      tabIndex={id ? -1 : undefined}
    >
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
      <div
        aria-busy={isRefreshing || undefined}
        className={styles.tableScroller}
      >
        {children}
      </div>
      {footer ? <div className={styles.tableFooter}>{footer}</div> : null}
    </section>
  );
}
