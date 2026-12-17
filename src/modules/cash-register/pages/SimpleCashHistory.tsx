import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  ClipboardCheck,
  Download,
  FileText,
  ListChecks,
  SearchX,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SideDrawer } from "@/shared/components/ui/SideDrawer";
import { MetricCard, type MetricCardTone } from "@/shared/components/ui/MetricCard";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { RetailTableShell } from "@/shared/components/retail/RetailTableShell";
import { useToast } from "@/shared/hooks/use-toast";
import { getSharedPaymentMethodLabel } from "@/shared/payments/payment-methods";
import { downloadWorkbook } from "@/shared/utils/download-workbook";
import { downloadBlobFile } from "@/shared/utils/download-blob-file";
import { downloadSimpleCashHistoryPdf } from "../services/cash-register-api";
import type { CashRegisterSession } from "../types/cash-register";
import {
  cashDifference,
  cashPeriods,
  cashVariance,
  inCashRange,
  periodRange,
  previousCashRange,
  summarizeCashHistory,
  type CashPeriod,
  type CashRange,
  type CashVariance,
} from "../utils/simple-cash-history";
import shared from "./SimpleCashPage.module.css";
import styles from "./SimpleCashHistory.module.css";

const date = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
});
const currency = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const compact = new Intl.NumberFormat("es-CO", { notation: "compact" });
const dayLabel = (day: string) => day.slice(5).split("-").reverse().join("/");
const money = (amount: number | null) =>
  amount === null ? "—" : currency.format(amount);
const time = (value: string | null) =>
  value ? date.format(new Date(value)) : "—";
const varianceLabels: Record<CashVariance, string> = {
  pending: "Sin conciliar",
  matched: "Cuadrada",
  short: "Faltante",
  over: "Sobrante",
};
const headings = [
  "Apertura",
  "Cierre",
  "Responsable",
  "Base inicial",
  "Ingresos",
  "Egresos",
  "Esperado",
  "Contado",
  "Diferencia",
  "Arqueos",
  "Estado",
  "Conciliación",
];

function reportRow(session: CashRegisterSession) {
  return [
    time(session.openedAt),
    time(session.closedAt),
    session.responsibleUserName ?? "Sin asignar",
    session.openingAmount,
    session.totalIncome,
    session.expensesTotal,
    session.cashExpectedTotal,
    session.closingAmount,
    cashDifference(session),
    session.reconciliations.length,
    session.status === "OPEN" ? "Abierta" : "Cerrada",
    varianceLabels[cashVariance(session)],
  ];
}

export function SimpleCashHistory({
  sessions,
  expectedCounts,
  renderDetails,
}: {
  sessions: CashRegisterSession[];
  expectedCounts?: number;
  renderDetails: (session: CashRegisterSession) => ReactNode;
}) {
  const toast = useToast();
  const [period, setPeriod] = useState<CashPeriod>("monthRolling");
  const [custom, setCustom] = useState<CashRange>(() =>
    periodRange("monthRolling"),
  );
  const [responsible, setResponsible] = useState("");
  const [state, setState] = useState("");
  const [variance, setVariance] = useState("");
  const [chart, setChart] = useState<"flow" | "variance">("flow");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);
  const range = period === "custom" ? custom : periodRange(period);
  const invalidRange = !!range.from && !!range.to && range.from > range.to;
  const people = useMemo(
    () =>
      [
        ...new Map(
          sessions
            .filter((item) => item.responsibleUserId !== null)
            .map((item) => [
              String(item.responsibleUserId),
              item.responsibleUserName ?? "Sin nombre",
            ]),
        ).entries(),
      ].sort((a, b) => a[1].localeCompare(b[1])),
    [sessions],
  );
  const scope = sessions.filter(
    (item) =>
      (!responsible || String(item.responsibleUserId) === responsible) &&
      (!state || item.status === state) &&
      (!variance || cashVariance(item) === variance),
  );
  const filtered = invalidRange
    ? []
    : scope.filter((item) => inCashRange(item, range));
  const summary = summarizeCashHistory(filtered, expectedCounts);
  const animateChart =
    typeof window !== "undefined" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const paymentTotal = summary.methods.reduce(
    (sum, item) => sum + item.amount,
    0,
  );
  const previous = previousCashRange(range);
  const previousSessions = previous
    ? scope.filter((item) => inCashRange(item, previous))
    : [];
  const previousSummary = summarizeCashHistory(
    previousSessions,
    expectedCounts,
  );
  const selected = sessions.find((item) => item.id === selectedId);
  const rows = filtered.map(reportRow);

  async function exportExcel() {
    setExporting("excel");
    try {
      await downloadWorkbook({
        title: `Historial de caja · ${range.from || "Inicio"} a ${range.to || "Hoy"}`,
        filename: "cashgo-historial-caja.xlsx",
        headers: headings,
        rows,
        formats: {
          3: "money",
          4: "money",
          5: "money",
          6: "money",
          7: "money",
          8: "money",
          9: "number",
        },
      });
      toast.showSuccess("Se exportó el historial filtrado.");
    } catch (error) {
      toast.showError(error, "No se pudo exportar el historial.");
    } finally {
      setExporting(null);
    }
  }

  async function exportPdf() {
    setExporting("pdf");
    try {
      const end = range.to ? new Date(`${range.to}T00:00:00`) : undefined;
      end?.setDate(end.getDate() + 1);
      const file = await downloadSimpleCashHistoryPdf({
        from: range.from
          ? new Date(`${range.from}T00:00:00`).toISOString()
          : undefined,
        before: end?.toISOString(),
        responsibleUserId: responsible,
        status: state,
        variance,
      });
      downloadBlobFile(file.blob, file.filename ?? "cashgo-historial-caja.pdf");
      toast.showSuccess("Se descargó el historial en PDF.");
    } catch (error) {
      toast.showError(error, "No se pudo descargar el historial en PDF.");
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className={styles.workspace}>
      <section className={shared.card} aria-label="Filtros y exportación">
        <div className={styles.toolbar}>
          <h2>
            <CalendarDays size={20} aria-hidden="true" /> Periodo de análisis
          </h2>
          <div className={styles.exports}>
            <button
              type="button"
              disabled={!rows.length || exporting !== null}
              onClick={() => void exportExcel()}
            >
              <Download size={16} />{" "}
              {exporting === "excel" ? "Exportando…" : "Excel"}
            </button>
            <button
              type="button"
              disabled={!rows.length || exporting !== null}
              onClick={() => void exportPdf()}
            >
              <FileText size={16} />{" "}
              {exporting === "pdf" ? "Generando PDF…" : "Descargar PDF"}
            </button>
          </div>
        </div>
        <div className={styles.filters}>
          <label>
            Periodo
            <SearchableSelect
              aria-label="Periodo"
              value={period}
              onChange={(e) => setPeriod(e.target.value as CashPeriod)}
            >
              {cashPeriods.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label>
            Responsable
            <SearchableSelect
              aria-label="Responsable"
              value={responsible}
              onChange={(e) => setResponsible(e.target.value)}
            >
              <option value="">Todos</option>
              {people.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label>
            Jornada
            <SearchableSelect
              aria-label="Jornada"
              value={state}
              onChange={(e) => setState(e.target.value)}
            >
              <option value="">Todas</option>
              <option value="OPEN">Abiertas</option>
              <option value="CLOSED">Cerradas</option>
            </SearchableSelect>
          </label>
          <label>
            Conciliación
            <SearchableSelect
              aria-label="Conciliación"
              value={variance}
              onChange={(e) => setVariance(e.target.value)}
            >
              <option value="">Todas</option>
              {Object.entries(varianceLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </SearchableSelect>
          </label>
          {period === "custom" && (
            <>
              <label>
                Desde
                <input
                  type="date"
                  value={custom.from}
                  onChange={(e) =>
                    setCustom({ ...custom, from: e.target.value })
                  }
                />
              </label>
              <label>
                Hasta
                <input
                  type="date"
                  value={custom.to}
                  onChange={(e) => setCustom({ ...custom, to: e.target.value })}
                />
              </label>
            </>
          )}
        </div>
        {invalidRange && (
          <p className={shared.error} role="alert">
            La fecha inicial debe ser anterior o igual a la fecha final.
          </p>
        )}
      </section>
      {filtered.length > 0 ? (
        <>
          <section
            className={styles.stats}
            aria-label="Indicadores del periodo"
          >
            <Stat
              label="Ingresos acumulados"
              tone="success"
              value={money(summary.income)}
              icon={ArrowDownLeft}
              detail={`Promedio diario · ${money(summary.averageIncome)}`}
            />
            <Stat
              label="Egresos acumulados"
              tone="alert"
              value={money(summary.expense)}
              icon={ArrowUpRight}
              detail={`Promedio diario · ${money(summary.averageExpense)}`}
            />
            <Stat
              label="Flujo neto"
              tone={summary.net < 0 ? "alert" : "success"}
              value={money(summary.net)}
              icon={ChartNoAxesCombined}
              detail={
                previousSessions.length
                  ? `${money(summary.net - previousSummary.net)} frente al periodo anterior`
                  : undefined
              }
            />
            <Stat
              label="Jornadas registradas"
              value={String(filtered.length)}
              icon={CalendarDays}
              detail={`${summary.states.matched} cuadradas · ${summary.states.pending} sin conciliar`}
            />
            <Stat
              label="Diferencias al cierre"
              tone={summary.short > 0 ? "alert" : "default"}
              value={`${money(summary.short)} en faltantes`}
              icon={ClipboardCheck}
              detail={`${money(summary.over)} en sobrantes`}
            />
            <Stat
              label="Cumplimiento de arqueos"
              value={
                summary.expected
                  ? `${Math.round((summary.completed / summary.expected) * 100)}%`
                  : "Sin meta registrada"
              }
              icon={ListChecks}
              detail={
                summary.expected
                  ? `${summary.completed} de ${summary.expected} previstos`
                  : undefined
              }
            />
          </section>
          <section className={styles.bento} aria-label="Gráficos del periodo">
            <article className={shared.card}>
              <div className={styles.toolbar}>
                <h2>Evolución diaria</h2>
                <div className={styles.switcher} aria-label="Datos del gráfico">
                  <button
                    type="button"
                    aria-pressed={chart === "flow"}
                    onClick={() => setChart("flow")}
                  >
                    Flujo
                  </button>
                  <button
                    type="button"
                    aria-pressed={chart === "variance"}
                    onClick={() => setChart("variance")}
                  >
                    Diferencias
                  </button>
                </div>
              </div>
              <div
                className={styles.chart}
                role="group"
                aria-label={
                  chart === "flow"
                    ? "Ingresos, egresos y flujo neto por día"
                    : "Faltantes y sobrantes por día"
                }
              >
                {chart === "variance" &&
                summary.short === 0 &&
                summary.over === 0 ? (
                  <div className={styles.chartEmpty}>
                    <ClipboardCheck size={28} aria-hidden="true" />
                    <strong>Sin diferencias registradas</strong>
                    <span>
                      El periodo no muestra faltantes ni sobrantes de cierre.
                    </span>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <ComposedChart
                      data={summary.days}
                      margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid
                        stroke="var(--ui-border-subtle)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="day"
                        tickFormatter={dayLabel}
                        tick={{
                          fill: "var(--ui-text-secondary)",
                          fontSize: 11,
                        }}
                      />
                      <YAxis
                        width={53}
                        tickFormatter={(value: number) => compact.format(value)}
                        tick={{
                          fill: "var(--ui-text-secondary)",
                          fontSize: 11,
                        }}
                      />
                      <Tooltip
                        formatter={(value: number) => money(value)}
                        labelFormatter={(label: string) => dayLabel(label)}
                        contentStyle={{
                          borderRadius: 12,
                          background: "var(--ui-surface)",
                          borderColor: "var(--ui-border)",
                          color: "var(--ui-text)",
                        }}
                      />
                      <Legend />
                      {chart === "flow" ? (
                        <>
                          <Bar
                            dataKey="income"
                            name="Ingresos"
                            fill="var(--ui-success)"
                            radius={[5, 5, 0, 0]}
                            isAnimationActive={animateChart}
                            animationDuration={280}
                            maxBarSize={28}
                          />
                          <Bar
                            dataKey="expense"
                            name="Egresos"
                            fill="var(--ui-danger)"
                            radius={[5, 5, 0, 0]}
                            isAnimationActive={animateChart}
                            animationDuration={280}
                            maxBarSize={28}
                          />
                          <Line
                            dataKey="net"
                            name="Flujo neto"
                            stroke="var(--ui-primary)"
                            strokeWidth={2}
                            isAnimationActive={animateChart}
                            animationDuration={280}
                          />
                        </>
                      ) : (
                        <>
                          <Bar
                            dataKey="short"
                            name="Faltantes"
                            fill="var(--ui-danger)"
                            radius={[5, 5, 0, 0]}
                            isAnimationActive={animateChart}
                            animationDuration={280}
                            maxBarSize={28}
                          />
                          <Bar
                            dataKey="over"
                            name="Sobrantes"
                            fill="var(--ui-warning)"
                            radius={[5, 5, 0, 0]}
                            isAnimationActive={animateChart}
                            animationDuration={280}
                            maxBarSize={28}
                          />
                        </>
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                )}
              </div>
            </article>
            <article className={shared.card}>
              <h2>Ingresos por medio de pago</h2>
              <div className={styles.distribution}>
                {summary.methods.map(({ method, amount }) => (
                  <div key={method}>
                    <div>
                      <span>{getSharedPaymentMethodLabel(method)}</span>
                      <strong>{money(amount)}</strong>
                    </div>
                    <progress
                      aria-label={getSharedPaymentMethodLabel(method)}
                      value={amount}
                      max={paymentTotal}
                    />
                  </div>
                ))}
                {!summary.methods.length && (
                  <p className={shared.muted}>
                    El periodo no registra ingresos por medio de pago.
                  </p>
                )}
              </div>
              <h2 className={styles.reconTitle}>Conciliación de jornadas</h2>
              <div className={styles.recon}>
                {Object.entries(summary.states).map(([key, count]) => (
                  <span className={styles[key]} key={key}>
                    {varianceLabels[key as CashVariance]}{" "}
                    <strong>{count}</strong>
                  </span>
                ))}
              </div>
            </article>
          </section>
        </>
      ) : (
        <section className={shared.empty}>
          <SearchX size={28} aria-hidden="true" />
          <h2>No hay jornadas para estos filtros</h2>
          <p>
            Prueba ampliando el periodo o cambiando el responsable y el estado.
          </p>
        </section>
      )}
      {rows.length > 0 && (
        <RetailTableShell
          className={shared.retailTable}
          title="Jornadas"
          action={
            <span className={shared.muted}>{rows.length} en el periodo</span>
          }
        >
          <HistoryTable
            rows={rows}
            onSelect={(index) => setSelectedId(filtered[index].id)}
          />
        </RetailTableShell>
      )}
      <SideDrawer
        isOpen={Boolean(selected)}
        title="Detalle de jornada"
        description={
          selected ? `Abierta el ${time(selected.openedAt)}` : undefined
        }
        panelClassName={styles.drawer}
        onClose={() => setSelectedId(null)}
      >
        {selected && (
          <>
            <dl className={styles.detail}>
              {reportRow(selected).map((value, index) => (
                <div key={headings[index]}>
                  <dt>{headings[index]}</dt>
                  <dd>
                    {index >= 3 && index <= 8
                      ? money(value as number | null)
                      : value}
                  </dd>
                </div>
              ))}
            </dl>
            {(selected.openingNote || selected.closingNote) && (
              <section className={shared.card}>
                <h2>Observaciones</h2>
                {selected.openingNote && (
                  <p>Apertura · {selected.openingNote}</p>
                )}
                {selected.closingNote && <p>Cierre · {selected.closingNote}</p>}
              </section>
            )}
            {renderDetails(selected)}
          </>
        )}
      </SideDrawer>
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: MetricCardTone;
  icon: typeof CalendarDays;
}) {
  return (
    <MetricCard
      density="compact"
      tone={tone}
      label={label}
      value={value}
      hint={detail}
      icon={<Icon size={17} aria-hidden="true" />}
    />
  );
}

function HistoryTable({
  rows,
  onSelect,
}: {
  rows: ReturnType<typeof reportRow>[];
  onSelect?: (index: number) => void;
}) {
  return (
    <div className={shared.tableWrap}>
      <table>
        <thead>
          <tr>
            {headings.map((label) => (
              <th scope="col" key={label}>
                {label}
              </th>
            ))}
            {onSelect && <th scope="col">Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((value, column) => (
                <td key={headings[column]}>
                  {column >= 3 && column <= 8
                    ? money(value as number | null)
                    : value}
                </td>
              ))}
              {onSelect && (
                <td>
                  <button
                    className={styles.rowButton}
                    type="button"
                    aria-label={`Ver detalle de jornada de ${row[0]}`}
                    onClick={() => onSelect(index)}
                  >
                    Ver detalle
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
