import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { billingQueryKey } from "../hooks/use-billing-query";
import { getAlanubeProductionDownloadLink, refreshAlanubeProductionInvoice } from "../services/alanube-connection-api";
import type { BillingDocumentDetail } from "../types/billing";
import styles from "./BillingDocumentDrawer.module.css";

export function AlanubeProductionInvoiceControls({ invoice }: { invoice: BillingDocumentDetail }) {
  const user = useAuthSessionStore((state) => state.user);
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
  const error = refresh.error ?? download.error;

  return (
    <section className={styles.section}>
      <h4 className={styles.sectionTitle}>Factura electrónica</h4>
      {approved && invoice.cufe && (
        <>
          <a href={`https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${encodeURIComponent(invoice.cufe)}`}
            target="_blank" rel="noreferrer">Consultar factura en la DIAN</a>
          <p className={styles.externalCufe}>CUFE {invoice.cufe}</p>
        </>
      )}
      {!approved && <p role="status">
        {rejected ? "La DIAN rechazó la factura. Revisa el código de respuesta."
          : needsReconciliation ? "Alanube no pudo confirmar el resultado. El consecutivo sigue reservado. Contacta a soporte para conciliarlo."
            : invoice.alanube?.invoiceId ? "La factura está pendiente de confirmación."
            : "La recepción aún está pendiente de confirmación. Puedes reenviar la solicitud original con el mismo consecutivo."}
      </p>}
      {invoice.alanube?.message && <p>Código DIAN {invoice.alanube.message}</p>}
      <div className={styles.actions}>
        {approved && <AppButton type="button" variant="secondary" isLoading={download.isPending} onClick={() => download.mutate()}>
          Descargar PDF y XML
        </AppButton>}
        {!approved && !rejected && !needsReconciliation && canManage && (
          <AppButton type="button" variant="secondary" isLoading={refresh.isPending} onClick={() => refresh.mutate(!invoice.alanube?.invoiceId)}>
            {invoice.alanube?.invoiceId ? "Consultar estado" : "Reenviar solicitud original"}
          </AppButton>
        )}
      </div>
      {error && <FormValidationAlert message={getErrorMessage(error, "No pudimos consultar el documento.")} />}
    </section>
  );
}
