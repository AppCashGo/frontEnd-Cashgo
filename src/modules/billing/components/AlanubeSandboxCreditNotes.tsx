import { invalidateSaleFlowQueries } from "@/modules/sales/hooks/use-create-sale-mutation";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, ChevronDown, Download, Eye, Package, Undo2 } from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { getActiveBusinessRole } from "@/modules/auth/utils/get-active-business";
import { ApiError } from "@/shared/services/api-client";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import { getAlanubeSandboxInvoiceStatusLabel } from "../i18n/billing-copy";
import {
  alanubeSandboxInvoicesKey,
  downloadSandboxCreditNote,
  getSandboxCreditDetail,
  issueSandboxCreditNote,
  retrySandboxCreditNote,
  sandboxCreditNumberingKey,
  type SandboxCreditInput,
  type SandboxCreditNote,
} from "../services/alanube-connection-api";
import { formatBillingCurrency } from "../utils/format-billing";
import styles from "./BillingFormDrawer.module.css";
import type { SandboxPreviewDocument } from "./SandboxPdfPreview";

function noteIsAccepted(note: SandboxCreditNote) {
  return note.status === "ACCEPTED" || note.status === "ACCEPTED_WITH_OBSERVATIONS";
}

export function AlanubeSandboxCreditNotes({
  businessId,
  saleId,
  languageCode,
  detailView,
  onConfigure,
  onPreview,
  initialAction,
}: {
  businessId: string;
  saleId: number;
  languageCode: AppLanguageCode;
  detailView?: "INVOICE" | "CREDITS";
  onConfigure?: () => void;
  onPreview?: (document: SandboxPreviewDocument, trigger: HTMLButtonElement) => void;
  initialAction?: "RETURN" | "CANCELLATION" | "REMAINDER";
}) {
  const english = languageCode === "en";
  const role = useAuthSessionStore((state) => getActiveBusinessRole(state.user));
  const canIssue = role === "OWNER" || role === "ADMIN" || role === "MANAGER";
  const [kind, setKind] = useState<SandboxCreditInput["kind"] | null>(
    initialAction === "REMAINDER" ? "RETURN" : initialAction ?? null,
  );
  const [returnRemaining, setReturnRemaining] = useState(initialAction === "REMAINDER");
  const [reason, setReason] = useState("");
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [attempt, setAttempt] = useState<SandboxCreditInput | null>(null);
  const client = useQueryClient();
  const queryKey = ["alanube-sandbox-credit-detail", businessId, saleId];
  const query = useQuery({
    queryKey,
    queryFn: () => getSandboxCreditDetail(businessId, saleId),
    retry: false,
  });
  function synchronize() {
    void client.invalidateQueries({ queryKey });
    void invalidateSaleFlowQueries(client);
    void client.invalidateQueries({ queryKey: [...alanubeSandboxInvoicesKey, businessId] });
    void client.invalidateQueries({ queryKey: [...sandboxCreditNumberingKey, businessId] });
  }

  const issue = useMutation({
    mutationFn: (input: SandboxCreditInput) => issueSandboxCreditNote(businessId, saleId, input),
    onSuccess: () => {
      setAttempt(null);
      setKind(null);
      setReturnRemaining(false);
      setReason("");
      setQuantities({});
    },
    onError: (error) => {
      if (
        error instanceof ApiError &&
        !error.isNetworkError &&
        error.status < 500 &&
        error.status !== 429
      ) {
        setAttempt(null);
      }
    },
    onSettled: synchronize,
  });
  const retry = useMutation({
    mutationFn: (id: number) => retrySandboxCreditNote(businessId, saleId, id),
    onSettled: synchronize,
  });

  const download = useMutation({
    mutationFn: (note: SandboxCreditNote) => downloadSandboxCreditNote(businessId, saleId, note.id),
    onSuccess: ({ blob, filename }, note) => {
      downloadBlobFile(blob, filename ?? `${note.number}.zip`);
    },
  });

  if (query.isPending)
    return <p role="status">{english ? "Loading credit notes…" : "Cargando notas crédito…"}</p>;
  if (!query.data)
    return (
      <p role="status">{english ? "Credit notes unavailable." : "Notas crédito no disponibles."}</p>
    );
  const { notes, lines, configured, canCancel, issuanceEnabled } = query.data;
  const pending = notes.some(
    (note) => note.status === "PENDING" || (noteIsAccepted(note) && !note.appliedAt),
  );
  const canStart = configured && canIssue && !pending && lines.some((line) => line.available > 0);
  const canConfigure = issuanceEnabled && !configured && canIssue && onConfigure;
  const canReturn = !canCancel || lines.reduce((sum, line) => sum + line.available, 0) > 1;
  const isFullyCredited =
    !pending && lines.length > 0 && lines.every((line) => line.available === 0);
  const selection = returnRemaining
    ? Object.fromEntries(lines.map((line) => [line.itemId, line.available]))
    : quantities;
  const items = lines
    .filter((line) => selection[line.itemId] > 0)
    .map((line) => ({ itemId: line.itemId, quantity: selection[line.itemId] }));
  const total = lines.reduce(
    (sum, line) =>
      sum +
      line.unitPrice * (kind === "CANCELLATION" ? line.quantity : (selection[line.itemId] ?? 0)),
    0,
  );
  const returnIncludesAll =
    kind === "RETURN" &&
    canCancel &&
    lines.length > 0 &&
    lines.every((line) => selection[line.itemId] === line.quantity);
  const actionAvailable = kind === "CANCELLATION" ? canCancel : canReturn;
  const busy = issue.isPending || retry.isPending;
  const error = issue.error ?? retry.error;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !kind || !reason.trim()) return;
    if (
      !attempt &&
      (!canStart || (kind === "RETURN" ? !items.length || returnIncludesAll : !canCancel))
    )
      return;

    const input = attempt ?? {
      idempotencyKey: crypto.randomUUID(),
      kind,
      reason: reason.trim(),
      items: kind === "RETURN" ? items : [],
    };
    setAttempt(input);
    issue.mutate(input);
  }

  return (
    <div className={styles.sandboxCreditStack}>
      <div hidden={detailView === "CREDITS"}>
        <details className={styles.sandboxProducts}>
          <summary>
            <Package aria-hidden="true" /> {english ? "Invoiced items" : "Productos facturados"}{" "}
            <ChevronDown aria-hidden="true" />
          </summary>
          <ul>
            {lines.map((line) => (
              <li key={line.itemId}>
                <div>
                  <strong>{line.name}</strong>
                  <small>
                    {line.quantity} × {formatBillingCurrency(line.unitPrice, languageCode)}
                  </small>
                </div>
                <strong>{formatBillingCurrency(line.unitPrice * line.quantity, languageCode)}</strong>
              </li>
            ))}
          </ul>
        </details>
      </div>
      <div hidden={detailView === "INVOICE"}>
        <section
          className={styles.sandboxCreditPanel}
          aria-label={english ? "Test credit notes" : "Notas crédito de prueba"}
        >
          <header className={styles.sandboxCreditHeading}>
            <span>
              <Undo2 aria-hidden="true" />
            </span>
            <h3>{english ? "Test credit notes" : "Notas crédito de prueba"}</h3>
          </header>
          {notes.length > 0 && (
            <ul className={styles.sandboxCreditNotes}>
              {notes.map((note) => (
                <li key={note.id}>
                  <div className={styles.sandboxCreditCardHeading}>
                    <div>
                      <small>
                        {note.kind === "CANCELLATION"
                          ? english
                            ? "Full cancellation"
                            : "Anulación completa"
                          : english
                            ? "Partial return"
                            : "Devolución parcial"}
                      </small>
                      <strong>{note.number}</strong>
                    </div>
                    <strong>{formatBillingCurrency(note.total, languageCode)}</strong>
                  </div>
                  <span className={styles.sandboxCreditStatus} data-status={note.status}>
                    {getAlanubeSandboxInvoiceStatusLabel(note.status, languageCode)}
                  </span>
                  <span>{note.reason}</span>
                  {noteIsAccepted(note) && (
                    <span
                      className={styles.sandboxCreditStatus}
                      data-status={note.appliedAt ? "ACCEPTED" : "PENDING"}
                    >
                      {note.appliedAt
                        ? english
                          ? "Applied to Sales"
                          : "Aplicada en Ventas"
                        : english
                          ? "Pending in Sales"
                          : "Pendiente en Ventas"}
                    </span>
                  )}
                  {(retry.data?.id === note.id
                    ? retry.data.applicationError
                    : issue.data?.id === note.id
                      ? issue.data.applicationError
                      : null) && (
                    <p role="alert" className={styles.errorBanner}>
                      {retry.data?.id === note.id
                        ? retry.data.applicationError
                        : issue.data?.applicationError}
                    </p>
                  )}

                  {note.status === "REJECTED" && note.providerCode && (
                    <span>
                      {english ? "Response code" : "Código de respuesta"} · {note.providerCode}
                    </span>
                  )}
                  {note.reference &&
                    (note.status === "ACCEPTED" || note.status === "ACCEPTED_WITH_OBSERVATIONS") && (
                      <div className={styles.sandboxAttachmentActions}>
                        {onPreview && (
                          <AppButton
                            size="sm"
                            variant="secondary"
                            startIcon={<Eye aria-hidden="true" />}
                            onClick={(event) => onPreview({ number: note.number, noteId: note.id }, event.currentTarget)}
                          >
                            {english ? "View PDF" : "Ver PDF"}
                          </AppButton>
                        )}
                        <AppButton
                          size="sm"
                          variant="secondary"
                          startIcon={<Download aria-hidden="true" />}
                          disabled={download.isPending}
                          isLoading={download.isPending && download.variables?.id === note.id}
                          loadingLabel={english ? "Downloading…" : "Descargando…"}
                          onClick={() => download.mutate(note)}
                        >
                          {english
                            ? "Download credit note (PDF and XML)"
                            : "Descargar nota crédito (PDF y XML)"}
                        </AppButton>
                      </div>
                    )}
                  {download.isError && download.variables?.id === note.id && (
                    <p role="alert" className={styles.errorBanner}>
                      {getErrorMessage(
                        download.error,
                        english
                          ? "Could not download this credit note."
                          : "No pudimos descargar esta nota crédito.",
                      )}
                    </p>
                  )}
                  {(note.canRetry || (noteIsAccepted(note) && !note.appliedAt)) &&
                    canIssue &&
                    issuanceEnabled && (
                      <AppButton
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => retry.mutate(note.id)}
                      >
                        {noteIsAccepted(note)
                          ? english
                            ? "Apply to Sales"
                            : "Aplicar en Ventas"
                          : english
                            ? "Check status"
                            : "Comprobar estado"}
                      </AppButton>
                    )}
                </li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className={styles.errorBanner}>
              {getErrorMessage(
                error,
                english
                  ? "Could not process the credit note."
                  : "No se pudo procesar la nota crédito.",
              )}
            </p>
          )}
          {isFullyCredited && (
            <p className={styles.sandboxCreditMessage}>
              {english
                ? "The full invoice amount has been credited."
                : "El valor total de la factura ya quedó acreditado."}
            </p>
          )}
          {initialAction && !issuanceEnabled && !isFullyCredited && (
            <p className={styles.sandboxCreditMessage}>
              {english ? "Test issuance is disabled." : "La emisión de prueba está desactivada."}
            </p>
          )}
          {issuanceEnabled && !configured && canIssue && (
            <div className={styles.sandboxCreditMessage}>
              <p>
                {english
                  ? "Set the prefix and next number to issue a credit note."
                  : "Indica el prefijo y el próximo consecutivo para emitir una nota crédito."}
              </p>
              {canConfigure && (
                <AppButton size="sm" variant="secondary" onClick={onConfigure}>
                  {english ? "Fiscal settings" : "Configuración fiscal"}
                </AppButton>
              )}
            </div>
          )}
          {(!kind || !actionAvailable) && canStart && (
            <div className={styles.sandboxCreditActions}>
              {canReturn && (
                <AppButton
                  startIcon={<Undo2 aria-hidden="true" />}
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    issue.reset();
                    setReturnRemaining(false);
                    setKind("RETURN");
                  }}
                >
                  {english ? "Return items" : "Devolver productos"}
                </AppButton>
              )}
              {canCancel && (
                <AppButton
                  startIcon={<Ban aria-hidden="true" />}
                  size="sm"
                  variant="warning"
                  onClick={() => {
                    issue.reset();
                    setKind("CANCELLATION");
                  }}
                >
                  {english ? "Cancel entire invoice" : "Anular factura completa"}
                </AppButton>
              )}
            </div>
          )}
          {kind && ((canStart && actionAvailable) || attempt) && (
            <form className={styles.sandboxCreditForm} onSubmit={submit}>
              <strong>
                {returnRemaining
                  ? english ? "Return all remaining items" : "Devolver todos los productos restantes"
                  : kind === "RETURN"
                  ? english
                    ? "Partial return"
                    : "Devolución parcial"
                  : english
                    ? "Full cancellation"
                    : "Anulación completa"}
              </strong>
              <fieldset className={styles.sandboxCreditFields} disabled={busy || Boolean(attempt)}>
                {kind === "RETURN" &&
                  lines
                    .filter((line) => line.available > 0)
                    .map((line) => (
                      <label key={line.itemId} className={styles.sandboxCreditLine}>
                        <span>
                          {line.name}
                          <small>
                            {english ? "Available" : "Disponibles"} {line.available} ·{" "}
                            {formatBillingCurrency(line.unitPrice, languageCode)}
                          </small>
                        </span>
                        <input
                          className={styles.input}
                          type="number"
                          min={0}
                          max={line.available}
                          step={1}
                          aria-label={`${english ? "Quantity to return" : "Cantidad a devolver"} · ${line.name}`}
                          readOnly={returnRemaining}
                          value={selection[line.itemId] ?? ""}
                          onChange={(event) =>
                            setQuantities((current) => ({
                              ...current,
                              [line.itemId]: Number(event.target.value),
                            }))
                          }
                        />
                      </label>
                    ))}
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>{english ? "Reason" : "Motivo"}</span>
                  <textarea
                    className={styles.input}
                    rows={2}
                    required
                    maxLength={255}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </label>
              </fieldset>
              {returnIncludesAll && (
                <p role="status" className={styles.sandboxCreditMessage}>
                  {english
                    ? "Use full cancellation to credit every item on the invoice."
                    : "Usa Anular factura completa para acreditar todos los productos."}
                </p>
              )}
              <div className={styles.sandboxCreditTotal}>
                <span>{english ? "Credit amount" : "Valor de la nota"}</span>
                <strong>{formatBillingCurrency(total, languageCode)}</strong>
              </div>
              <div className={styles.sandboxCreditActions}>
                <AppButton
                  type="submit"
                  size="sm"
                  isLoading={issue.isPending}
                  disabled={
                    reason.trim().length < 3 ||
                    total <= 0 ||
                    retry.isPending ||
                    (!attempt && returnIncludesAll)
                  }
                >
                  {attempt && !issue.isPending
                    ? english
                      ? "Check submission"
                      : "Comprobar envío"
                    : english
                      ? "Issue test credit note"
                      : "Emitir nota crédito de prueba"}
                </AppButton>
                <AppButton
                  size="sm"
                  variant="secondary"
                  disabled={busy || Boolean(attempt)}
                  onClick={() => {
                    setKind(null);
                    setReturnRemaining(false);
                    setReason("");
                    setQuantities({});
                    issue.reset();
                  }}
                >
                  {english ? "Back" : "Volver"}
                </AppButton>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
