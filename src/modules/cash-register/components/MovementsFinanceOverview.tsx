import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, ChartNoAxesCombined, ChevronDown, HandCoins, ReceiptText, Wallet } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MovementsOverview } from "../types/cash-register";
import { formatCashRegisterCurrency as money } from "../utils/format-cash-register";
import { getMovementCashFlow } from "../utils/movement-flow";
import styles from "./MovementsFinanceOverview.module.css";

const dateLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short", timeZone: "UTC" });
const compactNumber = new Intl.NumberFormat("es-CO", { notation: "compact" });

function MoneyCounter({ value }: { value: number }) {
  const [display, setDisplay] = useState(value);
  const prior = useRef(0);
  useEffect(() => {
    const from = prior.current;
    if (from === value || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      prior.current = value;
      setDisplay(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const update = (now: number) => {
      const progress = Math.min(1, (now - start) / 260);
      prior.current = from + (value - from) * (1 - (1 - progress) ** 3);
      setDisplay(prior.current);
      if (progress < 1) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <strong aria-label={money(value)}><span aria-hidden="true">{money(display)}</span></strong>;
}

export function MovementSkeleton({ label }: { label: string }) {
  return <div className={styles.skeleton} role="status" aria-label={label}><i /><i /><i /></div>;
}

export function MovementsFinanceOverview({
  overview, previous, period, toolbar, loading, comparing, comparisonLoading, comparisonError, onCompare, onLedger,
}: {
  overview?: MovementsOverview;
  previous?: MovementsOverview;
  period: string;
  toolbar: ReactNode;
  loading: boolean;
  comparing: boolean;
  comparisonLoading: boolean;
  comparisonError: boolean;
  onCompare: () => void;
  onLedger: (tab: "receivables" | "payables") => void;
}) {
  const flow = useMemo(() => overview ? getMovementCashFlow(overview) : null, [overview]);
  const [mode, setMode] = useState<"activity" | "net">("activity");
  const comparable = previous && (previous.transactions.length > 0 || previous.balance !== 0);
  return (
    <section aria-label="Resumen financiero" className={styles.finance}>
      {loading && <MovementSkeleton label="Cargando resumen financiero" />}
      {overview && flow && !loading && (
        <>
          <div className={styles.head}>
            <div><h2 id="finance-heading">Resumen financiero</h2><span>{period}</span></div>
            <button aria-pressed={comparing} className={styles.control} type="button" onClick={onCompare}>
              Comparar período anterior
            </button>
          </div>
          <div className={styles.hero}>
            <div className={styles.balance}>
              <Wallet aria-hidden="true" />
              <span>Balance del período</span>
              <MoneyCounter value={overview.balance} />
              <small>Resultado del período según el registro financiero.</small>
              {comparing && (
                <small role="status">
                  {comparisonLoading ? "Cargando comparación…" : comparisonError
                    ? "No pudimos consultar el período anterior."
                    : comparable && previous
                      ? `${overview.balance - previous.balance > 0 ? "+" : ""}${money(overview.balance - previous.balance)} frente al período anterior`
                      : "Sin actividad suficiente para comparar."}
                </small>
              )}
            </div>
            <div className={styles.stat} data-tone="in">
              <ChartNoAxesCombined aria-hidden="true" /><span>Ventas totales</span><MoneyCounter value={overview.salesTotal} /><small>Incluye ventas a crédito.</small>
            </div>
            <div className={styles.stat} data-tone="out">
              <ReceiptText aria-hidden="true" /><span>Egresos operativos</span><MoneyCounter value={overview.expensesTotal} /><small>Incluye compras pagadas.</small>
            </div>
          </div>
          <div className={styles.obligations} aria-label="Flujo y obligaciones">
            <div className={styles.sales}><ArrowDownLeft aria-hidden="true" /><span>Entradas identificadas</span><MoneyCounter value={flow.incoming} /></div>
            <div className={styles.sales}><ArrowUpRight aria-hidden="true" /><span>Salidas identificadas</span><MoneyCounter value={flow.outgoing} /></div>
            <button type="button" onClick={() => onLedger("receivables")}><HandCoins aria-hidden="true" /><span>Por cobrar</span><MoneyCounter value={overview.receivablesTotal} /><small>Saldo actual</small></button>
            <button type="button" onClick={() => onLedger("payables")}><ReceiptText aria-hidden="true" /><span>Por pagar</span><MoneyCounter value={overview.payablesTotal} /><small>Saldo actual</small></button>
          </div>
        </>
      )}
      {toolbar}
      {overview && flow && !loading && (
        <div className={styles.board}>
          <article className={styles.chart}>
            <div className={styles.chartHeader}>
              <div><h3><ChartNoAxesCombined aria-hidden="true" /> Flujo registrado</h3><p>Días con entradas o salidas identificadas en el registro.</p></div>
              <div className={styles.chartModes} role="group" aria-label="Vista de flujo">
                <button aria-pressed={mode === "activity"} type="button" onClick={() => setMode("activity")}>Entradas y salidas</button>
                <button aria-pressed={mode === "net"} type="button" onClick={() => setMode("net")}>Flujo neto</button>
              </div>
            </div>
            {flow.entries.length ? (
              <>
                <div className={styles.plot} aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <ComposedChart data={flow.entries} margin={{ top: 14, right: 12, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke="var(--ui-border)" vertical={false} />
                      <XAxis dataKey="date" tickFormatter={(value: string) => dateLabel.format(new Date(value))} tickLine={false} axisLine={false} minTickGap={22} tick={{ fontSize: 11 }} />
                      <YAxis width={46} tickFormatter={(value: number) => compactNumber.format(value)} tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(value: number, name: string) => [money(value), name]} labelFormatter={(label: string) => dateLabel.format(new Date(label))} />
                      {mode === "activity" ? (
                        <>
                          <Bar dataKey="entradas" name="Entradas" fill="#087b67" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                          <Bar dataKey="salidas" name="Salidas" fill="#bf5b30" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                        </>
                      ) : (
                        <Line dataKey="neto" name="Flujo neto" stroke="#265eb2" strokeWidth={3} dot={{ r: 3 }} isAnimationActive={false} />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                {mode === "activity" && <p className={styles.legend}><span>Entradas</span><span>Salidas</span></p>}
                <details className={styles.chartData}>
                  <summary>Ver cifras por día <ChevronDown aria-hidden="true" /></summary>
                  <table><thead><tr><th>Fecha</th><th>Entradas</th><th>Salidas</th><th>Neto</th></tr></thead>
                    <tbody>{flow.entries.map((day) => <tr key={day.date}><td>{dateLabel.format(new Date(day.date))}</td><td>{money(day.entradas)}</td><td>{money(day.salidas)}</td><td>{money(day.neto)}</td></tr>)}</tbody>
                  </table>
                </details>
              </>
            ) : <p className={styles.noFlow}>Todavía no hay entradas ni salidas identificadas en este período.</p>}
            {!flow.reconciles && <p className={styles.note}>El balance incluye registros que el listado no desglosa. La gráfica muestra solo los movimientos identificados.</p>}
          </article>
        </div>
      )}
    </section>
  );
}
