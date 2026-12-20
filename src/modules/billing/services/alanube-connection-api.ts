import {
  getJson,
  postFormData,
  postJson,
  putJson,
} from "@/shared/services/api-client";
import type { BillingInvoiceStatus } from "../types/billing";

const path = "/billing/alanube";

export type AlanubeProductionConfiguration = {
  available: boolean;
  permitted: boolean;
  issuanceEnabled: boolean;
  autoInvoiceSales: boolean;
  testSetId: string | null;
  testSetSubmitted?: boolean;
  resolution: {
    number: string;
    nextNumber: number;
    prefix: string;
    remaining: number;
    verified: boolean;
  } | null;
};

type ElectronicIssuanceInput = {
  resolutionNumber?: string;
  nextNumber?: number;
  testSetId?: string;
  fiscalProfile?: Omit<FiscalProfileDraft, "organizationType"> & {
    organizationType: number;
  };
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
  nit: "",
  verificationDigit: "",
  name: "",
  organizationType: "",
  regimeCode: "",
  email: "",
  address: "",
  city: "",
  department: "",
};

export function reviewRut(businessId: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  return postFormData<Partial<Record<keyof FiscalProfileDraft, string | null>>>(
    `${path}/production/fiscal-documents/rut/review`,
    body,
    { businessId, suppressWriteErrorNotification: true },
  );
}

type ElectronicIssuanceStatus =
  | "ready"
  | "pending_registration"
  | "pending_dian"
  | "needs_test_set"
  | "range_not_found"
  | "needs_numbering"
  | "pending_fiscal_profile"
  | "test_set_rejected";

export function getAlanubeProductionConfiguration(businessId: string) {
  return getJson<AlanubeProductionConfiguration>(`${path}/production`, {
    businessId,
  });
}

export function configureElectronicIssuance(
  businessId: string,
  input: ElectronicIssuanceInput,
) {
  return putJson<{ status: ElectronicIssuanceStatus }, ElectronicIssuanceInput>(
    `${path}/production/setup`,
    input,
    {
      businessId,
      suppressWriteErrorNotification: true,
    },
  );
}

export function requestAlanubeProductionInvoice(
  businessId: string,
  saleId: string,
) {
  return postJson<{ id: number; status: BillingInvoiceStatus }, undefined>(
    `${path}/production/checkout/sales/${encodeURIComponent(saleId)}`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export type ElectronicBuyerLookupInput = {
  documentType: "CC" | "CE" | "PASSPORT";
  documentNumber: string;
};

export function lookupElectronicBuyer(
  businessId: string,
  input: ElectronicBuyerLookupInput,
  signal: AbortSignal,
) {
  return postJson<
    { name: string | null; email: string | null },
    ElectronicBuyerLookupInput
  >(`${path}/production/checkout/buyer-lookup`, input, {
    businessId,
    signal,
    suppressWriteErrorNotification: true,
  });
}

export function refreshAlanubeProductionInvoice(
  businessId: string,
  invoiceId: string,
  retry = false,
) {
  return postJson<
    { id: number; status: BillingInvoiceStatus },
    { retry: boolean }
  >(
    `${path}/production/invoices/${encodeURIComponent(invoiceId)}/refresh`,
    { retry },
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function getAlanubeProductionDownloadLink(
  businessId: string,
  invoiceId: string,
) {
  return getJson<{ url: string }>(
    `${path}/production/invoices/${encodeURIComponent(invoiceId)}/download`,
    { businessId },
  );
}

export type AlanubeCreditNote = {
  id: number;
  number: string;
  kind: "RETURN" | "CANCELLATION";
  reason: string;
  total: number;
  status: BillingInvoiceStatus;
  providerStatus: string | null;
  providerCode: string | null;
  cude: string | null;
  remoteId: string | null;
  applied: boolean;
  createdAt: string;
};

export type AlanubeCreditNoteOverview = {
  notes: AlanubeCreditNote[];
  canCancel: boolean;
  canReturn: boolean;
  items: {
    id: number;
    name: string;
    quantity: number;
    available: number;
    total: number;
  }[];
};

export type AlanubeCreditNoteInput = {
  kind: "RETURN" | "CANCELLATION";
  reason: string;
  items?: { invoiceItemId: number; quantity: number }[];
};

const creditNotePath = (invoiceId: string) =>
  `${path}/production/invoices/${encodeURIComponent(invoiceId)}/credit-notes`;

export function getAlanubeCreditNotes(businessId: string, invoiceId: string) {
  return getJson<AlanubeCreditNoteOverview>(creditNotePath(invoiceId), {
    businessId,
  });
}

export function issueAlanubeCreditNote(
  businessId: string,
  invoiceId: string,
  input: AlanubeCreditNoteInput,
) {
  return postJson<AlanubeCreditNote, AlanubeCreditNoteInput>(
    creditNotePath(invoiceId),
    input,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function refreshAlanubeCreditNote(
  businessId: string,
  invoiceId: string,
  noteId: number,
) {
  return postJson<AlanubeCreditNote, undefined>(
    `${creditNotePath(invoiceId)}/${noteId}/refresh`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function downloadAlanubeCreditNote(
  businessId: string,
  invoiceId: string,
  noteId: number,
) {
  return getJson<{ url: string }>(
    `${creditNotePath(invoiceId)}/${noteId}/download`,
    { businessId },
  );
}
