import { useState, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Activity, ArrowDownToLine, ArrowUpFromLine, CircleDollarSign, Filter, Zap } from 'lucide-react';
import { AppButton } from '@/shared/components/ui/AppButton';
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect';
import { RetailTableShell } from '@/shared/components/retail/RetailTableShell';
import retail from '@/shared/components/retail/RetailUI.module.css';
import { getErrorMessage } from '@/shared/utils/get-error-message';
import { listAssistantUsage, type AssistantUsageFilters } from './platform-admin-api';
import styles from './PlatformAssistantUsagePanel.module.css';

const featureLabels = {
  CHAT: 'Chat',
  PURCHASE_INVOICE: 'Facturas de compra',
  PRODUCT_PHOTO: 'Fotos de productos',
  FISCAL_DOCUMENT: 'Documentos fiscales',
  TRANSCRIPTION: 'Audios',
} as const;

const number = new Intl.NumberFormat('es-CO');
const dollars = new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'USD', currencyDisplay: 'code', maximumFractionDigits: 6,
});
const dateFormat = new Intl.DateTimeFormat('sv-SE', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Bogota',
});

function initialFilters(): AssistantUsageFilters {
  const now = new Date();
  return { from: dateFormat.format(new Date(now.getTime() - 6 * 86_400_000)), to: dateFormat.format(now), businessId: '', feature: '' };
}

function displayCost(value: number | null) {
  if (value === null) return 'Sin estimación';
  return value > 0 && value < 0.000001 ? '< USD 0,000001' : dollars.format(value);
}

export function PlatformAssistantUsagePanel({ userId }: { userId: string }) {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(draft);
  const [validationError, setValidationError] = useState('');
  const report = useQuery({
    queryKey: ['platform-assistant-usage', userId, filters],
    queryFn: () => listAssistantUsage(filters),
    retry: false,
    placeholderData: keepPreviousData,
  });
  const data = report.isPlaceholderData ? undefined : report.data;
  const totals = data?.totals;

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.from > draft.to || Date.parse(draft.to) - Date.parse(draft.from) >= 93 * 86_400_000) {
      setValidationError('Selecciona un intervalo válido de hasta 93 días.');
      return;
    }
    setValidationError('');
    if (JSON.stringify(filters) === JSON.stringify(draft)) void report.refetch();
    else setFilters(draft);
  }

  return (
    <section className={styles.panel} aria-labelledby="assistant-usage-heading">
      <div className={styles.heading}>
        <h2 id="assistant-usage-heading">Consumo de IA</h2>
        <p>Uso registrado por CashGo desde la activación de este panel. Las fechas se interpretan en la zona horaria de CashGo.</p>
      </div>
      <form className={styles.filters} onSubmit={applyFilters}>
        <label>Desde<input type="date" required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>Hasta<input type="date" required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
        <label>Negocio
          <SearchableSelect aria-label="Negocio" value={draft.businessId} onChange={(event) => setDraft({ ...draft, businessId: event.target.value })}>
            <option value="">Todos los negocios</option>
            {report.data?.businesses.map(({ id, businessName }) => <option key={id} value={id}>{businessName} · #{id}</option>)}
          </SearchableSelect>
        </label>
        <label>Función
          <select aria-label="Función" value={draft.feature} onChange={(event) => setDraft({ ...draft, feature: event.target.value })}>
            <option value="">Todas las funciones</option>
            {Object.entries(featureLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <AppButton type="submit" startIcon={<Filter aria-hidden="true" />}>Aplicar filtros</AppButton>
        {validationError && <p className={styles.error} role="alert">{validationError}</p>}
      </form>
      {report.isPending || report.isPlaceholderData ? <p role="status">Consultando el consumo…</p> : null}
      {report.isError ? <div className={styles.error} role="alert">
        <p>{getErrorMessage(report.error, 'No se pudo consultar el consumo de IA.')}</p>
        <AppButton type="button" size="sm" variant="secondary" onClick={() => void report.refetch()}>Reintentar</AppButton>
      </div> : null}
      {data && totals ? (
        <>
          <div className={styles.metrics} aria-label="Resumen de consumo">
            {[
              { label: 'Llamadas a OpenAI', icon: Activity, value: number.format(totals.providerCalls) },
              { label: 'Consultas sin OpenAI', icon: Zap, value: number.format(totals.localQueries) },
              { label: 'Tokens de entrada', icon: ArrowDownToLine, value: number.format(totals.inputTokens), note: `${number.format(totals.cachedInputTokens)} en caché` },
              { label: 'Tokens de salida', icon: ArrowUpFromLine, value: number.format(totals.outputTokens) },
              { label: 'Costo estimado', icon: CircleDollarSign, value: displayCost(totals.estimatedUsd) },
            ].map(({ label, icon: Icon, value, note }) => (
              <article key={label} className={styles.metric}>
                <span><Icon aria-hidden="true" />{label}</span>
                <strong>{value}</strong>
                {note && <small>{note}</small>}
              </article>
            ))}
          </div>
          <p className={styles.note}>
            El costo usa tarifas de referencia y puede diferir del cobro real de OpenAI.
            {totals.callsWithoutEstimate > 0 ? ` ${number.format(totals.callsWithoutEstimate)} llamadas quedaron sin estimación por falta de datos de uso o de tarifa.` : ''}
          </p>
          <RetailTableShell title="Desglose por negocio y función" isRefreshing={report.isFetching}>
            {data.rows.length ? (
              <div className={styles.tableRegion} tabIndex={0} role="region" aria-label="Tabla de consumo por negocio y función">
                <table className={`${retail.table} ${styles.table}`}>
                  <thead><tr><th scope="col">Negocio</th><th scope="col">Función</th><th scope="col">Llamadas a OpenAI</th><th scope="col">Consultas sin OpenAI</th><th scope="col">Tokens de entrada</th><th scope="col">Tokens de salida</th><th scope="col">Costo estimado</th></tr></thead>
                  <tbody>{data.rows.map((row) => (
                    <tr key={`${row.businessId}:${row.feature}`}>
                      <td>{row.businessName} <small>#{row.businessId}</small></td>
                      <td>{featureLabels[row.feature]}</td>
                      <td>{number.format(row.providerCalls)}</td><td>{number.format(row.localQueries)}</td>
                      <td>{number.format(row.inputTokens)}</td><td>{number.format(row.outputTokens)}</td>
                      <td>{displayCost(row.estimatedUsd)}{row.estimatedUsd !== null && row.callsWithoutEstimate > 0 ? <small> · Parcial</small> : null}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className={styles.empty} role="status">No hay consumo registrado para los filtros seleccionados.</p>}
          </RetailTableShell>
        </>
      ) : null}
    </section>
  );
}
