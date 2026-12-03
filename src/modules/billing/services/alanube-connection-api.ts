import { getJson, postJson } from "@/shared/services/api-client";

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
