import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FlaskConical, Search, Send } from "lucide-react";
import {
  getDianHabilitationConfiguration,
  getDianTestSetStatus,
  lookupDianTestBuyer,
  sendDianTestSet,
} from "@/modules/billing/services/dian-habilitation-api";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const testDocumentPattern = /^139999(?:[1-9]|10)$/;

export function DianHabilitationPanel({
  businessId,
  testSetConfigured,
}: {
  businessId: string;
  testSetConfigured: boolean;
}) {
  const [documentNumber, setDocumentNumber] = useState("");
  const [searchDocument, setSearchDocument] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const configuration = useQuery({
    queryKey: ["billing", "dian-habilitation", businessId],
    queryFn: () => getDianHabilitationConfiguration(businessId),
  });
  const ready = configuration.data?.signingConfigured === true;
  const buyer = useQuery({
    queryKey: ["billing", "dian-habilitation", businessId, "buyer", searchDocument],
    queryFn: () => lookupDianTestBuyer(businessId, searchDocument),
    enabled: ready && searchDocument === documentNumber && testDocumentPattern.test(searchDocument),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const submission = useMutation({
    mutationFn: (zip: File) => sendDianTestSet(businessId, zip),
  });
  const status = useMutation({
    mutationFn: (trackId: string) => getDianTestSetStatus(businessId, trackId),
  });
  const fileValid = file && /^[a-z0-9_-]{1,90}\.zip$/i.test(file.name) && file.size <= 2 * 1024 * 1024 && file.size > 0;
  const trackId = submission.data?.trackId;
  const currentBuyer = searchDocument === documentNumber ? buyer.data : undefined;

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchDocument(documentNumber), 350);
    return () => window.clearTimeout(timer);
  }, [documentNumber]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !fileValid || !ready || !testSetConfigured || submission.isPending || submission.isError || submission.isSuccess) return;
    status.reset();
    submission.mutate(file);
  }

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h3><FlaskConical aria-hidden="true" /> Pruebas con la DIAN</h3>
          <p>Consulta un comprador de prueba y revisa la validación de un lote en Habilitación.</p>
        </div>
        <span className={styles.status}>Ambiente de pruebas</span>
      </div>

      {configuration.isLoading && <p role="status">Consultando configuración del piloto…</p>}
      {configuration.isError && (
        <div className={styles.loadError}>
          <FormValidationAlert message={getErrorMessage(configuration.error, "No pudimos consultar la configuración del piloto.")} />
          <AppButton variant="secondary" onClick={() => void configuration.refetch()}>Reintentar</AppButton>
        </div>
      )}
      {configuration.isSuccess && !ready && (
        <p className={styles.notice}>Para iniciar las pruebas, configura el certificado del negocio piloto en el servidor.</p>
      )}

      <fieldset className={styles.testGroup} disabled={!ready}>
        <legend><Search aria-hidden="true" /> Consultar comprador de prueba</legend>
        <label className={styles.field}>
          <span>Cédula de prueba</span>
          <input autoComplete="off" inputMode="numeric" maxLength={16} placeholder="1399992" value={documentNumber}
            onChange={(event) => setDocumentNumber(event.target.value.replace(/\D/g, ""))} />
          <small>Usa una cédula del catálogo de Habilitación, como 1399992.</small>
        </label>
        <div className={styles.testBuyerFields}>
          <label className={styles.field}>
            <span>Nombre o razón social</span>
            <input readOnly value={currentBuyer?.name ?? ""} />
          </label>
          <label className={styles.field}>
            <span>Correo electrónico</span>
            <input readOnly value={currentBuyer?.email ?? ""} />
          </label>
        </div>
        {ready && documentNumber.length >= 7 && !testDocumentPattern.test(documentNumber) && (
          <p role="status" className={styles.notice}>Escribe una cédula de prueba del catálogo de Habilitación.</p>
        )}
        {ready && testDocumentPattern.test(documentNumber) && (
          searchDocument !== documentNumber || buyer.isFetching
            ? <p role="status">Consultando a la DIAN…</p>
            : buyer.isError
              ? <div className={styles.loadError}>
                  <FormValidationAlert message={getErrorMessage(buyer.error, "No pudimos consultar el comprador de prueba.")} />
                  <AppButton variant="secondary" onClick={() => void buyer.refetch()}>Reintentar</AppButton>
                </div>
              : currentBuyer && (
                  <p role="status" className={styles.notice}>
                    {currentBuyer.name || currentBuyer.email
                      ? "Datos de prueba recibidos de la DIAN."
                      : `La DIAN no devolvió datos${currentBuyer.statusCode ? ` (código ${currentBuyer.statusCode})` : ""}.`}
                  </p>
                )
        )}
      </fieldset>

      <form onSubmit={submit}>
        <fieldset className={styles.testGroup} disabled={!ready}>
          <legend><Send aria-hidden="true" /> Enviar lote de prueba</legend>
          <div className={styles.form}>
            <label className={styles.field}>
              <span>Archivo ZIP con facturas de prueba firmadas</span>
              <input type="file" accept=".zip,application/zip" disabled={submission.isPending || status.isPending}
                onChange={(event) => {
                  submission.reset();
                  status.reset();
                  setFile(event.target.files?.[0] ?? null);
                }} />
              <small>Hasta 2 MB. Usa letras, números, guiones o guiones bajos en el nombre del archivo.</small>
            </label>
            <AppButton type="submit" startIcon={<Send aria-hidden="true" />} isLoading={submission.isPending}
              disabled={!ready || !testSetConfigured || !fileValid || submission.isPending || submission.isError || submission.isSuccess}>
              Enviar a Habilitación
            </AppButton>
          </div>
          {ready && !testSetConfigured && <p className={styles.notice}>Guarda el TestSetId de CashGo para enviar el lote.</p>}
          {file && !fileValid && <FormValidationAlert message="Selecciona un ZIP válido de hasta 2 MB." />}
          {submission.isError && (
            <div className={styles.loadError}>
              <FormValidationAlert message={getErrorMessage(submission.error, "No pudimos enviar el lote.")} />
            </div>
          )}
          {submission.data?.messages.map(({ fileName, message }, index) => (
            <p className={styles.notice} key={index}>{[fileName, message].filter(Boolean).join(" · ")}</p>
          ))}
          {trackId && (
            <div className={styles.loadError}>
              <p className={styles.notice}>Seguimiento DIAN <code>{trackId}</code></p>
              <AppButton type="button" variant="secondary" isLoading={status.isPending} disabled={status.isPending}
                startIcon={<Search aria-hidden="true" />} onClick={() => status.mutate(trackId)}>
                Consultar validación
              </AppButton>
            </div>
          )}
          {(submission.isError || submission.isSuccess) && (
            <AppButton type="button" variant="secondary" disabled={status.isPending} onClick={(event) => {
              event.currentTarget.form?.reset();
              setFile(null);
              submission.reset();
              status.reset();
            }}>Preparar otro envío</AppButton>
          )}
          {status.isError && <FormValidationAlert message={getErrorMessage(status.error, "No pudimos consultar el lote.")} />}
          {status.data?.documents.length === 0 && (
            <p className={styles.notice} role="status">La DIAN aún no devolvió documentos. Consulta la validación de nuevo en unos minutos.</p>
          )}
          {status.data?.documents.map((entry, index) => (
            <div className={styles.testResult} key={index}>
              <strong>{entry.fileName || "Documento de prueba"}</strong>
              <p>{[entry.isValid ? "Validado en Habilitación" : entry.description, entry.statusCode].filter(Boolean).join(" · ")}</p>
              {entry.message && <p>{entry.message}</p>}
              {entry.errors.length > 0 && <ul>{entry.errors.map((error, errorIndex) => <li key={errorIndex}>{error}</li>)}</ul>}
            </div>
          ))}
        </fieldset>
      </form>
    </section>
  );
}
