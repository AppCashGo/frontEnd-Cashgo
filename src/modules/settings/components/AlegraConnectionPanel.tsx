import { useMutation, useQuery } from "@tanstack/react-query";
import { Cable, CircleCheck, Search } from "lucide-react";
import { getAlegraConnectionConfiguration, verifyAlegraConnection } from "@/modules/billing/services/alegra-connection-api";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./ElectronicBillingSettingsPanel.module.css";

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

  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <div>
          <h3><Cable aria-hidden="true" /> Facturación con Alegra</h3>
          <p>Verifica que el emisor y la numeración correspondan a este negocio antes de habilitar la emisión.</p>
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
          {configuration.data?.issuanceEnabled
            ? "La emisión con Alegra está disponible para los administradores en Facturación."
            : "La verificación está disponible. La emisión se activa desde el servidor cuando el emisor esté listo."}
        </p>
      )}
      {configured && verification.isError && (
        <FormValidationAlert message={getErrorMessage(verification.error, "No pudimos verificar la conexión con Alegra.")} />
      )}
      {configured && verification.data && (
        <>
          <div className={styles.notice} role="status">
            <CircleCheck aria-hidden="true" />
            <span>Emisor y numeración verificados en Alegra.</span>
          </div>
          <dl className={`${styles.resolutionGrid} ${styles.alegraResolutionGrid}`}>
            <div><dt>Resolución</dt><dd>{verification.data.resolutionNumber}</dd></div>
            <div><dt>Prefijo</dt><dd>{verification.data.prefix || "Sin prefijo"}</dd></div>
          </dl>
        </>
      )}
    </section>
  );
}
