import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileDown, Globe, QrCode } from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { downloadWorkbook } from "@/shared/utils/download-workbook";
import {
  demoWhatsappSourceLabels,
  getDemoWhatsappReport,
  type DemoWhatsappFilters,
} from "./platform-admin-api";
import styles from "./PlatformAdminPage.module.css";

const sources = [
  { id: "web", icon: Globe },
  { id: "pdf", icon: FileDown },
  { id: "qr", icon: QrCode },
] as const;
const emptyFilters: DemoWhatsappFilters = { from: "", to: "", source: "" };
const formatter = new Intl.NumberFormat("es-CO");

export function PlatformDemoWhatsappPanel({ sessionId }: { sessionId: string }) {
  const [draft, setDraft] = useState(emptyFilters);
  const [applied, setApplied] = useState(emptyFilters);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const report = useQuery({
    queryKey: ["platform-demo-whatsapp", sessionId, applied],
    queryFn: () => getDemoWhatsappReport(applied),
    staleTime: 0,
    refetchInterval: 30_000,
    retry: false,
  });
  const data = report.data;
  const total = data ? data.totals.web + data.totals.pdf + data.totals.qr : 0;
  const invalidRange = draft.from && draft.to && draft.from > draft.to;
  const pendingFilters = draft.from !== applied.from || draft.to !== applied.to || draft.source !== applied.source;
  const visibleSources = sources.filter(({ id }) => !applied.source || id === applied.source);

  async function exportReport() {
    if (!data?.rows.length || pendingFilters || report.isError || report.isFetching) return;
    setExporting(true);
    setExportError(false);
    try {
      await downloadWorkbook({
        title: "Solicitudes de demo · Aperturas de WhatsApp",
        filename: "solicitudes-de-demo.xlsx",
        headers: ["Fecha", "Origen", "Aperturas"],
        rows: data.rows.map(({ date, source, total }) => [
          date ? new Date(`${date}T00:00:00Z`) : "Sin fecha",
          demoWhatsappSourceLabels[source],
          total,
        ]),
        formats: { 0: "date", 2: "number" },
        totals: ["Total", null, total],
      }, { name: "CashGo", logoUrl: null });
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className={styles.card} aria-labelledby="platform-demo-whatsapp-heading">
      <div className={styles.demoHeader}>
        <div>
          <h2 id="platform-demo-whatsapp-heading">Aperturas de WhatsApp</h2>
          <p className={styles.secondary}>Cada apertura se registra cuando el enlace redirige a WhatsApp, antes del envío del mensaje.</p>
        </div>
        <AppButton variant="success" size="sm" startIcon={<Download aria-hidden="true" />}
          isLoading={exporting} loadingLabel="Exportando…"
          disabled={!data?.rows.length || pendingFilters || report.isError || report.isFetching}
          onClick={() => void exportReport()}>
          Exportar a Excel
        </AppButton>
      </div>

      <form className={styles.demoFilters} aria-label="Filtrar aperturas de WhatsApp"
        onSubmit={(event) => {
          event.preventDefault();
          if (invalidRange) return;
          setExportError(false);
          if (pendingFilters) setApplied(draft);
          else void report.refetch();
        }}>
        <label>Desde
          <input type="date" value={draft.from} aria-invalid={Boolean(invalidRange)}
            onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
        </label>
        <label>Hasta
          <input type="date" value={draft.to} aria-invalid={Boolean(invalidRange)}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
        </label>
        <label><span id="demo-whatsapp-origin-label">Origen</span>
          <select aria-labelledby="demo-whatsapp-origin-label" value={draft.source}
            onChange={(event) => setDraft({ ...draft, source: event.target.value as DemoWhatsappFilters["source"] })}>
            <option value="">Todos los orígenes</option>
            {sources.map(({ id }) => <option key={id} value={id}>{demoWhatsappSourceLabels[id]}</option>)}
          </select>
        </label>
        <div className={styles.demoActions}>
          <AppButton size="sm" type="submit" disabled={Boolean(invalidRange) || (!pendingFilters && report.isFetching)}>
            {pendingFilters ? "Aplicar filtros" : "Actualizar"}
          </AppButton>
          <AppButton size="sm" variant="secondary" onClick={() => {
            setDraft(emptyFilters);
            setApplied(emptyFilters);
            setExportError(false);
          }}>Limpiar</AppButton>
        </div>
      </form>

      {invalidRange && <p role="alert">La fecha inicial debe ser anterior o igual a la final.</p>}
      {exportError && <p role="alert">No pudimos generar el Excel. Inténtalo de nuevo.</p>}
      {report.isPending && <p role="status">Cargando aperturas…</p>}
      {report.isError && <p role="alert">No pudimos actualizar las aperturas. Inténtalo de nuevo.</p>}
      {!report.isError && data && (
        <>
          <dl className={styles.demoCounts} aria-live="polite">
            <div className={styles.demoTotal}>
              <dt>Total del reporte</dt>
              <dd>{formatter.format(total)}</dd>
            </div>
            {visibleSources.map(({ id, icon: Icon }) => (
              <div key={id}>
                <dt><Icon size={17} aria-hidden="true" /> {demoWhatsappSourceLabels[id]}</dt>
                <dd>{formatter.format(data.totals[id])}</dd>
              </div>
            ))}
          </dl>
          <p className={styles.secondary}>Las aperturas históricas sin fecha se incluyen al consultar sin un rango de fechas.</p>
          {data.rows.length ? (
            <div className={styles.demoTable}>
              <table aria-label="Aperturas de WhatsApp por fecha y origen">
                <thead>
                  <tr><th scope="col">Fecha</th><th scope="col">Origen</th><th scope="col">Aperturas</th></tr>
                </thead>
                <tbody>
                  {data.rows.map(({ date, source, total }) => (
                    <tr key={`${date ?? "historico"}-${source}`}>
                      <td>{date ?? "Sin fecha"}</td>
                      <td>{demoWhatsappSourceLabels[source]}</td>
                      <td>{formatter.format(total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p role="status">No hay aperturas para los filtros seleccionados.</p>}
        </>
      )}
    </section>
  );
}
