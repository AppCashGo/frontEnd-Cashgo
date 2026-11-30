import { useState, type FormEvent } from "react";
import { ChevronDown, FileCog, FlaskConical, Hash, Printer, ReceiptText, Save } from "lucide-react";
import { BillingConfigurationDrawer } from "@/modules/billing/components/BillingConfigurationDrawer";
import {
  useBillingConfigurationQuery,
  useElectronicBillingSetupQuery,
  useUpdateBillingConfigurationMutation,
  useUpdateElectronicBillingSetupMutation,
} from "@/modules/billing/hooks/use-billing-query";
import type { ElectronicBillingSetupInput } from "@/modules/billing/types/billing";
import { AppButton } from "@/shared/components/ui/AppButton";
import { FormValidationAlert } from "@/shared/components/ui/FormValidationAlert";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { AlegraConnectionPanel } from "./AlegraConnectionPanel";
import { DianHabilitationPanel } from "./DianHabilitationPanel";
import styles from "./ElectronicBillingSettingsPanel.module.css";

const integerFormatter = new Intl.NumberFormat("es-CO");

export function ElectronicBillingSettingsPanel({ businessId }: { businessId: string }) {
  const configurationQuery = useBillingConfigurationQuery(businessId);
  const setupQuery = useElectronicBillingSetupQuery(businessId);
  const updateConfiguration = useUpdateBillingConfigurationMutation(businessId);
  const updateSetup = useUpdateElectronicBillingSetupMutation(businessId);
  const [isResolutionOpen, setResolutionOpen] = useState(false);
  const [testSetDraft, setTestSetDraft] = useState<string | null>(null);
  const [printDraft, setPrintDraft] = useState<boolean | null>(null);
  const [feedback, setFeedback] = useState<{ section: "dian" | "sales"; error: boolean; message: string } | null>(null);
  const configuration = configurationQuery.data ?? null;
  const resolution = configuration?.resolution;
  const setup = setupQuery.data;
  const testSetId = testSetDraft ?? setup?.testSetId ?? "";
  const autoPrintSaleTicket = printDraft ?? setup?.autoPrintSaleTicket ?? false;
  const remaining = resolution
    ? Math.max(0, resolution.endNumber - resolution.currentNumber + 1)
    : null;
  const loadError = setupQuery.error ?? configurationQuery.error;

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
      <div className={styles.intro}>
        <span className={styles.introIcon}><ReceiptText aria-hidden="true" /></span>
        <div>
          <h2>Facturación electrónica</h2>
          <p>Configura la emisión electrónica para las ventas de CashGo.</p>
        </div>
        <span className={styles.status}>
          {setupQuery.isLoading ? "Consultando estado…" : setup?.connectionStatus === "NOT_CONNECTED" ? "Emisión pendiente" : "Estado sin consultar"}
        </span>
      </div>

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
            <h3><FileCog aria-hidden="true" /> Numeración de facturas</h3>
            <p>Administra la resolución y los consecutivos registrados para este negocio.</p>
          </div>
          <AppButton
            disabled={!configuration}
            variant="secondary"
            startIcon={<FileCog aria-hidden="true" />}
            onClick={() => setResolutionOpen(true)}
          >
            {resolution ? "Editar resolución" : "Configurar resolución"}
          </AppButton>
        </div>
        <dl className={styles.resolutionGrid}>
          <div><dt>Número de resolución</dt><dd>{resolution?.resolution || "Sin configurar"}</dd></div>
          <div><dt>Prefijo</dt><dd>{resolution?.prefix || "—"}</dd></div>
          <div><dt>Próximo número de factura</dt><dd>{resolution && remaining ? integerFormatter.format(resolution.currentNumber) : "—"}</dd></div>
        </dl>

        {resolution && remaining !== null && (
          <div className={styles.range}>
            <Hash aria-hidden="true" />
            <div>
              <strong>{integerFormatter.format(remaining)} {remaining === 1 ? "consecutivo restante" : "consecutivos restantes"}</strong>
              <span>Rango registrado en CashGo {integerFormatter.format(resolution.startNumber)}–{integerFormatter.format(resolution.endNumber)}</span>
            </div>
          </div>
        )}
      </section>

      <AlegraConnectionPanel key={businessId} businessId={businessId} />

      <details className={`${styles.card} ${styles.habilitationDetails}`}>
        <summary>
          <FlaskConical aria-hidden="true" />
          <span>Habilitación de software propio</span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className={styles.habilitationContent}>
          <p>El TestSetId identifica el lote de pruebas de este software en la DIAN.</p>
          <form className={styles.form} onSubmit={(event) => {
            void save("dian", { testSetId: testSetId.trim() || null }, event);
          }}>
            <label className={styles.field} htmlFor="electronic-billing-test-set">
              <span>Identificador del set de pruebas (TestSetId)</span>
              <input
                autoCapitalize="none"
                autoComplete="off"
                aria-describedby="electronic-billing-test-set-hint"
                disabled={!setup || updateSetup.isPending}
                id="electronic-billing-test-set"
                maxLength={36}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                spellCheck={false}
                value={testSetId}
                onChange={(event) => setTestSetDraft(event.target.value)}
              />
              <small id="electronic-billing-test-set-hint">Lo encuentras en el detalle del set de pruebas del portal de Habilitación.</small>
            </label>
            <AppButton
              disabled={updateSetup.isPending || !setup || testSetId.trim() === (setup.testSetId ?? "")}
              isLoading={updateSetup.isPending && updateSetup.variables?.testSetId !== undefined}
              startIcon={<Save aria-hidden="true" />}
              type="submit"
            >Guardar TestSetId</AppButton>
          </form>
          {renderFeedback("dian")}
          <DianHabilitationPanel
            key={businessId}
            businessId={businessId}
            testSetConfigured={Boolean(setup?.testSetId)}
          />
        </div>
      </details>

      <form className={styles.card} onSubmit={(event) => {
        void save("sales", { autoPrintSaleTicket }, event);
      }}>
        <h3><ReceiptText aria-hidden="true" /> Configuración de ventas</h3>
        <label className={styles.toggleRow}>
          <span>
            <strong>Generar factura electrónica para todas mis ventas</strong>
            <small>Disponible cuando CashGo esté habilitado para emitir.</small>
          </span>
          <input aria-label="Generar factura electrónica para todas mis ventas" checked={false} disabled role="switch" type="checkbox" />
        </label>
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

      <BillingConfigurationDrawer
        configuration={configuration}
        isLoading={configurationQuery.isLoading}
        isOpen={isResolutionOpen}
        isSubmitting={updateConfiguration.isPending}
        languageCode="es"
        onClose={() => setResolutionOpen(false)}
        onSubmit={async (input) => {
          await updateConfiguration.mutateAsync(input);
          setResolutionOpen(false);
        }}
      />
    </div>
  );
}
