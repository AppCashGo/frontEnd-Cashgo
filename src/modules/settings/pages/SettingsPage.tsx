import { type ReactNode } from "react";
import { Bell, Building2, Globe, LayoutGrid, Package, Printer, ReceiptText } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AdditionalSettingsPanel } from "@/modules/settings/components/AdditionalSettingsPanel";
import { BusinessSettingsPanel } from "@/modules/settings/components/BusinessSettingsPanel";
import { CatalogWebsiteEditor } from "@/modules/settings/components/CatalogWebsiteEditor";
import { ElectronicBillingSettingsPanel } from "@/modules/settings/components/ElectronicBillingSettingsPanel";
import { InventorySettingsPanel } from "@/modules/settings/components/InventorySettingsPanel";
import { PrintSettingsPanel } from "@/modules/settings/components/PrintSettingsPanel";
import { ReminderSettingsPanel } from "@/modules/settings/components/ReminderSettingsPanel";
import { TaxSettingsPanel } from "@/modules/settings/components/TaxSettingsPanel";
import { VirtualCatalogSettingsPanel } from "@/modules/settings/components/VirtualCatalogSettingsPanel";
import {
  useBusinessSettingsQuery,
  useCreateBusinessSettingsMutation,
  useDeleteBusinessSettingsMutation,
  useUploadBusinessManualPaymentQrMutation,
  useUploadBusinessLogoMutation,
  useUpdateBusinessSettingsMutation,
} from "@/modules/settings/hooks/use-settings-query";
import {
  type BusinessSettings,
  type BusinessAdditionalSettingsInput,
  type BusinessProfileInput,
  type BusinessOperationalSettingsInput,
  type BusinessPrintSettingsInput,
  type BusinessReminderSettingsInput,
  type BusinessVirtualCatalogSettingsInput,
} from "@/modules/settings/types/settings";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { hasBusinessPlanModule, useBusinessPlan } from "@/modules/auth/hooks/use-business-plan";
import { isAdminWorkspaceRole } from "@/shared/constants/user-roles";
import { SurfaceCard } from "@/shared/components/ui/SurfaceCard";
import { RetailPageLayout } from "@/shared/components/retail/RetailPageLayout";
import { WorkspaceBusinessTitle } from "@/shared/components/retail/WorkspaceBusinessTitle";
import workspaceVisual from "@/shared/components/retail/WorkspaceVisual.module.css";
import { routePaths } from "@/routes/route-paths";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./SettingsPage.module.css";
import retailStyles from "./SettingsRetailPage.module.css";

const defaultBusinessTaxSetup = {
  currency: "COP" as const,
  taxRate: 0,
  taxLabel: "IVA",
};

const settingsTabs = [
  { id: "general", label: "General", icon: LayoutGrid },
  { id: "billing", label: "Facturación electrónica", icon: ReceiptText },
  { id: "print", label: "Impresión", icon: Printer },
  { id: "website", label: "Sitio web", icon: Globe },
] as const;

function SettingsGroup({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={retailStyles.group} data-group={id}>
      <h2 id={id} className={`${retailStyles.groupTitle} ${workspaceVisual.anchorTarget}`} tabIndex={-1}>
        <span aria-hidden="true">{icon}</span>
        {title}
      </h2>
      <div className={retailStyles.panels}>{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const retailTab = settingsTabs.find(({ id }) => id === searchParams.get("tab"))?.id ?? "general";

  function setRetailTab(tab: (typeof settingsTabs)[number]["id"]) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (tab === "general") next.delete("tab");
      else next.set("tab", tab);
      return next;
    }, { preventScrollReset: true });
  }

  const currentUser = useAuthSessionStore((state) => state.user);
  const businessPlan = useBusinessPlan();
  const updateActiveBusiness = useAuthSessionStore(
    (state) => state.updateActiveBusiness,
  );
  const clearSession = useAuthSessionStore((state) => state.clearSession);
  const isAdmin = isAdminWorkspaceRole(currentUser?.role);
  const businessSettingsQuery = useBusinessSettingsQuery(isAdmin);
  const createBusinessSettingsMutation = useCreateBusinessSettingsMutation();
  const updateBusinessProfileMutation = useUpdateBusinessSettingsMutation();
  const updateOperationalSettingsMutation = useUpdateBusinessSettingsMutation();
  const updateTaxSettingsMutation = useUpdateBusinessSettingsMutation();
  const updateVirtualCatalogSettingsMutation = useUpdateBusinessSettingsMutation();
  const updateReminderSettingsMutation = useUpdateBusinessSettingsMutation();
  const updateAdditionalSettingsMutation = useUpdateBusinessSettingsMutation();
  const updatePrintSettingsMutation = useUpdateBusinessSettingsMutation();
  const uploadBusinessLogoMutation = useUploadBusinessLogoMutation();
  const uploadBusinessManualPaymentQrMutation =
    useUploadBusinessManualPaymentQrMutation();
  const deleteBusinessSettingsMutation = useDeleteBusinessSettingsMutation();

  if (!currentUser || !isAdmin) {
    return (
      <div className={styles.page}>
        <SurfaceCard className={styles.restrictedCard}>
          <p className={styles.restrictedEyebrow}>Acceso admin requerido</p>
          <h2 className={styles.restrictedTitle}>
            El espacio de configuraciones esta limitado a cuentas administrativas.
          </h2>
          <p className={styles.restrictedDescription}>
            Los ajustes del negocio e impuestos están protegidos como
            operaciones de administrador. Inicia sesion con una cuenta admin
            para continuar.
          </p>
        </SurfaceCard>
      </div>
    );
  }

  const businessSettings = businessSettingsQuery.data ?? null;
  const isSimpleCash = currentUser.businessCategory === "simple_cash";
  const plan = businessPlan.data?.plan;
  const billingUnavailable = isSimpleCash || Boolean(plan && (plan.blocked || !plan.modules.includes("billing")));
  const businessSettingsError = businessSettingsQuery.isError
    ? getErrorMessage(
        businessSettingsQuery.error,
        "No pudimos cargar la configuracion del negocio en este momento.",
      )
    : null;

  function syncBusinessSession(settings: BusinessSettings) {
    const activeUser = useAuthSessionStore.getState().user;
    if (String(activeUser?.businessId) !== String(settings.id)) return;
    updateActiveBusiness({
      businessName: settings.businessName,
      businessCategory: settings.businessCategory,
      logoUrl: settings.logoUrl,
    });
  }

  async function handleBusinessProfileSubmit(input: BusinessProfileInput) {
    if (businessSettings) {
      const settings = await updateBusinessProfileMutation.mutateAsync(input);
      syncBusinessSession(settings);
      return;
    }

    const settings = await createBusinessSettingsMutation.mutateAsync({
      ...input,
      ...defaultBusinessTaxSetup,
    });
    syncBusinessSession(settings);
  }

  async function handleBusinessTaxSubmit(input: {
    currency: "COP" | "USD" | "EUR" | "MXN";
    taxRate: number;
    taxLabel?: string | null;
  }) {
    await updateTaxSettingsMutation.mutateAsync(input);
  }

  async function handleOperationalSettingsSubmit(
    input: BusinessOperationalSettingsInput,
  ) {
    await updateOperationalSettingsMutation.mutateAsync(input);
  }

  async function handleVirtualCatalogSettingsSubmit(
    input: BusinessVirtualCatalogSettingsInput,
  ) {
    await updateVirtualCatalogSettingsMutation.mutateAsync(input);
  }

  async function handleReminderSettingsSubmit(
    input: BusinessReminderSettingsInput,
  ) {
    await updateReminderSettingsMutation.mutateAsync(input);
  }

  async function handleAdditionalSettingsSubmit(
    input: BusinessAdditionalSettingsInput,
  ) {
    await updateAdditionalSettingsMutation.mutateAsync(input);
  }

  async function handlePrintSettingsSubmit(input: BusinessPrintSettingsInput) {
    await updatePrintSettingsMutation.mutateAsync(input);
  }

  async function handleDeleteBusinessSettings() {
    await deleteBusinessSettingsMutation.mutateAsync();
    if (useAuthSessionStore.getState().user?.businessId !== currentUser?.businessId) return;
    clearSession();
    navigate(routePaths.auth, { replace: true });
  }

  return (
    <RetailPageLayout
      headerClassName={`${workspaceVisual.hero} ${retailStyles.header}`}
      title={<WorkspaceBusinessTitle>Configuraciones</WorkspaceBusinessTitle>}
      meta="Ajusta los datos, la operación y los comprobantes de tu negocio."
      actions={
        <div aria-label="Secciones de configuración" className={retailStyles.tabs} role="tablist">
          {settingsTabs.map(({ id, label, icon: Icon }, index) => (
            <button
              aria-controls={`settings-panel-${id}`}
              aria-selected={retailTab === id}
              className={retailStyles.tab}
              id={`settings-tab-${id}`}
              key={id}
              role="tab"
              tabIndex={retailTab === id ? 0 : -1}
              type="button"
              onClick={() => setRetailTab(id)}
              onKeyDown={(event) => {
                const nextIndex = {
                  ArrowLeft: (index + settingsTabs.length - 1) % settingsTabs.length,
                  ArrowRight: (index + 1) % settingsTabs.length,
                  Home: 0,
                  End: settingsTabs.length - 1,
                }[event.key];
                if (nextIndex === undefined) return;

                event.preventDefault();
                const nextTab = settingsTabs[nextIndex].id;
                setRetailTab(nextTab);
                document.getElementById(`settings-tab-${nextTab}`)?.focus();
              }}
            >
              <Icon aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      }
    >
      <div
        aria-labelledby="settings-tab-general"
        className={retailStyles.stack}
        hidden={retailTab !== "general"}
        id="settings-panel-general"
        role="tabpanel"
      >
        {retailTab === "general" ? (
          <>
            <nav className={workspaceVisual.sectionLinks} aria-label="Configuración general">
              <a href="#settings-business">Negocio</a>
              <a href="#settings-operation">Operación</a>
              <a href="#settings-preferences">Preferencias</a>
            </nav>
            <SettingsGroup id="settings-business" title="Negocio" icon={<Building2 />}>
              <BusinessSettingsPanel
                businessSettings={businessSettings}
                errorMessage={businessSettingsError}
                initialOpen={false}
                isLoading={businessSettingsQuery.isLoading}
                isSubmitting={
                  createBusinessSettingsMutation.isPending ||
                  updateBusinessProfileMutation.isPending
                }
                isLogoUploading={uploadBusinessLogoMutation.isPending}
                variant="retail"
                onLogoUpload={async (file) => {
                  const settings = await uploadBusinessLogoMutation.mutateAsync(file);
                  syncBusinessSession(settings);
                }}
                onRetry={() => {
                  void businessSettingsQuery.refetch();
                }}
                onSubmit={handleBusinessProfileSubmit}
              />

              <TaxSettingsPanel
                businessSettings={businessSettings}
                errorMessage={businessSettingsError}
                isLoading={businessSettingsQuery.isLoading}
                isSubmitting={updateTaxSettingsMutation.isPending}
                  productTaxesEnabled={!isSimpleCash}
                variant="retail"
                onRetry={() => {
                  void businessSettingsQuery.refetch();
                }}
                onSubmit={handleBusinessTaxSubmit}
              />
            </SettingsGroup>

            <SettingsGroup id="settings-operation" title="Operación" icon={<Package />}>
              <VirtualCatalogSettingsPanel
                businessSettings={businessSettings}
                ordersAllowed={!isSimpleCash && hasBusinessPlanModule(plan, "deliveries")}
                errorMessage={businessSettingsError}
                isLoading={businessSettingsQuery.isLoading}
                isSubmitting={updateVirtualCatalogSettingsMutation.isPending}
                isPaymentQrUploading={uploadBusinessManualPaymentQrMutation.isPending}
                onPaymentQrUpload={async (file) => {
                  await uploadBusinessManualPaymentQrMutation.mutateAsync(file);
                }}
                onRetry={() => {
                  void businessSettingsQuery.refetch();
                }}
                onSubmit={handleVirtualCatalogSettingsSubmit}
              />

              <InventorySettingsPanel
                businessSettings={businessSettings}
                errorMessage={businessSettingsError}
                isLoading={businessSettingsQuery.isLoading}
                isSubmitting={updateOperationalSettingsMutation.isPending}
                onRetry={() => {
                  void businessSettingsQuery.refetch();
                }}
                onSubmit={handleOperationalSettingsSubmit}
              />
            </SettingsGroup>

            <SettingsGroup id="settings-preferences" title="Preferencias" icon={<Bell />}>
              <ReminderSettingsPanel
                businessSettings={businessSettings}
                errorMessage={businessSettingsError}
                isLoading={businessSettingsQuery.isLoading}
                isSubmitting={updateReminderSettingsMutation.isPending}
                onRetry={() => {
                  void businessSettingsQuery.refetch();
                }}
                onSubmit={handleReminderSettingsSubmit}
              />

              <AdditionalSettingsPanel
                businessSettings={businessSettings}
                canDeleteBusiness={currentUser.role === "OWNER"}
                errorMessage={businessSettingsError}
                isDeleting={deleteBusinessSettingsMutation.isPending}
                isLoading={businessSettingsQuery.isLoading}
                isSubmitting={updateAdditionalSettingsMutation.isPending}
                onDeleteBusiness={handleDeleteBusinessSettings}
                onRetry={() => {
                  void businessSettingsQuery.refetch();
                }}
                onSubmit={handleAdditionalSettingsSubmit}
              />
            </SettingsGroup>
          </>
        ) : null}
      </div>

      <div
        aria-labelledby="settings-tab-billing"
        hidden={retailTab !== "billing"}
        id="settings-panel-billing"
        role="tabpanel"
      >
        {retailTab === "billing" && (billingUnavailable ? (
          <SurfaceCard className={styles.restrictedCard}>
            <h2>Facturación electrónica</h2>
            <p>{isSimpleCash ? "Esta función no está disponible para negocios de caja sencilla." : "La facturación electrónica requiere un plan activo que incluya esta función."}</p>
          </SurfaceCard>
        ) : (
          <ElectronicBillingSettingsPanel key={currentUser.businessId} businessId={currentUser.businessId} />
        ))}
      </div>

      <div
        aria-labelledby="settings-tab-print"
        hidden={retailTab !== "print"}
        id="settings-panel-print"
        role="tabpanel"
      >
        {retailTab === "print" && businessSettings ? (
          <PrintSettingsPanel
            businessSettings={businessSettings}
            isSubmitting={updatePrintSettingsMutation.isPending}
            onSubmit={handlePrintSettingsSubmit}
          />
        ) : retailTab === "print" ? (
          <SurfaceCard className={styles.restrictedCard}>
            <p role="status">{businessSettingsQuery.isLoading ? "Cargando configuración de impresión…" : businessSettingsError ?? "Completa los datos del negocio para configurar la impresión."}</p>
            {!businessSettingsQuery.isLoading && businessSettingsError ? (
              <button type="button" onClick={() => void businessSettingsQuery.refetch()}>Reintentar</button>
            ) : null}
          </SurfaceCard>
        ) : null}
      </div>
      <div aria-labelledby="settings-tab-website" hidden={retailTab !== "website"}
        id="settings-panel-website" role="tabpanel">
        {retailTab === "website" ? (
          <CatalogWebsiteEditor key={currentUser.businessId} businessId={currentUser.businessId}
            businessName={currentUser.businessName} businessSettings={businessSettings} />
        ) : null}
      </div>
    </RetailPageLayout>
  );
}
