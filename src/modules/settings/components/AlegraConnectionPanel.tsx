import { useMutation, useQuery } from "@tanstack/react-query";
import { Cable, CircleCheck, Search } from "lucide-react";
import { getAlegraConnectionConfiguration, verifyAlegraConnection } from "@/modules/billing/services/alegra-connection-api";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const integerFormatter = new Intl.NumberFormat("es-CO");

export function AlegraConnectionPanel({ businessId }: { businessId: string }) {
  const configuration = useQuery({
    queryKey: ["billing", "alegra", businessId],
    queryFn: () => getAlegraConnectionConfiguration(businessId),
    retry: false,
  });
  const verification = useMutation({
    mutationFn: () => verifyAlegraConnection(businessId),
  });
  const configured = configuration.data?.configured === true;
  const enabled = configuration.data?.issuanceEnabled === true;
  const verified = verification.isSuccess ? verification.data : null;

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h3><Cable aria-hidden="true" /> Conexión y numeración electrónica</h3>
          <p>CashGo consulta a Alegra para verificar el emisor y el rango de facturas.</p>
        </div>
        {configured && (
          <AppButton
            type="button"
            variant="secondary"
            disabled={verification.isPending}
            isLoading={verification.isPending}
            startIcon={<Search aria-hidden="true" />}
            onClick={() => verification.mutate()}
          >
            Verificar conexión
          </AppButton>
        )}
      </div>
      {configuration.isLoading && <p role="status">Consultando configuración…</p>}
      {configuration.isSuccess && <span className={styles.status} data-enabled={enabled || undefined}>{enabled ? "Emisión habilitada" : "Emisión desactivada"}</span>}
      {configuration.isSuccess && !configured && (
        <p className={styles.notice}>Pendiente de activar. El equipo de CashGo configura el acceso autorizado con Alegra.</p>
      )}
      {configuration.isError && (
        <div className={styles.loadError}>
          <FormValidationAlert message={getErrorMessage(configuration.error, "No pudimos consultar la configuración de Alegra.")} />
          <AppButton type="button" variant="secondary" onClick={() => void configuration.refetch()}>Reintentar</AppButton>
        </div>
      )}
      {configured && (
        <p className={styles.notice}>
          {enabled
            ? "La emisión está disponible al cobrar una venta con los datos del cliente completos."
            : "La verificación está disponible. La emisión se activa desde el servidor cuando el emisor esté listo."}
        </p>
      )}
      {configured && verification.isError && (
        <FormValidationAlert message={getErrorMessage(verification.error, "No pudimos verificar la conexión con Alegra.")} />
      )}
      {configured && verified && (
        <>
          <div className={styles.notice} role="status">
            <CircleCheck aria-hidden="true" />
            <span>Emisor y numeración verificados en Alegra.</span>
          </div>
          <dl className={`${styles.resolutionGrid} ${styles.alegraResolutionGrid}`}>
            <div><dt>Resolución</dt><dd>{verified.resolutionNumber}</dd></div>
            <div><dt>Prefijo</dt><dd>{verified.prefix || "Sin prefijo"}</dd></div>
            <div><dt>Próximo número de factura</dt><dd>{integerFormatter.format(verified.nextInvoiceNumber)}</dd></div>
          </dl>
          <div className={styles.range}>
            <div>
              <strong>{integerFormatter.format(verified.remaining)} {verified.remaining === 1 ? "consecutivo disponible" : "consecutivos disponibles"}</strong>
              <span>Saldo del rango al momento de la verificación.</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
