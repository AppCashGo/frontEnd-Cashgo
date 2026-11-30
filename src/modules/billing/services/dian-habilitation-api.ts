import { getJson, postFormData, postJson } from "@/shared/services/api-client";

const path = "/billing/dian-habilitation";

type TestBuyer = { name: string | null; email: string | null; statusCode: string | null };
type TestSetSubmission = {
  trackId: string | null;
  messages: { fileName: string | null; message: string | null }[];
};
type TestSetStatus = {
  documents: {
    fileName: string | null;
    statusCode: string | null;
    description: string | null;
    message: string | null;
    errors: string[];
    isValid: boolean;
  }[];
};

export function getDianHabilitationConfiguration(businessId: string) {
  return getJson<{ signingConfigured: boolean }>(path, { businessId });
}

export function lookupDianTestBuyer(businessId: string, documentNumber: string) {
  return postJson<TestBuyer, { documentNumber: string }>(`${path}/buyers`, { documentNumber }, { businessId });
}

export function sendDianTestSet(businessId: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  return postFormData<TestSetSubmission>(`${path}/test-set`, body, { businessId });
}

export function getDianTestSetStatus(businessId: string, trackId: string) {
  return postJson<TestSetStatus, { trackId: string }>(`${path}/test-set/status`, { trackId }, { businessId });
}
