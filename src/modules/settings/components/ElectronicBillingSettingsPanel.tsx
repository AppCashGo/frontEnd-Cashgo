import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileCog, FlaskConical, Info, Link2, Printer, ReceiptText, Save, Settings2 } from "lucide-react";
import { BillingConfigurationDrawer, type BillingResolutionDraft } from "@/modules/billing/components/BillingConfigurationDrawer";
import { AlanubeSandboxCreditNumbering } from "@/modules/billing/components/AlanubeSandboxCreditNumbering";
import {
  useBillingConfigurationQuery,
  useElectronicBillingSetupQuery,
  useUpdateBillingConfigurationMutation,
  useUpdateElectronicBillingSetupMutation,
} from "@/modules/billing/hooks/use-billing-query";
import type { ElectronicBillingSetupInput } from "@/modules/billing/types/billing";
import { getCheckoutInvoiceAvailability } from "@/modules/billing/services/alegra-connection-api";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { AlegraConnectionPanel } from "./AlegraConnectionPanel";
import { AlanubeConnectionPanel } from "./AlanubeConnectionPanel";
import { AlanubeProductionPanel } from "./AlanubeProductionPanel";
import { DianHabilitationPanel } from "./DianHabilitationPanel";
import styles from "./ElectronicBillingSettingsPanel.module.css";

export function ElectronicBillingSettingsPanel({ businessId }: { businessId: string }) {
  const configurationQuery = useBillingConfigurationQuery(businessId);
  const setupQuery = useElectronicBillingSetupQuery(businessId);
  const checkoutQuery = useQuery({
    queryKey: ["checkout-invoice", businessId],
    queryFn: () => getCheckoutInvoiceAvailability(businessId),
    retry: false,
  });
  const updateConfiguration = useUpdateBillingConfigurationMutation(businessId);
  const updateSetup = useUpdateElectronicBillingSetupMutation(businessId);
  const [isResolutionOpen, setResolutionOpen] = useState(false);
  const [resolutionDraft, setResolutionDraft] = useState<BillingResolutionDraft | null>(null);
  const [testSetDraft, setTestSetDraft] = useState<string | null>(null);
  const [printDraft, setPrintDraft] = useState<boolean | null>(null);
  const [feedback, setFeedback] = useState<{ section: "dian" | "sales"; error: boolean; message: string } | null>(null);
  const configuration = configurationQuery.data ?? null;
  const resolution = configuration?.resolution;
  const available = resolution
    ? Math.max(0, resolution.endNumber - resolution.currentNumber + 1)
    : null;
  const checkoutStatus = checkoutQuery.data;
  const setup = setupQuery.data;
  const testSetId = testSetDraft ?? setup?.testSetId ?? "";
  const autoPrintSaleTicket = printDraft ?? setup?.autoPrintSaleTicket ?? false;
  const loadError = setupQuery.error ?? configurationQuery.error;

  function openResolution(draft?: BillingResolutionDraft) {
    setResolutionDraft(draft ?? null);
    setResolutionOpen(true);
  }

  async function save(section: "dian" | "sales", input: ElectronicBillingSetupInput, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (updateSetup.isPending) return;
    setFeedback(null);
    try {
      await updateSetup.mutateAsync(input);
      if (section === "dian") setTestSetDraft(null);
      else setPrintDraft(null);
      setFeedback({
        section,
        error: false,
        message: section === "dian" ? "Identificador guardado." : "Preferencias de ventas guardadas.",
      });
    } catch (error) {
      setFeedback({ section, error: true, message: getErrorMessage(error, "No pudimos guardar los cambios.") });
    }
  }

  function renderFeedback(section: "dian" | "sales") {
    if (feedback?.section !== section) return null;
    return feedback.error
      ? <FormValidationAlert message={feedback.message} />
      : <p className={styles.success} role="status">{feedback.message}</p>;
  }

  return (
    <div className={styles.workspace}>
      <header className={styles.intro}>
        <span className={styles.introIcon}><ReceiptText aria-hidden="true" /></span>
        <div>
          <h2>Facturación electrónica</h2>
          <p>{configuration?.businessName ?? "Configuración del negocio"}</p>
        </div>
        <span className={styles.status} data-enabled={checkoutStatus?.issuanceEnabled || undefined}>
          {checkoutQuery.isPending ? "Consultando estado"
            : checkoutQuery.isError ? "Estado sin confirmar"
              : checkoutStatus?.issuanceEnabled ? "Emisión habilitada"
                : checkoutStatus?.sandboxEnabled ? "Modo de prueba"
                  : "Emisión desactivada"}
        </span>
        {checkoutStatus?.sandboxEnabled && (
          <p className={styles.sandboxHint}>Las facturas de prueba se emiten con la numeración asignada al sandbox.</p>
        )}
      </header>

      {loadError && (
        <div className={styles.loadError}>
          <FormValidationAlert message={getErrorMessage(loadError, "No pudimos cargar la configuración.")} />
          <AppButton variant="secondary" onClick={() => {
            if (setupQuery.isError) void setupQuery.refetch();
            if (configurationQuery.isError) void configurationQuery.refetch();
          }}>Reintentar</AppButton>
        </div>
      )}

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <div>
            <h3><FileCog aria-hidden="true" /> Habilitación y numeración DIAN</h3>
            <p>Registra los datos de la resolución del negocio para preparar su facturación.</p>
          </div>
          <AppButton
            disabled={!configuration}
            variant="secondary"
            startIcon={<FileCog aria-hidden="true" />}
            onClick={() => openResolution()}
          >
            {resolution ? "Editar resolución" : "Configurar resolución"}
          </AppButton>
        </div>
        <dl className={`${styles.resolutionGrid} ${styles.issuerGrid}`}>
          <div><dt>Número de resolución</dt><dd>{resolution?.resolution || "Sin configurar"}</dd></div>
          <div><dt>Próximo consecutivo registrado</dt><dd>{resolution ? `${resolution.prefix}${resolution.currentNumber}` : "—"}</dd></div>
          <div><dt>Prefijo</dt><dd>{resolution?.prefix || "—"}</dd></div>
          <div><dt>Rango autorizado registrado</dt><dd>{resolution ? `${resolution.startNumber} a ${resolution.endNumber}` : "—"}</dd></div>
        </dl>
        <div className={styles.range}>
          <Info aria-hidden="true" />
          <div>
            <strong>{available === null
              ? "Numeración pendiente"
              : `${available.toLocaleString("es-CO")} ${available === 1 ? "consecutivo restante" : "consecutivos restantes"} en el rango registrado`}</strong>
            <span>{available === null
              ? "Guarda la resolución, el rango y el número desde el que comenzará la emisión."
              : "Calculado con la numeración guardada en CashGo."}</span>
          </div>
        </div>
        <details className={styles.habilitationDetails}>
          <summary>
            <FlaskConical aria-hidden="true" />
            <span>TestSetId de la DIAN</span>
            <span className={styles.setupLabel}>{setup?.testSetId ? "Guardado" : "Si aplica al proceso"}</span>
            <ChevronDown aria-hidden="true" />
          </summary>
          <div className={styles.habilitationContent}>
            <p>Completa este dato cuando el proceso de habilitación del negocio requiera un set de pruebas.</p>
            <form className={styles.form} onSubmit={(event) => {
              void save("dian", { testSetId: testSetId.trim() || null }, event);
            }}>
              <label className={styles.field} htmlFor="electronic-billing-test-set">
                <span>Identificador del set de pruebas (TestSetId)</span>
                <input
                  autoCapitalize="none"
                  autoComplete="off"
                  disabled={!setup || updateSetup.isPending}
                  id="electronic-billing-test-set"
                  maxLength={36}
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  spellCheck={false}
                  value={testSetId}
                  onChange={(event) => setTestSetDraft(event.target.value)}
                />
                <small>Lo encuentras en el detalle del set de pruebas del portal de Habilitación.</small>
              </label>
              <AppButton
                disabled={updateSetup.isPending || !setup || testSetId.trim() === (setup.testSetId ?? "")}
                isLoading={updateSetup.isPending && updateSetup.variables?.testSetId !== undefined}
                startIcon={<Save aria-hidden="true" />}
                type="submit"
              >Guardar TestSetId</AppButton>
            </form>
            {renderFeedback("dian")}
          </div>
        </details>
      </section>

      <form className={styles.card} onSubmit={(event) => {
        void save("sales", { autoPrintSaleTicket }, event);
      }}>
        <h3><Settings2 aria-hidden="true" /> Configuración de ventas</h3>
        <div className={styles.toggleRow} data-unavailable>
          <span>
            <strong><ReceiptText aria-hidden="true" /> Generar factura electrónica para todas las ventas</strong>
            <small>Opción pendiente. Usa «Facturar electrónicamente» en caja cuando la emisión esté habilitada.</small>
          </span>
          <input
            aria-label="Generar factura electrónica para todas las ventas"
            checked={false}
            disabled
            role="switch"
            type="checkbox"
          />
        </div>
        <label className={styles.toggleRow}>
          <span>
            <strong><Printer aria-hidden="true" /> Imprimir ticket al registrar una venta</strong>
            <small>Abre el diálogo de impresión cuando el servidor confirma la venta.</small>
          </span>
          <input
            aria-label="Imprimir ticket al registrar una venta"
            checked={autoPrintSaleTicket}
            disabled={!setup || updateSetup.isPending}
            role="switch"
            type="checkbox"
            onChange={(event) => setPrintDraft(event.target.checked)}
          />
        </label>
        <div className={styles.actions}>
          {renderFeedback("sales")}
          <AppButton
            disabled={updateSetup.isPending || !setup || autoPrintSaleTicket === setup.autoPrintSaleTicket}
            isLoading={updateSetup.isPending && updateSetup.variables?.autoPrintSaleTicket !== undefined}
            startIcon={<Save aria-hidden="true" />}
            type="submit"
          >Guardar cambios</AppButton>
        </div>
      </form>

      <AlanubeProductionPanel
        key={businessId}
        businessId={businessId}
        resolution={resolution}
        onEditResolution={configuration ? openResolution : undefined}
      />

      <details className={`${styles.card} ${styles.habilitationDetails}`}>
        <summary>
          <Link2 aria-hidden="true" />
          <span>Conexión con el proveedor y pruebas</span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className={styles.habilitationContent}>
          <AlanubeConnectionPanel key={`alanube-${businessId}`} businessId={businessId} />
          {checkoutStatus?.sandboxEnabled && (
            <AlanubeSandboxCreditNumbering businessId={businessId} languageCode="es" />
          )}
          <AlegraConnectionPanel key={businessId} businessId={businessId} />
          <DianHabilitationPanel
            key={`dian-${businessId}`}
            businessId={businessId}
            testSetConfigured={Boolean(setup?.testSetId)}
          />
        </div>
      </details>

      <BillingConfigurationDrawer
        businessId={businessId}
        configuration={configuration}
        isLoading={configurationQuery.isLoading}
        isOpen={isResolutionOpen}
        isSubmitting={updateConfiguration.isPending}
        languageCode="es"
        resolutionOnly
        resolutionDraft={resolutionDraft}
        onClose={() => setResolutionOpen(false)}
        onSubmit={async (input) => {
          await updateConfiguration.mutateAsync(input);
          setResolutionOpen(false);
        }}
      />
    </div>
  );
}
