import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Link2, Search, ShieldCheck } from "lucide-react";
import {
  getAlanubeProductionConfiguration,
  getAlanubeProductionVerification,
  linkAlanubeProduction,
  saveAlanubeIssuerProfile,
  setAlanubeProductionIssuance,
} from "@/modules/billing/services/alanube-connection-api";
import type { BillingResolutionDraft } from "@/modules/billing/components/BillingConfigurationDrawer";
import type { BillingResolution } from "@/modules/billing/types/billing";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const dianLabels = {
  AUTHORIZED: "Habilitada para factura electrónica",
  UNAUTHORIZED: "Pendiente de habilitación para factura electrónica",
  IN_PROCESS: "Habilitación en curso",
  UNKNOWN: "Estado de habilitación por confirmar",
};

const numberingLabels = {
  verified: "La resolución coincide y el consecutivo guardado está dentro del rango.",
  unavailable: "La DIAN no devolvió rangos vigentes. Revisa la vigencia y la asociación del prefijo con el software del proveedor.",
  missing: "Selecciona un rango autorizado y guarda sus datos en la resolución de CashGo.",
  mismatch: "Revisa que la resolución activa coincida con un único rango vigente que tenga clave técnica.",
  out_of_range: "El próximo consecutivo guardado está fuera del rango autorizado.",
};

export function AlanubeProductionPanel({
  businessId,
  resolution,
  onEditResolution,
}: {
  businessId: string;
  resolution: BillingResolution | null | undefined;
  onEditResolution?: (draft?: BillingResolutionDraft) => void;
}) {
  const queryClient = useQueryClient();
  const [verificationDigit, setVerificationDigit] = useState("");
  const queryKey = ["billing", "alanube-production", businessId];
  const configuration = useQuery({
    queryKey,
    queryFn: () => getAlanubeProductionConfiguration(businessId),
    retry: false,
  });
  const connection = useMutation({
    mutationFn: (registerIfMissing: boolean) =>
      linkAlanubeProduction(businessId, {
        registerIfMissing,
        verificationDigit: registerIfMissing ? verificationDigit : undefined,
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const issuance = useMutation({
    mutationFn: (enabled: boolean) => setAlanubeProductionIssuance(businessId, enabled),
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: ["checkout-invoice", businessId] }),
    ]),
  });
  const data = configuration.data;

  function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (/^\d$/.test(verificationDigit)) connection.mutate(true);
  }

  const companyId = connection.data?.status === "linked"
    ? connection.data.companyId
    : data?.companyId;
  const pending = data?.registrationPending || connection.data?.status === "pending";
  const canLink = data?.configured && data.authorized && data.nitMatches;
  const canRegister = canLink && !companyId && !pending &&
    (connection.data?.status === "not_found" ||
      (connection.variables === true && (connection.isPending || connection.isError)));
  const verification = useQuery({
    queryKey: ["billing", "alanube-production-verification", businessId, companyId, resolution],
    queryFn: () => getAlanubeProductionVerification(businessId),
    enabled: false,
    gcTime: 0,
    retry: false,
  });
  const result = verification.isSuccess ? verification.data : undefined;
  const issuerProfile = useMutation({
    mutationFn: (form: FormData) => saveAlanubeIssuerProfile(businessId, {
      organizationType: Number(form.get("organizationType")),
      regimeCode: String(form.get("regimeCode")).trim(),
      email: String(form.get("email")).trim(),
      address: String(form.get("address")).trim(),
      cityCode: String(form.get("cityCode")).trim(),
    }),
    onSuccess: () => queryClient.resetQueries({ queryKey: ["billing", "alanube-production-verification", businessId] }),
  });

  if (data?.available === false) return null;

  return (
    <section className={styles.card} aria-labelledby="alanube-production-heading">
      <div className={styles.cardHeader}>
        <div>
          <h3 id="alanube-production-heading"><Building2 aria-hidden="true" /> Alanube · Producción</h3>
          <p>Vincula el negocio que figura como emisor ante la DIAN.</p>
        </div>
        <span className={styles.status} data-enabled={data?.issuanceEnabled || undefined}>
          {data?.issuanceEnabled ? "Emisión real habilitada" : "Emisión desactivada"}
        </span>
      </div>

      {configuration.isPending && <p role="status">Consultando conexión de producción…</p>}
      {configuration.isError && (
        <div className={styles.loadError}>
          <FormValidationAlert message={getErrorMessage(configuration.error, "No pudimos cargar la conexión de producción.")} />
          <AppButton type="button" variant="secondary" onClick={() => void configuration.refetch()}>
            Reintentar
          </AppButton>
        </div>
      )}
      {data && !data.configured && <p className={styles.notice}>Falta configurar la conexión de CashGo con Alanube.</p>}
      {data?.configured && !data.authorized && (
        <p className={styles.notice}>Registra los datos del RUT en Información del negocio y solicita a CashGo validar tu NIT.</p>
      )}
      {data?.configured && data.authorized && !data.nitMatches && (
        <p className={styles.notice}>Revisa el NIT en Información del negocio. Debe coincidir con el NIT validado por CashGo.</p>
      )}

      {companyId && (
        <dl className={styles.resolutionGrid}>
          <div><dt>Vinculación</dt><dd>Empresa vinculada</dd></div>
          <div><dt>ID de Alanube</dt><dd>{companyId}</dd></div>
        </dl>
      )}
      {canLink && companyId && (
        <>
          <details className={styles.habilitationDetails}>
            <summary>Datos fiscales del emisor</summary>
            <div className={styles.habilitationContent}>
              <p>Usa los datos del RUT. Al guardar se actualiza el perfil del negocio en Alanube.</p>
              <form onSubmit={(event) => {
                event.preventDefault();
                issuerProfile.mutate(new FormData(event.currentTarget));
              }}>
                <fieldset className={styles.testGroup} disabled={issuerProfile.isPending}>
                  <legend>Identificación fiscal y contacto</legend>
                  <label className={styles.field}>
                    <span>Tipo de persona</span>
                    <select name="organizationType" required defaultValue="">
                      <option value="" disabled>Selecciona un tipo</option>
                      <option value="1">Jurídica</option>
                      <option value="2">Natural</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    <span>Códigos de responsabilidad fiscal DIAN</span>
                    <input name="regimeCode" required maxLength={100} placeholder="Ej. O-13;O-15" />
                  </label>
                  <label className={styles.field}>
                    <span>Correo fiscal</span>
                    <input name="email" type="email" required maxLength={191} />
                  </label>
                  <label className={styles.field}>
                    <span>Dirección fiscal</span>
                    <input name="address" required minLength={3} maxLength={255} />
                  </label>
                  <label className={styles.field}>
                    <span>Código DANE del municipio</span>
                    <input name="cityCode" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} required />
                  </label>
                </fieldset>
                <div className={styles.actions}>
                  <AppButton type="submit" variant="secondary" isLoading={issuerProfile.isPending}>Guardar datos fiscales</AppButton>
                </div>
              </form>
              {issuerProfile.isSuccess && <p role="status">Datos guardados en Alanube. Vuelve a verificar la habilitación y los rangos.</p>}
              {issuerProfile.isError && <FormValidationAlert message={getErrorMessage(issuerProfile.error, "No pudimos guardar los datos fiscales.")} />}
            </div>
          </details>
          <div className={styles.actions}>
            <AppButton
              type="button"
              variant="secondary"
              startIcon={<ShieldCheck aria-hidden="true" />}
              isLoading={verification.isFetching}
              disabled={verification.isFetching}
              onClick={() => void verification.refetch()}
            >
              Verificar habilitación y rangos
            </AppButton>
          </div>
          {verification.isError && (
            <FormValidationAlert message={getErrorMessage(verification.error, "No pudimos verificar la habilitación y los rangos.")} />
          )}
          {result && (
            <>
              <p className={styles.notice} role="status">
                {dianLabels[result.dianStatus]}
                {result.dianStatus === "AUTHORIZED" && `. ${numberingLabels[result.numberingStatus]}`}
              </p>
              {result.dianStatus !== "AUTHORIZED" && (
                <p>Completa o confirma la habilitación del negocio con el proveedor en el portal de la DIAN y vuelve a consultar.</p>
              )}
              {result.dianStatus === "AUTHORIZED" && !result.issuerReady && (
                <p>Completa los datos fiscales del emisor con la información del RUT y vuelve a verificar.</p>
              )}
              {result.ranges.map((range, index) => (
                <dl className={styles.resolutionGrid} key={`${range.resolution}-${range.prefix}-${range.startNumber}-${index}`}>
                  <div><dt>Resolución</dt><dd>{range.resolution}</dd></div>
                  <div><dt>Prefijo</dt><dd>{range.prefix || "Sin prefijo"}</dd></div>
                  <div><dt>Rango vigente</dt><dd>{range.startNumber} a {range.endNumber}</dd></div>
                  <div><dt>Vigencia</dt><dd>{range.startDate} a {range.endDate}</dd></div>
                  {!range.hasTechnicalKey && <div><dt>Clave técnica</dt><dd>Pendiente</dd></div>}
                  {result.numberingStatus === "missing" && range.hasTechnicalKey && range.prefix && onEditResolution && (
                    <div>
                      <dt>Configuración</dt>
                      <dd>
                        <AppButton type="button" variant="secondary" onClick={() => onEditResolution(range)}>
                          Usar este rango
                        </AppButton>
                      </dd>
                    </div>
                  )}
                </dl>
              ))}
              {result.ranges.length > 0 && (
                <p>
                  {result.nextNumber !== null && <><strong>Próximo consecutivo en CashGo:</strong> {result.nextNumber}. </>}
                  Si ya emitiste con este prefijo, confirma el último consecutivo aceptado antes de usarlo en CashGo.
                </p>
              )}
              {result.ranges.length > 0 && resolution && result.numberingStatus !== "verified" && onEditResolution && (
                <AppButton type="button" variant="secondary" onClick={() => onEditResolution()}>
                  Configurar resolución en CashGo
                </AppButton>
              )}
            </>
          )}
        </>
      )}
      {canLink && (data.issuanceEnabled || (result?.issuerReady && result.numberingStatus === "verified")) && (
        <div className={styles.actions}>
          <AppButton type="button" isLoading={issuance.isPending} onClick={() => issuance.mutate(!data.issuanceEnabled)}>
            {data.issuanceEnabled ? "Desactivar emisión real" : "Activar emisión real en caja"}
          </AppButton>
        </div>
      )}
      {issuance.isError && (
        <FormValidationAlert message={getErrorMessage(issuance.error, "No pudimos cambiar la activación de la emisión.")} />
      )}
      {pending && !companyId && (
        <p className={styles.notice} role="status">El alta está pendiente de confirmación. Vuelve a verificar para recuperar la vinculación.</p>
      )}

      {canLink && !companyId && (
        <div className={styles.actions}>
          <AppButton
            type="button"
            variant="secondary"
            startIcon={<Search aria-hidden="true" />}
            isLoading={connection.isPending && connection.variables === false}
            disabled={connection.isPending}
            onClick={() => connection.mutate(false)}
          >
            {pending ? "Verificar vinculación" : "Buscar empresa en Alanube"}
          </AppButton>
        </div>
      )}

      {canRegister && (
        <form className={styles.card} onSubmit={register}>
          <h3>Dar de alta el negocio</h3>
          <p>Alanube no encontró una empresa para este NIT. Confirma los datos con el RUT antes de registrarla.</p>
          {data.legalName ? <p><strong>{data.legalName}</strong></p> : (
            <p className={styles.notice}>Guarda la razón social en los datos del negocio para continuar.</p>
          )}
          <label className={styles.field}>
            <span>Dígito de verificación del NIT</span>
            <input
              disabled={connection.isPending}
              inputMode="numeric"
              maxLength={1}
              required
              pattern="[0-9]"
              value={verificationDigit}
              onChange={(event) => setVerificationDigit(event.target.value)}
            />
          </label>
          <p>El registro solicitará el certificado de Alegra para este negocio.</p>
          <div className={styles.actions}>
            <AppButton
              type="submit"
              startIcon={<Link2 aria-hidden="true" />}
              isLoading={connection.isPending && connection.variables === true}
              disabled={connection.isPending || (data.legalName?.trim().length ?? 0) < 5 || !/^\d$/.test(verificationDigit)}
            >
              Registrar y vincular
            </AppButton>
          </div>
        </form>
      )}

      {connection.isError && (
        <FormValidationAlert message={getErrorMessage(connection.error, "No pudimos verificar la empresa en Alanube.")} />
      )}
    </section>
  );
}
