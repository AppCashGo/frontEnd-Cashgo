import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { getCurrentAuthUser } from "@/modules/auth/services/auth-api";
import { usePlatformAccess } from "@/modules/platform-admin/platform-admin-api";
import { hasBusinessPlanModule, useBusinessPlan } from "@/modules/auth/hooks/use-business-plan";
import {
  getActiveBusiness,
  getActiveBusinessCategory,
  getActiveBusinessRole,
  isActiveBusiness as matchesActiveBusiness,
} from "@/modules/auth/utils/get-active-business";
import { useCreateManagedBusinessMutation } from "@/modules/settings/hooks/use-settings-query";
import { CreateBusinessModal } from "@/shared/components/business/CreateBusinessModal";
import { getBusinessNavigationPreset } from "@/shared/constants/business-categories";
import { isAdminWorkspaceRole } from "@/shared/constants/user-roles";
import { BrandLogo } from "@/shared/components/brand/BrandLogo";
import { AppIcon, type AppIconName } from "@/shared/components/icons/AppIcon";
import { LanguageSelect } from "@/shared/components/ui/LanguageSelect";
import {
  getModuleLandingPath,
  getModuleNavigationRoutes,
} from "@/routes/module-navigation-routes";
import { routePaths, routeSegments } from "@/routes/route-paths";
import { preloadAppRoute } from "@/routes/route-page-loaders";
import { useDialogFocus } from "@/shared/hooks/use-dialog-focus";
import { useBusinessNavigationPreset } from "@/shared/hooks/use-business-navigation-preset";
import { useTranslationsQuery } from "@/shared/hooks/use-translations-query";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import { hasPendingBusinessWrites, resolveApiAssetUrl } from "@/shared/services/api-client";
import { getAuthWorkspaceVersion } from "@/shared/services/auth-session";
import { useToast } from "@/shared/hooks/use-toast";
import { joinClassNames } from "@/shared/utils/join-class-names";
import styles from "./Sidebar.module.css";

type SidebarProps = {
  isCollapsed: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
};

type SidebarIconName = AppIconName;

type SidebarIconProps = {
  name: SidebarIconName;
  className?: string;
};

function SidebarIcon({ name, className }: SidebarIconProps) {
  return <AppIcon className={className} name={name} />;
}

function BusinessAvatar({
  className,
  logoUrl,
  name,
}: {
  className: string;
  logoUrl?: string | null;
  name: string;
}) {
  const resolvedLogoUrl = resolveApiAssetUrl(logoUrl);
  const [hasImageError, setHasImageError] = useState(false);

  useEffect(() => {
    setHasImageError(false);
  }, [resolvedLogoUrl]);

  return (
    <div className={className}>
      {resolvedLogoUrl && !hasImageError ? (
        <img
          alt=""
          src={resolvedLogoUrl}
          onError={() => setHasImageError(true)}
        />
      ) : (
        name.trim().charAt(0) || "?"
      )}
    </div>
  );
}

function getRouteIconName(segment: string): SidebarIconName {
  switch (segment) {
    case routeSegments.dashboard:
    case routeSegments.simpleCashSummary:
      return "dashboard";
    case routeSegments.sales:
      return "sales";
    case routeSegments.deliveries:
      return "deliveries";
    case routeSegments.movements:
      return "movements";
    case routeSegments.cashRegister:
    case routeSegments.simpleCashOpening:
      return "money";
    case routeSegments.simpleCashIncome:
      return "cashIncome";
    case routeSegments.simpleCashExpense:
      return "cashExpense";
    case routeSegments.simpleCashReconciliations:
      return "cashCount";
    case routeSegments.simpleCashHistory:
      return "cashHistory";
    case routeSegments.billing:
      return "billing";
    case routeSegments.reports:
      return "reports";
    case routeSegments.inventory:
      return "inventory";
    case routeSegments.bakery:
      return "bakery";
    case routeSegments.products:
      return "products";
    case routeSegments.expenses:
      return "expenses";
    case routeSegments.employees:
      return "employees";
    case routeSegments.quotes:
      return "quotes";
    case routeSegments.money:
      return "money";
    case routeSegments.customers:
      return "customers";
    case routeSegments.suppliers:
      return "suppliers";
    case routeSegments.settings:
      return "settings";
    default:
      return "dashboard";
  }
}

function getRoleLabel(
  role: string | undefined,
  dictionary: ReturnType<typeof useAppTranslation>["dictionary"],
) {
  if (!role) {
    return "";
  }

  const roles = dictionary.layout.roles as Record<string, string>;

  return roles[role] ?? role;
}

export function Sidebar({
  isCollapsed,
  isMobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const mobileNavigation = useDialogFocus<HTMLElement>(
    isMobileOpen,
    onCloseMobile,
  );
  const [isSupportOpen, setIsSupportOpen] = useState(true);
  const [isCreateBusinessOpen, setCreateBusinessOpen] = useState(false);
  const [isBusinessMenuOpen, setBusinessMenuOpen] = useState(false);
  const location = useLocation();
  const businessMenuRef = useRef<HTMLDivElement | null>(null);
  const user = useAuthSessionStore((state) => state.user);
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const setSession = useAuthSessionStore((state) => state.setSession);
  const setActiveBusiness = useAuthSessionStore(
    (state) => state.setActiveBusiness,
  );
  const addBusiness = useAuthSessionStore((state) => state.addBusiness);
  const clearSession = useAuthSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const createManagedBusinessMutation = useCreateManagedBusinessMutation();
  const { dictionary, languageCode, translationId, setLanguagePreference } =
    useAppTranslation();
  const { data: translations = [] } = useTranslationsQuery();
  const navigationPreset = useBusinessNavigationPreset();
  const usesRetailStyles =
    navigationPreset === "retail" || navigationPreset === "simpleCash";
  const activeBusiness = getActiveBusiness(user);
  const activeBusinessCategory = getActiveBusinessCategory(user);
  const activeBusinessRole = getActiveBusinessRole(user);
  const platformAccess = usePlatformAccess();
  const plan = useBusinessPlan().data?.plan;
  const navigationRoutes = getModuleNavigationRoutes(
    languageCode,
    activeBusinessCategory,
    activeBusinessRole,
  );
  const navigationGroups = [
    { id: "operation", label: languageCode === "es" ? "Operación" : "Operations" },
    { id: "finance", label: languageCode === "es" ? "Finanzas" : "Finance" },
    { id: "inventory", label: languageCode === "es" ? "Inventario y producción" : "Inventory and production" },
    { id: "contacts", label: languageCode === "es" ? "Contactos y equipo" : "Contacts and team" },
    { id: "administration", label: languageCode === "es" ? "Administración" : "Administration" },
  ] as const;
  const visibleRoutes = navigationRoutes.filter(route =>
    route.isVisible &&
    !(navigationPreset === "simpleCash" &&
      (route.segment === routeSegments.simpleCashOpening ||
        route.segment === routeSegments.simpleCashExpense)),
  );
  const hasMultipleBusinesses = Boolean(user && user.businesses.length > 1);
  const activeRoleLabel = getRoleLabel(
    activeBusinessRole ?? undefined,
    dictionary,
  );

  useEffect(() => {
    if (!accessToken) {
      return undefined;
    }

    let isActive = true;
    const requestedBusinessId = useAuthSessionStore.getState().user?.businessId;
    const requestedWorkspaceVersion = getAuthWorkspaceVersion();

    const refreshAccess = () =>
      void getCurrentAuthUser()
        .then((freshUser) => {
          const session = useAuthSessionStore.getState();
          if (
            isActive &&
            getAuthWorkspaceVersion() === requestedWorkspaceVersion &&
            session.accessToken === accessToken &&
            session.user?.businessId === requestedBusinessId
          ) {
            setSession({ accessToken, user: freshUser });
          }
        })
        .catch(() => {
          // Other authenticated requests handle expired sessions globally.
        });

    refreshAccess();
    window.addEventListener("focus", refreshAccess);
    window.addEventListener("online", refreshAccess);
    return () => {
      isActive = false;
      window.removeEventListener("focus", refreshAccess);
      window.removeEventListener("online", refreshAccess);
    };
  }, [accessToken, setSession]);

  useEffect(() => {
    if (!isBusinessMenuOpen) {
      return undefined;
    }

    function handlePointerDown(event: MouseEvent) {
      if (
        businessMenuRef.current &&
        !businessMenuRef.current.contains(event.target as Node)
      ) {
        setBusinessMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isBusinessMenuOpen]);

  function handleRouteClick() {
    onCloseMobile();
    setBusinessMenuOpen(false);
  }

  function handleBusinessChange(nextBusinessId: string) {
    const nextBusiness = user?.businesses.find(
      (business) => business.id === nextBusinessId,
    );

    setBusinessMenuOpen(false);

    if (!nextBusiness || nextBusinessId === user?.businessId) {
      return;
    }

    if (queryClient.isMutating() || (user && hasPendingBusinessWrites(user.businessId))) {
      toast.showWarning("Espera a que se termine de guardar la operación antes de cambiar de negocio.");
      return;
    }

    void queryClient.cancelQueries();
    toast.clear();

    setActiveBusiness(nextBusinessId);
    const currentPreset = getBusinessNavigationPreset(activeBusinessCategory);
    const nextPreset = getBusinessNavigationPreset(
      nextBusiness.businessCategory,
    );
    const shouldRedirect =
      location.pathname === routePaths.dashboard ||
      (currentPreset !== nextPreset &&
        !(location.pathname === routePaths.settings && isAdminWorkspaceRole(nextBusiness.role)));

    if (shouldRedirect) {
      navigate(
        getModuleLandingPath(
          languageCode,
          nextBusiness.businessCategory,
          nextBusiness.role,
        ),
      );
    }

    onCloseMobile();
  }

  function handleLogout() {
    queryClient.clear();
    clearSession();
    onCloseMobile();
    navigate(routePaths.auth, { replace: true });
  }

  function renderNavigationRoute(route: (typeof navigationRoutes)[number]) {
    const featureBadge = plan?.blocked
      ? "PLAN"
      : !hasBusinessPlanModule(plan, route.segment)
        ? dictionary.layout.sidebar.proBadge
        : null;
    const expanded = location.pathname === route.path || location.pathname.startsWith(`${route.path}/`);
    return (
      <div key={route.path} className={styles.navEntry}>
        <NavLink
          to={route.path}
          className={({ isActive }) =>
            joinClassNames(
              styles.navItem,
              usesRetailStyles && styles.navItemRetail,
              (isActive ||
                (route.segment === routeSegments.simpleCashIncome &&
                  location.pathname === routePaths.simpleCashExpense)) &&
                styles.navItemActive,
            )
          }
          onClick={handleRouteClick}
          onFocus={() => preloadAppRoute(route.path)}
          onMouseEnter={() => preloadAppRoute(route.path)}
          onTouchStart={() => preloadAppRoute(route.path)}
        >
          <span className={styles.shortLabel}>
            <SidebarIcon
              className={styles.navIcon}
              name={getRouteIconName(route.segment)}
            />
          </span>

          <span className={styles.copy}>
            <span className={styles.labelRow}>
              <span className={styles.label}>{route.label}</span>
              <span className={styles.labelMeta}>
                {featureBadge && (
                  <span className={styles.featureBadge}>{featureBadge}</span>
                )}
                {route.children?.length ? (
                  <span className={styles.navChevron}>{expanded ? "⌄" : "›"}</span>
                ) : null}
              </span>
            </span>
          </span>
        </NavLink>

        {expanded && route.children?.length ? (
          <div className={styles.navChildren}>
            {route.children.map((child) =>
              child.path && !child.isDisabled ? (
                <NavLink
                  key={`${route.path}-${child.label}`}
                  to={child.path}
                  end
                  className={({ isActive }) =>
                    joinClassNames(
                      styles.navChild,
                      isActive && (child.path?.includes("?") ? location.search === child.path.slice(child.path.indexOf("?")) : !route.children?.some(item => item.path?.includes("?") && item.path === location.pathname + location.search)) && styles.navChildActive,
                    )
                  }
                  onClick={handleRouteClick}
                  onFocus={() => child.path && preloadAppRoute(child.path)}
                  onMouseEnter={() => child.path && preloadAppRoute(child.path)}
                  onTouchStart={() => child.path && preloadAppRoute(child.path)}
                >
                  {child.label}
                </NavLink>
              ) : (
                <span
                  key={`${route.path}-${child.label}`}
                  className={joinClassNames(
                    styles.navChild,
                    styles.navChildDisabled,
                  )}
                >
                  {child.label}
                </span>
              ),
            )}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <aside
        id="app-sidebar"
        aria-label={isMobileOpen ? dictionary.layout.header.menu : undefined}
        aria-modal={isMobileOpen || undefined}
        role={isMobileOpen ? "dialog" : undefined}
        ref={mobileNavigation.panelRef}
        tabIndex={isMobileOpen ? -1 : undefined}
        onKeyDown={mobileNavigation.onKeyDown}
        className={joinClassNames(
          styles.sidebar,
          usesRetailStyles && styles.sidebarRetail,
          isCollapsed && styles.sidebarCollapsed,
          isMobileOpen && styles.sidebarMobileOpen,
        )}
      >
        <div className={styles.scrollArea}>
          <div className={styles.brandBlock}>
            <BrandLogo
              brand={dictionary.layout.sidebar.eyebrow}
              className={styles.sidebarBrand}
              size="sm"
              tagline={dictionary.layout.sidebar.title}
              variant={isCollapsed ? "mark" : "default"}
            />

            <button
              className={styles.mobileClose}
              type="button"
              onClick={onCloseMobile}
            >
              {dictionary.layout.sidebar.close}
            </button>
          </div>

          {user ? (
            <section className={styles.businessCard}>
              <div className={styles.businessMenu} ref={businessMenuRef}>
                <button
                  aria-expanded={
                    hasMultipleBusinesses ? isBusinessMenuOpen : false
                  }
                  className={styles.businessIdentityButton}
                  disabled={!hasMultipleBusinesses}
                  type="button"
                  onClick={() => {
                    if (!hasMultipleBusinesses) {
                      return;
                    }

                    setBusinessMenuOpen((currentValue) => !currentValue);
                  }}
                >
                  <div className={styles.businessIdentity}>
                    <BusinessAvatar
                      className={styles.businessAvatar}
                      logoUrl={activeBusiness?.logoUrl ?? user.logoUrl}
                      name={user.businessName}
                    />

                    <div className={styles.businessCopy}>
                      <p className={styles.businessName}>{user.businessName}</p>
                      <p className={styles.businessMeta}>{activeRoleLabel}</p>
                    </div>
                  </div>

                  {hasMultipleBusinesses ? (
                    <span className={styles.businessIdentityCaret}>
                      {isBusinessMenuOpen ? "⌃" : "⌄"}
                    </span>
                  ) : null}
                </button>

                {hasMultipleBusinesses && isBusinessMenuOpen ? (
                  <div className={styles.businessDropdown}>
                    {user.businesses.map((business) => {
                      const isActiveBusiness = matchesActiveBusiness(
                        business,
                        user,
                      );
                      const businessRoleLabel = getRoleLabel(
                        business.role,
                        dictionary,
                      );

                      return (
                        <button
                          key={business.id}
                          className={styles.businessDropdownItem}
                          type="button"
                          onClick={() => handleBusinessChange(business.id)}
                        >
                          <BusinessAvatar
                            className={styles.businessAvatarSmall}
                            logoUrl={business.logoUrl}
                            name={business.businessName}
                          />

                          <div className={styles.businessDropdownCopy}>
                            <p className={styles.businessDropdownName}>
                              {business.businessName}
                            </p>
                            <p className={styles.businessDropdownMeta}>
                              {businessRoleLabel}
                            </p>
                          </div>

                          {isActiveBusiness ? (
                            <span className={styles.businessDropdownCheck}>
                              ✓
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              {!plan &&
              import.meta.env.VITE_PUBLIC_REGISTRATION_ENABLED !== "false" ? (
                <button
                  className={styles.addBusinessButton}
                  type="button"
                  onClick={() => setCreateBusinessOpen(true)}
                >
                  <span className={styles.addBusinessIcon}>+</span>
                  <span>{dictionary.layout.sidebar.addBusiness}</span>
                </button>
              ) : null}
            </section>
          ) : null}

          <nav className={styles.navigation}>
            {navigationGroups.map(group => {
              const routes = visibleRoutes.filter(route => route.group === group.id);
              const showSubscription = group.id === "administration" && isAdminWorkspaceRole(activeBusinessRole);
              if (!routes.length && !showSubscription) return null;
              return (
                <section key={group.id} className={styles.navigationSection}>
                  <p className={styles.sectionTitle}>{group.label}</p>
                  <div className={styles.sectionItems}>
                    {routes.map(renderNavigationRoute)}
                    {showSubscription && (
                      <NavLink className={({ isActive }) => joinClassNames(styles.navItem, isActive && styles.navItemActive)}
                        to={routePaths.plans} onClick={handleRouteClick}>
                        <span className={styles.shortLabel}><SidebarIcon name="billing" className={styles.navIcon} /></span>
                        <span className={styles.copy}><span className={styles.labelRow}><span className={styles.label}>
                          {languageCode === "es" ? "Mi suscripción" : "My subscription"}
                        </span></span></span>
                      </NavLink>
                    )}
                  </div>
                </section>
              );
            })}
          </nav>

          <div className={styles.sidebarFooter}>
            {platformAccess.data?.allowed ? (
              <NavLink
                to={routePaths.platformAdmin}
                className={styles.utilityItem}
                aria-label="Administración CashGo"
                onClick={handleRouteClick}
              >
                <span className={styles.utilityContent}>
                  <SidebarIcon className={styles.utilityIcon} name="settings" />
                  <span className={styles.utilityLabel}>
                    Administración CashGo
                  </span>
                </span>
              </NavLink>
            ) : null}


            <div className={styles.supportPanel}>
              <button
                aria-expanded={isSupportOpen}
                className={styles.utilityToggle}
                type="button"
                onClick={() =>
                  setIsSupportOpen((currentValue) => !currentValue)
                }
              >
                <span className={styles.utilityContent}>
                  <SidebarIcon className={styles.utilityIcon} name="help" />
                  <span className={styles.utilityLabel}>
                    {dictionary.layout.sidebar.help}
                  </span>
                </span>
                <span className={styles.utilityCaret}>
                  {isSupportOpen ? "^" : "v"}
                </span>
              </button>

              {isSupportOpen ? (
                <div className={styles.supportLinks}>
                  <NavLink
                    className={({ isActive }) =>
                      joinClassNames(
                        styles.supportLink,
                        isActive && styles.supportLinkActive,
                      )
                    }
                    to={routePaths.help}
                    onClick={handleRouteClick}
                    onFocus={() => preloadAppRoute(routePaths.help)}
                    onMouseEnter={() => preloadAppRoute(routePaths.help)}
                    onTouchStart={() => preloadAppRoute(routePaths.help)}
                  >
                    <SidebarIcon className={styles.utilityIcon} name="learn" />
                    <span>{dictionary.layout.sidebar.learn}</span>
                  </NavLink>
                  <NavLink
                    className={({ isActive }) =>
                      joinClassNames(
                        styles.supportLink,
                        isActive && styles.supportLinkActive,
                      )
                    }
                    to={routePaths.terms}
                    onClick={handleRouteClick}
                    onFocus={() => preloadAppRoute(routePaths.terms)}
                    onMouseEnter={() => preloadAppRoute(routePaths.terms)}
                    onTouchStart={() => preloadAppRoute(routePaths.terms)}
                  >
                    <SidebarIcon className={styles.utilityIcon} name="terms" />
                    <span>{dictionary.layout.sidebar.terms}</span>
                  </NavLink>
                  <NavLink
                    className={({ isActive }) =>
                      joinClassNames(
                        styles.supportLink,
                        isActive && styles.supportLinkActive,
                      )
                    }
                    to={routePaths.privacy}
                    onClick={handleRouteClick}
                    onFocus={() => preloadAppRoute(routePaths.privacy)}
                    onMouseEnter={() => preloadAppRoute(routePaths.privacy)}
                    onTouchStart={() => preloadAppRoute(routePaths.privacy)}
                  >
                    <SidebarIcon
                      className={styles.utilityIcon}
                      name="privacy"
                    />
                    <span>{dictionary.layout.sidebar.privacy}</span>
                  </NavLink>
                </div>
              ) : null}
            </div>

            <button
              className={styles.logoutButton}
              type="button"
              onClick={handleLogout}
            >
              <SidebarIcon className={styles.utilityIcon} name="logout" />
              <span>{dictionary.layout.sidebar.logout}</span>
            </button>

            {translations.length > 0 ? (
              <div className={styles.languagePanel}>
                <LanguageSelect
                  id="sidebar-language"
                  label={dictionary.layout.header.interfaceLanguage}
                  options={translations}
                  value={translationId}
                  onChange={(translation) =>
                    setLanguagePreference({
                      code: translation.code,
                      translationId: translation.id,
                    })
                  }
                />
              </div>
            ) : null}

            <div className={styles.versionRow}>
              <BrandLogo
                className={styles.footerLogo}
                size="sm"
                variant="mark"
              />
              <span className={styles.versionText}>
                {dictionary.layout.sidebar.version} 0.0.0
              </span>
            </div>
          </div>
        </div>
      </aside>

      <CreateBusinessModal
        isOpen={isCreateBusinessOpen}
        isSubmitting={createManagedBusinessMutation.isPending}
        onClose={() => setCreateBusinessOpen(false)}
        onSubmit={async (values) => {
          const workspaceVersion = getAuthWorkspaceVersion();
          const normalizedAddress = [values.address.trim(), values.city.trim()]
            .filter((value) => value.length > 0)
            .join(", ");

          const createdBusiness =
            await createManagedBusinessMutation.mutateAsync({
              businessName: values.businessName,
              businessCategory: values.businessCategory,
              address: normalizedAddress || null,
              phone: values.phone.trim() || null,
              email: values.email.trim() || null,
              taxId: values.document.trim() || null,
              currency: "COP",
              taxRate: 0,
              taxLabel: "IVA",
            });

          if (getAuthWorkspaceVersion() !== workspaceVersion) return;
          void queryClient.cancelQueries();
          addBusiness(createdBusiness, true);
          navigate(
            getModuleLandingPath(
              languageCode,
              createdBusiness.businessCategory,
              createdBusiness.role,
            ),
          );
          onCloseMobile();
        }}
      />
    </>
  );
}
