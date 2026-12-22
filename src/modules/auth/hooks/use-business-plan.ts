import { useQuery } from "@tanstack/react-query";
import { getJson, postJson } from "@/shared/services/api-client";
import { getAuthAccessToken } from "@/shared/services/auth-session";
import { useAuthSessionStore } from "./use-auth-session-store";
import type { PlanModule } from "@/modules/platform-admin/platform-admin-api";

export type PlanCode = "BASIC" | "PRO";
export const planNames = {
  BASIC: "Básico",
  PRO: "Pro",
  NONE: "Sin plan",
};
export type PlanOffer = {
  code: PlanCode;
  monthlyPrice: number | null;
  introductoryPrice: number | null;
  introductoryMonths: number;
  monthlyInvoiceLimit: number;
  maxUsers: number | null;
  modules: PlanModule[];
};
export type InvoiceQuota = {
  month: string;
  limit: number;
  used: number;
  remaining: number;
};
export type BusinessPlan = {
  blocked: "suspended" | "expired" | "unsubscribed" | null;
  modules: PlanModule[];
  planCode: PlanCode | "NONE" | null;
  planName: string | null;
  requestedPlanCode: PlanCode | null;
  validUntil: string | null;
  maxUsers: number | null;
};

// These modules require a commercial entitlement.
const planRestrictedModules = new Set<string>(["billing", "quotes", "reports", "deliveries", "assistant"]);

export function hasBusinessPlanModule(plan: BusinessPlan | null | undefined, segment: string) {
  return !plan || !planRestrictedModules.has(segment) ||
    (!plan.blocked && plan.modules.some((module) => module === segment));
}

export function useBusinessPlan() {
  const user = useAuthSessionStore((state) => state.user);
  return useQuery({
    queryKey: ["business-plan", user?.id, user?.businessId],
    queryFn: () =>
      getJson<{
        plan: BusinessPlan | null;
        quota: InvoiceQuota;
        requestedPlanCode: PlanCode | null;
      }>("/auth/business-plan", { accessToken: getAuthAccessToken() }),
    enabled: Boolean(user),
    staleTime: 15_000,
    refetchInterval: 30_000,
    retry: false,
  });
}

export function listPlanOffers() {
  return getJson<PlanOffer[]>("/auth/plans", {
    accessToken: getAuthAccessToken(),
  });
}
export function requestPlan(planCode: PlanCode) {
  return postJson<{ requestedPlanCode: PlanCode }, { planCode: PlanCode }>(
    "/auth/plan-request",
    { planCode },
    { accessToken: getAuthAccessToken(), suppressWriteErrorNotification: true },
  );
}

const dismissed = new Set<string>();
export function planDismissed(token: string, businessId: string) {
  return dismissed.has(`${token}:${businessId}`);
}
export function dismissPlanOffer(token: string, businessId: string) {
  dismissed.add(`${token}:${businessId}`);
}
