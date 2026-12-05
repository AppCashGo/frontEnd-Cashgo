import { z } from "zod";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { getBillingCopy } from "@/modules/billing/i18n/billing-copy";

export function getCreateBillingInvoiceFormSchema(languageCode: AppLanguageCode) {
  const copy = getBillingCopy(languageCode);

  return z.object({
    saleId: z.string().min(1, copy.validationRequiredSale),
    type: z.enum([
      "SIMPLE_RECEIPT",
      "POS_DOCUMENT",
      "ELECTRONIC_INVOICE",
      "ALEGRA",
      "ALANUBE",
    ]),
    note: z.string().max(255, copy.validationNotes).optional().or(z.literal("")),
    invoiceNumber: z.string().trim().optional(),
    cufe: z.string().trim().optional(),
    issuedDate: z.string().optional(),
  }).superRefine((values, ctx) => {
    if (values.type !== "ELECTRONIC_INVOICE") return;
    const fields = [
      { name: "invoiceNumber", pattern: /^[a-z0-9][a-z0-9-]{0,39}$/i, message: languageCode === "en" ? "Enter the full invoice number." : "Ingresa el número completo de la factura." },
      { name: "cufe", pattern: /^[a-f0-9]{96}$/i, message: languageCode === "en" ? "Enter the 96-character CUFE." : "Ingresa el CUFE de 96 caracteres." },
      { name: "issuedDate", pattern: /^\d{4}-\d{2}-\d{2}$/, message: languageCode === "en" ? "Enter the invoice issue date." : "Ingresa la fecha de expedición." },
    ] as const;
    for (const { name, pattern, message } of fields) {
      if (!pattern.test(values[name] ?? "")) ctx.addIssue({ code: "custom", path: [name], message });
    }
  });
}

export type CreateBillingInvoiceFormValues = z.infer<
  ReturnType<typeof getCreateBillingInvoiceFormSchema>
>;
