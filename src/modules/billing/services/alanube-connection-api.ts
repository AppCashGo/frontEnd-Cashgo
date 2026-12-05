import { getBlob, getJson, postJson, putJson } from "@/shared/services/api-client";
import type { BillingInvoiceStatus } from "../types/billing";

type AlanubeConfiguration = {
  pilot: boolean;
  sandboxCredentialsConfigured: boolean;
  numberingConfirmed: false;
  issuanceEnabled: false;
};

const path = "/billing/alanube";

export function getAlanubeConfiguration(businessId: string) {
  return getJson<AlanubeConfiguration>(path, { businessId });
}

export function verifyAlanubeSandbox(businessId: string) {
  return postJson<{ verified: true }, undefined>(
    `${path}/sandbox/verify`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export type AlanubeSandboxInvoice = {
  number: string;
  status: 'PENDING' | 'ACCEPTED' | 'ACCEPTED_WITH_OBSERVATIONS' | 'REJECTED';
  reference: string | null;
  canRetry: boolean;
};

export function requestAlanubeSandboxInvoice(businessId: string, saleId: string) {
  return postJson<AlanubeSandboxInvoice, undefined>(
    `${path}/sandbox/checkout/sales/${encodeURIComponent(saleId)}`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export type AlanubeSandboxInvoiceRecord = Pick<AlanubeSandboxInvoice, 'number' | 'status' | 'reference'> & {
  saleId: number;
  saleNumber: string;
  customer: { id: number; name: string } | null;
  providerCode: string | null;
  createdAt: string;
  total: number;
  creditedTotal: number;
  balance: number;
  adjustment: "CANCELLED" | "FULL_CREDIT" | "PARTIAL_CREDIT" | null;
  canRetry: boolean;
};

export const alanubeSandboxInvoicesKey = ['billing', 'alanube-sandbox-invoices'] as const;

export function getAlanubeSandboxInvoices(businessId: string) {
  return getJson<{ enabled: boolean; invoices: AlanubeSandboxInvoiceRecord[] }>(
    `${path}/sandbox/invoices`,
    { businessId },
  );
}

export function downloadAlanubeSandboxInvoice(businessId: string, saleId: number) {
  return getBlob(`${path}/sandbox/invoices/${saleId}/download`, {
    accept: "application/zip",
    businessId,
  });
}

export type SandboxCreditNumbering = { prefix: string; nextNumber: number };
type SandboxCreditConfiguration = { enabled: boolean; numbering: SandboxCreditNumbering | null };

export type SandboxCreditNote = {
  id: number;
  number: string;
  kind: "RETURN" | "CANCELLATION";
  reason: string;
  status: AlanubeSandboxInvoice["status"];
  total: number;
  reference: string | null;
  providerCode: string | null;
  canRetry: boolean;
  appliedAt: string | null;
  applicationError?: string;
};

export type SandboxCreditInput = {
  idempotencyKey: string;
  kind: SandboxCreditNote["kind"];
  reason: string;
  items: { itemId: number; quantity: number }[];
};

type SandboxCreditDetail = {
  configured: boolean;
  issuanceEnabled: boolean;
  canCancel: boolean;
  notes: SandboxCreditNote[];
  lines: { itemId: number; name: string; quantity: number; available: number; unitPrice: number }[];
};

export const sandboxCreditNumberingKey = ["billing", "alanube-sandbox-credit-numbering"] as const;

const creditNumberingPath = `${path}/sandbox/credit-note-numbering`;

export function getSandboxCreditNumbering(businessId: string) {
  return getJson<SandboxCreditConfiguration>(creditNumberingPath, { businessId });
}

export function saveSandboxCreditNumbering(businessId: string, input: SandboxCreditNumbering) {
  return putJson<SandboxCreditConfiguration, SandboxCreditNumbering>(
    creditNumberingPath, input, { businessId, suppressWriteErrorNotification: true },
  );
}

function sandboxCreditNotesPath(saleId: number) {
  return `${path}/sandbox/invoices/${saleId}/credit-notes`;
}

export function getSandboxCreditDetail(businessId: string, saleId: number) {
  return getJson<SandboxCreditDetail>(sandboxCreditNotesPath(saleId), { businessId });
}

export function issueSandboxCreditNote(businessId: string, saleId: number, input: SandboxCreditInput) {
  return postJson<SandboxCreditNote, SandboxCreditInput>(
    sandboxCreditNotesPath(saleId), input, { businessId, suppressWriteErrorNotification: true },
  );
}

export function retrySandboxCreditNote(businessId: string, saleId: number, noteId: number) {
  return postJson<SandboxCreditNote, undefined>(
    `${sandboxCreditNotesPath(saleId)}/${noteId}/retry`, undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function downloadSandboxCreditNote(businessId: string, saleId: number, noteId: number) {
  return getBlob(`${sandboxCreditNotesPath(saleId)}/${noteId}/download`, {
    accept: "application/zip",
    businessId,
  });
}

export type AlanubeProductionConfiguration = {
  available: boolean;
  configured: boolean;
  authorized: boolean;
  nitMatches: boolean;
  legalName: string | null;
  companyId: string | null;
  registrationPending: boolean;
  issuanceEnabled: boolean;
};

type AlanubeProductionLinkInput = {
  registerIfMissing: boolean;
  verificationDigit?: string;
};

type AlanubeProductionLinkResult =
  | { status: "linked"; companyId: string }
  | { status: "not_found" | "pending" };

export function getAlanubeProductionConfiguration(businessId: string) {
  return getJson<AlanubeProductionConfiguration>(`${path}/production`, { businessId });
}

export type AlanubeProductionVerification = {
  dianStatus: "AUTHORIZED" | "UNAUTHORIZED" | "IN_PROCESS" | "UNKNOWN";
  numberingStatus: "verified" | "unavailable" | "missing" | "mismatch" | "out_of_range";
  nextNumber: number | null;
  issuerReady: boolean;
  ranges: {
    resolution: string;
    prefix: string;
    startNumber: number;
    endNumber: number;
    startDate: string;
    endDate: string;
    hasTechnicalKey: boolean;
  }[];
};

export function getAlanubeProductionVerification(businessId: string) {
  return getJson<AlanubeProductionVerification>(`${path}/production/verification`, { businessId });
}

export function setAlanubeProductionIssuance(businessId: string, enabled: boolean) {
  return putJson<{ issuanceEnabled: boolean }, { enabled: boolean }>(`${path}/production/issuance`, { enabled }, {
    businessId, suppressWriteErrorNotification: true,
  });
}

type AlanubeIssuerProfile = {
  organizationType: number;
  regimeCode: string;
  email: string;
  address: string;
  cityCode: string;
};

export function saveAlanubeIssuerProfile(businessId: string, profile: AlanubeIssuerProfile) {
  return putJson<{ updated: true }, AlanubeIssuerProfile>(`${path}/production/issuer-profile`, profile, {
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

export function linkAlanubeProduction(businessId: string, input: AlanubeProductionLinkInput) {
  return postJson<AlanubeProductionLinkResult, AlanubeProductionLinkInput>(
    `${path}/production/link`,
    input,
    { businessId, suppressWriteErrorNotification: true },
  );
}
