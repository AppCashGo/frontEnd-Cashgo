import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Check, ChevronDown, Copy, Download, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { billingQueryKey } from "../hooks/use-billing-query";
import { getAlanubeProductionDownloadLink, refreshAlanubeProductionInvoice } from "../services/alanube-connection-api";
import type { BillingDocumentDetail } from "../types/billing";
import styles from "./BillingDocumentDrawer.module.css";

export function AlanubeProductionInvoiceControls({ invoice, languageCode }: { invoice: BillingDocumentDetail; languageCode: AppLanguageCode }) {
  const isEnglish = languageCode === "en";
  const user = useAuthSessionStore((state) => state.user);
  const [copyFeedback, setCopyFeedback] = useState<"copied" | "failed" | null>(null);
  const businessId = user?.businessId ?? "";
  const canManage = user?.role === "OWNER" || user?.role === "ADMIN";
  const queryClient = useQueryClient();
  const refresh = useMutation({
    mutationFn: (retry: boolean) => refreshAlanubeProductionInvoice(businessId, invoice.id, retry),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: billingQueryKey }),
  });
  const download = useMutation({
    mutationFn: () => getAlanubeProductionDownloadLink(businessId, invoice.id),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const approved = invoice.invoiceStatus === "APPROVED";
  const rejected = invoice.invoiceStatus === "REJECTED";
  const needsReconciliation = invoice.dianStatus === "ALANUBE_RECONCILIATION_REQUIRED";
  const observed = approved && invoice.dianStatus === "ACCEPTED_WITH_OBSERVATIONS";
  const heading = observed ? (isEnglish ? "Accepted with observations" : "Aceptada con observaciones")
    : approved ? (isEnglish ? "Accepted by DIAN" : "Aceptada por la DIAN")
      : rejected ? (isEnglish ? "Rejected by DIAN" : "Rechazada por la DIAN")
        : (isEnglish ? "Pending DIAN confirmation" : "Pendiente de validación DIAN");
  const error = refresh.error ?? download.error;

  async function copyCufe() {
    if (!invoice.cufe) return;
    try {
      await navigator.clipboard.writeText(invoice.cufe);
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("failed");
    }
  }

  return (
    <section className={styles.validationCard} data-approved={approved || undefined} aria-label={isEnglish ? "Electronic invoice validation" : "Validación de factura electrónica"}>
      <div className={styles.validationHeading}>
        <span className={styles.validationIcon}>{approved ? <ShieldCheck size={22} /> : <AlertCircle size={22} />}</span>
        <div>
          <h4>{heading}</h4>
          {invoice.alanube?.message && <p>{isEnglish ? "DIAN response code" : "Código de respuesta DIAN"} · {invoice.alanube.message}</p>}
        </div>
      </div>
      {observed && <p className={styles.validationText}>{isEnglish ? "The invoice is valid. DIAN reported observations that can be reviewed online." : "La factura es válida. Puedes consultar las observaciones informadas por la DIAN."}</p>}
      {!approved && <p className={styles.validationText} role="status">
        {rejected ? "La DIAN rechazó la factura. Revisa el código de respuesta."
          : needsReconciliation ? "Alanube no pudo confirmar el resultado. El consecutivo sigue reservado. Contacta a soporte para conciliarlo."
            : invoice.alanube?.invoiceId ? "La factura está pendiente de confirmación."
            : "La recepción aún está pendiente de confirmación. Puedes reenviar la solicitud original con el mismo consecutivo."}
      </p>}
      <div className={styles.validationActions}>
        {approved && <AppButton type="button" startIcon={<Download size={17} aria-hidden="true" />} isLoading={download.isPending} onClick={() => download.mutate()}>
          {isEnglish ? "Download PDF and XML" : "Descargar PDF y XML"}
        </AppButton>}
        {approved && invoice.cufe && <a className={styles.dianLink} href={`https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${encodeURIComponent(invoice.cufe)}`} target="_blank" rel="noreferrer">
          <ExternalLink size={16} aria-hidden="true" />{isEnglish ? "View in DIAN" : "Consultar en la DIAN"}
        </a>}
        {!approved && !rejected && !needsReconciliation && canManage && (
          <AppButton type="button" variant="secondary" startIcon={<RefreshCw size={16} aria-hidden="true" />} isLoading={refresh.isPending} onClick={() => refresh.mutate(!invoice.alanube?.invoiceId)}>
            {invoice.alanube?.invoiceId ? "Consultar estado" : "Reenviar solicitud original"}
          </AppButton>
        )}
      </div>
      {approved && invoice.cufe && <details className={styles.cufeDetails}>
        <summary><span>{isEnglish ? "Electronic invoice identifier (CUFE)" : "Código único de factura (CUFE)"}</span><ChevronDown size={16} aria-hidden="true" /></summary>
        <code className={styles.cufeCode}>{invoice.cufe}</code>
        <AppButton type="button" size="sm" variant="ghost" startIcon={copyFeedback === "copied" ? <Check size={16} /> : <Copy size={16} />} onClick={() => void copyCufe()}>
          {copyFeedback === "copied" ? (isEnglish ? "Copied" : "Copiado") : (isEnglish ? "Copy CUFE" : "Copiar CUFE")}
        </AppButton>
        {copyFeedback === "failed" && <small role="status">{isEnglish ? "Select and copy the code above." : "Selecciona y copia el código de arriba."}</small>}
      </details>}
      {error && <FormValidationAlert message={getErrorMessage(error, "No pudimos consultar el documento.")} />}
    </section>
  );
}
