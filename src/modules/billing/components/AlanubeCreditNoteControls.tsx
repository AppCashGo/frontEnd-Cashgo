import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw, ReceiptText, ExternalLink } from "lucide-react";
import { useState } from "react";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { useConfirmDialog } from "@/shared/hooks/use-confirm-dialog";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { billingQueryKey } from "../hooks/use-billing-query";
import {
  getAlanubeCreditNotes,
  issueAlanubeCreditNote,
  refreshAlanubeCreditNote,
  downloadAlanubeCreditNote,
  type AlanubeCreditNoteInput,
} from "../services/alanube-connection-api";
import { formatBillingCurrency } from "../utils/format-billing";
import type { BillingDocumentDetail } from "../types/billing";
import styles from "./BillingDocumentDrawer.module.css";

export function AlanubeCreditNoteControls({
  invoice,
  languageCode,
}: {
  invoice: BillingDocumentDetail;
  languageCode: AppLanguageCode;
}) {
  const user = useAuthSessionStore((state) => state.user);
  const businessId = user?.businessId ?? "";
  const canManage = user?.role === "OWNER" || user?.role === "ADMIN";
  const canRead =
    canManage || user?.role === "MANAGER" || user?.role === "ACCOUNTANT";
  const queryClient = useQueryClient();
  const queryKey = [
    ...billingQueryKey,
    "alanube-credit-notes",
    businessId,
    invoice.id,
  ];
  const overview = useQuery({
    queryKey,
    queryFn: () => getAlanubeCreditNotes(businessId, invoice.id),
    enabled: Boolean(businessId) && canRead,
  });
  const [kind, setKind] = useState<AlanubeCreditNoteInput["kind"]>();
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const { confirm, confirmationDialog } = useConfirmDialog();
  function refreshData() {
    for (const key of [
      billingQueryKey,
      ["sales"],
      ["customers"],
      ["cash-register"],
      ["inventory"],
      ["products"],
      ["reports"],
      ["dashboard"],
    ]) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
    void overview.refetch();
  }
  const issue = useMutation({
    mutationFn: (input: AlanubeCreditNoteInput) =>
      issueAlanubeCreditNote(businessId, invoice.id, input),
    onSuccess: () => {
      setKind(undefined);
      setReason("");
      setQuantities({});
    },
    onSettled: refreshData,
  });
  const refresh = useMutation({
    mutationFn: (id: number) =>
      refreshAlanubeCreditNote(businessId, invoice.id, id),
    onSettled: refreshData,
  });
  const download = useMutation({
    mutationFn: (id: number) =>
      downloadAlanubeCreditNote(businessId, invoice.id, id),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const data = overview.data;
  const selection = (data?.items ?? [])
    .filter((item) => (quantities[item.id] ?? 0) > 0)
    .map((item) => ({
      invoiceItemId: item.id,
      quantity: quantities[item.id],
    }));
  const busy = issue.isPending || refresh.isPending;
  const error = issue.error ?? refresh.error ?? download.error;
  const amount =
    kind === "CANCELLATION"
      ? invoice.total
      : (data?.items ?? []).reduce(
          (sum, item) =>
            sum + (item.total / item.quantity) * (quantities[item.id] ?? 0),
          0,
        );

  async function submit() {
    if (
      !kind ||
      reason.trim().length < 3 ||
      (kind === "RETURN" && !selection.length)
    )
      return;
    if (
      await confirm({
        title:
          kind === "CANCELLATION"
            ? "Anular factura electrónica"
            : "Emitir nota crédito electrónica",
        description: `Se enviará a la DIAN una nota crédito por ${formatBillingCurrency(amount, languageCode)}. Cuando sea aceptada se registrará el ajuste de la venta, el inventario y la reversión del pago correspondiente. Confirma que corresponde realizar esta operación.`,
        confirmLabel: "Confirmar emisión",
        tone: "warning",
      })
    ) {
      issue.mutate({
        kind,
        reason: reason.trim(),
        ...(kind === "RETURN" ? { items: selection } : {}),
      });
    }
  }

  if (!canRead) return null;
  return (
    <section className={styles.section}>
      {confirmationDialog}
      <div className={styles.sectionHeading}>
        <h4 className={styles.sectionTitle}>Notas crédito electrónicas</h4>
        <p>Gestiona devoluciones y anulaciones vinculadas a esta factura.</p>
      </div>
      {overview.isLoading && (
        <p className={styles.emptyText}>Consultando ajustes…</p>
      )}
      {overview.isError && (
        <>
          <FormValidationAlert
            message={getErrorMessage(
              overview.error,
              "No pudimos consultar las notas crédito de esta factura.",
            )}
          />
          <AppButton
            variant="secondary"
            onClick={() => void overview.refetch()}
          >
            Reintentar consulta
          </AppButton>
        </>
      )}
      {data && (
        <>
          <div className={styles.creditNoteList}>
            {data.notes.map((note) => {
              const accepted = note.status === "APPROVED";
              const pending =
                note.status === "PENDING" || note.status === "SENT";
              const status = accepted
                ? note.applied
                  ? "Aceptada · ajuste registrado"
                  : "Aceptada · ajuste pendiente"
                : note.status === "REJECTED"
                  ? note.providerStatus === "VALIDATION_ERROR"
                    ? "Rechazada en la validación de Alanube"
                    : "Rechazada por DIAN"
                  : note.providerStatus === "ALANUBE_RECONCILIATION_REQUIRED"
                    ? "Requiere conciliación"
                    : "Pendiente de validación DIAN";
              return (
                <article className={styles.creditNoteCard} key={note.id}>
                  <div className={styles.creditNoteHeading}>
                    <div>
                      <strong>{note.number}</strong>
                      <span>
                        {note.kind === "CANCELLATION"
                          ? "Anulación total"
                          : "Devolución de productos"}
                      </span>
                    </div>
                    <strong>
                      -{formatBillingCurrency(note.total, languageCode)}
                    </strong>
                  </div>
                  <p className={styles.creditReason}>{note.reason}</p>
                  <small>
                    {status}
                    {note.providerCode && ` · DIAN ${note.providerCode}`}
                  </small>
                  {note.cude && (
                    <details className={styles.cufeDetails}>
                      <summary>CUDE</summary>
                      <code className={styles.cufeCode}>{note.cude}</code>
                    </details>
                  )}
                  <div className={styles.validationActions}>
                    {accepted && (
                      <AppButton
                        variant="secondary"
                        size="sm"
                        startIcon={<Download size={16} />}
                        isLoading={
                          download.isPending && download.variables === note.id
                        }
                        onClick={() => download.mutate(note.id)}
                      >
                        PDF y XML
                      </AppButton>
                    )}
                    {accepted && note.cude && (
                      <a
                        className={styles.dianLink}
                        href={`https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=${encodeURIComponent(note.cude)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={16} /> DIAN
                      </a>
                    )}
                    {canManage &&
                      (pending || (accepted && !note.applied)) &&
                      note.providerStatus !==
                        "ALANUBE_RECONCILIATION_REQUIRED" && (
                        <AppButton
                          size="sm"
                          variant="secondary"
                          startIcon={<RefreshCw size={16} />}
                          disabled={busy}
                          onClick={() => refresh.mutate(note.id)}
                        >
                          {accepted
                            ? "Aplicar ajuste pendiente"
                            : "Consultar o reintentar"}
                        </AppButton>
                      )}
                  </div>
                </article>
              );
            })}
          </div>
          {canManage && !kind && (data.canCancel || data.canReturn) && (
            <div className={styles.validationActions}>
              {data.canReturn && (
                <AppButton
                  variant="secondary"
                  startIcon={<ReceiptText size={16} />}
                  onClick={() => setKind("RETURN")}
                >
                  Crear nota crédito
                </AppButton>
              )}
              {data.canCancel && (
                <AppButton
                  variant="danger"
                  onClick={() => setKind("CANCELLATION")}
                >
                  Anular factura
                </AppButton>
              )}
            </div>
          )}
          {canManage && kind && (
            <div className={styles.creditForm}>
              <h4>
                {kind === "CANCELLATION"
                  ? "Anulación total"
                  : "Nota crédito por devolución"}
              </h4>
              {kind === "RETURN" && (
                <div className={styles.creditLineList}>
                  {data.items
                    .filter((item) => item.available > 0)
                    .map((item) => (
                      <label key={item.id}>
                        <span>
                          <strong>{item.name}</strong>
                          <small>
                            {item.available} disponibles ·{" "}
                            {formatBillingCurrency(
                              item.total / item.quantity,
                              languageCode,
                            )}{" "}
                            por unidad
                          </small>
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={item.available}
                          step={1}
                          value={quantities[item.id] ?? 0}
                          onChange={(event) =>
                            setQuantities((current) => ({
                              ...current,
                              [item.id]: Math.min(
                                item.available,
                                Math.max(
                                  0,
                                  Math.floor(Number(event.target.value) || 0),
                                ),
                              ),
                            }))
                          }
                          aria-label={`Cantidad de ${item.name}`}
                        />
                      </label>
                    ))}
                </div>
              )}
              <label>
                Motivo de la nota crédito
                <textarea
                  rows={3}
                  maxLength={255}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Describe el motivo del ajuste"
                />
              </label>
              <div className={styles.creditNoteHeading}>
                <span>Total a acreditar</span>
                <strong>{formatBillingCurrency(amount, languageCode)}</strong>
              </div>
              <p className={styles.emptyText}>
                Necesitas una caja abierta para registrar la devolución o
                anulación de la venta.
              </p>
              <div className={styles.validationActions}>
                <AppButton
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setKind(undefined);
                    setReason("");
                    setQuantities({});
                  }}
                >
                  Volver
                </AppButton>
                <AppButton
                  disabled={
                    busy ||
                    reason.trim().length < 3 ||
                    (kind === "RETURN" && !selection.length)
                  }
                  isLoading={issue.isPending}
                  onClick={() => void submit()}
                >
                  Emitir nota crédito
                </AppButton>
              </div>
            </div>
          )}
        </>
      )}
      {error && (
        <FormValidationAlert
          message={getErrorMessage(error, "No pudimos completar la operación.")}
        />
      )}
    </section>
  );
}
