import { useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChartNoAxesCombined,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  CreditCard,
  ListChecks,
  ReceiptText,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { routePaths, routeSegments } from "@/routes/route-paths";
import {
  useCashRegisterHistoryQuery,
  useCreateCashReconciliationMutation,
  useCreateCashRegisterManualEntryMutation,
  useCurrentCashRegisterQuery,
  useOpenCashRegisterMutation,
  useSimpleCashConfigQuery,
  useUpdateSimpleCashConfigMutation,
} from "@/modules/cash-register/hooks/use-cash-register-query";
import type {
  CashReconciliation,
  CashRegisterEntry,
  CashRegisterEntryType,
  CashRegisterManualEntryInput,
  CashRegisterPaymentMethod,
  CashRegisterSession,
  SimpleCashConfig,
} from "@/modules/cash-register/types/cash-register";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import cashIllustration from "../assets/simple-cash-illustration.webp";
import styles from "./SimpleCashPage.module.css";

const money = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const dateTime = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
});
const paymentMethods: Array<{
  value: CashRegisterPaymentMethod;
  label: string;
}> = [
  { value: "CASH", label: "Efectivo" },
  { value: "TRANSFER", label: "Transferencia" },
  { value: "DIGITAL_WALLET", label: "Billetera digital" },
  { value: "CARD", label: "Tarjeta" },
  { value: "BANK_DEPOSIT", label: "Consignación" },
  { value: "OTHER", label: "Otro" },
];

function FieldError({ message }: { message: string | null }) {
  return message ? (
    <p className={styles.error} role="alert">
      {message}
    </p>
  ) : null;
}

function localDateTimeInput(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

export function SimpleCashPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const segment =
    location.pathname.split("/").filter(Boolean)[0] ??
    routeSegments.simpleCashSummary;
  const currentQuery = useCurrentCashRegisterQuery();
  const historyQuery = useCashRegisterHistoryQuery();
  const configQuery = useSimpleCashConfigQuery();
  const openMutation = useOpenCashRegisterMutation();
  const entryMutation = useCreateCashRegisterManualEntryMutation();
  const reconciliationMutation = useCreateCashReconciliationMutation();
  const configMutation = useUpdateSimpleCashConfigMutation();
  const session = currentQuery.data ?? null;
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const entries = session?.entries ?? [];
  const income = entries
    .filter((item) => item.type === "INCOME")
    .reduce((sum, item) => sum + item.amount, 0);
  const expense = entries
    .filter((item) => item.type === "EXPENSE")
    .reduce((sum, item) => sum + item.amount, 0);
  const digitalIncome = entries
    .filter((item) => item.type === "INCOME" && item.paymentMethod !== "CASH")
    .reduce((sum, item) => sum + item.amount, 0);
  const net = income - expense;
  const reconciliationCount = session?.reconciliations.length ?? 0;
  const requiredCounts = configQuery.data?.reconciliationsPerDay ?? 2;

  function feedback(action: () => Promise<unknown>, success: string) {
    setError(null);
    setMessage(null);
    return action()
      .then(() => setMessage(success))
      .catch((reason) =>
        setError(
          getErrorMessage(reason, "No fue posible completar la operación."),
        ),
      );
  }

  if (
    currentQuery.isLoading ||
    historyQuery.isLoading ||
    configQuery.isLoading
  ) {
    return (
      <main className={styles.page}>
        <div className={styles.loading}>Preparando tu caja…</div>
      </main>
    );
  }

  const commonHeader = (
    <>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Caja sencilla</span>
          <h1>{titleForSegment(segment)}</h1>
        </div>
        <span
          className={`${styles.status} ${session ? styles.open : styles.closed}`}
        >
          {session ? "Caja abierta" : "Caja cerrada"}
        </span>
      </header>
      {message ? (
        <div className={styles.success} role="status">
          {message}
        </div>
      ) : null}
      <FieldError message={error} />
    </>
  );

  if (segment === routeSegments.simpleCashOpening) {
    return (
      <main className={styles.page}>
        {commonHeader}
        <OpeningPanel
          sessionOpen={Boolean(session)}
          pending={openMutation.isPending}
          onOpen={(amount, note) =>
            feedback(
              () =>
                openMutation.mutateAsync({
                  openingAmount: amount,
                  openingBalances: [{ method: "CASH", amount }],
                  openingNote: note,
                }),
              "Caja abierta. Ya puedes registrar movimientos.",
            )
          }
        />
      </main>
    );
  }

  if (
    segment === routeSegments.simpleCashIncome ||
    segment === routeSegments.simpleCashExpense
  ) {
    const type: CashRegisterEntryType =
      segment === routeSegments.simpleCashIncome ? "INCOME" : "EXPENSE";
    return (
      <main className={styles.page}>
        {commonHeader}
        <EntryPanel
          type={type}
          entries={entries.filter((entry) => entry.type === type)}
          sessionId={session?.id}
          pending={entryMutation.isPending}
          onCreate={(input) =>
            feedback(
              () => entryMutation.mutateAsync(input),
              type === "INCOME" ? "Ingreso registrado." : "Egreso registrado.",
            )
          }
        />
      </main>
    );
  }

  if (segment === routeSegments.simpleCashReconciliations) {
    return (
      <main className={styles.page}>
        {commonHeader}
        <ReconciliationPanel
          session={session}
          requiredCounts={requiredCounts}
          pending={reconciliationMutation.isPending}
          onCreate={(countedCash, notes) => {
            if (!session) return Promise.resolve();
            const final = reconciliationCount + 1 === requiredCounts;
            return feedback(
              () =>
                reconciliationMutation.mutateAsync({
                  cashRegisterId: session.id,
                  countedCash,
                  final,
                  notes,
                }),
              final
                ? "Arqueo final registrado y caja cerrada."
                : "Arqueo parcial registrado. La caja continúa abierta.",
            );
          }}
        />
      </main>
    );
  }

  if (segment === routeSegments.simpleCashHistory) {
    return (
      <main className={styles.page}>
        {commonHeader}
        <HistoryPanel sessions={historyQuery.data ?? []} />
      </main>
    );
  }

  return (
    <main className={styles.page}>
      {commonHeader}
      <section className={styles.overview}>
        <article className={styles.balance}>
          <img
            className={styles.balanceArt}
            src={cashIllustration}
            alt=""
            width={520}
            height={485}
          />
          <div className={styles.balanceIcon}>
            <Wallet size={21} aria-hidden="true" />
          </div>
          <h2>Efectivo esperado</h2>
          <strong>
            {session ? money.format(session.cashExpectedTotal) : "—"}
          </strong>
          <p>
            {session
              ? `Base inicial · ${money.format(session.openingAmount)}`
              : "Abre la caja para iniciar una jornada."}
          </p>
        </article>
        <section className={styles.card}>
          <h2>Acciones de caja</h2>
          <div className={styles.quickActions}>
            <button
              type="button"
              className={styles.openAction}
              onClick={() => navigate(routePaths.simpleCashOpening)}
              disabled={Boolean(session)}
            >
              <Banknote size={20} aria-hidden="true" />
              <span>Abrir caja</span>
            </button>
            <button
              type="button"
              className={styles.incomeAction}
              onClick={() => navigate(routePaths.simpleCashIncome)}
              disabled={!session}
            >
              <ArrowDownLeft size={20} aria-hidden="true" />
              <span>Registrar ingreso</span>
            </button>
            <button
              type="button"
              className={styles.expenseAction}
              onClick={() => navigate(routePaths.simpleCashExpense)}
              disabled={!session}
            >
              <ArrowUpRight size={20} aria-hidden="true" />
              <span>Registrar egreso</span>
            </button>
            <button
              type="button"
              className={styles.countAction}
              onClick={() => navigate(routePaths.simpleCashReconciliations)}
              disabled={!session}
            >
              <ClipboardCheck size={20} aria-hidden="true" />
              <span>
                {session && reconciliationCount + 1 === requiredCounts
                  ? "Arqueo de cierre"
                  : "Realizar arqueo"}
              </span>
            </button>
          </div>
        </section>
      </section>
      <section className={styles.metrics}>
        <Metric
          label="Ingresos del día"
          icon={ArrowDownLeft}
          value={money.format(income)}
          tone="positive"
        />
        <Metric
          label="Egresos del día"
          icon={ArrowUpRight}
          value={money.format(expense)}
          tone="negative"
        />
        <Metric
          label="Ingresos digitales"
          icon={CreditCard}
          value={money.format(digitalIncome)}
        />
        <Metric
          label="Flujo neto"
          icon={ChartNoAxesCombined}
          value={money.format(net)}
          tone={net >= 0 ? "positive" : "negative"}
        />
        <Metric
          label="Arqueos"
          icon={ListChecks}
          progress={session ? reconciliationCount / requiredCounts : undefined}
          value={`${reconciliationCount} de ${requiredCounts}`}
        />
        <Metric
          label="Apertura"
          icon={Clock3}
          value={
            session
              ? dateTime.format(new Date(session.openedAt))
              : "Sin jornada activa"
          }
        />
      </section>
      <section className={styles.grid}>
        <article className={styles.card}>
          <h2 className={styles.sectionTitle}>
            <ChartNoAxesCombined aria-hidden="true" /> Ingresos vs. egresos
          </h2>
          <ComparisonChart income={income} expense={expense} />
        </article>
        <article className={styles.card}>
          <h2 className={styles.sectionTitle}>
            <CreditCard aria-hidden="true" /> Medios de pago
          </h2>
          <PaymentDistribution entries={entries} />
        </article>
      </section>
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className={styles.sectionTitle}>
            <ReceiptText aria-hidden="true" /> Últimos movimientos
          </h2>
          <Link className={styles.textLink} to={routePaths.simpleCashHistory}>
            Ver historial <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <EntriesTable entries={entries.slice(0, 8)} />
      </section>
      <ConfigPanel
        config={
          configQuery.data ?? {
            reconciliationsPerDay: 2,
            reconciliationTimes: [],
          }
        }
        pending={configMutation.isPending}
        onSave={(config) =>
          feedback(
            () => configMutation.mutateAsync(config),
            "Configuración de arqueos actualizada.",
          )
        }
      />
    </main>
  );
}

function OpeningPanel({
  sessionOpen,
  pending,
  onOpen,
}: {
  sessionOpen: boolean;
  pending: boolean;
  onOpen: (amount: number, note?: string) => Promise<unknown>;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  if (sessionOpen)
    return (
      <section className={styles.empty}>
        <h2>La caja ya está abierta</h2>
        <p>No puedes iniciar otra jornada mientras exista una sesión activa.</p>
      </section>
    );
  return (
    <form
      className={styles.formCard}
      onSubmit={(event) => {
        event.preventDefault();
        void onOpen(Number(amount), note || undefined);
      }}
    >
      <h2>Iniciar jornada</h2>
      <label>
        Base inicial en efectivo
        <input
          required
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="$ 0"
        />
      </label>
      <label>
        Observaciones (opcional)
        <textarea
          maxLength={255}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <p className={styles.hint}>
        La base aumenta el efectivo esperado, pero no se registra como ingreso.
      </p>
      <button disabled={pending}>{pending ? "Abriendo…" : "Abrir caja"}</button>
    </form>
  );
}

function EntryPanel({
  type,
  entries,
  sessionId,
  pending,
  onCreate,
}: {
  type: CashRegisterEntryType;
  entries: CashRegisterEntry[];
  sessionId?: string;
  pending: boolean;
  onCreate: (input: CashRegisterManualEntryInput) => Promise<unknown>;
}) {
  const [concept, setConcept] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<CashRegisterPaymentMethod>("CASH");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(() => localDateTimeInput());
  const [filterMethod, setFilterMethod] = useState("ALL");
  const [filterDate, setFilterDate] = useState("");
  const filtered = entries.filter(
    (entry) =>
      (filterMethod === "ALL" || entry.paymentMethod === filterMethod) &&
      (!filterDate ||
        localDateTimeInput(new Date(entry.occurredAt ?? entry.createdAt)).slice(
          0,
          10,
        ) === filterDate),
  );
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  return (
    <>
      <section className={styles.metrics}>
        <Metric
          label={type === "INCOME" ? "Total de ingresos" : "Total de egresos"}
          value={money.format(total)}
          tone={type === "INCOME" ? "positive" : "negative"}
        />
        <Metric
          label="Movimientos registrados"
          value={String(entries.length)}
        />
      </section>
      {sessionId ? (
        <form
          className={styles.formCard}
          onSubmit={(event) => {
            event.preventDefault();
            void onCreate({
              cashRegisterId: sessionId,
              type,
              reason: concept,
              amount: Number(amount),
              paymentMethod: method,
              occurredAt: new Date(date).toISOString(),
              notes: notes || undefined,
            }).then(() => {
              setConcept("");
              setAmount("");
              setNotes("");
            });
          }}
        >
          <h2>
            {type === "INCOME" ? "Registrar ingreso" : "Registrar egreso"}
          </h2>
          <div className={styles.formGrid}>
            <label>
              Concepto
              <input
                required
                minLength={3}
                value={concept}
                onChange={(e) => setConcept(e.target.value)}
              />
            </label>
            <label>
              Valor
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              Medio de pago
              <select
                aria-label="Medio de pago"
                value={method}
                onChange={(e) =>
                  setMethod(e.target.value as CashRegisterPaymentMethod)
                }
              >
                {paymentMethods.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fecha y hora
              <input
                required
                type="datetime-local"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <label>
            Observaciones (opcional)
            <textarea
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <button disabled={pending}>
            {pending
              ? "Guardando…"
              : type === "INCOME"
                ? "Registrar ingreso"
                : "Registrar egreso"}
          </button>
        </form>
      ) : (
        <section className={styles.empty}>
          <Banknote size={26} aria-hidden="true" />
          <h2>Abre la caja primero</h2>
          <p>Inicia una jornada para registrar movimientos.</p>
          <Link className={styles.textLink} to={routePaths.simpleCashOpening}>
            Ir a apertura <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      )}
      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Movimientos</h2>
          <div className={styles.filters}>
            <input
              aria-label="Filtrar por fecha"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
            />
            <select
              aria-label="Filtrar por medio"
              value={filterMethod}
              onChange={(e) => setFilterMethod(e.target.value)}
            >
              <option value="ALL">Todos los medios</option>
              {paymentMethods.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <EntriesTable entries={filtered} />
      </section>
    </>
  );
}

function ReconciliationPanel({
  session,
  requiredCounts,
  pending,
  onCreate,
}: {
  session: CashRegisterSession | null;
  requiredCounts: number;
  pending: boolean;
  onCreate: (count: number, notes?: string) => Promise<unknown>;
}) {
  const [count, setCount] = useState("");
  const [notes, setNotes] = useState("");
  if (!session)
    return (
      <section className={styles.empty}>
        <ClipboardCheck size={26} aria-hidden="true" />
        <h2>No hay una caja abierta</h2>
        <p>Abre una jornada para realizar un arqueo.</p>
        <Link className={styles.textLink} to={routePaths.simpleCashOpening}>
          Ir a apertura <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>
    );
  const next = session.reconciliations.length + 1;
  const final = next === requiredCounts;
  return (
    <>
      <section className={styles.metrics}>
        <Metric
          label="Efectivo esperado"
          value={money.format(session.cashExpectedTotal)}
          emphasis
        />
        <Metric
          label="Arqueos realizados"
          value={`${session.reconciliations.length} de ${requiredCounts}`}
        />
        <Metric
          label="Siguiente arqueo"
          value={final ? "Final · cierra caja" : "Parcial · continúa abierta"}
        />
      </section>
      <form
        className={styles.formCard}
        onSubmit={(event) => {
          event.preventDefault();
          void onCreate(Number(count), notes || undefined).then(() => {
            setCount("");
            setNotes("");
          });
        }}
      >
        <h2>
          Arqueo {next}: {final ? "final" : "parcial"}
        </h2>
        <label>
          Efectivo contado
          <input
            required
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
        {count ? (
          <p
            className={
              Number(count) - session.cashExpectedTotal >= 0
                ? styles.positive
                : styles.negative
            }
          >
            Diferencia:{" "}
            {money.format(Number(count) - session.cashExpectedTotal)}
          </p>
        ) : null}
        <label>
          Observaciones (opcional)
          <textarea
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <button disabled={pending}>
          {pending
            ? "Registrando…"
            : final
              ? "Confirmar y cerrar caja"
              : "Guardar arqueo parcial"}
        </button>
      </form>
      <section className={styles.card}>
        <h2>Arqueos de esta jornada</h2>
        <ReconciliationsTable items={session.reconciliations} />
      </section>
    </>
  );
}

function ReconciliationsTable({ items }: { items: CashReconciliation[] }) {
  return items.length ? (
    <div className={styles.tableWrap}>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Tipo</th>
            <th>Esperado</th>
            <th>Contado</th>
            <th>Diferencia</th>
            <th>Responsable</th>
            <th>Fecha</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{item.sequence}</td>
              <td>{item.type === "FINAL" ? "Final" : "Parcial"}</td>
              <td>{money.format(item.expectedCash)}</td>
              <td>{money.format(item.countedCash)}</td>
              <td>{money.format(item.difference)}</td>
              <td>{item.performedByUserName}</td>
              <td>{dateTime.format(new Date(item.performedAt))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className={styles.muted}>Todavía no hay arqueos.</p>
  );
}

function HistoryPanel({ sessions }: { sessions: CashRegisterSession[] }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const filtered = sessions.filter((session) => {
    const day = localDateTimeInput(new Date(session.openedAt)).slice(0, 10);
    return (!from || day >= from) && (!to || day <= to);
  });
  return (
    <section className={styles.card}>
      <div className={styles.cardHeader}>
        <h2>Jornadas</h2>
        <div className={styles.filters}>
          <input
            aria-label="Desde"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <input
            aria-label="Hasta"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>
      <div className={styles.history}>
        {filtered.length === 0 ? (
          <div className={styles.tableEmpty}>
            <Clock3 size={24} aria-hidden="true" />
            <p className={styles.muted}>
              {sessions.length
                ? "No hay jornadas en el rango seleccionado."
                : "Aún no hay jornadas en el historial."}
            </p>
          </div>
        ) : null}
        {filtered.map((session) => (
          <article key={session.id} className={styles.historyItem}>
            <button
              className={styles.historyButton}
              type="button"
              aria-expanded={openId === session.id}
              onClick={() =>
                setOpenId(openId === session.id ? null : session.id)
              }
            >
              <span>
                <strong>{dateTime.format(new Date(session.openedAt))}</strong>
                <small>
                  {session.responsibleUserName ?? "Sin responsable"}
                </small>
              </span>
              <span>
                <strong>{money.format(session.cashExpectedTotal)}</strong>
                <small>
                  {session.status === "OPEN"
                    ? "Abierta"
                    : `Cerrada · diferencia ${money.format(session.difference ?? 0)}`}
                </small>
              </span>
              <ChevronDown size={18} aria-hidden="true" />
            </button>
            {openId === session.id ? (
              <div className={styles.historyDetail}>
                <Metric
                  label="Base"
                  value={money.format(session.openingAmount)}
                />
                <Metric
                  label="Ingresos"
                  value={money.format(session.manualIncomeTotal)}
                />
                <Metric
                  label="Egresos"
                  value={money.format(session.manualExpenseTotal)}
                />
                <Metric
                  label="Contado al cierre"
                  value={
                    session.closingAmount == null
                      ? "—"
                      : money.format(session.closingAmount)
                  }
                />
                <Metric
                  label="Arqueos"
                  value={String(session.reconciliations.length)}
                />
                <div className={styles.full}>
                  <EntriesTable entries={session.entries} />
                </div>
                <div className={styles.full}>
                  <h3>Detalle de arqueos</h3>
                  <ReconciliationsTable items={session.reconciliations} />
                </div>
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function ConfigPanel({
  config,
  pending,
  onSave,
}: {
  config: SimpleCashConfig;
  pending: boolean;
  onSave: (config: SimpleCashConfig) => Promise<unknown>;
}) {
  const [count, setCount] = useState(config.reconciliationsPerDay);
  const [times, setTimes] = useState(config.reconciliationTimes.join(", "));
  return (
    <form
      className={styles.formCard}
      onSubmit={(event) => {
        event.preventDefault();
        void onSave({
          reconciliationsPerDay: count,
          reconciliationTimes: times
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
            .slice(0, count),
        });
      }}
    >
      <h2>Configuración de arqueos</h2>
      <div className={styles.formGrid}>
        <label>
          Arqueos por jornada
          <input
            type="number"
            min="1"
            max="6"
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </label>
        <label>
          Horarios sugeridos (separados por coma)
          <input
            placeholder="13:00, 19:00"
            value={times}
            onChange={(e) => setTimes(e.target.value)}
          />
        </label>
      </div>
      <p className={styles.hint}>
        Los horarios son orientativos; no están fijados en el código.
      </p>
      <button disabled={pending}>
        {pending ? "Guardando…" : "Guardar configuración"}
      </button>
    </form>
  );
}

function Metric({
  label,
  value,
  tone,
  emphasis,
  icon: Icon,
  progress,
}: {
  label: string;
  value: string;
  tone?: "positive" | "negative";
  emphasis?: boolean;
  icon?: LucideIcon;
  progress?: number;
}) {
  return (
    <article
      className={`${styles.metric} ${emphasis ? styles.metricEmphasis : ""}`}
    >
      {Icon ? (
        <div
          className={`${styles.metricIcon} ${tone === "positive" ? styles.metricIconPositive : tone === "negative" ? styles.metricIconNegative : ""}`}
        >
          <Icon size={17} aria-hidden="true" />
        </div>
      ) : null}
      <span>{label}</span>
      <strong className={tone ? styles[tone] : ""}>{value}</strong>
      {progress !== undefined ? (
        <progress
          className={styles.progress}
          max={1}
          value={progress}
          aria-label="Progreso de arqueos"
        />
      ) : null}
    </article>
  );
}
function EntriesTable({ entries }: { entries: CashRegisterEntry[] }) {
  return entries.length ? (
    <div className={styles.tableWrap}>
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Concepto</th>
            <th>Medio</th>
            <th>Tipo</th>
            <th>Valor</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.id}>
              <td>
                {dateTime.format(new Date(entry.occurredAt ?? entry.createdAt))}
              </td>
              <td>
                {entry.reason}
                <small>{entry.notes}</small>
              </td>
              <td>
                {paymentMethods.find(
                  (item) => item.value === entry.paymentMethod,
                )?.label ?? "Efectivo"}
              </td>
              <td>
                <span
                  className={
                    entry.type === "INCOME"
                      ? styles.incomeTag
                      : styles.expenseTag
                  }
                >
                  {entry.type === "INCOME" ? "Ingreso" : "Egreso"}
                </span>
              </td>
              <td
                className={
                  entry.type === "INCOME" ? styles.positive : styles.negative
                }
              >
                {entry.type === "INCOME" ? "+" : "−"}
                {money.format(entry.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <div className={styles.tableEmpty}>
      <ReceiptText size={24} aria-hidden="true" />
      <p className={styles.muted}>No hay movimientos para mostrar.</p>
    </div>
  );
}
function ComparisonChart({
  income,
  expense,
}: {
  income: number;
  expense: number;
}) {
  const max = Math.max(income, expense, 1);
  return (
    <div className={styles.chart}>
      <div>
        <span>Ingresos</span>
        <div className={styles.chartTrack}>
          <i
            className={styles.incomeBar}
            style={{ width: `${(income / max) * 100}%` }}
          />
        </div>
        <strong>{money.format(income)}</strong>
      </div>
      <div>
        <span>Egresos</span>
        <div className={styles.chartTrack}>
          <i
            className={styles.expenseBar}
            style={{ width: `${(expense / max) * 100}%` }}
          />
        </div>
        <strong>{money.format(expense)}</strong>
      </div>
    </div>
  );
}
function PaymentDistribution({ entries }: { entries: CashRegisterEntry[] }) {
  const totals = useMemo(
    () =>
      paymentMethods
        .map((method) => ({
          ...method,
          total: entries
            .filter(
              (item) =>
                item.type === "INCOME" &&
                (item.paymentMethod ?? "CASH") === method.value,
            )
            .reduce((sum, item) => sum + item.amount, 0),
        }))
        .filter((item) => item.total > 0),
    [entries],
  );
  const max = Math.max(...totals.map((item) => item.total), 1);
  return totals.length ? (
    <div className={styles.chart}>
      {totals.map((item) => (
        <div key={item.value}>
          <span>{item.label}</span>
          <div className={styles.chartTrack}>
            <i
              className={styles.methodBar}
              style={{ width: `${(item.total / max) * 100}%` }}
            />
          </div>
          <strong>{money.format(item.total)}</strong>
        </div>
      ))}
    </div>
  ) : (
    <p className={styles.muted}>
      Registra un ingreso para ver la distribución.
    </p>
  );
}
function titleForSegment(segment: string) {
  return (
    (
      {
        [routeSegments.simpleCashOpening]: "Apertura de caja",
        [routeSegments.simpleCashIncome]: "Ingresos diarios",
        [routeSegments.simpleCashExpense]: "Egresos diarios",
        [routeSegments.simpleCashReconciliations]: "Arqueos de caja",
        [routeSegments.simpleCashHistory]: "Historial de caja",
      } as Record<string, string>
    )[segment] ?? "Resumen de caja"
  );
}
