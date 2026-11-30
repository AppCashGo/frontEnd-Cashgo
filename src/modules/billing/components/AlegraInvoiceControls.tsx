import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { useRefreshAlegraInvoiceMutation } from "../hooks/use-billing-query";
import { sendAlegraInvoiceEmail } from "../services/alegra-connection-api";
import type { BillingDocumentDetail } from "../types/billing";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./BillingDocumentDrawer.module.css";

export function AlegraInvoiceControls({ document, canIssue }: {
  document: BillingDocumentDetail;
  canIssue: boolean;
}) {
  const user = useAuthSessionStore((state) => state.user);
  const canManage = user?.role === "OWNER" || user?.role === "ADMIN";
  const refresh = useRefreshAlegraInvoiceMutation(user?.businessId ?? "");
  const email = useMutation({
    mutationFn: () => sendAlegraInvoiceEmail(user?.businessId ?? "", document.id),
  });
  const [invoiceId, setInvoiceId] = useState("");
  const alegra = document.alegra;
  if (!alegra) return null;

  const needsIdentification = !alegra.invoiceId;
  const draftReady = document.dianStatus === "DRAFT_READY";
  const pending = document.invoiceStatus !== "APPROVED" && document.invoiceStatus !== "REJECTED";
  let message = alegra.message;
  if (!message && needsIdentification) {
    message = "Busca esta referencia en las observaciones del borrador en Alegra y vincula su ID.";
  } else if (!message && draftReady) {
    message = "El borrador existe en Alegra y está pendiente de emisión.";
  } else if (!message && pending) {
    message = "El resultado de la solicitud de emisión está pendiente de confirmar en Alegra.";
  }

  return (
    <section className={styles.section}>
      <h4 className={styles.sectionTitle}>Factura electrónica con Alegra</h4>
      {message && <p role="status">{message}</p>}
      {document.invoiceStatus === "APPROVED" && document.cufe && (
        <>
          <a href={`https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${encodeURIComponent(document.cufe)}`}
            target="_blank" rel="noreferrer">Consultar factura en la DIAN</a>
          <p className={styles.externalCufe}>CUFE {document.cufe}</p>
          {canManage && document.customer?.email && (
            <div className={styles.actions}>
              <AppButton type="button" variant="secondary" isLoading={email.isPending} onClick={() => email.mutate()}>
                Enviar al correo del cliente
              </AppButton>
              {email.isSuccess && <p role="status">Alegra confirmó el envío del correo.</p>}
            </div>
          )}
          {email.isError && (
            <FormValidationAlert message={getErrorMessage(email.error, "No pudimos enviar la factura.")} />
          )}
        </>
      )}
      {canManage && document.invoiceStatus !== "APPROVED" && (
        <>
          {needsIdentification && (
            <label className={styles.externalCufe}>
              <span>ID de la factura en Alegra</span>
              <input
                value={invoiceId}
                maxLength={36}
                onChange={(event) => setInvoiceId(event.target.value)}
              />
              <span>Referencia {alegra.reference}</span>
            </label>
          )}
          <div className={styles.actions}>
            <AppButton type="button" variant="secondary" isLoading={refresh.isPending}
              disabled={refresh.isPending || (needsIdentification && !invoiceId.trim())}
              onClick={() => refresh.mutate({
                documentId: document.id,
                ...(needsIdentification ? { invoiceId: invoiceId.trim() } : {}),
              })}>{needsIdentification ? "Vincular ID de Alegra" : "Consultar estado"}</AppButton>
            {canIssue && draftReady && (
              <AppButton type="button" disabled={refresh.isPending}
                onClick={() => refresh.mutate({ documentId: document.id, continueEmission: true })}>
                Emitir borrador
              </AppButton>
            )}
          </div>
        </>
      )}
      {refresh.isError && (
        <FormValidationAlert message={getErrorMessage(refresh.error, "No pudimos consultar la factura en Alegra.")} />
      )}
    </section>
  );
}
