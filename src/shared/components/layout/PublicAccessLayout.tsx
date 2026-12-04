import type { ReactNode } from "react";
import { BrandLogo } from "@/shared/components/brand/BrandLogo";
import styles from "./PublicAccessLayout.module.css";

export function PublicAccessLayout({ children }: { children: ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <BrandLogo brand="CashGo" size="sm" className={styles.brand} />
        {children}
      </div>
    </main>
  );
}
