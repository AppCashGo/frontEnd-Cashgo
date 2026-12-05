import type { BillingDocumentDetail, BillingInvoiceStatus } from "../types/billing";
import { getJson, postJson } from "@/shared/services/api-client";

const path = "/billing/alegra";

export function getAlegraConnectionConfiguration(businessId: string) {
  return getJson<{ configured: boolean; issuanceEnabled: boolean }>(path, { businessId });
}

export function verifyAlegraConnection(businessId: string) {
  return postJson<{ prefix: string | null; resolutionNumber: string; nextInvoiceNumber: number; remaining: number }, undefined>(
    `${path}/verify`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function issueAlegraInvoice(businessId: string, saleId: string) {
  return postJson<BillingDocumentDetail, undefined>(
    `${path}/sales/${encodeURIComponent(saleId)}/issue`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function refreshAlegraInvoice(businessId: string, documentId: string, input: {
  invoiceId?: string;
  continueEmission?: boolean;
}) {
  return postJson<BillingDocumentDetail, typeof input>(
    `${path}/invoices/${encodeURIComponent(documentId)}/refresh`,
    input,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function sendAlegraInvoiceEmail(businessId: string, documentId: string) {
  return postJson<{ sent: boolean }, undefined>(
    `${path}/invoices/${encodeURIComponent(documentId)}/email`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}

export function getCheckoutInvoiceAvailability(businessId: string) {
  return getJson<{ issuanceEnabled: boolean; sandboxEnabled?: boolean; alanubeEnabled?: boolean }>(`${path}/checkout`, { businessId });
}

export function requestCheckoutInvoice(businessId: string, saleId: string) {
  return postJson<{ id: number; status: BillingInvoiceStatus }, undefined>(
    `${path}/checkout/sales/${encodeURIComponent(saleId)}`,
    undefined,
    { businessId, suppressWriteErrorNotification: true },
  );
}
