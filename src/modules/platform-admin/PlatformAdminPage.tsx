import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ArrowLeft, Building2, Check, MessageCircle, Circle, History, Plus, ReceiptText, RefreshCw, Search, ShieldCheck, Sparkles, Trash2, Users } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { appDictionary } from "@/shared/i18n/app-dictionary";
import { userRoleLabels } from "@/shared/constants/user-roles";
import { businessCategoryOptions } from "@/shared/constants/business-categories";
import { useConfirmDialog } from "@/shared/hooks/use-confirm-dialog";
import { AppearanceControls } from "@/shared/appearance/AppearanceControls";
import { AppButton } from "@/shared/components/ui/AppButton";
import { PageLoadingState } from "@/shared/components/states/PageLoadingState";
import { RetailPageLayout } from "@/shared/components/retail/RetailPageLayout";
import workspaceVisual from "@/shared/components/retail/WorkspaceVisual.module.css";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { WorkspaceTabs } from "@/shared/components/ui/WorkspaceTabs";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { resolveApiAssetUrl } from "@/shared/services/api-client";
import {
  listPlatformBusinessChanges,
  setElectronicBillingPermission,
  setWebsiteAiPermission,
  listPlatformBusinessEmployees,
  removePlatformBusinessEmployee,
  listPlatformBusinesses,
  getPlatformInvoiceQuota,
  getPlatformPlanOffers,
  deletePlatformBusiness,
  createPlatformBusiness,
  planModules,
  renewOwnerInvitation,
  transferPlatformOwner,
  cancelPlatformOwnerTransfer,
  type OwnerTransferInput,
  savePlatformBusiness,
  usePlatformAccess,
  type CommercialSettings,
  type InvitationDelivery,
  type PlanModule,
  type PlatformBusiness,
} from "./platform-admin-api";
import styles from "./PlatformAdminPage.module.css";
import { PlatformSessions } from "./PlatformSecurityPanels";
import { PlatformDemoWhatsappPanel } from "./PlatformDemoWhatsappPanel";
import { PlatformPlansPanel } from "./PlatformPlansPanel";
import { PlatformCommercePanel } from "./PlatformCommercePanel";
import { usePlatformPurchases } from "./use-platform-purchases";
import { planNames, type PlanCode } from "@/modules/auth/hooks/use-business-plan";
import { PlatformAssistantUsagePanel } from "./PlatformAssistantUsagePanel";

const statusLabels: Record<CommercialSettings["status"], string> = {
  TRIAL: "En prueba",
  ACTIVE: "Activo",
  SUSPENDED: "Suspendido",
};

const emptySettings: CommercialSettings = {
  planName: "",
  status: "ACTIVE",
  maxUsers: null,
  validUntil: null,
  revision: 0,
};

const activationSteps = [
  { key: "hasAddedProduct", label: "Cargar productos", pendingAction: "cargar productos" },
  { key: "hasOpenedCashRegister", label: "Abrir caja", pendingAction: "abrir caja" },
  { key: "hasRecordedSale", label: "Registrar la primera venta", pendingAction: "registrar la primera venta" },
] as const;

const activationFilters = [
  { value: "all", label: "Todas" },
  { value: "pending", label: "Pendientes" },
  { value: "complete", label: "Completadas" },
] as const;

function getActivationPendingSteps(progress: NonNullable<PlatformBusiness["setupProgress"]>) {
  return activationSteps.filter(({ key }) => !progress[key]);
}

function formatActivationProgress(pending: ReturnType<typeof getActivationPendingSteps>) {
  const completed = activationSteps.length - pending.length;
  const count = `${completed} de ${activationSteps.length} pasos`;
  if (pending.length === 0) return `${count} · Completado`;
  if (completed === 0) return `${count} · Sin iniciar`;
  return `${count} · Falta ${pending.map(({ pendingAction }) => pendingAction).join(" y ")}`;
}

function BusinessActivation({ progress }: { progress: PlatformBusiness["setupProgress"] }) {
  if (!progress) return null;

  return (
    <section className={styles.activation} aria-labelledby="platform-business-activation">
      <h3 id="platform-business-activation">Activación del negocio</h3>
      <p>{formatActivationProgress(getActivationPendingSteps(progress))}</p>
      <ul role="list" className={styles.activationSteps}>
        {activationSteps.map(({ key, label }) => (
          <li key={key} data-complete={progress[key] || undefined}>
            {progress[key] ? <Check aria-hidden="true" /> : <Circle aria-hidden="true" />}
            <span>{label}</span>
            <small>{progress[key] ? "Completado" : "Pendiente"}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BusinessProfile({ business }: { business: PlatformBusiness }) {
  const logo = resolveApiAssetUrl(business.logoUrl);
  const owners = business.memberships ?? [];
  const category = businessCategoryOptions.find((option) => option === business.businessCategory);
  const fields = [
    ["Nombre comercial", business.businessName],
    ["Tipo de negocio", category ? appDictionary.es.categories[category] : business.businessCategory],
    ["Nombre legal según el RUT", business.legalName],
    ["NIT / documento", business.taxId],
    ["Correo del negocio", business.email],
    ["Teléfono del negocio", business.phone],
    ["Ciudad", business.city],
    ["Dirección", business.address],
  ];
  return <section className={styles.businessProfile} aria-labelledby="platform-current-profile">
    <div className={styles.profileHeading}>
      {logo ? <img className={styles.profileLogo} src={logo} alt="Logo del negocio" /> : <span className={styles.panelIcon}><Building2 aria-hidden="true" /></span>}
      <div><h3 id="platform-current-profile">Datos actuales del negocio</h3><p>Información registrada por el negocio en CashGo.</p></div>
      {business.updatedAt && <small className={styles.profileUpdated}>Actualizado {new Date(business.updatedAt).toLocaleDateString("es-CO")}</small>}
    </div>
    <dl className={styles.profileGrid}>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Sin registrar"}</dd></div>)}</dl>
    <div className={styles.profileOwners}>
      <strong>{owners.length > 1 ? "Cuentas propietarias" : "Cuenta propietaria"}</strong>
      {owners.length ? owners.map(({ user }) => <div key={user.id}><span>{user.name}</span><small>{user.email}</small></div>) : <span>Sin propietario vinculado</span>}
      <small>El propietario es la cuenta con acceso de administrador del negocio; sus datos pueden diferir del titular fiscal.</small>
    </div>
  </section>;
}

function PlanModuleSummary({ modules, legacy }: { modules?: PlanModule[]; legacy: boolean }) {
  return (
    <section className={styles.moduleFields} aria-label="Módulos del plan">
      <div className={styles.moduleSummaryTitle}>
        <strong>{legacy ? "Acceso del plan anterior" : "Módulos incluidos en el plan"}</strong>
        <small>{legacy ? "Se conserva el acceso contratado hasta asignar Básico o Pro." : "Se asignan automáticamente según el plan seleccionado."}</small>
      </div>
      {modules === undefined ? <small>Consultando los módulos del plan…</small> :
        modules.length === 0 ? <small>Sin módulos adicionales incluidos.</small> :
          modules.map((module) => <span className={styles.moduleBadge} key={module}><Check size={14} aria-hidden="true" />{planModules[module]}</span>)}
    </section>
  );
}

function InvitationResult({ invitation }: { invitation: InvitationDelivery }) {
  const link = invitation.link ?? new URL(invitation.path, window.location.origin).href;
  const [copied, setCopied] = useState(false);
  return (
    <div className={styles.notice}>
      <p role="status">{invitation.emailSent ? "Invitación enviada por correo." : "Invitación generada. Comparte este enlace con el propietario."}</p>
      <label>Enlace de invitación
        <input className={styles.invitationLink} readOnly value={link} onFocus={(event) => event.target.select()} />
      </label>
      {navigator.clipboard ? (
        <AppButton size="sm" variant="secondary" onClick={() =>
          void navigator.clipboard.writeText(link).then(() => setCopied(true)).catch(() => setCopied(false))
        }>{copied ? "Copiado" : "Copiar enlace"}</AppButton>
      ) : null}
    </div>
  );
}

function CreateBusinessForm({ onCreated, onCancel }: {
  onCreated: (result: InvitationDelivery) => void;
  onCancel: () => void;
}) {
  const [offerCode, setOfferCode] = useState<PlanCode>("BASIC");
  const create = useMutation({ mutationFn: createPlatformBusiness, onSuccess: onCreated });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    create.mutate({
      ...emptySettings,
      businessName: text("businessName"),
      businessCategory: text("businessCategory"),
      ownerEmail: text("ownerEmail"),
      planName: planNames[offerCode],
      planCode: offerCode,
      status: text("status") === "TRIAL" ? "TRIAL" : "ACTIVE",
      maxUsers: text("maxUsers") ? Number(text("maxUsers")) : null,
      validUntil: text("validUntil") || null,
    });
  }

  return (
    <section className={styles.card}>
      <h2>Nueva empresa</h2>
      <form className={styles.form} onSubmit={submit}>
        <fieldset className={styles.fields} disabled={create.isPending}>
          <label>Nombre de la empresa<input name="businessName" required minLength={2} maxLength={120} /></label>
          <label>Tipo de negocio
            <SearchableSelect aria-label="Tipo de negocio" name="businessCategory" defaultValue="corner_store">
              {businessCategoryOptions.map((option) => <option value={option} key={option}>{appDictionary.es.categories[option]}</option>)}
            </SearchableSelect>
          </label>
          <label>Correo del propietario<input type="email" name="ownerEmail" required maxLength={191} /></label>
          <label>Plan comercial<SearchableSelect value={offerCode} onChange={(event) => setOfferCode(event.target.value as PlanCode)}><option value="BASIC">Básico</option><option value="PRO">Pro</option></SearchableSelect></label>
          <label>Estado inicial
            <SearchableSelect aria-label="Estado inicial" name="status" defaultValue="ACTIVE">
              <option value="ACTIVE">Activo</option>
              <option value="TRIAL">En prueba</option>
            </SearchableSelect>
          </label>
          <label>Cupo de usuarios<input type="number" name="maxUsers" min={1} max={100_000} placeholder="Sin límite" /></label>
          <label>Vigencia hasta<input type="date" name="validUntil" /></label>
        </fieldset>
        <p className={styles.secondary}>El propietario ocupa un cupo. La invitación vence en 48 horas.</p>
        {create.isError ? <p role="alert" className={styles.error}>{getErrorMessage(create.error, "No fue posible crear la empresa.")}</p> : null}
        <div className={styles.actions}>
          <AppButton disabled={create.isPending} variant="secondary" onClick={onCancel}>Cancelar</AppButton>
          <AppButton type="submit" isLoading={create.isPending}>Crear e invitar</AppButton>
        </div>
      </form>
    </section>
  );
}

function BusinessEmployees({ business, userId }: { business: PlatformBusiness; userId: string }) {
  const queryClient = useQueryClient();
  const { confirm, confirmationDialog } = useConfirmDialog();
  const queryKey = ["platform-business-employees", userId, business.id];
  const employees = useQuery({
    queryKey,
    queryFn: () => listPlatformBusinessEmployees(business.id),
  });
  const removal = useMutation({
    mutationFn: (employeeId: string) => removePlatformBusinessEmployee(business.id, employeeId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ["platform-businesses", userId] }),
        queryClient.invalidateQueries({ queryKey: ["employees"] }),
      ]);
    },
  });

  async function remove(employee: { id: string; name: string }) {
    const confirmed = await confirm({
      title: "Eliminar empleado",
      description: `Se retirará el acceso de ${employee.name} a ${business.businessName}. Su historial se conservará.`,
      confirmLabel: "Eliminar",
      tone: "danger",
    });
    if (confirmed) removal.mutate(employee.id);
  }

  return (
    <section className={styles.history} aria-label="Equipo de la empresa">
      {confirmationDialog}
      <h3><Users aria-hidden="true" /> Equipo de la empresa</h3>
      {employees.isError ? (
        <AppButton size="sm" variant="secondary" onClick={() => void employees.refetch()}>Reintentar cargar equipo</AppButton>
      ) : employees.isLoading ? (
        <PageLoadingState layout="inline" title="Cargando equipo…" />
      ) : employees.data?.length ? (
        <ul>
          {employees.data.map((employee) => (
            <li key={employee.id} className={styles.employeeItem}>
              <div>
                <strong>{employee.name}</strong>
                <span>{userRoleLabels[employee.role]} · {employee.email}</span>
              </div>
              {employee.canRemove && String(employee.id) !== String(userId) ? (
                <AppButton aria-label={`Eliminar a ${employee.name}`} disabled={removal.isPending}
                  size="sm" variant="danger" startIcon={<Trash2 aria-hidden="true" />} onClick={() => void remove(employee)}>
                  Eliminar
                </AppButton>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className={styles.secondary}>Esta empresa aún no tiene usuarios vinculados.</p>}
      {removal.isError ? <p className={styles.error} role="alert">{getErrorMessage(removal.error, "No se pudo eliminar al empleado.")}</p> : null}
      {removal.isSuccess ? <p className={styles.success} role="status">Se retiró el acceso del empleado.</p> : null}
    </section>
  );
}

function OwnerTransfer({ business, userId }: { business: PlatformBusiness; userId: string }) {
  const owners = business.memberships ?? [];
  const invitation = business.ownerInvitations?.[0];
  const transfer = invitation?.transferFromUserId ? invitation : undefined;
  const pending = transfer && !transfer.acceptedAt && !transfer.revokedAt;
  const [editing, setEditing] = useState(false);
  const [previousId, setPreviousId] = useState<number>();
  const [email, setEmail] = useState("");
  const [retain, setRetain] = useState(true);
  const selected = owners.find(({ user }) => user.id === previousId)?.user ?? owners[0]?.user;
  const queryClient = useQueryClient();
  const { confirm, confirmationDialog } = useConfirmDialog();
  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["platform-businesses", userId] });
    void queryClient.invalidateQueries({ queryKey: ["platform-business-employees", userId, business.id] });
  }
  const send = useMutation({
    mutationFn: (input: OwnerTransferInput) => transferPlatformOwner(business.id, input),
    onSuccess: () => { setEditing(false); refresh(); },
  });
  const renew = useMutation({ mutationFn: () => renewOwnerInvitation(business.id), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: () => cancelPlatformOwnerTransfer(business.id), onSuccess: () => { send.reset(); renew.reset(); refresh(); } });
  const busy = send.isPending || renew.isPending || cancel.isPending;
  const error = send.error ?? renew.error ?? cancel.error;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    const target = email.trim().toLowerCase();
    if (!await confirm({ title: "Cambiar propietario", description: `Se enviará una invitación a ${target}. Cuando la acepte, ${selected.name} ${retain ? "quedará como administrador" : "perderá el acceso a esta empresa"}.`, confirmLabel: "Enviar invitación" })) return;
    renew.reset(); cancel.reset();
    send.mutate({ previousOwnerUserId: selected.id, ownerEmail: target, retainPreviousOwnerAccess: retain });
  }
  if (!owners.length && !transfer) return null;
  return (
    <section className={styles.history}>
      {confirmationDialog}
      <h3><Users aria-hidden="true" /> Cambio de propietario</h3>
      {pending ? <>
        <p className={styles.notice}>Invitación pendiente para {transfer.email}. El propietario actual conserva su rol hasta que se acepte. {transfer.retainPreviousOwnerAccess ? "Después quedará como administrador." : "Después se retirará su acceso."}</p>
        <p className={styles.secondary}>Vence {new Date(transfer.expiresAt).toLocaleString("es-CO")}</p>
        <div className={styles.actions}>
          <AppButton size="sm" variant="secondary" disabled={busy} onClick={() => { send.reset(); cancel.reset(); renew.mutate(); }}>Renovar invitación</AppButton>
          <AppButton size="sm" variant="secondary" disabled={busy} onClick={async () => {
            if (await confirm({ title: "Cancelar cambio de propietario", description: "Se invalidará la invitación y el propietario actual conservará su acceso.", confirmLabel: "Cancelar cambio" })) cancel.mutate();
          }}>Cancelar cambio</AppButton>
        </div>
      </> : <>
        {transfer?.acceptedAt ? <p className={styles.success}>Último cambio aceptado por {transfer.email}.</p> : null}
        {transfer?.revokedAt ? <p className={styles.secondary}>La última solicitud fue cancelada.</p> : null}
        {owners.length > 0 && !editing ? <AppButton size="sm" variant="secondary" disabled={busy} onClick={() => { setEmail(""); setRetain(true); send.reset(); renew.reset(); cancel.reset(); setEditing(true); }}>Cambiar propietario</AppButton> : null}
        {editing && selected ? <form className={styles.form} onSubmit={(event) => void submit(event)}>
          <fieldset className={styles.fields} disabled={busy}>
            <label>Propietario actual
              <SearchableSelect value={String(selected.id)} onChange={(event) => setPreviousId(Number(event.target.value))}>
                {owners.map(({ user }) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}
              </SearchableSelect>
            </label>
            <label>Correo del nuevo propietario
              <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="correo@ejemplo.com" />
            </label>
            <label>Acceso del propietario anterior
              <SearchableSelect value={retain ? "retain" : "remove"} onChange={(event) => setRetain(event.target.value === "retain")}>
                <option value="retain">Conservar como administrador</option>
                <option value="remove">Retirar acceso de esta empresa</option>
              </SearchableSelect>
            </label>
          </fieldset>
          <p className={styles.notice}>El cambio se completa cuando el nuevo propietario acepta la invitación. Se conserva el historial del negocio.</p>
          <div className={styles.actions}>
            <AppButton size="sm" variant="secondary" disabled={busy} onClick={() => setEditing(false)}>Cancelar</AppButton>
            <AppButton type="submit" size="sm" isLoading={send.isPending} disabled={email.trim().toLowerCase() === selected.email.toLowerCase()}>Enviar invitación</AppButton>
          </div>
        </form> : null}
      </>}
      {error ? <p className={styles.error} role="alert">{getErrorMessage(error, "No fue posible procesar el cambio de propietario.")}</p> : null}
      {pending && (renew.data ?? send.data) ? <InvitationResult key={(renew.data ?? send.data)!.path} invitation={(renew.data ?? send.data)!} /> : null}
    </section>
  );
}

function BusinessEditor({ business, userId, onDeleted }: { business: PlatformBusiness; userId: string; onDeleted: (businessId: number) => void }) {
  const queryClient = useQueryClient();
  const businessesKey = ["platform-businesses", userId];
  const changesKey = ["platform-business-changes", userId, business.id];
  const quota = useQuery({ queryKey: ["platform-invoice-quota", userId], queryFn: getPlatformInvoiceQuota });
  const businessQuota = quota.data?.rows.find((row) => row.businessId === business.id);
  const [draft, setDraft] = useState<CommercialSettings>(business.platformSettings ?? emptySettings);
  const websiteAi = useMutation({
    mutationFn: (enabled: boolean) => setWebsiteAiPermission(business.id, enabled),
    onSuccess: ({ enabled }) => {
      queryClient.setQueryData<PlatformBusiness[]>(businessesKey, (list) =>
        list?.map((item) => item.id === business.id ? { ...item, catalogWebsiteAiEnabled: enabled } : item),
      );
      void queryClient.invalidateQueries({ queryKey: ["catalog-website", String(business.id)] });
    },
  });
  const electronicBilling = useMutation({
    mutationFn: (enabled: boolean) => setElectronicBillingPermission(business.id, enabled),
    onSuccess: ({ enabled }) => {
      queryClient.setQueryData<PlatformBusiness[]>(businessesKey, (list) =>
        list?.map((item) => item.id === business.id ? { ...item, electronicBillingEnabled: enabled } : item),
      );
      void queryClient.invalidateQueries({ queryKey: ["billing", "alanube-production", String(business.id)] });
      void queryClient.invalidateQueries({ queryKey: ["checkout-invoice", String(business.id)] });
    },
  });
  const managed = Boolean(business.platformSettings?.managed);
  const offers = useQuery({
    queryKey: ["platform-plan-offers", userId],
    queryFn: getPlatformPlanOffers,
  });
  const selectedOffer = offers.data?.find((offer) => offer.code === draft.planCode);
  const selectedModules = draft.planCode === "NONE" ? [] : draft.planCode
    ? selectedOffer?.modules ?? (draft.planCode === business.platformSettings?.planCode ? business.platformSettings?.modules : undefined)
    : draft.modules ?? [];
  const ownerInvitation = business.ownerInvitations?.[0];
  const { confirm, confirmationDialog } = useConfirmDialog();
  const renew = useMutation({
    mutationFn: () => renewOwnerInvitation(business.id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: businessesKey }),
  });
  const removal = useMutation({
    mutationFn: () => deletePlatformBusiness(business.id),
    onSuccess: () => onDeleted(business.id),
  });
  const changes = useQuery({
    queryKey: changesKey,
    queryFn: () => listPlatformBusinessChanges(business.id),
  });
  const save = useMutation({
    mutationFn: (settings: CommercialSettings) => savePlatformBusiness(business.id, settings),
    onSuccess: (settings) => {
      setDraft(settings);
      queryClient.setQueryData<PlatformBusiness[]>(businessesKey, (list) =>
        list?.map((item) => item.id === business.id ? { ...item, platformSettings: settings } : item),
      );
      void queryClient.invalidateQueries({ queryKey: changesKey });
      void queryClient.invalidateQueries({ queryKey: ["platform-invoice-quota", userId] });
    },
  });

  function updateDraft<K extends keyof CommercialSettings>(key: K, value: CommercialSettings[K]) {
    save.reset();
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending || !draft.planName.trim()) return;
    if (managed && draft.status === "SUSPENDED" && business.platformSettings?.status !== "SUSPENDED" &&
      !await confirm({
        title: "Suspender el acceso de la empresa",
        description: `${business.businessName} perderá acceso hasta que reactives su plan. Sus datos se conservarán.`,
        confirmLabel: "Suspender empresa",
      })) return;
    save.mutate({ ...draft, planName: draft.planName.trim() });
  }

  async function reloadSettings() {
    try {
      const businesses = await queryClient.fetchQuery({
        queryKey: businessesKey,
        queryFn: listPlatformBusinesses,
      });
      setDraft(businesses.find((item) => item.id === business.id)?.platformSettings ?? emptySettings);
      save.reset();
    } catch {
      // Keep the current draft and save error available for retry.
    }
  }

  return (
    <section className={styles.card} aria-labelledby="platform-business-heading">
      {confirmationDialog}
      <div className={styles.detailHeading}>
        <span className={styles.panelIcon}><Building2 aria-hidden="true" /></span>
        <div>
          <h2 id="platform-business-heading">{business.businessName}</h2>
          <p className={styles.secondary}>Empresa #{business.id} · {business._count.memberships} usuarios vinculados</p>
        </div>
      </div>
      <BusinessProfile business={business} />
      <BusinessActivation progress={business.setupProgress} />
      {business.platformSettings?.requestedPlanCode ? <div className={styles.notice}>
        <p>Solicitud del propietario: plan {planNames[business.platformSettings.requestedPlanCode]}. Prepara la vigencia y guarda para activarlo.</p>
        <AppButton size="sm" variant="secondary" onClick={() => {
          const requested = business.platformSettings?.requestedPlanCode;
          if (!requested) return;
          const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
          const currentExpiry = business.platformSettings?.validUntil;
          const base = requested === business.platformSettings?.planCode && currentExpiry && currentExpiry > today ? currentExpiry : today;
          const [year, month, day] = base.split("-").map(Number);
          const next = new Date(Date.UTC(year, month, 1));
          next.setUTCDate(Math.min(day, new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()));
          setDraft((current) => ({ ...current, planCode: requested, planName: planNames[requested], status: "ACTIVE", validUntil: next.toISOString().slice(0, 10), maxUsers: requested === current.planCode ? current.maxUsers : null }));
        }}>Preparar {business.platformSettings.planCode === business.platformSettings.requestedPlanCode ? "renovación" : "activación"}</AppButton>
      </div> : null}
      {businessQuota ? <p className={styles.notice}>Facturación mensual · {businessQuota.used} de {businessQuota.limit} utilizadas · {businessQuota.remaining} disponibles.</p> : null}
      <form className={styles.form} onSubmit={(event) => void submit(event)}>
        <fieldset disabled={save.isPending} className={styles.fields}>
          <label>
            Plan comercial
            <SearchableSelect value={draft.planCode ?? "legacy"} onChange={(event) => {
              const code = event.target.value as PlanCode | "NONE" | "legacy";
              if (code !== "legacy") setDraft((current) => ({ ...current, planCode: code, planName: planNames[code], status: "ACTIVE", validUntil: code === current.planCode ? current.validUntil : null, maxUsers: code === "NONE" ? 1 : null }));
              else setDraft((current) => ({ ...current, planCode: null, planName: business.platformSettings?.planName ?? "Anterior" }));
            }}>
              {!business.platformSettings?.planCode ? <option value="legacy">Plan anterior / personalizado</option> : null}
              <option value="NONE">Sin plan</option><option value="BASIC">Básico</option><option value="PRO">Pro</option>
            </SearchableSelect>
          </label>
          {!draft.planCode ? <label>Nombre del plan anterior<input required maxLength={80} value={draft.planName} onChange={(event) => updateDraft("planName", event.target.value)} /></label> : null}
          <label>
            Estado comercial
            <SearchableSelect aria-label="Estado comercial" value={draft.status} onChange={(event) => updateDraft("status", event.target.value as CommercialSettings["status"])}>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </SearchableSelect>
          </label>
          <label>
            Usuarios contratados
            <input type="number" min={1} max={100_000} value={draft.maxUsers ?? ""} onChange={(event) => updateDraft("maxUsers", event.target.value === "" ? null : event.target.valueAsNumber)} placeholder="Sin límite definido" />
          </label>
          <label>
            Vigencia hasta
            <input type="date" value={draft.validUntil ?? ""} onChange={(event) => updateDraft("validUntil", event.target.value || null)} />
          </label>
          {(managed || draft.planCode) ? <PlanModuleSummary modules={selectedModules} legacy={!draft.planCode} /> : null}
        </fieldset>
        <p className={styles.notice}>{managed
          ? "Los módulos se asignan según el plan comercial. El servidor aplica la vigencia y el cupo de usuarios."
          : "Esta empresa conserva su acceso habitual. Los datos de esta ficha son informativos."}</p>
        {save.isError ? (
          <div className={styles.error} role="alert">
            {getErrorMessage(save.error, "No fue posible guardar los cambios.")}
            <AppButton size="sm" variant="secondary" onClick={() => void reloadSettings()}>Recargar ficha</AppButton>
          </div>
        ) : null}
        {save.isSuccess ? <p role="status" className={styles.success}>Cambios guardados.</p> : null}
        <div className={styles.actions}>
          <AppButton type="submit" isLoading={save.isPending}>Guardar cambios</AppButton>
        </div>
      </form>
      <div className={styles.billingAccess}>
        <label className={styles.permissionRow}>
          <span className={styles.panelIcon}><ReceiptText aria-hidden="true" /></span>
          <span>
            <strong>Facturación electrónica</strong>
            <small>Permite completar la habilitación DIAN y emitir facturas desde CashGo.</small>
          </span>
          <span className={styles.checkbox}>
            <input
              aria-label="Facturación electrónica"
              type="checkbox"
              role="switch"
              checked={business.electronicBillingEnabled ?? false}
              disabled={electronicBilling.isPending}
              onChange={(event) => electronicBilling.mutate(event.target.checked)}
            />
          </span>
        </label>
        {electronicBilling.isError && <p className={styles.error} role="alert">{getErrorMessage(electronicBilling.error, "No pudimos actualizar el permiso.")}</p>}
      </div>
      <div className={styles.billingAccess}>
        <label className={styles.permissionRow}>
          <span className={styles.panelIcon}><Sparkles aria-hidden="true" /></span>
          <span>
            <strong>IA para el sitio web</strong>
            <small>Autoriza al propietario y a los administradores de este negocio a usar la IA del editor web.</small>
          </span>
          <span className={styles.checkbox}>
            <input
              aria-label="IA para el sitio web"
              type="checkbox"
              role="switch"
              checked={business.catalogWebsiteAiEnabled ?? false}
              disabled={websiteAi.isPending}
              onChange={(event) => websiteAi.mutate(event.target.checked)}
            />
          </span>
        </label>
        {websiteAi.isError ? <p className={styles.error} role="alert">{getErrorMessage(websiteAi.error, "No pudimos actualizar el permiso.")}</p> : null}
      </div>
      {ownerInvitation && !ownerInvitation.transferFromUserId ? (
        <div className={styles.history}>
          <h3>Invitación original al propietario</h3>
          <p className={styles.secondary}>{ownerInvitation.email} · {ownerInvitation.acceptedAt
            ? "Aceptada"
            : `Vence ${new Date(ownerInvitation.expiresAt).toLocaleString("es-CO")}`}</p>
          {!ownerInvitation.acceptedAt ? (
            <AppButton size="sm" variant="secondary" isLoading={renew.isPending} onClick={() => renew.mutate()}>Renovar invitación</AppButton>
          ) : null}
          {renew.isError ? <p className={styles.error} role="alert">{getErrorMessage(renew.error, "No fue posible renovar la invitación.")}</p> : null}
          {renew.data ? <InvitationResult key={renew.data.path} invitation={renew.data} /> : null}
        </div>
      ) : null}

      <OwnerTransfer business={business} userId={userId} />
      <BusinessEmployees business={business} userId={userId} />

      <div className={styles.history}>
        <h3><History aria-hidden="true" /> Historial comercial</h3>
        {changes.isError ? (
          <AppButton size="sm" variant="secondary" onClick={() => void changes.refetch()}>Reintentar cargar historial</AppButton>
        ) : changes.isLoading ? <PageLoadingState layout="inline" title="Cargando historial…" /> : changes.data?.length ? (
          <ul>
            {changes.data.map((change) => (
              <li key={change.id}>
                <strong>{change.next.planName} · {statusLabels[change.next.status]}</strong>
                <span>{new Date(change.createdAt).toLocaleString("es-CO")} · Usuario #{change.actorUserId}</span>
                <span>Usuarios contratados: {change.next.maxUsers ?? "Sin límite definido"} · Vigencia: {change.next.validUntil ?? "Sin fecha"}</span>
              </li>
            ))}
          </ul>
        ) : <p className={styles.secondary}>Todavía no hay cambios registrados.</p>}
      </div>
      <section className={styles.history}>
        <h3><Trash2 aria-hidden="true" /> Eliminar empresa</h3>
        <p className={styles.secondary}>Elimina definitivamente la empresa de CashGo, incluyendo sus productos, ventas, facturas, inventario y configuración.</p>
        {removal.isError ? <p className={styles.error} role="alert">{getErrorMessage(removal.error, "No fue posible eliminar la empresa.")}</p> : null}
        <div className={styles.actions}>
          <AppButton size="sm" variant="danger" startIcon={<Trash2 aria-hidden="true" />} isLoading={removal.isPending} onClick={async () => {
            if (await confirm({ title: `Eliminar ${business.businessName}`, description: `Se eliminará de CashGo la empresa #${business.id} y sus datos operativos de forma definitiva. Los usuarios conservarán sus cuentas y el acceso a sus otras empresas. Esta acción no se puede deshacer.`, confirmLabel: "Eliminar definitivamente", tone: "danger" })) removal.mutate();
          }}>Eliminar empresa</AppButton>
        </div>
      </section>
    </section>
  );
}

export function PlatformAdminPage() {
  const access = usePlatformAccess(true);
  const session = access.data?.allowed ? access.data.session : undefined;
  const clearSession = useAuthSessionStore((state) => state.clearSession);
  const queryClient = useQueryClient();
  const refetchAccess = access.refetch;
  useEffect(() => {
    if (!session) {
      queryClient.removeQueries({
        predicate: ({ queryKey }) => typeof queryKey[0] === "string" &&
          /^platform-(?:business|assistant|sessions|demo-whatsapp|commerce)/.test(queryKey[0]),
      });
      return;
    }
    const remaining = Math.max(0, new Date(session.expiresAt).getTime() - Date.now());
    const timeout = window.setTimeout(() => void refetchAccess(), remaining);
    return () => window.clearTimeout(timeout);
  }, [session, queryClient, refetchAccess]);
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab");
  const tab = requestedTab === "ai-usage" || requestedTab === "demo-whatsapp" || requestedTab === "plans" || requestedTab === "commerce" ? requestedTab : "businesses";
  const userId = useAuthSessionStore((state) => state.user?.id ?? "");
  const purchases = usePlatformPurchases(userId, Boolean(session));
  const [search, setSearch] = useState("");
  const detailRef = useRef<HTMLElement>(null);
  function revealMobileDetail() {
    if (window.matchMedia("(max-width: 740px)").matches) {
      requestAnimationFrame(() => detailRef.current?.focus());
    }
  }

  const [activationFilter, setActivationFilter] = useState<(typeof activationFilters)[number]["value"]>("all");
  const [businessId, setBusinessId] = useState<number>();
  const [creating, setCreating] = useState(false);
  const [invitation, setInvitation] = useState<InvitationDelivery>();
  const [deletedBusiness, setDeletedBusiness] = useState<string>();
  const businesses = useQuery({
    queryKey: ["platform-businesses", userId],
    queryFn: listPlatformBusinesses,
    enabled: Boolean(session) && tab === "businesses",
    refetchOnWindowFocus: true,
  });
  const query = search.trim().toLocaleLowerCase("es-CO");
  const visibleBusinesses = businesses.data
    ?.filter((business) => !query || [business.businessName, business.legalName, business.taxId, business.email, ...((business.memberships ?? []).map(({ user }) => `${user.name} ${user.email}`))].some((value) => value?.toLocaleLowerCase("es-CO").includes(query)) || String(business.id) === query)
    .map((business) => ({
      business,
      pending: business.setupProgress ? getActivationPendingSteps(business.setupProgress) : null,
    }))
    .filter(({ pending }) => activationFilter === "all" || (
      pending !== null && (activationFilter === "pending" ? pending.length > 0 : pending.length === 0)
    ));
  const selected = businesses.data?.find((business) => business.id === businessId);

  function handleBusinessDeleted(deletedId: number) {
    const name = businesses.data?.find((business) => business.id === deletedId)?.businessName;
    setDeletedBusiness(name ?? `Empresa #${deletedId}`);
    setBusinessId((current) => current === deletedId ? undefined : current);
    queryClient.setQueryData<PlatformBusiness[]>(["platform-businesses", userId], (list) => list?.filter((business) => business.id !== deletedId));
    queryClient.removeQueries({ queryKey: ["platform-business-employees", userId, deletedId] });
    queryClient.removeQueries({ queryKey: ["platform-business-changes", userId, deletedId] });
    const session = useAuthSessionStore.getState();
    if (session.user && session.accessToken && session.user.businesses.some((business) => business.id === String(deletedId))) {
      const remaining = session.user.businesses.filter((business) => business.id !== String(deletedId));
      if (!remaining.length) session.clearSession();
      else {
        session.setSession({ accessToken: session.accessToken, user: { ...session.user, businesses: remaining } });
        if (session.user.businessId === String(deletedId)) session.setActiveBusiness(remaining[0].id);
      }
    }
    void queryClient.invalidateQueries({ queryKey: ["platform-businesses", userId] });
  }

  if (access.isLoading || (tab === "businesses" && session && businesses.isLoading)) {
    return <PageLoadingState title={access.isLoading ? "Verificando acceso…" : "Cargando empresas…"} />;
  }

  return (
    <main className={styles.page}>
      <RetailPageLayout
        headerClassName={workspaceVisual.hero}
        title={<span className={styles.workspaceTitle}><ShieldCheck aria-hidden="true" /> Administración CashGo</span>}
        meta="Empresas, condiciones comerciales y consumo de IA"
        actions={(
          <>
            <Link className={styles.backLink} to="/"><ArrowLeft aria-hidden="true" /> Volver a mi negocio</Link>
            <AppearanceControls />
          </>
        )}
      >
      {access.isError ? (
        <section className={`${styles.card} ${styles.accessState}`} aria-labelledby="platform-access-error">
          <h2 id="platform-access-error">No pudimos verificar tu acceso</h2>
          <p className={styles.secondary} role="status">Revisa la conexión e inténtalo de nuevo.</p>
          <AppButton variant="secondary" onClick={() => void access.refetch()}>Reintentar verificar acceso</AppButton>
        </section>
      ) : !access.data?.allowed ? (
        <section className={`${styles.card} ${styles.accessState}`} aria-labelledby="platform-restricted">
          <h2 id="platform-restricted">Acceso restringido</h2>
          <p className={styles.secondary}>Esta sección es exclusiva de administración de CashGo.</p>
          <Link to="/">Ir al inicio del negocio</Link>
        </section>
      ) : !session ? (
        <section className={`${styles.card} ${styles.accessState}`} aria-labelledby="platform-session-closed">
          <h2 id="platform-session-closed">Sesión del panel cerrada</h2>
          <p className={styles.secondary}>Vuelve a iniciar sesión para acceder a la administración de CashGo.</p>
          <AppButton variant="secondary" onClick={clearSession}>Volver a iniciar sesión</AppButton>
        </section>
      ) : (
        <div className={styles.adminViews}>
          <PlatformSessions currentSession={session.id} onAccessChanged={refetchAccess} />
          <WorkspaceTabs id="platform-view" label="Administración CashGo" value={tab}
            className={styles.adminTabs} tabClassName={styles.adminTab}
            tabs={[
              { value: "businesses", label: "Empresas", icon: <Building2 aria-hidden="true" /> },
              { value: "plans", label: "Planes y facturas", icon: <ReceiptText aria-hidden="true" /> },
              { value: "commerce", label: `Pagos y paquetes${purchases.data?.pending.length ? ` (${purchases.data.pending.length})` : ""}`, icon: <ReceiptText aria-hidden="true" /> },
              { value: "ai-usage", label: "Consumo de IA", icon: <Activity aria-hidden="true" /> },
              { value: "demo-whatsapp", label: "Solicitudes de demo", icon: <MessageCircle aria-hidden="true" /> },
            ]}
            onChange={(next) => setParams((current) => {
              const updated = new URLSearchParams(current);
              if (next === "businesses") updated.delete("tab");
              else updated.set("tab", next);
              return updated;
            })}
          />
          <div id="platform-view-panel" role="tabpanel" aria-labelledby={`platform-view-${tab}`}>
            {tab === "commerce" ? <PlatformCommercePanel key={userId} userId={userId} purchases={purchases} /> : tab === "plans" ? <PlatformPlansPanel key={userId} userId={userId} /> : tab === "ai-usage" ? <PlatformAssistantUsagePanel key={userId} userId={userId} />
              : tab === "demo-whatsapp" ? <PlatformDemoWhatsappPanel key={session.id} sessionId={session.id} />
              : (
        <div className={styles.workspace}>
          <section className={styles.card} aria-labelledby="platform-companies-heading">
            <div className={styles.detailHeading}>
              <span className={styles.panelIcon}><Building2 aria-hidden="true" /></span>
              <h2 id="platform-companies-heading">Empresas</h2>
            </div>
            <div className={styles.companyActions}>
              <AppButton disabled={businesses.isFetching} size="sm" variant="secondary" startIcon={<RefreshCw aria-hidden="true" />} onClick={() => {
                void businesses.refetch();
                if (businessId) void queryClient.invalidateQueries({ queryKey: ["platform-business-employees", userId, businessId] });
              }}>Actualizar</AppButton>
              <AppButton startIcon={<Plus aria-hidden="true" />} onClick={() => { setCreating(true); setInvitation(undefined); revealMobileDetail(); }}>Nueva empresa</AppButton>
            </div>
            <label className={styles.search}>
              <Search aria-hidden="true" />
              <input type="search" aria-label="Buscar empresa" placeholder="Buscar nombre, NIT o propietario" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <div className={styles.activationFilters} role="group" aria-label="Filtrar por activación">
              {activationFilters.map(({ value, label }) => (
                <button key={value} type="button" aria-pressed={activationFilter === value} onClick={() => setActivationFilter(value)}>{label}</button>
              ))}
            </div>
            {businesses.isError ? (
              <AppButton variant="secondary" onClick={() => void businesses.refetch()}>Reintentar cargar empresas</AppButton>
            ) : visibleBusinesses?.length ? (
              <ul className={styles.companies}>
                {visibleBusinesses.map(({ business, pending }) => (
                  <li key={business.id}>
                    <button type="button" aria-pressed={business.id === businessId && !creating} onClick={() => { setBusinessId(business.id); setCreating(false); setInvitation(undefined); revealMobileDetail(); }}>
                      <Building2 aria-hidden="true" />
                      <span>
                        <strong>{business.businessName}</strong>
                        <small>{business.platformSettings?.planName ?? "Sin ficha comercial"}{business.platformSettings?.requestedPlanCode ? ` · Solicita ${planNames[business.platformSettings.requestedPlanCode]}` : ""}</small>
                        <small className={styles.activationSummary} data-complete={pending?.length === 0 || undefined}>
                          {pending ? formatActivationProgress(pending) : "Sin información de activación"}
                        </small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className={styles.secondary} role="status">{query || activationFilter !== "all" ? "Ninguna empresa coincide con los filtros." : "No hay empresas para mostrar."}</p>}
          </section>
          <section aria-label="Ficha comercial de la empresa" className={styles.detail} ref={detailRef} tabIndex={-1}>
          {deletedBusiness ? <p className={styles.success} role="status">{deletedBusiness} se eliminó correctamente.</p> : null}
          {invitation ? <InvitationResult key={invitation.path} invitation={invitation} /> : null}
          {creating ? <CreateBusinessForm onCancel={() => setCreating(false)} onCreated={(result) => {
            setCreating(false);
            setSearch("");
            setActivationFilter("all");
            setBusinessId(result.businessId);
            setInvitation(result);
            void businesses.refetch();
          }} /> : selected ? <BusinessEditor key={`${userId}:${selected.id}`} business={selected} userId={userId} onDeleted={handleBusinessDeleted} /> : (
            <section className={styles.card}><h2>Ficha comercial</h2><p className={styles.secondary}>Selecciona una empresa para consultar o editar su ficha.</p></section>
          )}
          </section>
        </div>
            )}
          </div>
        </div>
      )}
      </RetailPageLayout>
    </main>
  );
}
