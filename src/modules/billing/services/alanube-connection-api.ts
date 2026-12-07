import { getJson, postFormData, postJson, putJson } from "@/shared/services/api-client";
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
  expectedPrefix?: string;
  fiscalProfile?: Omit<FiscalProfileDraft, "organizationType"> & { organizationType: number };
};

export type FiscalProfileDraft = {
  nit: string;
  verificationDigit: string;
  name: string;
  organizationType: string;
  regimeCode: string;
  email: string;
  address: string;
  city: string;
  department: string;
};

export const emptyFiscalProfile: FiscalProfileDraft = {
  nit: "", verificationDigit: "", name: "", organizationType: "",
  regimeCode: "", email: "", address: "", city: "", department: "",
};

export function reviewFiscalDocument(businessId: string, kind: "rut" | "resolution", file: File) {
  const body = new FormData();
  body.append("file", file);
  return postFormData<Partial<Record<keyof FiscalProfileDraft | "resolutionNumber" | "prefix", string | null>>>(
    `${path}/production/fiscal-documents/${kind}/review`, body,
    { businessId, suppressWriteErrorNotification: true },
  );
}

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
