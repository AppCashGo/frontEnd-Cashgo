import type { ReactNode } from "react";
import { ChevronRight, Store } from "lucide-react";
import { AppearanceControls } from "@/shared/appearance/AppearanceControls";
import { AppIcon } from "@/shared/components/icons/AppIcon";
import { useAppUiStore } from "@/shared/hooks/use-app-ui-store";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import styles from "./Header.module.css";

export function Header({ businessName, currentPage, notifications }: { businessName?: string | null; currentPage?: string; notifications?: ReactNode }) {
  const { dictionary } = useAppTranslation();
  const {
    isMobileSidebarOpen,
    isSidebarCollapsed,
    toggleMobileSidebar,
    toggleSidebarCollapse,
  } = useAppUiStore();
  const sidebarToggleLabel = isSidebarCollapsed
    ? dictionary.layout.header.expandSidebar
    : dictionary.layout.header.collapseSidebar;

  return (
    <header className={styles.header}>
      <button
        aria-controls="app-sidebar"
        aria-expanded={isMobileSidebarOpen}
        aria-label={dictionary.layout.header.menu}
        className={styles.mobileMenuButton}
        type="button"
        onClick={toggleMobileSidebar}
      >
        <AppIcon className={styles.mobileMenuIcon} name="menu" />
        <span>{dictionary.layout.header.menu}</span>
      </button>

      <button
        aria-controls="app-sidebar"
        aria-expanded={!isSidebarCollapsed}
        aria-label={sidebarToggleLabel}
        className={styles.desktopSidebarButton}
        type="button"
        onClick={toggleSidebarCollapse}
      >
        <AppIcon
          className={styles.sidebarToggleIcon}
          name={isSidebarCollapsed ? "panelOpen" : "panelClose"}
        />
      </button>
      <div className={styles.location}>
        {businessName && (
          <span className={styles.business}>
            <Store aria-hidden="true" />
            <span>{businessName}</span>
          </span>
        )}
        {businessName && currentPage && <ChevronRight aria-hidden="true" className={styles.separator} />}
        {currentPage && <strong className={styles.currentPage}>{currentPage}</strong>}
      </div>
      {notifications}
      <AppearanceControls />
    </header>
  );
}
