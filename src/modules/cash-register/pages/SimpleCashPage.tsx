import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChartNoAxesCombined,
  ClipboardCheck,
  Clock3,
  CreditCard,
  ListChecks,
  ReceiptText,
  Settings2,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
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
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { getActiveBusinessRole } from "@/modules/auth/utils/get-active-business";
import { SideDrawer } from "@/shared/components/ui/SideDrawer";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useToast } from "@/shared/hooks/use-toast";
import { SimpleCashHistory } from "./SimpleCashHistory";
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

function BalanceValue({ amount }: { amount: number }) {
  const [display, setDisplay] = useState(amount);
  const last = useRef(amount);
  useEffect(() => {
    const from = last.current;
    if (
      from === amount ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      last.current = amount;
      setDisplay(amount);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const animate = (now: number) => {
      const progress = Math.min((now - start) / 260, 1);
      last.current = from + (amount - from) * (1 - (1 - progress) ** 3);
      setDisplay(last.current);
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [amount]);
  return (
    <strong aria-label={money.format(amount)}>{money.format(display)}</strong>
  );
}

export function SimpleCashPage() {
  const businessId = useAuthSessionStore((state) => state.user?.businessId);
  return <SimpleCashWorkspace key={businessId} />;
}

function SimpleCashWorkspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const user = useAuthSessionStore((state) => state.user);
  const role = getActiveBusinessRole(user);
  const canOperate =
    role === "OWNER" ||
    role === "ADMIN" ||
    role === "MANAGER" ||
    role === "CASHIER";
  const canConfigure =
    role === "OWNER" || role === "ADMIN" || role === "MANAGER";
  const segment =
    location.pathname.split("/").filter(Boolean)[0] ??
    routeSegments.simpleCashSummary;
  const currentQuery = useCurrentCashRegisterQuery();
  const historyQuery = useCashRegisterHistoryQuery(
    segment === routeSegments.simpleCashHistory,
  );
  const configQuery = useSimpleCashConfigQuery();
  const openMutation = useOpenCashRegisterMutation();
  const entryMutation = useCreateCashRegisterManualEntryMutation();
  const reconciliationMutation = useCreateCashReconciliationMutation();
  const configMutation = useUpdateSimpleCashConfigMutation();
  const session = currentQuery.data ?? null;
  const [opening, setOpening] = useState(false);
  const [configuration, setConfiguration] = useState(false);
  const openingFromLink =
    new URLSearchParams(location.search).get("accion") === "abrir";
  function closeOpening() {
    setOpening(false);
    if (openingFromLink)
      navigate(routePaths.simpleCashSummary, { replace: true });
  }

  const entries = session?.entries ?? [];
  const income = session?.totalIncome ?? 0;
  const expense = session?.expensesTotal ?? 0;
  const digitalIncome = entries
    .filter(
      (item) =>
        item.type === "INCOME" && (item.paymentMethod ?? "CASH") !== "CASH",
    )
    .reduce((sum, item) => sum + item.amount, 0);
  const net = income - expense;
  const reconciliationCount = session?.reconciliations.length ?? 0;
  const requiredCounts = configQuery.data?.reconciliationsPerDay ?? 2;

  async function feedback(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      toast.showSuccess(success);
      return true;
    } catch (reason) {
      toast.showError(reason, "No fue posible completar la operación.");
      return false;
    }
  }

  if (
    currentQuery.isLoading ||
    historyQuery.isLoading ||
    configQuery.isLoading
  ) {
    return (
      <main className={styles.page}>
        <div role="status" className={styles.skeleton}>
          <span>Preparando tu caja…</span>
          <i />
          <i />
          <i />
        </div>
      </main>
    );
  }

  const failedQuery = [currentQuery, historyQuery, configQuery].find(
    (query) => query.isError,
  );
  if (failedQuery) {
    return (
      <main className={styles.page}>
        <section className={styles.empty}>
          <h1>No pudimos cargar Caja sencilla</h1>
          <FieldError
            message={getErrorMessage(
              failedQuery.error,
              "Revisa la conexión y vuelve a intentarlo.",
            )}
          />
          <button
            type="button"
            className={styles.operationButton}
            onClick={() => void failedQuery.refetch()}
          >
            Reintentar
          </button>
        </section>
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
    </>
  );

  if (segment === routeSegments.simpleCashOpening) {
    return (
      <Navigate
        replace
        to={
          canOperate
            ? `${routePaths.simpleCashSummary}?accion=abrir`
            : routePaths.simpleCashSummary
        }
      />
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
          key={segment}
          entries={entries}
          canOperate={canOperate}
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
          canOperate={canOperate}
          requiredCounts={requiredCounts}
          pending={reconciliationMutation.isPending}
          onCreate={(countedCash, notes) => {
            if (!session) return Promise.resolve(false);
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
        <SimpleCashHistory
          key={user?.businessId}
          sessions={historyQuery.data ?? []}
          businessName={user?.businessName ?? "CashGo"}
          expectedCounts={configQuery.data?.reconciliationsPerDay}
          renderDetails={(item) => (
            <div className={styles.drawerStack}>
              <section className={styles.card}>
                <h2>Movimientos</h2>
                <EntriesTable entries={item.entries} />
              </section>
              <section className={styles.card}>
                <h2>Arqueos y responsables</h2>
                <ReconciliationsTable items={item.reconciliations} />
              </section>
            </div>
          )}
        />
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
          {session ? (
            <BalanceValue amount={session.cashExpectedTotal} />
          ) : (
            <strong>—</strong>
          )}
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
              onClick={() => setOpening(true)}
              disabled={Boolean(session) || !canOperate}
            >
              <Banknote size={20} aria-hidden="true" />
              <span>Abrir caja</span>
            </button>
            <button
              type="button"
              className={styles.incomeAction}
              onClick={() =>
                navigate(`${routePaths.simpleCashIncome}?nuevo=ingreso`)
              }
              disabled={!session || !canOperate}
            >
              <ArrowDownLeft size={20} aria-hidden="true" />
              <span>Registrar ingreso</span>
            </button>
            <button
              type="button"
              className={styles.expenseAction}
              onClick={() =>
                navigate(`${routePaths.simpleCashExpense}?nuevo=egreso`)
              }
              disabled={!session || !canOperate}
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
      <SideDrawer
        isOpen={canOperate && (opening || openingFromLink)}
        title="Abrir caja"
        description="Indica cuánto efectivo hay al comenzar la jornada."
        isCloseDisabled={openMutation.isPending}
        onClose={closeOpening}
      >
        <OpeningPanel
          sessionOpen={Boolean(session)}
          pending={openMutation.isPending}
          onOpen={async (amount, note) => {
            if (
              await feedback(
                () =>
                  openMutation.mutateAsync({
                    openingAmount: amount,
                    openingNote: note,
                  }),
                "Caja abierta.",
              )
            )
              closeOpening();
          }}
        />
      </SideDrawer>
      {canConfigure && (
        <div className={styles.sectionFooter}>
          <button
            type="button"
            className={styles.operationButton}
            onClick={() => setConfiguration(true)}
          >
            <Settings2 size={17} aria-hidden="true" /> Configurar arqueos
          </button>
        </div>
      )}
      <SideDrawer
        isOpen={configuration && canConfigure}
        title="Configuración de arqueos"
        isCloseDisabled={configMutation.isPending}
        onClose={() => setConfiguration(false)}
      >
        <ConfigPanel
          activeSession={Boolean(session)}
          config={
            configQuery.data ?? {
              reconciliationsPerDay: 2,
              reconciliationTimes: [],
            }
          }
          pending={configMutation.isPending}
          onSave={async (config) => {
            if (
              await feedback(
                () => configMutation.mutateAsync(config),
                "Configuración de arqueos actualizada.",
              )
            )
              setConfiguration(false);
          }}
        />
      </SideDrawer>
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
  canOperate,
  sessionId,
  pending,
  onCreate,
}: {
  type: CashRegisterEntryType;
  entries: CashRegisterEntry[];
  canOperate: boolean;
  sessionId?: string;
  pending: boolean;
  onCreate: (input: CashRegisterManualEntryInput) => Promise<boolean>;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [tab, setTab] = useState<CashRegisterEntryType | "ALL">(
    type === "EXPENSE" ? "EXPENSE" : "ALL",
  );
  const [entryType, setEntryType] = useState<CashRegisterEntryType>(type);
  const [isCreating, setCreating] = useState(
    new URLSearchParams(location.search).has("nuevo"),
  );
  const [concept, setConcept] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<CashRegisterPaymentMethod>("CASH");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(() => localDateTimeInput());
  const [filterMethod, setFilterMethod] = useState("ALL");
  const [filterDate, setFilterDate] = useState("");
  const filtered = entries.filter(
    (entry) =>
      (tab === "ALL" || entry.type === tab) &&
      (filterMethod === "ALL" ||
        (entry.paymentMethod ?? "CASH") === filterMethod) &&
      (!filterDate ||
        localDateTimeInput(new Date(entry.occurredAt ?? entry.createdAt)).slice(
          0,
          10,
        ) === filterDate),
  );
  const total = (kind: CashRegisterEntryType) =>
    filtered.reduce(
      (sum, entry) =>
        entry.type === kind ? sum + Math.round(entry.amount * 100) : sum,
      0,
    ) / 100;
  const closeEntry = () => {
    setCreating(false);
    if (location.search) navigate(location.pathname, { replace: true });
  };
  return (
    <>
      <div className={styles.operationBar}>
        <div className={styles.tabs} aria-label="Tipo de movimiento">
          {(
            [
              ["ALL", "Todos"],
              ["INCOME", "Ingresos"],
              ["EXPENSE", "Egresos"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {sessionId && canOperate && (
          <div className={styles.operationBar}>
            <button
              className={styles.operationButton}
              type="button"
              onClick={() => {
                setEntryType("INCOME");
                setCreating(true);
              }}
            >
              <ArrowDownLeft size={16} /> Nuevo ingreso
            </button>
            <button
              className={styles.operationButton}
              type="button"
              onClick={() => {
                setEntryType("EXPENSE");
                setCreating(true);
              }}
            >
              <ArrowUpRight size={16} /> Nuevo egreso
            </button>
          </div>
        )}
      </div>
      <section className={styles.metrics}>
        <Metric
          label="Ingresos visibles"
          value={money.format(total("INCOME"))}
          tone="positive"
          icon={ArrowDownLeft}
        />
        <Metric
          label="Egresos visibles"
          value={money.format(total("EXPENSE"))}
          tone="negative"
          icon={ArrowUpRight}
        />
        <Metric
          label="Movimientos registrados"
          value={String(filtered.length)}
          icon={ReceiptText}
        />
      </section>
      {sessionId ? (
        <SideDrawer
          isOpen={isCreating && canOperate}
          isCloseDisabled={pending}
          title={
            entryType === "INCOME" ? "Registrar ingreso" : "Registrar egreso"
          }
          onClose={closeEntry}
        >
          <form
            className={styles.formCard}
            onSubmit={(event) => {
              event.preventDefault();
              void onCreate({
                cashRegisterId: sessionId,
                type: entryType,
                reason: concept,
                amount: Number(amount),
                paymentMethod: method,
                occurredAt: new Date(date).toISOString(),
                notes: notes || undefined,
              }).then((saved) => {
                if (!saved) return;
                setConcept("");
                setAmount("");
                setNotes("");
                setDate(localDateTimeInput());
                closeEntry();
              });
            }}
          >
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
                : entryType === "INCOME"
                  ? "Registrar ingreso"
                  : "Registrar egreso"}
            </button>
          </form>
        </SideDrawer>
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
  canOperate,
  requiredCounts,
  pending,
  onCreate,
}: {
  session: CashRegisterSession | null;
  canOperate: boolean;
  requiredCounts: number;
  pending: boolean;
  onCreate: (count: number, notes?: string) => Promise<boolean>;
}) {
  const [count, setCount] = useState("");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  async function save() {
    if (!(await onCreate(Number(count), notes || undefined))) return;
    setConfirming(false);
    setCount("");
    setNotes("");
  }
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
      {canOperate && (
        <form
          className={styles.formCard}
          onSubmit={(event) => {
            event.preventDefault();
            if (final) setConfirming(true);
            else void save();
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
      )}
      <ConfirmDialog
        isOpen={confirming}
        title="¿Cerrar esta jornada?"
        description="Al confirmar, se guardará el conteo final y la jornada dejará de recibir movimientos."
        confirmLabel="Cerrar jornada"
        tone="warning"
        isSubmitting={pending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
      >
        <p>
          Efectivo contado · <strong>{money.format(Number(count))}</strong>
        </p>
      </ConfirmDialog>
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
            <th>Observaciones</th>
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
              <td>{item.notes || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className={styles.muted}>Todavía no hay arqueos.</p>
  );
}

function ConfigPanel({
  config,
  activeSession,
  pending,
  onSave,
}: {
  config: SimpleCashConfig;
  activeSession: boolean;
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
            .filter(Boolean),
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
            disabled={activeSession}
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
        {activeSession
          ? "Cierra la jornada para cambiar la cantidad de arqueos."
          : "Los horarios son orientativos."}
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
                {entry.notes && <small>{entry.notes}</small>}
                {entry.recordedBy && (
                  <small>Registró · {entry.recordedBy}</small>
                )}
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
        [routeSegments.simpleCashIncome]: "Movimientos de caja",
        [routeSegments.simpleCashExpense]: "Movimientos de caja",
        [routeSegments.simpleCashReconciliations]: "Arqueos de caja",
        [routeSegments.simpleCashHistory]: "Historial de caja",
      } as Record<string, string>
    )[segment] ?? "Resumen de caja"
  );
}
