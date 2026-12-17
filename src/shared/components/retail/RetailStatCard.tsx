import type { ReactNode } from "react";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./RetailUI.module.css";

type RetailStatCardProps = {
  label: string;
  value: string;
  hint?: string;
  icon?: ReactNode;
  className?: string;
  valueClassName?: string;
  details?: ReactNode;
};

export function RetailStatCard({
  label,
  value,
  hint,
  icon,
  className,
  valueClassName,
  details,
}: RetailStatCardProps) {
  return (
    <article className={joinClassNames(styles.summaryCard, className)}>
      <div className={styles.summaryCardHeader}>
        {icon ? <span className={styles.summaryIcon}>{icon}</span> : null}
        <p className={styles.summaryLabel}>{label}</p>
      </div>
      <p className={joinClassNames(styles.summaryValue, valueClassName)}>
        {value}
      </p>
      {hint ? <p className={styles.summaryHint}>{hint}</p> : null}
      {details}
    </article>
  );
}
