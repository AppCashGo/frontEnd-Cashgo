import {
  getBlob,
  getJson,
  postJson,
  putJson,
} from "@/shared/services/api-client";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import type {
  PlanCode,
  PlanOffer,
} from "@/modules/auth/hooks/use-business-plan";

export type PaymentMethod = {
  id: number;
  name: string;
  holder: string;
  account: string;
  instructions: string;
  qrImageDataUrl: string | null;
  enabled: boolean;
};

export type PriceQr = {
  methodId: number;
  target: string;
  amount: number;
  imageDataUrl: string;
};

export type PaymentMethodOption = Pick<PaymentMethod, "id" | "name">;
export type PaymentAccountDetails = Omit<PaymentMethod, "enabled">;

export type InvoicePackage = {
  id: number;
  name: string;
  description: string;
  invoices: number;
  price: number;
  startsOn: string | null;
  endsOn: string | null;
  enabled: boolean;
};

export type Purchase = {
  id: number;
  businessId: number;
  businessName: string;
  userEmail: string;
  contactFirstName: string | null;
  contactLastName: string | null;
  contactEmail: string | null;
  kind: "PLAN" | "PACKAGE";
  planCode: PlanCode | null;
  packageId: number | null;
  title: string;
  amount: number;
  invoices: number;
  paymentSnapshot: Pick<
    PaymentMethod,
    "name" | "holder" | "account" | "instructions"
  > & { qrConfigured?: boolean };
  proofName: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  grantMonth: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type CheckoutTarget = {
  kind: "PLAN" | "PACKAGE";
  planCode?: PlanCode;
  packageId?: number;
  title: string;
  amount: number;
};

export type BusinessPurchase = Omit<Purchase, "paymentSnapshot"> & {
  paymentSnapshot: { name: string };
};

export type CommerceCatalog = {
  methods: PaymentMethodOption[];
  packages: InvoicePackage[];
  prices: Record<PlanCode, number | null>;
  paidMonths: number;
  purchases: BusinessPurchase[];
};

export const commerceCatalog = () => getJson<CommerceCatalog>("/auth/commerce");
export const adminCommerceCatalog = () =>
  getJson<{
    methods: PaymentMethod[];
    packages: InvoicePackage[];
    offers: PlanOffer[];
    priceQrs: PriceQr[];
  }>("/platform-admin/commerce/catalog");
export const adminPurchases = () =>
  getJson<{ pending: Purchase[]; recent: Purchase[] }>(
    "/platform-admin/commerce/purchases",
  );

type CheckoutPaymentInput = Omit<CheckoutTarget, "title"> & {
  contactFirstName: string;
  contactLastName: string;
  contactEmail: string;
  paymentMethodId: number;
};

export function getPaymentDetails(input: CheckoutPaymentInput) {
  return postJson<PaymentAccountDetails, CheckoutPaymentInput>(
    "/auth/commerce/payment-details",
    input,
    { suppressWriteErrorNotification: true },
  );
}

export function submitPurchase(
  input: CheckoutPaymentInput & { proofName: string; proofBase64: string },
) {
  return postJson<BusinessPurchase, typeof input>(
    "/auth/commerce/purchases",
    input,
    {
      suppressWriteErrorNotification: true,
    },
  );
}

export function saveMethod(method: Omit<PaymentMethod, "id">, id?: number) {
  return id === undefined
    ? postJson<PaymentMethod, typeof method>(
        "/platform-admin/commerce/payment-methods",
        method,
      )
    : putJson<PaymentMethod, typeof method>(
        `/platform-admin/commerce/payment-methods/${id}`,
        method,
      );
}

export function savePriceQr(methodId: number, qr: Omit<PriceQr, "methodId">) {
  return putJson<PriceQr, typeof qr>(
    `/platform-admin/commerce/payment-methods/${methodId}/price-qr`,
    qr,
  );
}

export function savePackage(pack: Omit<InvoicePackage, "id">, id?: number) {
  return id === undefined
    ? postJson<InvoicePackage, typeof pack>(
        "/platform-admin/commerce/packages",
        pack,
      )
    : putJson<InvoicePackage, typeof pack>(
        `/platform-admin/commerce/packages/${id}`,
        pack,
      );
}

export function reviewPurchase(
  id: number,
  status: "APPROVED" | "REJECTED",
  note: string,
) {
  return postJson<Purchase, { status: typeof status; note: string }>(
    `/platform-admin/commerce/purchases/${id}/review`,
    { status, note },
  );
}

export async function downloadProof(id: number, admin: boolean) {
  const { blob, filename } = await getBlob(
    `/${admin ? "platform-admin" : "auth"}/commerce/purchases/${id}/proof`,
  );
  downloadBlobFile(blob, filename ?? `comprobante-${id}`);
}

export const formatMoney = (amount: number) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(amount);

export const purchaseLabels = {
  PENDING: "Pendiente de revisión",
  APPROVED: "Aprobado",
  REJECTED: "Rechazado",
};
