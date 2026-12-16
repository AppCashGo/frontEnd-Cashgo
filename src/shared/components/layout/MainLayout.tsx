import { useEffect, useRef } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { useBusinessPlan } from "@/modules/auth/hooks/use-business-plan";
import {
  getActiveBusiness,
  getActiveBusinessCategory,
  getActiveBusinessRole,
} from "@/modules/auth/utils/get-active-business";
import {
  getModuleLandingPath,
  getModuleNavigationRoutes,
} from "@/routes/module-navigation-routes";
import { routePaths } from "@/routes/route-paths";
import { Header } from "@/shared/components/layout/Header";
import { Sidebar } from "@/shared/components/layout/Sidebar";
import { ExperienceCenter } from "@/shared/components/experience/ExperienceCenter";
import { OfflineSalesSyncManager } from "@/modules/sales/components/OfflineSalesSyncManager";
import { useBusinessNavigationPreset } from "@/shared/hooks/use-business-navigation-preset";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import { useAppUiStore } from "@/shared/hooks/use-app-ui-store";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./MainLayout.module.css";

export function MainLayout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const { languageCode } = useAppTranslation();
  const user = useAuthSessionStore((state) => state.user);
  const plan = useBusinessPlan().data?.plan;
  const businessName = getActiveBusiness(user)?.businessName ?? user?.businessName;
  const activeBusinessCategory = getActiveBusinessCategory(user);
  const activeBusinessRole = getActiveBusinessRole(user);
  const navigationPreset = useBusinessNavigationPreset();
  const isRetailPreset = navigationPreset === "retail";
  const isSimpleCashPreset = navigationPreset === "simpleCash";
  const {
    isSidebarCollapsed,
    isMobileSidebarOpen,
    closeMobileSidebar,
  } = useAppUiStore();

  useEffect(() => {
    closeMobileSidebar();
  }, [closeMobileSidebar, location.pathname]);

  useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const desktop = window.matchMedia("(min-width: 992px)");
    const closeOnDesktop = () => {
      if (desktop.matches) closeMobileSidebar();
    };
    closeOnDesktop();
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [closeMobileSidebar, isMobileSidebarOpen]);

  useEffect(() => {
    document.documentElement.lang = languageCode;
  }, [languageCode]);

  const currentModule = getModuleNavigationRoutes(
    languageCode,
    activeBusinessCategory,
    activeBusinessRole,
  ).find(
    (route) =>
      location.pathname === route.path ||
      location.pathname.startsWith(`${route.path}/`),
  );

  if (activeBusinessRole && currentModule && !currentModule.isVisible) {
    return (
      <Navigate
        replace
        to={getModuleLandingPath(
          languageCode,
          activeBusinessCategory,
          activeBusinessRole,
        )}
      />
    );
  }

  const moduleAllowed = !plan || !currentModule ||
    !["billing", "quotes", "reports", "deliveries"].includes(currentModule.segment) ||
    plan.modules.some((module) => module === currentModule.segment);

  return (
    <div
      className={joinClassNames(
        styles.shell,
        isRetailPreset && styles.shellRetail,
        isSidebarCollapsed && styles.shellCollapsed,
      )}
    >
      <button
        className={styles.skipLink}
        type="button"
        onClick={() => mainRef.current?.focus()}
      >
        {languageCode === "en" ? "Skip to content" : "Ir al contenido"}
      </button>

      <Sidebar
        isCollapsed={isSidebarCollapsed}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={closeMobileSidebar}
      />

      <button
        aria-label={languageCode === "en" ? "Close navigation" : "Cerrar navegación"}
        className={joinClassNames(
          styles.backdrop,
          isMobileSidebarOpen && styles.backdropVisible,
        )}
        type="button"
        onClick={closeMobileSidebar}
      />

      <div
        className={joinClassNames(
          styles.content,
          isRetailPreset && styles.contentRetail,
        )}
      >
        <Header
          businessName={businessName}
          currentPage={location.pathname === routePaths.salesNew
            ? (languageCode === "en" ? "Point of sale" : "Punto de venta")
            : currentModule?.label}
        />

        <main
          className={styles.main}
          ref={mainRef}
          tabIndex={-1}
        >
          <div
            className={joinClassNames(
              styles.mainInner,
              isRetailPreset && styles.mainInnerRetail,
            )}
          >
            {plan?.blocked ? (
              <section role="status">
                <h1>{plan.blocked === "suspended" ? "Empresa suspendida" : "Plan vencido"}</h1>
                <p>Contacta a administración de CashGo para reactivar el acceso a esta empresa.</p>
              </section>
            ) : moduleAllowed ? <Outlet /> : (
              <section role="status">
                <h1>Módulo fuera del plan</h1>
                <p>Contacta a administración de CashGo para habilitarlo.</p>
              </section>
            )}
          </div>
        </main>
      </div>

      {!plan?.blocked && !isSimpleCashPreset ? <ExperienceCenter key={`${user?.id}:${user?.businessId}`} assistantEnabled={activeBusinessRole !== "ACCOUNTANT" && (!plan || plan.modules.includes("assistant"))} /> : null}
      {!plan?.blocked && !isSimpleCashPreset ? <OfflineSalesSyncManager /> : null}
    </div>
  );
}
