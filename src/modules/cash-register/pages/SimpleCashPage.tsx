import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChartNoAxesCombined,
  Check,
  ClipboardCheck,
  Clock3,
  CreditCard,
  ListChecks,
  ReceiptText,
  RotateCcw,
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
  useLatestClosedCashRegisterQuery,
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
import { CashDenominationButton } from "@/modules/cash-register/components/CashDenominationDialog";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { getActiveBusinessRole } from "@/modules/auth/utils/get-active-business";
import { SideDrawer } from "@/shared/components/ui/SideDrawer";
import { AppButton } from "@/shared/components/ui/AppButton";
import { RetailPageLayout } from "@/shared/components/retail/RetailPageLayout";
import { MetricCard, type MetricCardTone } from "@/shared/components/ui/MetricCard";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { RetailTableShell } from "@/shared/components/retail/RetailTableShell";
import { WorkspaceBusinessTitle } from "@/shared/components/retail/WorkspaceBusinessTitle";
import workspaceVisual from "@/shared/components/retail/WorkspaceVisual.module.css";
import { SalesPaymentIcon } from "@/modules/sales/components/SalesVisuals";
import { COLLECTED_PAYMENT_METHOD_OPTIONS } from "@/shared/payments/payment-methods";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useToast } from "@/shared/hooks/use-toast";
import { SimpleCashHistory } from "./SimpleCashHistory";
import { cashDay, cashDifference, periodRange } from "../utils/simple-cash-history";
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
const paymentMethods = COLLECTED_PAYMENT_METHOD_OPTIONS;
const movementTypes = [
  { value: "ALL", label: "Todos", icon: ListChecks },
  { value: "INCOME", label: "Ingresos", icon: ArrowDownLeft },
  { value: "EXPENSE", label: "Egresos", icon: ArrowUpRight },
] as const;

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

function CashWorkspaceLayout({
  title,
  isOpen,
  children,
}: {
  title: string;
  isOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <RetailPageLayout
      className={styles.retailPage}
      headerClassName={`${workspaceVisual.hero} ${styles.retailHeader}`}
      bodyClassName={styles.page}
      title={<WorkspaceBusinessTitle>{title}</WorkspaceBusinessTitle>}
      actions={
        isOpen !== undefined ? (
          <span
            className={`${styles.status} ${isOpen ? styles.open : styles.closed}`}
          >
            {isOpen ? "Caja abierta" : "Caja cerrada"}
          </span>
        ) : undefined
      }
    >
      {children}
    </RetailPageLayout>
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
  const isMovements =
    segment === routeSegments.simpleCashIncome ||
    segment === routeSegments.simpleCashExpense;
  const isHistory = segment === routeSegments.simpleCashHistory;
  const currentQuery = useCurrentCashRegisterQuery();
  const historyQuery = useCashRegisterHistoryQuery(isHistory);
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
      <CashWorkspaceLayout title={titleForSegment(segment)}>
        <div role="status" className={styles.skeleton}>
          <span>Preparando tu caja…</span>
          <i />
          <i />
          <i />
        </div>
      </CashWorkspaceLayout>
    );
  }

  const failedQuery = [currentQuery, historyQuery, configQuery].find(
    (query) => query.isError,
  );
  if (failedQuery) {
    return (
      <CashWorkspaceLayout title={titleForSegment(segment)}>
        <section className={styles.empty}>
          <h2>No pudimos cargar Caja sencilla</h2>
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
      </CashWorkspaceLayout>
    );
  }

  const workspaceTitle = titleForSegment(segment);
  const openingDrawer = (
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

  if (isMovements) {
    const type: CashRegisterEntryType =
      segment === routeSegments.simpleCashIncome ? "INCOME" : "EXPENSE";
    return (
      <CashWorkspaceLayout title={workspaceTitle} isOpen={Boolean(session)}>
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
              input.type === "INCOME"
                ? "Ingreso registrado."
                : "Egreso registrado.",
            )
          }
        />
      </CashWorkspaceLayout>
    );
  }

  if (segment === routeSegments.simpleCashReconciliations) {
    return (
      <CashWorkspaceLayout title={workspaceTitle} isOpen={Boolean(session)}>
        {session ? (
          <ReconciliationPanel
            key={session.id}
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
        ) : (
          <ClosedCashPanel
            canOperate={canOperate}
            requiredCounts={requiredCounts}
            onOpen={() => setOpening(true)}
          />
        )}
        {openingDrawer}
      </CashWorkspaceLayout>
    );
  }

  if (isHistory) {
    return (
      <CashWorkspaceLayout title={workspaceTitle} isOpen={Boolean(session)}>
        <SimpleCashHistory
          key={user?.businessId}
          sessions={historyQuery.data ?? []}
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
      </CashWorkspaceLayout>
    );
  }

  return (
    <CashWorkspaceLayout title={workspaceTitle} isOpen={Boolean(session)}>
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
          tone="success"
        />
        <Metric
          label="Egresos del día"
          icon={ArrowUpRight}
          value={money.format(expense)}
          tone="alert"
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
          tone={net >= 0 ? "success" : "alert"}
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
      <RetailTableShell
        className={styles.retailTable}
        title={
          <span className={styles.sectionTitle}>
            <ReceiptText aria-hidden="true" /> Últimos movimientos
          </span>
        }
        action={
          <Link className={styles.textLink} to={routePaths.simpleCashHistory}>
            Ver historial <ArrowRight size={16} aria-hidden="true" />
          </Link>
        }
      >
        <EntriesTable entries={entries.slice(0, 8)} />
      </RetailTableShell>
      {openingDrawer}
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
    </CashWorkspaceLayout>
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
      <CashDenominationButton disabled={pending} onApply={value => setAmount(String(value))} />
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
  const entryFormId = useId();
  const amountInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (isCreating) amountInput.current?.focus();
  }, [isCreating]);
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState(() => localDateTimeInput());
  const [filterMethod, setFilterMethod] = useState("ALL");
  const [filterDate, setFilterDate] = useState(() => cashDay(new Date()));
  const dateFilterId = useId();
  const now = new Date();
  const dateShortcuts = [
    { label: "Hoy", value: periodRange("today", now).from },
    { label: "Ayer", value: periodRange("yesterday", now).from },
  ];
  const hasFilters = tab !== "ALL" || filterMethod !== "ALL" || filterDate !== "";
  const clearFilters = () => {
    setTab("ALL");
    setFilterDate("");
    setFilterMethod("ALL");
  };
  const filtered = entries.filter(
    (entry) =>
      (tab === "ALL" || entry.type === tab) &&
      (filterMethod === "ALL" ||
        (entry.paymentMethod ?? "CASH") === filterMethod) &&
      (!filterDate || cashDay(entry.occurredAt ?? entry.createdAt) === filterDate),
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
            <ArrowDownLeft size={16} aria-hidden="true" /> Nuevo ingreso
          </button>
          <button
            className={styles.operationButton}
            type="button"
            onClick={() => {
              setEntryType("EXPENSE");
              setCreating(true);
            }}
          >
            <ArrowUpRight size={16} aria-hidden="true" /> Nuevo egreso
          </button>
        </div>
      )}
      <section
        className={`${styles.metrics} ${styles.movementMetrics}`}
        aria-label="Totales de los movimientos visibles"
      >
        <Metric
          label="Ingresos visibles"
          value={money.format(total("INCOME"))}
          tone="success"
          icon={ArrowDownLeft}
        />
        <Metric
          label="Egresos visibles"
          value={money.format(total("EXPENSE"))}
          tone="alert"
          icon={ArrowUpRight}
        />
        <Metric
          label="Movimientos visibles"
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
          footer={
            <AppButton
              type="submit"
              form={entryFormId}
              isLoading={pending}
              loadingLabel="Guardando…"
              fullWidth
              startIcon={<Check aria-hidden="true" size={18} />}
            >
              {entryType === "INCOME"
                ? "Registrar ingreso"
                : "Registrar egreso"}
            </AppButton>
          }
        >
          <form
            id={entryFormId}
            className={`${styles.formCard} ${styles.movementForm}`}
            onSubmit={(event) => {
              event.preventDefault();
              void onCreate({
                cashRegisterId: sessionId,
                type: entryType,
                reason: concept.trim() || undefined,
                amount: Number(amount),
                paymentMethod: method,
                occurredAt: new Date(date).toISOString(),
                notes: notes || undefined,
              }).then((saved) => {
                if (!saved) return;
                setConcept("");
                setAmount("");
                setMethod("CASH");
                setNotes("");
                setDate(localDateTimeInput());
                closeEntry();
              });
            }}
          >
            <div className={styles.amountPanel}>
              <label>
                Valor
                <input
                  ref={amountInput}
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
            </div>
            <div className={styles.formGrid}>
              <label>
                Concepto (opcional)
                <input
                  minLength={3}
                  maxLength={255}
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                />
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
            <fieldset className={styles.paymentFieldset}>
              <legend>Medio de pago</legend>
              <div className={styles.paymentGrid}>
                {paymentMethods.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={styles.paymentChoice}
                    aria-pressed={method === option.value}
                    onClick={() => setMethod(option.value)}
                  >
                    <SalesPaymentIcon method={option.value} />
                    <span>{option.label}</span>
                    {method === option.value && (
                      <Check
                        className={styles.paymentCheck}
                        size={13}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                ))}
              </div>
            </fieldset>
            <label>
              Observaciones (opcional)
              <textarea
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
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
      <RetailTableShell
        className={`${styles.retailTable} ${styles.movementTable}`}
        toolbar={
          <div
            className={styles.filters}
            role="group"
            aria-label="Filtros de movimientos"
          >
            <fieldset className={styles.filterField}>
              <legend>Tipo de movimiento</legend>
              <div className={styles.movementTypes}>
                {movementTypes.map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={tab === value}
                    onClick={() => setTab(value)}
                  >
                    <Icon size={15} aria-hidden="true" />
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className={styles.filterField}>
              <legend>
                <label htmlFor={dateFilterId}>Fecha</label>
              </legend>
              <div className={styles.filterDate}>
                <input
                  id={dateFilterId}
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                />
                <div
                  className={styles.dateShortcuts}
                  role="group"
                  aria-label="Fechas rápidas"
                >
                  {dateShortcuts.map(({ label, value }) => (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={filterDate === value}
                      onClick={() =>
                        setFilterDate(filterDate === value ? "" : value)
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </fieldset>
            <label className={styles.filterField}>
              <span className={styles.filterLabel}>Medio de pago</span>
              <SearchableSelect
                aria-label="Medio de pago"
                value={filterMethod}
                onChange={(e) => setFilterMethod(e.target.value)}
              >
                <option value="ALL">Todos los medios</option>
                {paymentMethods.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <AppButton
              className={styles.resetFilters}
              size="sm"
              variant="ghost"
              onClick={clearFilters}
              disabled={!hasFilters}
              startIcon={<RotateCcw aria-hidden="true" />}
            >
              Limpiar filtros
            </AppButton>
          </div>
        }
      >
        <EntriesTable
          entries={filtered}
          emptyMessage={
            hasFilters && entries.length > 0
              ? "No hay movimientos que coincidan con estos filtros."
              : undefined
          }
        />
      </RetailTableShell>
    </>
  );
}

function ClosedCashPanel({
  canOperate,
  requiredCounts,
  onOpen,
}: {
  canOperate: boolean;
  requiredCounts: number;
  onOpen: () => void;
}) {
  const latest = useLatestClosedCashRegisterQuery(true);
  const session = latest.data;
  const final = session?.reconciliations.find((item) => item.type === "FINAL");
  const counted = final?.countedCash ?? session?.closingAmount ?? null;
  const difference = session ? cashDifference(session) : null;
  const result =
    difference === null
      ? "Sin diferencia registrada"
      : difference === 0
        ? "Caja cuadrada"
        : difference < 0
          ? "Faltante al cierre"
          : "Sobrante al cierre";

  return (
    <>
      <div className={styles.closedWorkspace}>
        <section
          className={`${styles.card} ${styles.lastClose}`}
          aria-label="Último cierre"
        >
          <div className={styles.cardHeader}>
            <h2 className={styles.sectionTitle}>
              <ClipboardCheck aria-hidden="true" /> Último cierre
            </h2>
            {session && (
              <span className={styles.countBadge}>
                {session.reconciliations.length}{" "}
                {session.reconciliations.length === 1 ? "arqueo" : "arqueos"}
              </span>
            )}
          </div>
          {latest.isLoading ? (
            <p className={styles.muted} role="status">
              Consultando el último cierre…
            </p>
          ) : latest.isError ? (
            <>
              <FieldError
                message={getErrorMessage(
                  latest.error,
                  "No se pudo consultar el último cierre.",
                )}
              />
              <AppButton
                variant="outline"
                onClick={() => void latest.refetch()}
              >
                Reintentar
              </AppButton>
            </>
          ) : session ? (
            <>
              <p className={styles.muted}>
                {session.closedAt
                  ? dateTime.format(new Date(session.closedAt))
                  : "Sin fecha de cierre"}
                {" · "}
                {final?.performedByUserName ??
                  session.responsibleUserName ??
                  "Sin responsable registrado"}
              </p>
              <dl className={styles.closeFigures}>
                <div>
                  <dt>Efectivo esperado</dt>
                  <dd>
                    {money.format(
                      final?.expectedCash ?? session.cashExpectedTotal,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Efectivo contado</dt>
                  <dd>
                    {counted === null ? "—" : money.format(counted)}
                  </dd>
                </div>
                <div
                  data-result={
                    difference === null
                      ? "pending"
                      : difference === 0
                        ? "match"
                        : difference < 0
                          ? "short"
                          : "over"
                  }
                >
                  <dt>{result}</dt>
                  <dd>
                    {difference === null
                      ? "—"
                      : money.format(Math.abs(difference))}
                  </dd>
                </div>
              </dl>
              {session.closingNote && (
                <p className={styles.closeNote}>
                  <strong>Observación del cierre</strong> {session.closingNote}
                </p>
              )}
            </>
          ) : (
            <div className={styles.tableEmpty}>
              <Clock3 size={26} aria-hidden="true" />
              <p className={styles.muted}>
                El primer cierre aparecerá aquí cuando termines una jornada.
              </p>
            </div>
          )}
        </section>
        <section className={`${styles.card} ${styles.nextShift}`}>
          <span className={styles.countSummaryIcon}>
            <Wallet size={22} aria-hidden="true" />
          </span>
          <h2>{canOperate ? "Siguiente jornada" : "Consulta de jornadas"}</h2>
          <p className={styles.muted}>
            {canOperate
              ? "Abre caja e indica el efectivo con el que empiezas."
              : "Consulta los cierres y movimientos de las jornadas anteriores."}
          </p>
          {canOperate && (
            <p className={styles.shiftPlan}>
              <ListChecks size={16} aria-hidden="true" /> {requiredCounts}{" "}
              {requiredCounts === 1
                ? "arqueo programado"
                : "arqueos programados"}
            </p>
          )}
          <div className={styles.closedActions}>
            {canOperate && (
              <AppButton
                onClick={onOpen}
                startIcon={<Banknote size={18} aria-hidden="true" />}
              >
                Abrir caja
              </AppButton>
            )}
            <Link className={styles.textLink} to={routePaths.simpleCashHistory}>
              Ver historial <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
      {session && (
        <RetailTableShell
          className={styles.retailTable}
          title={
            <span className={styles.sectionTitle}>
              <Clock3 aria-hidden="true" /> Arqueos del último cierre
            </span>
          }
        >
          <ReconciliationsTable items={session.reconciliations} />
        </RetailTableShell>
      )}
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
  session: CashRegisterSession;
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
  const next = session.reconciliations.length + 1;
  const final = next === requiredCounts;
  const difference =
    count === ""
      ? null
      : Math.round((Number(count) - session.cashExpectedTotal) * 100) / 100;
  const result =
    difference === null
      ? "pending"
      : difference === 0
        ? "match"
        : difference < 0
          ? "short"
          : "over";
  return (
    <>
      <div className={styles.countWorkspace}>
        <aside className={styles.countSidebar} aria-label="Estado del arqueo">
          <div className={styles.countSummary}>
            <span className={styles.countSummaryIcon}>
              <Wallet size={22} aria-hidden="true" />
            </span>
            <h2>Efectivo esperado</h2>
            <strong>{money.format(session.cashExpectedTotal)}</strong>
            <p>
              Desde la apertura · {dateTime.format(new Date(session.openedAt))}
            </p>
          </div>
          <section className={`${styles.card} ${styles.countProgress}`}>
            <div className={styles.cardHeader}>
              <h2 className={styles.sectionTitle}>
                <ListChecks aria-hidden="true" /> Avance de la jornada
              </h2>
              <span className={styles.countBadge}>
                {session.reconciliations.length} de {requiredCounts}
              </span>
            </div>
            <ol className={styles.countSteps}>
              {Array.from({ length: requiredCounts }, (_, index) => {
                const position = index + 1;
                const saved = session.reconciliations.find(
                  (entry) => entry.sequence === position,
                );
                const isCurrent = position === next;
                return (
                  <li
                    key={position}
                    aria-current={isCurrent ? "step" : undefined}
                    data-complete={Boolean(saved)}
                  >
                    <span className={styles.stepIcon} aria-hidden="true">
                      {saved ? <Check size={15} /> : position}
                    </span>
                    <div>
                      <strong>
                        {position === requiredCounts
                          ? "Arqueo de cierre"
                          : `Arqueo parcial ${position}`}
                      </strong>
                      <small>
                        {saved
                          ? dateTime.format(new Date(saved.performedAt))
                          : isCurrent
                            ? "Siguiente conteo"
                            : "Pendiente"}
                      </small>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
        {canOperate && (
          <form
            className={`${styles.formCard} ${styles.countForm}`}
            onSubmit={(event) => {
              event.preventDefault();
              if (final) setConfirming(true);
              else void save();
            }}
          >
            <header className={styles.countFormHeader}>
              <span className={styles.metricIcon}>
                <ClipboardCheck size={19} aria-hidden="true" />
              </span>
              <div>
                <h2>{final ? "Arqueo de cierre" : "Contar efectivo"}</h2>
                <p>
                  {final
                    ? "Este conteo cierra la jornada."
                    : "La caja sigue abierta después de este conteo."}
                </p>
              </div>
            </header>
            <label className={styles.countInput}>
              Efectivo contado
              <span className={styles.countCurrency}>
                <span aria-hidden="true">$</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0"
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                />
              </span>
            </label>
            <CashDenominationButton
              expectedAmount={session.cashExpectedTotal}
              draftScope={`shift:${session.id}:count:${next}`}
              disabled={pending}
              onApply={value => setCount(String(value))}
            />
            <div
              className={styles.countResult}
              data-result={result}
              aria-live="polite"
            >
              <span>
                {result === "match"
                  ? "El efectivo cuadra"
                  : result === "short"
                    ? "Faltante"
                    : result === "over"
                      ? "Sobrante"
                      : "Diferencia del conteo"}
              </span>
              <strong>
                {difference === null ? "—" : money.format(Math.abs(difference))}
              </strong>
            </div>
            <label>
              Observaciones (opcional)
              <textarea
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <div className={styles.countActions}>
              <AppButton
                type="submit"
                variant={final ? "warning" : "primary"}
                isLoading={pending}
                loadingLabel="Registrando…"
                startIcon={<ClipboardCheck size={18} aria-hidden="true" />}
              >
                {final ? "Confirmar y cerrar caja" : "Guardar arqueo parcial"}
              </AppButton>
            </div>
          </form>
        )}
      </div>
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
      <RetailTableShell
        className={styles.retailTable}
        title={
          <span className={styles.sectionTitle}>
            <Clock3 aria-hidden="true" /> Arqueos de esta jornada
          </span>
        }
      >
        <ReconciliationsTable items={session.reconciliations} />
      </RetailTableShell>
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
    <div className={styles.tableEmpty}>
      <ClipboardCheck size={24} aria-hidden="true" />
      <p className={styles.muted}>Los conteos guardados aparecerán aquí.</p>
    </div>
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
  icon: Icon,
  progress,
}: {
  label: string;
  value: string;
  tone?: MetricCardTone;
  icon?: LucideIcon;
  progress?: number;
}) {
  return (
    <MetricCard
      density="compact"
      label={label}
      value={value}
      icon={Icon ? <Icon size={17} aria-hidden="true" /> : undefined}
      tone={tone}
      hint={
        progress !== undefined ? (
          <progress
            className={styles.progress}
            max={1}
            value={progress}
            aria-label="Progreso de arqueos"
          />
        ) : undefined
      }
    />
  );
}
function EntriesTable({
  entries,
  emptyMessage = "No hay movimientos para mostrar.",
}: {
  entries: CashRegisterEntry[];
  emptyMessage?: string;
}) {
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
      <p className={styles.muted}>{emptyMessage}</p>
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
