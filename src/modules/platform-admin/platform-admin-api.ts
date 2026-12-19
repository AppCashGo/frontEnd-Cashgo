import type { PlanCode, PlanOffer } from "@/modules/auth/hooks/use-business-plan";
import { useQuery } from "@tanstack/react-query";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import type { Employee } from "@/modules/employees/types/employee";
import type { BusinessSetupProgress } from "@/shared/types/business-setup-progress";
import { deleteJson, getJson, postJson, putJson } from "@/shared/services/api-client";
import { getAuthAccessToken } from "@/shared/services/auth-session";

export const planModules = {
  billing: "Facturación",
  quotes: "Cotizaciones",
  reports: "Estadísticas",
  deliveries: "Compras y domicilios del catálogo",
  assistant: "Asistente CashGo",
} as const;

export type PlanModule = keyof typeof planModules;

export type CommercialSettings = {
  planName: string;
  planCode?: PlanCode | "NONE" | null;
  requestedPlanCode?: PlanCode | null;
  monthlyInvoiceLimit?: number | null;
  status: "TRIAL" | "ACTIVE" | "SUSPENDED";
  maxUsers: number | null;
  validUntil: string | null;
  revision: number;
  modules?: PlanModule[];
};

export type PlatformBusiness = {
  id: number;
  businessName: string;
  businessCategory: string | null;
  legalName?: string | null;
  taxId?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  logoUrl?: string | null;
  updatedAt?: string;
  memberships?: Array<{ user: { id: number; name: string; email: string } }>;
  setupProgress?: BusinessSetupProgress;
  _count: { memberships: number };
  platformSettings: (CommercialSettings & { managed: boolean }) | null;
  electronicBillingEnabled?: boolean;
  catalogWebsiteAiEnabled?: boolean;
  ownerInvitations: Array<{ email: string; expiresAt: string; acceptedAt: string | null; revokedAt?: string | null; transferFromUserId?: number | null; retainPreviousOwnerAccess?: boolean }>;
};

export type PlatformBusinessChange = {
  id: number;
  actorUserId: number;
  previous: CommercialSettings | null;
  next: CommercialSettings;
  createdAt: string;
};

type PlatformSession = { id: string; expiresAt: string };
type PlatformAccess = { allowed: false } | { allowed: true; session: PlatformSession | null };

function platformOptions() {
  return { accessToken: getAuthAccessToken() };
}

export function usePlatformAccess(monitor = false) {
  const userId = useAuthSessionStore((state) => state.user?.id);
  return useQuery({
    queryKey: ["platform-access", userId],
    queryFn: () => getJson<PlatformAccess>("/platform-admin/access", platformOptions()),
    refetchInterval: monitor ? 10_000 : false,
    enabled: Boolean(userId),
    retry: false,
  });
}

export function listPlatformBusinesses() {
  return getJson<PlatformBusiness[]>("/platform-admin/businesses", {
    ...platformOptions(),
  });
}

export function deletePlatformBusiness(businessId: number) {
  return deleteJson<void>(`/platform-admin/businesses/${businessId}`, {
    ...platformOptions(), suppressWriteErrorNotification: true,
  });
}

export type AssistantUsageFeature = 'CHAT' | 'PURCHASE_INVOICE' | 'PRODUCT_PHOTO' | 'FISCAL_DOCUMENT' | 'TRANSCRIPTION';

export type AssistantUsageFilters = { from: string; to: string; businessId: string; feature: string };

type AssistantUsageTotals = {
  providerCalls: number;
  localQueries: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  estimatedUsd: number | null;
  callsWithoutEstimate: number;
};

export function listAssistantUsage({ from, to, businessId, feature }: AssistantUsageFilters) {
  const params = new URLSearchParams({ from, to });
  if (businessId) params.set('businessId', businessId);
  if (feature) params.set('feature', feature);
  return getJson<{
    totals: AssistantUsageTotals;
    rows: Array<AssistantUsageTotals & { businessId: number; businessName: string; feature: AssistantUsageFeature }>;
    businesses: Array<{ id: number; businessName: string }>;
  }>(`/platform-admin/assistant-usage?${params}`, platformOptions());
}

export function setElectronicBillingPermission(businessId: number, enabled: boolean) {
  return putJson<{ enabled: boolean }, { enabled: boolean }>(
    `/platform-admin/businesses/${businessId}/electronic-billing`,
    { enabled },
    { ...platformOptions(), suppressWriteErrorNotification: true },
  );
}

export function setWebsiteAiPermission(businessId: number, enabled: boolean) {
  return putJson<{ enabled: boolean }, { enabled: boolean }>(
    `/platform-admin/businesses/${businessId}/website-ai`,
    { enabled },
    { ...platformOptions(), suppressWriteErrorNotification: true },
  );
}

export function listPlatformBusinessChanges(businessId: number) {
  return getJson<PlatformBusinessChange[]>(`/platform-admin/businesses/${businessId}/changes`, {
    ...platformOptions(),
  });
}

export function savePlatformBusiness(businessId: number, settings: CommercialSettings) {
  const { planName, planCode, status, maxUsers, validUntil, revision, modules } = settings;
  return putJson<NonNullable<PlatformBusiness["platformSettings"]>, CommercialSettings>(`/platform-admin/businesses/${businessId}`, {
    planName, ...(planCode ? { planCode } : {}), status, maxUsers, validUntil, revision, modules,
  }, {
    ...platformOptions(),
  });
}

export type InvitationDelivery = {
  businessId: number;
  emailSent: boolean;
  link: string | null;
  path: string;
  expiresAt: string;
};

type CreatePlatformBusiness = CommercialSettings & {
  businessName: string;
  businessCategory: string;
  ownerEmail: string;
};

export function createPlatformBusiness(input: CreatePlatformBusiness) {
  return postJson<InvitationDelivery, CreatePlatformBusiness>("/platform-admin/businesses", input, {
    ...platformOptions(),
  });
}

export function renewOwnerInvitation(businessId: number) {
  return postJson<InvitationDelivery, Record<string, never>>(`/platform-admin/businesses/${businessId}/owner-invitation`, {}, {
    ...platformOptions(),
  });
}

export type OwnerTransferInput = {
  previousOwnerUserId: number;
  ownerEmail: string;
  retainPreviousOwnerAccess: boolean;
};

export function transferPlatformOwner(businessId: number, input: OwnerTransferInput) {
  return postJson<InvitationDelivery, OwnerTransferInput>(`/platform-admin/businesses/${businessId}/owner-transfer`, input, {
    ...platformOptions(), suppressWriteErrorNotification: true,
  });
}

export function cancelPlatformOwnerTransfer(businessId: number) {
  return deleteJson<{ cancelled: boolean }>(`/platform-admin/businesses/${businessId}/owner-transfer`, {
    ...platformOptions(), suppressWriteErrorNotification: true,
  });
}

export function listPlatformBusinessEmployees(businessId: number) {
  return getJson<Pick<Employee, "id" | "name" | "email" | "role" | "canRemove">[]>(
    `/platform-admin/businesses/${businessId}/employees`,
    platformOptions(),
  );
}

export function removePlatformBusinessEmployee(businessId: number, employeeId: string) {
  return deleteJson<void>(`/platform-admin/businesses/${businessId}/employees/${employeeId}`, {
    ...platformOptions(),
    suppressWriteErrorNotification: true,
  });
}

export function listPlatformSessions() {
  return getJson<Array<PlatformSession & { createdAt: string }>>(
    "/platform-admin/sessions", platformOptions(),
  );
}

export function revokePlatformSession(id: string) {
  return deleteJson<void>(`/platform-admin/sessions/${id}`, {
    ...platformOptions(), suppressWriteErrorNotification: true,
  });
}

export const demoWhatsappSourceLabels = {
  web: "Catálogo web",
  pdf: "Botón del PDF",
  qr: "Código QR",
} as const;

export type DemoWhatsappSource = keyof typeof demoWhatsappSourceLabels;
export type DemoWhatsappFilters = { from: string; to: string; source: DemoWhatsappSource | "" };
type DemoWhatsappReport = {
  totals: Record<DemoWhatsappSource, number>;
  rows: { date: string | null; source: DemoWhatsappSource; total: number }[];
};

export function getDemoWhatsappReport(filters: DemoWhatsappFilters) {
  const params = new URLSearchParams();
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.source) params.set("source", filters.source);
  return getJson<DemoWhatsappReport>(`/platform-admin/demo-whatsapp/report?${params}`, platformOptions());
}

export type PlatformQuotaReport = { month: string; limit: number; used: number; externalUsage: number; allocated: number; remaining: number; rows: Array<{ businessId: number; businessName: string; planName: string; used: number; limit: number; remaining: number; allocated: number }> };
export function getPlatformInvoiceQuota() { return getJson<PlatformQuotaReport>("/platform-admin/invoice-quota", platformOptions()); }
export function saveExternalInvoiceUsage(externalUsage: number) { return putJson<PlatformQuotaReport, { externalUsage: number }>("/platform-admin/invoice-quota/external", { externalUsage }, platformOptions()); }
export function getPlatformPlanOffers() { return getJson<PlanOffer[]>("/platform-admin/plans", platformOptions()); }
export function savePlatformPlanOffer(offer: PlanOffer) { const { code, ...input } = offer; return putJson<PlanOffer, typeof input>(`/platform-admin/plans/${code}`, input, platformOptions()); }
