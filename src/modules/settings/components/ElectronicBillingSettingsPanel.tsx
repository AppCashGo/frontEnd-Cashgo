import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, FileCog, Hash, Layers3, Printer, ReceiptText, Save, Settings2, ShieldCheck } from "lucide-react";
import receiptArtwork from "@/modules/sales/assets/sales-receipt-counter.webp";
import { useElectronicBillingSetupQuery, useUpdateElectronicBillingSetupMutation } from "@/modules/billing/hooks/use-billing-query";
import { configureElectronicIssuance, emptyFiscalProfile, getAlanubeProductionConfiguration } from "@/modules/billing/services/alanube-connection-api";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { FiscalDocumentSetup } from "./FiscalDocumentSetup";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const statusMessages = {
  ready: "La numeración fue verificada. Ya puedes facturar desde Caja.",
  pending_registration: "La vinculación del negocio está en proceso. Puedes volver a verificar.",
  pending_dian: "El set de pruebas está pendiente de confirmación en la DIAN. Vuelve a verificar su estado. Cuando sea aceptado, solicita y configura la resolución real.",
  test_set_rejected: "Alanube informó que el set de pruebas fue rechazado o falló. Consulta el detalle del set en Alanube para corregirlo antes de continuar.",
  needs_test_set: "Ingresa el TestSetId de factura electrónica que obtuviste en la DIAN.",
  range_not_found: "Verifica que la resolución esté vigente y que su prefijo esté asociado al software de facturación en la DIAN.",
  needs_numbering: "La habilitación ante la DIAN está aceptada. Ingresa la resolución real y el próximo consecutivo para activar la emisión de facturas.",
  pending_fiscal_profile: "La numeración fue verificada. Completa los datos del emisor o lee el RUT para continuar.",
};

const testResolutionNumber = "18760000001";

export function ElectronicBillingSettingsPanel({ businessId }: { businessId: string }) {
  const queryClient = useQueryClient();
  const configurationKey = ["billing", "alanube-production", businessId];
  const checkoutKey = ["checkout-invoice", businessId];
  const configuration = useQuery({
    queryKey: configurationKey,
    queryFn: () => getAlanubeProductionConfiguration(businessId),
    retry: false,
  });
  const setup = useElectronicBillingSetupQuery(businessId);
  const preferences = useUpdateElectronicBillingSetupMutation(businessId);
  const [numberingDraft, setNumberingDraft] = useState<{ resolution: string; next: string; testSetId: string }>();
  const [salesDraft, setSalesDraft] = useState<{ autoInvoiceSales: boolean; autoPrintSaleTicket: boolean }>();
  const [showAssistant, setShowAssistant] = useState(false);
  const [readingDocument, setReadingDocument] = useState(false);
  const [profile, setProfile] = useState(emptyFiscalProfile);
  const configure = useMutation({
    mutationFn: (input: Parameters<typeof configureElectronicIssuance>[1]) => configureElectronicIssuance(businessId, input),
    onSuccess: (result) => {
      if (result.status === "ready") {
        setNumberingDraft(undefined);
        setProfile(emptyFiscalProfile);
      }
      if (result.status === "pending_fiscal_profile") setShowAssistant(true);
      if (result.status === "pending_dian" || result.status === "needs_numbering") setProfile(emptyFiscalProfile);
      if (result.status === "needs_numbering") {
        setNumberingDraft((draft) => draft?.resolution === testResolutionNumber
          ? { ...draft, resolution: "", next: "" }
          : draft);
      }
    },
    onSettled: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: configurationKey }),
      queryClient.invalidateQueries({ queryKey: checkoutKey }),
    ]),
  });

  const data = configuration.data;
  const resolution = data?.resolution;
  const permitted = data?.available && data.permitted;
  const issuanceEnabled = data?.issuanceEnabled === true;
  const profileSelected = Object.values(profile).some((value) => value.trim());
  const assistantVisible = showAssistant || !resolution?.verified;
  const numbering = numberingDraft ?? {
    resolution: resolution?.number ?? "",
    next: resolution ? String(resolution.nextNumber) : "",
    testSetId: data?.testSetId ?? "",
  };
  const savedSales = {
    autoInvoiceSales: setup.data?.autoInvoiceSales ?? false,
    autoPrintSaleTicket: setup.data?.autoPrintSaleTicket ?? false,
  };
  const sales = salesDraft ?? savedSales;
  const changes = sales.autoInvoiceSales !== savedSales.autoInvoiceSales ||
    sales.autoPrintSaleTicket !== savedSales.autoPrintSaleTicket;

  function submitNumbering(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = numbering.resolution.trim();
    const next = numbering.next.trim();
    const testSetId = numbering.testSetId.trim();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const testing = submitter?.value === "test" || number === testResolutionNumber;
    const verifyingSubmittedSet = testing && data?.testSetSubmitted && data.testSetId === testSetId.toLowerCase();
    configure.mutate({
      ...(!testing && number && { resolutionNumber: number }),
      ...(!testing && next && { nextNumber: Number(next) }),
      ...(testSetId && { testSetId }),
      ...(profileSelected && !verifyingSubmittedSet && { fiscalProfile: {
        ...profile,
        organizationType: Number(profile.organizationType),
        regimeCode: profile.regimeCode.trim().toUpperCase(),
      } }),
    });
  }

  function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    preferences.mutate({
      autoPrintSaleTicket: sales.autoPrintSaleTicket,
      ...(issuanceEnabled && { autoInvoiceSales: sales.autoInvoiceSales }),
    }, {
      onSuccess: () => {
        setSalesDraft(undefined);
        void queryClient.invalidateQueries({ queryKey: checkoutKey });
      },
    });
  }

  return (
    <div className={styles.workspace}>
      <header className={styles.intro}>
        <img className={styles.introArtwork} src={receiptArtwork} alt="" />
        <div className={styles.introLead}>
          <span className={styles.introIcon}><ReceiptText aria-hidden="true" /></span>
          <div>
            <h2>Facturación electrónica</h2>
            <span className={styles.status} data-enabled={issuanceEnabled || undefined}>
              {configuration.isPending ? "Consultando estado" : configuration.isError ? "Estado sin confirmar"
                : issuanceEnabled ? "Activa" : permitted ? "Configuración pendiente" : "Desactivada"}
            </span>
          </div>
        </div>
      </header>

      {configuration.isError && (
        <div className={styles.loadError}>
          <FormValidationAlert message="No pudimos cargar el estado de la facturación electrónica." />
          <AppButton variant="secondary" onClick={() => void configuration.refetch()}>Reintentar</AppButton>
        </div>
      )}

      <div className={styles.billingLayout}>
        <section className={styles.card} aria-labelledby="dian-setup-heading">
          <div className={styles.sectionHeading}>
            <span className={styles.sectionIcon}><FileCog aria-hidden="true" /></span>
            <div>
              <h3 id="dian-setup-heading">Habilitación de la DIAN</h3>
              <p>Completa el set de pruebas si tu negocio es nuevo y luego verifica la numeración de producción.</p>
            </div>
          </div>
          {data && !permitted && (
            <p className={styles.notice}>La facturación electrónica está desactivada para este negocio. Solicita la habilitación al administrador de CashGo.</p>
          )}
          {permitted && (
            <form className={styles.habilitationContent} onSubmit={submitNumbering}>
              <div className={styles.testBuyerFields}>
                <label className={styles.field}>
                  <span>Número de resolución</span>
                  <input inputMode="numeric" pattern="[0-9]{1,14}" maxLength={14} value={numbering.resolution}
                    onFocus={() => setShowAssistant(true)}
                    onChange={(event) => {
                      const number = event.target.value;
                      setNumberingDraft({ ...numbering, resolution: number, next: "" });
                    }} />
                  <small>Ingresa la resolución real una vez aprobado el set de pruebas. CashGo consulta el prefijo y el rango al verificar.</small>
                </label>
                <label className={styles.field}>
                  <span>Próximo consecutivo</span>
                  <input inputMode="numeric" pattern="[1-9][0-9]{0,9}" maxLength={10} value={numbering.next}
                    onChange={(event) => setNumberingDraft({ ...numbering, next: event.target.value })} />
                  <small>Si ya usabas ese prefijo, ingresa el número siguiente al último aceptado por la DIAN.</small>
                </label>
                <label className={styles.field}>
                  <span>TestSetId de la DIAN</span>
                  <input maxLength={36} autoComplete="off" spellCheck={false} value={numbering.testSetId}
                    onChange={(event) => setNumberingDraft({ ...numbering, testSetId: event.target.value })} />
                  <small>Si eres nuevo, copia el TestSetId de Habilitación DIAN y envía las pruebas desde CashGo.</small>
                </label>
              </div>
              {assistantVisible ? (
                <FiscalDocumentSetup
                  businessId={businessId} profile={profile} profileSelected={profileSelected}
                  onProfileChange={setProfile} onReadingChange={setReadingDocument}
                />
              ) : (
                <div className={styles.actions}>
                  <AppButton type="button" variant="secondary" startIcon={<ChevronDown aria-hidden="true" />}
                    onClick={() => setShowAssistant(true)}>Actualizar resolución o datos fiscales</AppButton>
                </div>
              )}
              {configure.isError && <FormValidationAlert message={getErrorMessage(configure.error, "No pudimos verificar la configuración.")} />}
              {!issuanceEnabled && !configure.data && data?.testSetSubmitted && <p role="status" className={styles.notice}>
                El set de pruebas ya fue solicitado. Verifica su estado para continuar con la numeración de producción.
              </p>}
              {configure.data && <p role="status" className={configure.data.status === "ready" ? styles.success : styles.notice}>
                {statusMessages[configure.data.status]}
              </p>}
              <div className={styles.actions}>
                {!issuanceEnabled && <AppButton type="submit" value="test" variant="secondary" disabled={readingDocument || !numbering.testSetId.trim()} isLoading={configure.isPending}>
                  Enviar o verificar set de pruebas
                </AppButton>}
                <AppButton type="submit" disabled={readingDocument} isLoading={configure.isPending} startIcon={<Save aria-hidden="true" />}>
                  Guardar y verificar
                </AppButton>
              </div>
            </form>
          )}
        </section>

        <div className={styles.billingAside}>
          {resolution?.verified && (
            <section className={styles.card} aria-labelledby="billing-range-heading">
              <div className={styles.sectionHeading}>
                <span className={styles.sectionIcon} data-tone="success"><ShieldCheck aria-hidden="true" /></span>
                <h3 id="billing-range-heading">Numeración autorizada</h3>
              </div>
              <div className={styles.numberingSummary}>
                <div><Hash aria-hidden="true" /><p>Próximo número en CashGo <strong>{resolution.prefix}{resolution.nextNumber}</strong></p></div>
                <div><Layers3 aria-hidden="true" /><p>Consecutivos disponibles <strong>{resolution.remaining.toLocaleString("es-CO")}</strong></p></div>
              </div>
            </section>
          )}
          <form className={styles.card} onSubmit={savePreferences}>
            <div className={styles.sectionHeading}>
              <span className={styles.sectionIcon}><Settings2 aria-hidden="true" /></span>
              <h3>Configuración de ventas</h3>
            </div>
            <label className={styles.toggleRow} data-unavailable={!issuanceEnabled || undefined}>
              <span>
                <strong><ReceiptText aria-hidden="true" /> Generar factura electrónica para todas mis ventas</strong>
                <small>Deja marcada la factura en Caja cuando la venta cumple los requisitos de emisión.</small>
              </span>
              <input type="checkbox" role="switch" checked={issuanceEnabled && sales.autoInvoiceSales} disabled={!issuanceEnabled || preferences.isPending}
                onChange={(event) => setSalesDraft({ ...sales, autoInvoiceSales: event.target.checked })} />
            </label>
            <label className={styles.toggleRow}>
              <span>
                <strong><Printer aria-hidden="true" /> Imprimir ticket al registrar una venta</strong>
                <small>Abre el diálogo de impresión cuando se confirma la venta.</small>
              </span>
              <input type="checkbox" role="switch" checked={sales.autoPrintSaleTicket} disabled={!setup.data || preferences.isPending}
                onChange={(event) => setSalesDraft({ ...sales, autoPrintSaleTicket: event.target.checked })} />
            </label>
            {preferences.isError && <FormValidationAlert message={getErrorMessage(preferences.error, "No pudimos guardar las preferencias.")} />}
            {setup.isError && <FormValidationAlert message="No pudimos cargar las preferencias de ventas." />}
            {preferences.isSuccess && !changes && <p className={styles.success} role="status">Preferencias guardadas.</p>}
            <div className={styles.actions}>
              <AppButton type="submit" disabled={!setup.data || !changes} isLoading={preferences.isPending} startIcon={<Save aria-hidden="true" />}>
                Guardar cambios
              </AppButton>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
