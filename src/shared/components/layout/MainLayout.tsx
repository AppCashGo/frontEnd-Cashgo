import { useEffect, useRef } from "react";
import {
  Link,
  Navigate,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import {
  planDismissed,
  useBusinessPlan,
} from "@/modules/auth/hooks/use-business-plan";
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
import { BusinessNotificationsCenter } from "@/shared/components/experience/BusinessNotificationsCenter";
import { ExperienceCenter } from "@/shared/components/experience/ExperienceCenter";
import { OfflineSalesSyncManager } from "@/modules/sales/components/OfflineSalesSyncManager";
import { useBusinessNavigationPreset } from "@/shared/hooks/use-business-navigation-preset";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import { useAppUiStore } from "@/shared/hooks/use-app-ui-store";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./MainLayout.module.css";
import { PageLoadingState } from "@/shared/components/states/PageLoadingState";

export function MainLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);
  const { languageCode } = useAppTranslation();
  const user = useAuthSessionStore((state) => state.user);
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const planQuery = useBusinessPlan();
  const plan = planQuery.data?.plan;
  const quota = planQuery.data?.quota;
  const businessName =
    getActiveBusiness(user)?.businessName ?? user?.businessName;
  const activeBusinessCategory = getActiveBusinessCategory(user);
  const activeBusinessRole = getActiveBusinessRole(user);
  const navigationPreset = useBusinessNavigationPreset();
  const isRetailPreset = navigationPreset === "retail";
  const isSimpleCashPreset = navigationPreset === "simpleCash";
  const { isSidebarCollapsed, isMobileSidebarOpen, closeMobileSidebar } =
    useAppUiStore();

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
  const preview =
    plan?.blocked === "unsubscribed" || plan?.blocked === "expired";

  if (planQuery.isLoading)
    return <PageLoadingState title="Verificando tu plan…" />;
  if (
    preview &&
    user &&
    accessToken &&
    !planDismissed(accessToken, user.businessId)
  ) {
    return <Navigate to={routePaths.plans} replace />;
  }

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

  const moduleAllowed =
    !plan ||
    !currentModule ||
    !["billing", "quotes", "reports", "deliveries"].includes(
      currentModule.segment,
    ) ||
    (!preview &&
      plan.modules.some((module) => module === currentModule.segment));

  let workspace = <Outlet />;
  if (plan?.blocked === "suspended") {
    workspace = (
      <section role="status">
        <h1>Empresa suspendida</h1>
        <p>Consulta los planes para reactivar el acceso a esta empresa.</p>
        <Link to={routePaths.plans}>Ver planes</Link>
      </section>
    );
  } else if (!moduleAllowed) {
    workspace = (
      <section role="status">
        <h1>Módulo fuera del plan</h1>
        <p>Elige un plan que incluya esta funcionalidad.</p>
        <Link to={routePaths.plans}>Ver planes disponibles</Link>
      </section>
    );
  } else if (preview) {
    workspace = (
      <div
        onClickCapture={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest(
              "button, a, input, select, textarea, [role=button]",
            )
          ) {
            event.preventDefault();
            event.stopPropagation();
            navigate(routePaths.plans);
          }
        }}
        onSubmitCapture={(event) => {
          event.preventDefault();
          event.stopPropagation();
          navigate(routePaths.plans);
        }}
      >
        <Outlet />
      </div>
    );
  }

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
        aria-label={
          languageCode === "en" ? "Close navigation" : "Cerrar navegación"
        }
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
        {plan?.blocked ? (
          <div className={styles.planBanner}>
            <div>
              <strong>
                {plan.blocked === "unsubscribed"
                  ? "Aún no tienes un plan activo"
                  : plan.blocked === "expired"
                    ? "Tu plan venció"
                    : "Empresa suspendida"}
              </strong>
              <span>
                {plan.blocked === "unsubscribed"
                  ? "Explora CashGo y activa un plan para registrar tus operaciones."
                  : "Consulta las opciones para recuperar el acceso."}
              </span>
            </div>
            <Link to={routePaths.plans}>Ver planes</Link>
          </div>
        ) : (
          <div className={styles.planSummary}>
            <span>
              {plan?.planName ? `Plan ${plan.planName}` : "Mi suscripción"}
              {quota && plan?.modules.includes("billing")
                ? ` · ${quota.remaining} de ${quota.limit} facturas disponibles`
                : ""}
            </span>
            {quota && quota.limit > 0 && quota.remaining <= quota.limit * 0.2 && plan?.modules.includes("billing") ? (
              <Link to={routePaths.plans + "#paquetes"}>Ampliar cupo</Link>
            ) : <Link to={routePaths.plans}>Mi plan</Link>}
          </div>
        )}
        <Header
          notifications={<BusinessNotificationsCenter key={`${user?.id}:${user?.businessId}`} showOperational={!plan?.blocked && !isSimpleCashPreset} />}
          businessName={businessName}
          currentPage={
            location.pathname === routePaths.salesNew
              ? languageCode === "en"
                ? "Point of sale"
                : "Punto de venta"
              : currentModule?.label
          }
        />

        <main className={styles.main} ref={mainRef} tabIndex={-1}>
          <div
            className={joinClassNames(
              styles.mainInner,
              isRetailPreset && styles.mainInnerRetail,
            )}
          >
            {workspace}
          </div>
        </main>
      </div>

      {!plan?.blocked && !isSimpleCashPreset ? (
        <ExperienceCenter
          key={`${user?.id}:${user?.businessId}`}
          assistantEnabled={
            activeBusinessRole !== "ACCOUNTANT" &&
            (!plan || plan.modules.includes("assistant"))
          }
        />
      ) : null}
      {!plan?.blocked && !isSimpleCashPreset ? (
        <OfflineSalesSyncManager />
      ) : null}
    </div>
  );
}
