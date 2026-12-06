import { getJson, postJson, putJson } from "@/shared/services/api-client";
import type { BillingInvoiceStatus } from "../types/billing";

const path = "/billing/alanube";

export type AlanubeProductionConfiguration = {
  available: boolean;
  permitted: boolean;
  issuanceEnabled: boolean;
  autoInvoiceSales: boolean;
  testSetId: string | null;
  resolution: { number: string; nextNumber: number; prefix: string; remaining: number; verified: boolean } | null;
};

type ElectronicIssuanceInput = {
  resolutionNumber?: string;
  nextNumber?: number;
  testSetId?: string;
};

type ElectronicIssuanceStatus =
  | "ready" | "pending_registration" | "pending_dian" | "needs_test_set"
  | "range_not_found" | "needs_numbering" | "pending_fiscal_profile";

export function getAlanubeProductionConfiguration(businessId: string) {
  return getJson<AlanubeProductionConfiguration>(`${path}/production`, { businessId });
}

export function configureElectronicIssuance(businessId: string, input: ElectronicIssuanceInput) {
  return putJson<{ status: ElectronicIssuanceStatus }, ElectronicIssuanceInput>(`${path}/production/setup`, input, {
    businessId, suppressWriteErrorNotification: true,
  });
}

export function requestAlanubeProductionInvoice(businessId: string, saleId: string) {
  return postJson<{ id: number; status: BillingInvoiceStatus }, undefined>(
    `${path}/production/checkout/sales/${encodeURIComponent(saleId)}`, undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function refreshAlanubeProductionInvoice(businessId: string, invoiceId: string, retry = false) {
  return postJson<{ id: number; status: BillingInvoiceStatus }, { retry: boolean }>(
    `${path}/production/invoices/${encodeURIComponent(invoiceId)}/refresh`, { retry },
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function getAlanubeProductionDownloadLink(businessId: string, invoiceId: string) {
  return getJson<{ url: string }>(`${path}/production/invoices/${encodeURIComponent(invoiceId)}/download`, { businessId });
}
