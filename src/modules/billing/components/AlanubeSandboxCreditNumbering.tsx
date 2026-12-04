import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import type { AppLanguageCode } from "@/shared/i18n/app-dictionary";
import {
  getSandboxCreditNumbering,
  saveSandboxCreditNumbering,
  sandboxCreditNumberingKey,
} from "../services/alanube-connection-api";
import styles from "./BillingFormDrawer.module.css";

export function AlanubeSandboxCreditNumbering({ businessId, languageCode }: {
  businessId: string;
  languageCode: AppLanguageCode;
}) {
  const english = languageCode === "en";
  const [draft, setDraft] = useState<{ prefix: string; next: string } | null>(null);
  const client = useQueryClient();
  const queryKey = [...sandboxCreditNumberingKey, businessId];
  const query = useQuery({
    queryKey,
    queryFn: () => getSandboxCreditNumbering(businessId),
    enabled: Boolean(businessId),
    retry: false,
  });
  const save = useMutation({
    mutationFn: () => saveSandboxCreditNumbering(businessId, { prefix, nextNumber: Number(next) }),
    onSuccess: result => {
      client.setQueryData(queryKey, result);
      setDraft(null);
      void client.invalidateQueries({ queryKey: ["alanube-sandbox-credit-detail", businessId] });
    },
  });

  const prefix = draft?.prefix ?? query.data?.numbering?.prefix ?? "";
  const next = draft?.next ?? query.data?.numbering?.nextNumber.toString() ?? "";
  if (!query.data?.enabled) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft && !save.isPending) save.mutate();
  }

  return (
    <form className={styles.section} onSubmit={submit}>
      <h3 className={styles.sectionTitle}>{english ? "Test credit note numbering" : "Numeración de notas crédito de prueba"}</h3>
      <div className={styles.fieldGrid}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{english ? "Credit note prefix" : "Prefijo de nota crédito"}</span>
          <input className={styles.input} required pattern="[A-Z0-9]{1,4}" maxLength={4} value={prefix}
            onChange={event => setDraft({ prefix: event.target.value.toUpperCase(), next })} />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{english ? "Next credit note number" : "Próximo consecutivo de nota crédito"}</span>
          <input className={styles.input} required min={1} max={2147483646} type="number" value={next}
            onChange={event => setDraft({ prefix, next: event.target.value })} />
        </label>
      </div>
      {save.isError && <p className={styles.errorBanner} role="alert">{getErrorMessage(save.error, english ? "Could not save numbering." : "No se pudo guardar la numeración.")}</p>}
      {save.isSuccess && !draft && <p role="status">{english ? "Numbering saved." : "Numeración guardada."}</p>}
      <div>
        <AppButton type="submit" disabled={!draft} isLoading={save.isPending}>
          {english ? "Save test numbering" : "Guardar numeración de prueba"}
        </AppButton>
      </div>
    </form>
  );
}
