import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleCheck, FlaskConical, Search } from "lucide-react";
import {
  getAlanubeConfiguration,
  verifyAlanubeSandbox,
} from "@/modules/billing/services/alanube-connection-api";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./ElectronicBillingSettingsPanel.module.css";

export function AlanubeConnectionPanel({ businessId }: { businessId: string }) {
  const configuration = useQuery({
    queryKey: ["billing", "alanube", businessId],
    queryFn: () => getAlanubeConfiguration(businessId),
    retry: false,
  });
  const verification = useMutation({
    mutationFn: () => verifyAlanubeSandbox(businessId),
  });
  const canVerify = configuration.data?.sandboxCredentialsConfigured === true;

  return (
    <section className={styles.card} aria-labelledby="alanube-sandbox-heading">
      <div className={styles.cardHeader}>
        <div>
          <h3 id="alanube-sandbox-heading"><FlaskConical aria-hidden="true" /> Alanube</h3>
          <p>Conexión de sandbox para el negocio piloto.</p>
        </div>
        {canVerify && (
          <AppButton
            type="button"
            variant="secondary"
            disabled={verification.isPending}
            isLoading={verification.isPending}
            startIcon={<Search aria-hidden="true" />}
            onClick={() => verification.mutate()}
          >
            Verificar sandbox
          </AppButton>
        )}
      </div>
      <span className={styles.status}>Emisión desactivada</span>
      {configuration.isLoading && <p role="status">Consultando configuración de Alanube…</p>}
      {configuration.isError && (
        <div className={styles.loadError}>
          <FormValidationAlert message={getErrorMessage(configuration.error, "No pudimos consultar la configuración de Alanube.")} />
          <AppButton type="button" variant="secondary" onClick={() => void configuration.refetch()}>Reintentar</AppButton>
        </div>
      )}
      {configuration.data?.pilot === false && (
        <p className={styles.notice}>Disponible para el negocio que CashGo designe como piloto.</p>
      )}
      {configuration.data?.pilot && (
        <dl className={styles.resolutionGrid}>
          <div>
            <dt>Credenciales de sandbox</dt>
            <dd>{canVerify ? "Configuradas" : "Pendientes"}</dd>
          </div>
          <div>
            <dt>Consecutivo de facturas</dt>
            <dd>Pendiente de confirmación</dd>
          </div>
        </dl>
      )}
      {canVerify && verification.isError && (
        <FormValidationAlert message={getErrorMessage(verification.error, "No pudimos verificar el sandbox de Alanube.")} />
      )}
      {canVerify && verification.data?.verified && (
        <p className={styles.notice} role="status">
          <CircleCheck aria-hidden="true" /> El NIT del negocio coincide con la empresa registrada en el sandbox.
        </p>
      )}
    </section>
  );
}
