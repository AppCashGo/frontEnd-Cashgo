import { MovementDetailDrawer } from "@/modules/cash-register/components/MovementDetailDrawer";
import { MovementSkeleton, MovementsFinanceOverview } from "@/modules/cash-register/components/MovementsFinanceOverview";
import { movementCashAmount } from "@/modules/cash-register/utils/movement-flow";
import { WorkspaceBusinessTitle } from "@/shared/components/retail/WorkspaceBusinessTitle";
import workspaceVisual from "@/shared/components/retail/WorkspaceVisual.module.css";
import { SearchableSelect } from "@/shared/components/ui/SearchableSelect";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  Calculator,
  BarChart3,
  Calendar,
  Clock3,
  History,
  LockKeyhole,
  CircleDollarSign,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  HandCoins,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
  TrendingUp,
  Vault,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ReceiptText,
  Plus,
  X,
} from "lucide-react";
import { CashDenominationDialog, useCashCountDraft } from "@/modules/cash-register/components/CashDenominationDialog";
import { CashRegisterSummaryPanel } from "@/modules/cash-register/components/CashRegisterSummaryPanel";
import { CashRegisterHistoryList } from "@/modules/cash-register/components/CashRegisterHistoryList";
import { CashRegisterOperatorAvatar } from "@/modules/cash-register/components/CashRegisterOperatorAvatar";
import { CashRegisterRetailDrawer } from "@/modules/cash-register/components/CashRegisterRetailDrawer";
import { CashRegisterRetailTransactionsTable } from "@/modules/cash-register/components/CashRegisterRetailTransactionsTable";
import {
  CashRegisterTransferHistoryTable,
  type CashRegisterTransferHistoryItem,
} from "@/modules/cash-register/components/CashRegisterTransferHistoryTable";
import {
  MovementCreateDrawer,
  type MovementCreateInput,
  type MovementCreateKind,
} from "@/modules/cash-register/components/MovementCreateDrawer";
import {
  CashRegisterSessionDrawer,
  type CashRegisterDrawerMode,
  type CashRegisterManagementSection,
} from "@/modules/cash-register/components/CashRegisterSessionDrawer";
import {
  useCashRegisterAssigneesQuery,
  useAdjustReserveBalanceMutation,
  useCashRegisterHistoryQuery,
  useCloseCashRegisterMutation,
  useCreateCashRegisterManualEntryMutation,
  useCreatePaymentMethodTransferMutation,
  useCreateReserveTransferMutation,
  useCurrentCashRegisterQuery,
  useDownloadCashRegisterReportMutation,
  useDownloadMovementsReportMutation,
  useMovementsOverviewQuery,
  useOpenCashRegisterMutation,
  useReserveSummaryQuery,
} from "@/modules/cash-register/hooks/use-cash-register-query";
import type {
  CashRegisterEntryType,
  CashRegisterPaymentMethod,
  CashRegisterReportDownloadInput,
  CloseCashRegisterInput,
  MovementLedgerItem,
  OpenCashRegisterInput,
} from "@/modules/cash-register/types/cash-register";
import {
  formatCashRegisterCurrency,
  formatCashRegisterDateTime,
  getPaymentMethodLabel,
} from "@/modules/cash-register/utils/format-cash-register";
import { useCustomersQuery } from "@/modules/customers/hooks/use-customers-query";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { getActiveBusinessRole } from "@/modules/auth/utils/get-active-business";
import { getUserRoleLabel, isTeamManagementRole } from "@/shared/constants/user-roles";
import { useEmployeesQuery } from "@/modules/employees/hooks/use-employees-query";
import { useCreateExpenseMutation } from "@/modules/expenses/hooks/use-expenses-query";
import { SalesHistoryDrawer } from "@/modules/sales/components/SalesHistoryDrawer";
import {
  useCreateSaleMutation,
  useSalesQuery,
} from "@/modules/sales/hooks/use-create-sale-mutation";
import { useBusinessSettingsQuery } from "@/modules/settings/hooks/use-settings-query";
import { useSuppliersQuery } from "@/modules/suppliers/hooks/use-suppliers-query";
import { OwnerLoansPanel } from "@/modules/owner-loans/components/OwnerLoansPanel";
import {
  useCreateOwnerLoanMutation,
  useCreateOwnerLoanPaymentMutation,
  useOwnerLoansQuery,
} from "@/modules/owner-loans/hooks/use-owner-loans-query";
import { AppIcon } from "@/shared/components/icons/AppIcon";
import { COLLECTED_PAYMENT_METHOD_OPTIONS } from "@/shared/payments/payment-methods";
import {
  playWorkspaceSound,
  prepareWorkspaceSound,
} from "@/shared/hooks/use-workspace-sound";
import { RetailEmptyState } from "@/shared/components/retail/RetailEmptyState";
import { RetailPageLayout } from "@/shared/components/retail/RetailPageLayout";
import { resolveApiAssetUrl } from "@/shared/services/api-client";
import {
  toDateInputValue,
  toDateOnlyRequestDate,
  toOperationDateTime,
} from "@/shared/utils/date-input";
import { downloadCsvAsWorkbook } from "@/shared/utils/download-workbook";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { joinClassNames } from "@/shared/utils/join-class-names";
import { routePaths } from "@/routes/route-paths";
import styles from "./CashRegisterRetailPage.module.css";

type LedgerTab =
  | "all"
  | "income"
  | "expenses"
  | "receivables"
  | "payables"
  | "transfers";
type PeriodOption = "daily" | "weekly" | "monthly" | "custom";
type SelectionDrawerType = "employees" | "customers" | "suppliers";
type ReportStep = "menu" | "balance" | "debts";

type FilterOption = {
  id: string;
  label: string;
};

type SelectorItem = {
  id: string;
  title: string;
  description?: string;
};

const paymentFilterOptions: Array<
  FilterOption & { methods: CashRegisterPaymentMethod[] }
> = [
  ...COLLECTED_PAYMENT_METHOD_OPTIONS.map(({ value, label }) => ({
    id: value,
    label,
    methods: [value as CashRegisterPaymentMethod],
  })),
];

const saleOriginOptions: FilterOption[] = [
  { id: "TABLE", label: "Mesa" },
  { id: "COUNTER", label: "Mostrador" },
  { id: "OWN_DELIVERY", label: "Domicilio propio" },
  { id: "RAPPI", label: "Domicilio Rappi" },
  { id: "DIDI", label: "Domicilio Didi" },
];

const ledgerTabs: Array<{ id: LedgerTab; label: string; Icon: typeof Wallet }> = [
  { id: "all", label: "Todos", Icon: Wallet },
  { id: "income", label: "Ingresos", Icon: ArrowDownLeft },
  { id: "expenses", label: "Egresos", Icon: ArrowUpRight },
  { id: "receivables", label: "Por cobrar", Icon: HandCoins },
  { id: "payables", label: "Por pagar", Icon: ReceiptText },
  { id: "transfers", label: "Transferencias", Icon: ArrowLeftRight },
];

const shiftOperations = [
  { section: "movement", label: "Ingreso o retiro", detail: "Registra efectivo que entra o sale.", Icon: Banknote },
  { section: "transfer", label: "Traslado entre medios", detail: "Ej. pasar efectivo a Nequi.", Icon: ArrowLeftRight },
  { section: "reserve", label: "Gestionar reserva", detail: "Guarda dinero o devuélvelo a caja.", Icon: Vault },
] as const;

function addDays(date: Date, days: number) {
  const nextDate = new Date(date);

  nextDate.setDate(nextDate.getDate() + days);

  return nextDate;
}

function toIsoDate(date: Date) {
  return toDateInputValue(date);
}

function getPeriodRange(selectedDate: string, period: PeriodOption) {
  const anchorDate = selectedDate ? new Date(`${selectedDate}T00:00:00`) : new Date();

  if (period === "weekly") {
    const dayIndex = anchorDate.getDay() === 0 ? 6 : anchorDate.getDay() - 1;
    const from = addDays(anchorDate, -dayIndex);
    const to = addDays(from, 6);

    return {
      from: toIsoDate(from),
      to: toIsoDate(to),
    };
  }

  if (period === "monthly") {
    const from = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    const to = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 0);

    return {
      from: toIsoDate(from),
      to: toIsoDate(to),
    };
  }

  return {
    from: toIsoDate(anchorDate),
    to: toIsoDate(anchorDate),
  };
}

function formatPeriodLabel(from: string, to: string, period: PeriodOption) {
  if (period === "monthly") {
    return new Intl.DateTimeFormat("es-CO", {
      month: "short",
      year: "numeric",
    }).format(new Date(`${from}T00:00:00`));
  }

  if (from === to) {
    return new Intl.DateTimeFormat("es-CO", { dateStyle: "short" }).format(new Date(`${from}T00:00:00`));
  }

  const formatter = new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
  });

  return `${formatter.format(new Date(`${from}T00:00:00`))} | ${formatter.format(
    new Date(`${to}T00:00:00`),
  )}`;
}

function getServerType(activeLedgerTab: LedgerTab): "ALL" | CashRegisterEntryType {
  if (activeLedgerTab === "expenses") {
    return "EXPENSE";
  }

  if (activeLedgerTab === "income") {
    return "INCOME";
  }

  return "ALL";
}

function matchesLedgerTab(transaction: MovementLedgerItem, activeLedgerTab: LedgerTab) {
  if (activeLedgerTab === "all") return true;
  if (activeLedgerTab === "income" || activeLedgerTab === "expenses") {
    return transaction.direction === (activeLedgerTab === "income" ? "IN" : "OUT") && movementCashAmount(transaction) !== null;
  }

  if (activeLedgerTab === "receivables") {
    return (
      transaction.source === "DEBT_PAYMENT" ||
      transaction.status === "PENDING_PAYMENT" ||
      transaction.status === "PARTIALLY_PAID"
    );
  }

  if (activeLedgerTab === "transfers") {
    return false;
  }

  return (
    (transaction.direction === "OUT" && transaction.status === "PENDING") ||
    (transaction.source === "OWNER_LOAN" && transaction.status === "ACTIVE")
  );
}

function getTransactionText(transaction: MovementLedgerItem) {
  return [
    transaction.source,
    transaction.kind,
    transaction.concept,
    transaction.details,
    transaction.userName,
    transaction.productName,
    ...(transaction.productNames ?? []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function matchesSaleOrigin(transaction: MovementLedgerItem, originId: string) {
  const text = getTransactionText(transaction);

  switch (originId) {
    case "TABLE":
      return text.includes("mesa");
    case "COUNTER":
      return (
        text.includes("mostrador") ||
        (transaction.source === "SALE" &&
          !text.includes("mesa") &&
          !text.includes("domicilio") &&
          !text.includes("rappi") &&
          !text.includes("didi"))
      );
    case "OWN_DELIVERY":
      return text.includes("domicilio") || text.includes("delivery");
    case "RAPPI":
      return text.includes("rappi");
    case "DIDI":
      return text.includes("didi");
    default:
      return true;
  }
}

function matchesPaymentFilter(
  transaction: MovementLedgerItem,
  selectedPaymentFilters: string[],
) {
  if (selectedPaymentFilters.length === 0) {
    return true;
  }

  const transactionMethods = transaction.paymentMethods?.length
    ? transaction.paymentMethods
    : transaction.paymentMethod
      ? [transaction.paymentMethod]
      : [];

  if (transactionMethods.length === 0) {
    return false;
  }

  return selectedPaymentFilters.some((filterId) => {
    const filter = paymentFilterOptions.find((option) => option.id === filterId);

    return transactionMethods.some((method) =>
      filter?.methods.includes(method as CashRegisterPaymentMethod),
    );
  });
}

function toggleArrayValue(values: string[], value: string) {
  return values.includes(value)
    ? values.filter((currentValue) => currentValue !== value)
    : [...values, value];
}

function formatSelectedCount(count: number, emptyLabel: string) {
  if (count === 0) {
    return emptyLabel;
  }

  if (count === 1) {
    return "1 seleccionado";
  }

  return `${count} seleccionados`;
}

function SummaryCard({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: string;
  tone?: "balance" | "sales" | "expenses" | "neutral";
}) {
  const Icon =
    tone === "balance" ? TrendingUp : tone === "expenses" ? Wallet : CircleDollarSign;

  return (
    <article className={styles.summaryCard} data-tone={tone}>
      <span className={joinClassNames(styles.summaryIcon, styles[`summaryIcon_${tone}`])}>
        <Icon aria-hidden="true" />
      </span>
      <div>
        <p className={styles.summaryLabel}>{label}</p>
        <strong className={styles.summaryValue}>{value}</strong>
      </div>
    </article>
  );
}

function FilterChips({
  options,
  selectedValues,
  onToggle,
}: {
  options: FilterOption[];
  selectedValues: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className={styles.chipGrid}>
      {options.map((option) => (
        <button
          className={joinClassNames(
            styles.filterChip,
            selectedValues.includes(option.id) && styles.filterChipActive,
          )}
          key={option.id}
          type="button"
          onClick={() => onToggle(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function MovementFiltersDrawer({
  isOpen,
  selectedPaymentFilters,
  selectedSaleOrigins,
  selectedEmployees,
  selectedCustomers,
  selectedSuppliers,
  onClose,
  onOpenSelector,
  onClear,
  onConfirm,
  onTogglePaymentFilter,
  onToggleSaleOrigin,
}: {
  isOpen: boolean;
  selectedPaymentFilters: string[];
  selectedSaleOrigins: string[];
  selectedEmployees: string[];
  selectedCustomers: string[];
  selectedSuppliers: string[];
  onClose: () => void;
  onOpenSelector: (type: SelectionDrawerType) => void;
  onClear: () => void;
  onConfirm: () => void;
  onTogglePaymentFilter: (value: string) => void;
  onToggleSaleOrigin: (value: string) => void;
}) {
  return (
    <CashRegisterRetailDrawer
      isOpen={isOpen}
      title="Filtros"
      onClose={onClose}
      footer={
        <div className={styles.drawerActions}>
          <button className={styles.linkButton} type="button" onClick={onClear}>
            Limpiar filtros
          </button>
          <button className={styles.drawerPrimaryButton} type="button" onClick={onConfirm}>
            Filtrar
          </button>
        </div>
      }
    >
      <div className={styles.drawerStack}>
        <section className={styles.drawerSection}>
          <h4 className={styles.drawerSectionTitle}>Métodos de pago</h4>
          <FilterChips
            options={paymentFilterOptions}
            selectedValues={selectedPaymentFilters}
            onToggle={onTogglePaymentFilter}
          />
        </section>

        <section className={styles.drawerSection}>
          <h4 className={styles.drawerSectionTitle}>Origen de la venta</h4>
          <FilterChips
            options={saleOriginOptions}
            selectedValues={selectedSaleOrigins}
            onToggle={onToggleSaleOrigin}
          />
        </section>

        <button
          className={styles.selectorRow}
          type="button"
          onClick={() => onOpenSelector("employees")}
        >
          <span className={styles.selectorIcon}>
            <AppIcon name="employees" />
          </span>
          <span>
            <strong>Empleados</strong>
            <small>{formatSelectedCount(selectedEmployees.length, "Todos los empleados")}</small>
          </span>
          <span className={styles.selectorChevron}>›</span>
        </button>

        <button
          className={styles.selectorRow}
          type="button"
          onClick={() => onOpenSelector("customers")}
        >
          <span className={styles.selectorIcon}>
            <AppIcon name="customers" />
          </span>
          <span>
            <strong>Clientes</strong>
            <small>{formatSelectedCount(selectedCustomers.length, "Todos los clientes")}</small>
          </span>
          <span className={styles.selectorChevron}>›</span>
        </button>

        <button
          className={styles.selectorRow}
          type="button"
          onClick={() => onOpenSelector("suppliers")}
        >
          <span className={styles.selectorIcon}>
            <AppIcon name="suppliers" />
          </span>
          <span>
            <strong>Proveedores</strong>
            <small>{formatSelectedCount(selectedSuppliers.length, "Todos los proveedores")}</small>
          </span>
          <span className={styles.selectorChevron}>›</span>
        </button>
      </div>
    </CashRegisterRetailDrawer>
  );
}

function SelectionDrawer({
  isOpen,
  title,
  searchPlaceholder,
  items,
  selectedIds,
  onBack,
  onConfirm,
  onToggle,
}: {
  isOpen: boolean;
  title: string;
  searchPlaceholder: string;
  items: SelectorItem[];
  selectedIds: string[];
  onBack: () => void;
  onConfirm: () => void;
  onToggle: (itemId: string) => void;
}) {
  const [searchValue, setSearchValue] = useState("");
  const filteredItems = useMemo(() => {
    const normalizedSearchValue = searchValue.trim().toLowerCase();

    if (!normalizedSearchValue) {
      return items;
    }

    return items.filter((item) =>
      [item.title, item.description]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(normalizedSearchValue),
    );
  }, [items, searchValue]);

  useEffect(() => {
    if (isOpen) {
      setSearchValue("");
    }
  }, [isOpen]);

  return (
    <CashRegisterRetailDrawer
      isOpen={isOpen}
      title={title}
      onClose={onBack}
      footer={
        <button className={styles.drawerPrimaryButton} type="button" onClick={onConfirm}>
          Confirmar
        </button>
      }
    >
      <div className={styles.drawerStack}>
        <button className={styles.backButton} type="button" onClick={onBack}>
          ← Volver a filtros
        </button>

        <label className={styles.drawerSearch}>
          <span>Buscar</span>
          <input
            placeholder={searchPlaceholder}
            type="search"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
          />
        </label>

        <div className={styles.selectionList}>
          {filteredItems.map((item) => (
            <label className={styles.selectionItem} key={item.id}>
              <input
                checked={selectedIds.includes(item.id)}
                type="checkbox"
                onChange={() => onToggle(item.id)}
              />
              <span>
                <strong>{item.title}</strong>
                {item.description ? <small>{item.description}</small> : null}
              </span>
            </label>
          ))}
        </div>
      </div>
    </CashRegisterRetailDrawer>
  );
}

function ReportsDrawer({
  isOpen,
  reportStep,
  isSubmitting,
  onClose,
  onDownloadBalance,
  onDownloadDebts,
  onPrintReport,
  onSelectStep,
  periodLabel,
}: {
  isOpen: boolean;
  reportStep: ReportStep;
  isSubmitting: boolean;
  onClose: () => void;
  onDownloadBalance: () => Promise<void>;
  onDownloadDebts: () => Promise<void>;
  onPrintReport: () => void;
  onSelectStep: (step: ReportStep) => void;
  periodLabel: string;
}) {
  const [downloadError, setDownloadError] = useState<string | null>(null);
  useEffect(() => setDownloadError(null), [isOpen, reportStep]);

  async function exportReport() {
    setDownloadError(null);
    try {
      await (reportStep === "balance" ? onDownloadBalance() : onDownloadDebts());
    } catch (error) {
      setDownloadError(getErrorMessage(error, "No pudimos descargar el reporte."));
    }
  }

  return (
    <CashRegisterRetailDrawer
      isOpen={isOpen}
      title={reportStep === "menu" ? "Descargar reporte" : reportStep === "balance" ? "Reporte de balance" : "Reporte de deudas"}
      description={
        reportStep === "menu"
          ? "Elige el tipo de reporte que quieres descargar."
          : undefined
      }
      onClose={onClose}
    >
      {reportStep === "menu" ? (
        <div className={styles.reportOptions}>
          <div className={styles.reportIntro}>
            <span className={styles.reportIntroIcon}>
              <Sparkles />
            </span>
            <span>
              <strong>Convierte tus movimientos en decisiones</strong>
              <small>Reportes listos para analizar, compartir o archivar.</small>
            </span>
          </div>

          <button
            className={joinClassNames(styles.reportOption, styles.reportOptionBalance)}
            type="button"
            onClick={() => onSelectStep("balance")}
          >
            <span className={joinClassNames(styles.reportIcon, styles.reportIconBalance)}>
              <BarChart3 />
            </span>
            <span>
              <strong>Reporte de balance</strong>
              <small>Ventas, ingresos, egresos y resultado del periodo</small>
            </span>
            <ArrowRight className={styles.reportArrow} />
          </button>

          <button
            className={joinClassNames(styles.reportOption, styles.reportOptionDebts)}
            type="button"
            onClick={() => onSelectStep("debts")}
          >
            <span className={joinClassNames(styles.reportIcon, styles.reportIconDebts)}>
              <HandCoins />
            </span>
            <span>
              <strong>Reporte de deudas</strong>
              <small>Cuentas por cobrar, compromisos y saldos pendientes</small>
            </span>
            <ArrowRight className={styles.reportArrow} />
          </button>

          <button className={styles.reportOptionMuted} disabled type="button">
            <span className={joinClassNames(styles.reportIcon, styles.reportIconTerminal)}>
              <CreditCard />
            </span>
            <span>
              <strong>Reporte de datáfono Treinta</strong>
              <small>Disponible cuando integres datáfono</small>
            </span>
            <span className={styles.comingSoonPill}>Próximamente</span>
          </button>
        </div>
      ) : (
        <div className={styles.reportOptions}>
          <button className={styles.backButton} type="button" onClick={() => onSelectStep("menu")}>
            ← Volver
          </button>
          <div className={styles.infoBox}>
            <strong>Período: {periodLabel}</strong>
            <div>El Excel incluye la búsqueda y el tipo de movimiento. Los filtros avanzados se aplican en el registro de la pantalla.</div>
          </div>
          {downloadError && <p role="alert" className={styles.infoBox}>{downloadError}</p>}
          <button
            className={styles.reportOption}
            disabled={isSubmitting}
            type="button"
            onClick={() => void exportReport()}
          >
            <span className={joinClassNames(styles.exportIcon, styles.exportIconExcel)}>
              <FileSpreadsheet />
            </span>
            <span>
              <strong>
                {reportStep === "balance"
                  ? "Descargar balance en Excel"
                  : "Descargar deudas en Excel"}
              </strong>
              <small>{isSubmitting ? "Preparando archivo..." : "Libro de Excel (.xlsx)"}</small>
            </span>
            <Download className={styles.reportArrow} />
          </button>
          <button className={styles.reportOption} type="button" onClick={onPrintReport}>
            <span className={joinClassNames(styles.exportIcon, styles.exportIconPdf)}>
              <FileText />
            </span>
            <span>
              <strong>
                {reportStep === "balance"
                  ? "Imprimir balance en PDF"
                  : "Imprimir deudas en PDF"}
              </strong>
              <small>Usa la opción Guardar como PDF del navegador</small>
            </span>
            <Download className={styles.reportArrow} />
          </button>
        </div>
      )}
    </CashRegisterRetailDrawer>
  );
}

export function CashRegisterPage({
  view = "movements",
}: {
  view?: "movements" | "cash-register";
}) {
  const isCashRegister = view === "cash-register";
  const role = useAuthSessionStore((state) => getActiveBusinessRole(state.user));
  const canAssignShift = isTeamManagementRole(role);
  const canManageShift = canAssignShift || role === "CASHIER";
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeLedgerTab =
    ledgerTabs.find((tab) => tab.id === searchParams.get("tab"))?.id ?? "all";
  const [periodOption, setPeriodOption] = useState<PeriodOption>("daily");
  const [selectedDate, setSelectedDate] = useState(() => toDateInputValue(new Date()));
  const [customFrom, setCustomFrom] = useState(selectedDate);
  const [customTo, setCustomTo] = useState(selectedDate);
  const [comparing, setComparing] = useState(false);
  const [detail, setDetail] = useState<MovementLedgerItem | CashRegisterTransferHistoryItem | null>(null);

  const [searchValue, setSearchValue] = useState("");
  const [isSessionDrawerOpen, setSessionDrawerOpen] = useState(false);
  const [isCashCountOpen, setCashCountOpen] = useState(false);
  const [initialClosingCash, setInitialClosingCash] = useState<number>();
  const [sessionDrawerMode, setSessionDrawerMode] =
    useState<CashRegisterDrawerMode>("manage");
  const [managementSection, setManagementSection] =
    useState<CashRegisterManagementSection>("movement");
  const [closureReportError, setClosureReportError] = useState<string | null>(null);
  const [isFilterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [selectionDrawerType, setSelectionDrawerType] =
    useState<SelectionDrawerType | null>(null);
  const [isReportDrawerOpen, setReportDrawerOpen] = useState(false);
  const [isMovementCreateDrawerOpen, setMovementCreateDrawerOpen] =
    useState(false);
  const [reportStep, setReportStep] = useState<ReportStep>("menu");
  const [movementKind, setMovementKind] = useState<MovementCreateKind>("income");
  const [selectedPaymentFilters, setSelectedPaymentFilters] = useState<string[]>([]);
  const [selectedSaleOrigins, setSelectedSaleOrigins] = useState<string[]>([]);
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([]);
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [selectedSuppliers, setSelectedSuppliers] = useState<string[]>([]);
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const deferredSearchValue = useDeferredValue(searchValue.trim().toLowerCase());
  const dateRange = useMemo(
    () => periodOption === "custom" ? { from: customFrom, to: customTo } : getPeriodRange(selectedDate, periodOption),
    [periodOption, selectedDate, customFrom, customTo],
  );
  const validRange = Boolean(dateRange.from && dateRange.to && dateRange.from <= dateRange.to);
  const previousRange = useMemo(() => {
    if (!validRange) return {};
    const start = new Date(`${dateRange.from}T00:00:00`);
    const end = new Date(`${dateRange.to}T00:00:00`);
    if (periodOption === "monthly") return getPeriodRange(toIsoDate(addDays(start, -1)), "monthly");
    const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    return { from: toIsoDate(addDays(start, -days)), to: toIsoDate(addDays(start, -1)) };
  }, [dateRange, periodOption, validRange]);
  const selectedType = getServerType(activeLedgerTab);
  const currentSessionQuery = useCurrentCashRegisterQuery();
  const historyQuery = useCashRegisterHistoryQuery();
  const assigneesQuery = useCashRegisterAssigneesQuery(isCashRegister && canAssignShift);
  const employeesQuery = useEmployeesQuery();
  const customersQuery = useCustomersQuery();
  const suppliersQuery = useSuppliersQuery();
  const businessSettingsQuery = useBusinessSettingsQuery();
  const salesQuery = useSalesQuery();
  const movementsOverviewQuery = useMovementsOverviewQuery(dateRange, !isCashRegister && validRange);
  const comparisonQuery = useMovementsOverviewQuery(previousRange, !isCashRegister && validRange && comparing);
  const openMutation = useOpenCashRegisterMutation();
  const closeMutation = useCloseCashRegisterMutation();
  const manualEntryMutation = useCreateCashRegisterManualEntryMutation();
  const paymentMethodTransferMutation = useCreatePaymentMethodTransferMutation();
  const reserveTransferMutation = useCreateReserveTransferMutation();
  const reserveAdjustmentMutation = useAdjustReserveBalanceMutation();
  const reserveSummaryQuery = useReserveSummaryQuery();
  const createExpenseMutation = useCreateExpenseMutation();
  const createSaleMutation = useCreateSaleMutation();
  const ownerLoansQuery = useOwnerLoansQuery();
  const createOwnerLoanMutation = useCreateOwnerLoanMutation();
  const createOwnerLoanPaymentMutation = useCreateOwnerLoanPaymentMutation();
  const downloadReportMutation = useDownloadCashRegisterReportMutation();
  const downloadMovementsReportMutation = useDownloadMovementsReportMutation();
  const [isPreparingReport, setIsPreparingReport] = useState(false);
  const currentSession = currentSessionQuery.data ?? null;
  const countDraftScope = currentSession ? `shift:${currentSession.id}` : undefined;
  const { draft: countDraft } = useCashCountDraft(countDraftScope);
  const history = historyQuery.data;
  const movementsOverview = movementsOverviewQuery.data ?? null;
  const closedSessions = useMemo(
    () =>
      (history ?? []).filter((session) => {
        if (session.status !== "CLOSED") {
          return false;
        }

        const referenceDate = session.closedAt ?? session.openedAt;
        const sessionDate = toDateInputValue(new Date(referenceDate));

        return sessionDate >= dateRange.from && sessionDate <= dateRange.to;
      }),
    [dateRange.from, dateRange.to, history],
  );
  const latestClosedSession = useMemo(
    () => (history ?? []).find((session) => session.status === "CLOSED") ?? null,
    [history],
  );
  const transferHistoryItems = useMemo<CashRegisterTransferHistoryItem[]>(() => {
    const sessionsById = new Map(
      (history ?? []).map((session) => [session.id, session]),
    );

    if (currentSession) {
      sessionsById.set(currentSession.id, currentSession);
    }

    const items: CashRegisterTransferHistoryItem[] = [];

    for (const session of sessionsById.values()) {
      for (const transfer of session.transfers) {
        items.push({
          id: `payment-method-${session.id}-${transfer.id}`,
          kind: "PAYMENT_METHOD",
          movement: `${getPaymentMethodLabel(transfer.fromMethod)} → ${getPaymentMethodLabel(transfer.toMethod)}`,
          amount: Math.abs(transfer.amount),
          responsible:
            session.responsibleUserName ?? "Responsable no asignado",
          notes: transfer.notes,
          createdAt: transfer.createdAt,
        });
      }
    }

    for (const movement of reserveSummaryQuery.data?.movements ?? []) {
      const paymentMethod = getPaymentMethodLabel(movement.method);
      const session = movement.cashRegisterId
        ? sessionsById.get(movement.cashRegisterId)
        : null;
      let description = `Ajuste de reserva (${paymentMethod})`;

      if (movement.kind === "TRANSFER_FROM_REGISTER") {
        description = `${paymentMethod} de caja → Reserva`;
      } else if (movement.kind === "TRANSFER_TO_REGISTER") {
        description = `Reserva → ${paymentMethod} de caja`;
      } else if (movement.kind === "SUPPLIER_PAYMENT") {
        description = `Reserva (${paymentMethod}) → Pago a proveedor`;
      } else if (movement.kind === "SUPPLIER_REFUND") {
        description = `Reintegro de proveedor → Reserva (${paymentMethod})`;
      } else if (movement.kind === "EXPENSE") {
        description = `Reserva (${paymentMethod}) → Gasto operativo`;
      } else if (movement.amount >= 0) {
        description = `Ingreso por conciliación → Reserva (${paymentMethod})`;
      } else {
        description = `Salida por conciliación de reserva (${paymentMethod})`;
      }

      if (movement.reversesMovementId != null) description = `Anulación de conciliación (${paymentMethod})`;
      else if (movement.reversedByMovementId != null) description += " · Anulada";

      items.push({
        id: `reserve-${movement.id}`,
        kind: "RESERVE",
        movement: description,
        amount: Math.abs(movement.amount),
        responsible:
          session?.responsibleUserName ?? "Movimiento general del negocio",
        notes: movement.notes,
        createdAt: movement.createdAt,
        reserveMovement: movement,
      });
    }

    return items
      .filter((item) => {
        const movementDate = toDateInputValue(new Date(item.createdAt));

        if (movementDate < dateRange.from || movementDate > dateRange.to) {
          return false;
        }

        if (!deferredSearchValue) {
          return true;
        }

        return [item.movement, item.responsible, item.notes ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(deferredSearchValue);
      })
      .sort(
        (first, second) =>
          new Date(second.createdAt).getTime() -
          new Date(first.createdAt).getTime(),
      );
  }, [
    currentSession,
    dateRange.from,
    dateRange.to,
    deferredSearchValue,
    history,
    reserveSummaryQuery.data?.movements,
  ]);
  const activeFiltersCount =
    selectedPaymentFilters.length +
    selectedSaleOrigins.length +
    selectedEmployees.length +
    selectedCustomers.length +
    selectedSuppliers.length;
  const employeeItems = useMemo<SelectorItem[]>(() => {
    const employeesById = new Map<string, SelectorItem>();

    for (const assignee of assigneesQuery.data ?? []) {
      employeesById.set(assignee.id, {
        id: assignee.id,
        title: assignee.name,
        description: getUserRoleLabel(assignee.role),
      });
    }

    for (const employee of employeesQuery.data ?? []) {
      employeesById.set(employee.id, {
        id: employee.id,
        title: employee.name,
        description: getUserRoleLabel(employee.role),
      });
    }

    return [...employeesById.values()];
  }, [assigneesQuery.data, employeesQuery.data]);
  const customerItems = useMemo<SelectorItem[]>(
    () =>
      (customersQuery.data ?? []).map((customer) => ({
        id: customer.id,
        title: customer.name,
        description: customer.phone ?? customer.email ?? "Cliente",
      })),
    [customersQuery.data],
  );
  const supplierItems = useMemo<SelectorItem[]>(
    () =>
      (suppliersQuery.data ?? []).map((supplier) => ({
        id: supplier.id,
        title: supplier.name,
        description: supplier.phone ?? supplier.email ?? "Proveedor",
      })),
    [suppliersQuery.data],
  );
  const selectedEmployeeNames = useMemo(
    () =>
      new Set(
        employeeItems
          .filter((employee) => selectedEmployees.includes(employee.id))
          .map((employee) => employee.title.toLowerCase()),
      ),
    [employeeItems, selectedEmployees],
  );
  const selectedCustomerNames = useMemo(
    () =>
      new Set(
        customerItems
          .filter((customer) => selectedCustomers.includes(customer.id))
          .map((customer) => customer.title.toLowerCase()),
      ),
    [customerItems, selectedCustomers],
  );
  const selectedSupplierNames = useMemo(
    () =>
      new Set(
        supplierItems
          .filter((supplier) => selectedSuppliers.includes(supplier.id))
          .map((supplier) => supplier.title.toLowerCase()),
      ),
    [supplierItems, selectedSuppliers],
  );
  const visibleTransactions = useMemo(() => {
    return (movementsOverview?.transactions ?? []).filter((transaction) => {
      if (!matchesLedgerTab(transaction, activeLedgerTab)) {
        return false;
      }

      if (!matchesPaymentFilter(transaction, selectedPaymentFilters)) {
        return false;
      }

      if (
        selectedSaleOrigins.length > 0 &&
        !selectedSaleOrigins.some((originId) => matchesSaleOrigin(transaction, originId))
      ) {
        return false;
      }

      const text = getTransactionText(transaction);
      if (deferredSearchValue && !text.includes(deferredSearchValue)) return false;

      if (
        selectedEmployeeNames.size > 0 &&
        ![...selectedEmployeeNames].some((employeeName) => text.includes(employeeName))
      ) {
        return false;
      }

      if (
        selectedCustomerNames.size > 0 &&
        ![...selectedCustomerNames].some((customerName) => text.includes(customerName))
      ) {
        return false;
      }

      if (
        selectedSupplierNames.size > 0 &&
        ![...selectedSupplierNames].some((supplierName) => text.includes(supplierName))
      ) {
        return false;
      }

      return true;
    });
  }, [
    activeLedgerTab,
    deferredSearchValue,
    movementsOverview?.transactions,
    selectedCustomerNames,
    selectedEmployeeNames,
    selectedPaymentFilters,
    selectedSaleOrigins,
    selectedSupplierNames,
  ]);
  const isSubmitting =
    openMutation.isPending ||
    closeMutation.isPending ||
    manualEntryMutation.isPending ||
    paymentMethodTransferMutation.isPending ||
    reserveTransferMutation.isPending ||
    reserveAdjustmentMutation.isPending;
  const isCreatingMovement =
    manualEntryMutation.isPending ||
    createExpenseMutation.isPending ||
    createSaleMutation.isPending;
  const isLoading = movementsOverviewQuery.isLoading;
  const hasError = movementsOverviewQuery.isError;
  const error = movementsOverviewQuery.error;
  const hasClosuresError = historyQuery.isError;
  const closuresError = historyQuery.error;
  const isClosuresLoading = historyQuery.isLoading;
  const selectedDrawerItems =
    selectionDrawerType === "employees"
      ? employeeItems
      : selectionDrawerType === "customers"
        ? customerItems
        : supplierItems;
  const selectedDrawerIds =
    selectionDrawerType === "employees"
      ? selectedEmployees
      : selectionDrawerType === "customers"
        ? selectedCustomers
        : selectedSuppliers;
  const selectedDrawerTitle =
    selectionDrawerType === "employees"
      ? "Seleccionar empleados"
      : selectionDrawerType === "customers"
        ? "Seleccionar clientes"
        : "Seleccionar proveedores";

  useEffect(() => {
    if (searchParams.get("session") !== "open") {
      return;
    }

    if (!isCashRegister) {
      navigate(`${routePaths.cashRegister}?session=open`, { replace: true });
      return;
    }

    if (canManageShift) {
      setSessionDrawerMode("manage");
      setManagementSection("movement");
      setSessionDrawerOpen(true);
    }

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("session");
    setSearchParams(nextSearchParams, { replace: true });
  }, [canManageShift, isCashRegister, navigate, searchParams, setSearchParams]);

  function openSessionDrawer(
    mode: CashRegisterDrawerMode,
    section: CashRegisterManagementSection = "movement",
    countedCash?: number,
  ) {
    setInitialClosingCash(countedCash);
    setSessionDrawerMode(mode);
    setManagementSection(section);
    setSessionDrawerOpen(true);
  }

  async function handleRefresh() {
    await Promise.allSettled([
      currentSessionQuery.refetch(),
      historyQuery.refetch(),
      ...(isCashRegister ? [] : [movementsOverviewQuery.refetch()]),
      reserveSummaryQuery.refetch(),
    ]);
  }

  async function handleOpen(input: OpenCashRegisterInput) {
    await openMutation.mutateAsync(input);
  }

  async function handleClose(input: CloseCashRegisterInput) {
    prepareWorkspaceSound();
    await closeMutation.mutateAsync(input);
    playWorkspaceSound("cashClose");
    setPeriodOption("daily");
    setSelectedDate(toDateInputValue(new Date()));
  }

  async function downloadClosures() {
    setClosureReportError(null);
    try {
      await handleDownloadReport({
        view: "closures",
        from: new Date(`${dateRange.from}T00:00:00.000`).toISOString(),
        to: new Date(`${dateRange.to}T23:59:59.999`).toISOString(),
      });
    } catch (error) {
      setClosureReportError(getErrorMessage(error, "No pudimos descargar el reporte de cierres."));
    }
  }

  async function handleDownloadReport(input: CashRegisterReportDownloadInput) {
    setIsPreparingReport(true);
    try {
      if (input.view === "transactions") {
        await downloadCsvAsWorkbook(downloadMovementsReportMutation.mutateAsync({
            from: input.from,
            to: input.to,
            search: input.search,
            type: input.type,
        }), {
          title: "Reporte de movimientos",
          filename: "movements-transactions.xlsx",
          formats: { 0: "utc", 8: "number", 9: "number", 10: "number", 11: "money" },
        });
      } else {
        await downloadCsvAsWorkbook(downloadReportMutation.mutateAsync(input), {
          title: "Histórico de cierres de caja",
          filename: "cash-register-closures.xlsx",
          formats: { 0: "dateTime", 2: "money", 3: "money", 4: "money", 5: "money", 6: "money", 7: "money" },
        });
      }
    } finally {
      setIsPreparingReport(false);
    }
  }

  function clearFilters() {
    setSelectedPaymentFilters([]);
    setSelectedSaleOrigins([]);
    setSelectedEmployees([]);
    setSelectedCustomers([]);
    setSelectedSuppliers([]);
  }

  function toggleSelectionDrawerItem(itemId: string) {
    if (selectionDrawerType === "employees") {
      setSelectedEmployees((currentValues) => toggleArrayValue(currentValues, itemId));
      return;
    }

    if (selectionDrawerType === "customers") {
      setSelectedCustomers((currentValues) => toggleArrayValue(currentValues, itemId));
      return;
    }

    setSelectedSuppliers((currentValues) => toggleArrayValue(currentValues, itemId));
  }

  function openMovementDrawer() {
    setMovementKind(activeLedgerTab === "all" || activeLedgerTab === "transfers" ? "income" : activeLedgerTab);
    setMovementCreateDrawerOpen(true);
  }

  function openReportsDrawer() {
    setReportStep("menu");
    setReportDrawerOpen(true);
  }

  async function handleCreateMovement(input: MovementCreateInput) {
    if (input.kind === "income") {
      await manualEntryMutation.mutateAsync({
        type: "INCOME",
        amount: input.amount,
        reason: input.concept,
      });
      return;
    }

    if (input.kind === "receivables") {
      await createSaleMutation.mutateAsync({
        manualSubtotal: input.amount,
        customerId: input.partyId,
        notes: input.concept,
        saleDate: toOperationDateTime(input.movementDate),
        dueDate: input.dueDate
          ? toDateOnlyRequestDate(input.dueDate)
          : undefined,
        payments: [],
      });
      return;
    }

    await createExpenseMutation.mutateAsync({
      concept: input.concept,
      supplierId: input.partyId ?? null,
      amount: input.amount,
      paymentMethod: input.kind === "payables" ? "CREDIT" : input.paymentMethod,
      fundSource: "REGISTER",
      status: input.kind === "payables" ? "PENDING" : "PAID",
      expenseDate: toOperationDateTime(input.movementDate),
      notes: null,
    });
  }

  function showLedger(tab: LedgerTab) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.set("tab", tab);
      return next;
    }, { replace: true });
  }

  const activeFilterChips = [
    ...(searchValue ? [{ label: searchValue, remove: () => setSearchValue("") }] : []),
    ...selectedPaymentFilters.map((value) => ({
      label: paymentFilterOptions.find((option) => option.id === value)?.label ?? value,
      remove: () => setSelectedPaymentFilters((items) => items.filter((item) => item !== value)),
    })),
    ...selectedSaleOrigins.map((value) => ({
      label: saleOriginOptions.find((option) => option.id === value)?.label ?? value,
      remove: () => setSelectedSaleOrigins((items) => items.filter((item) => item !== value)),
    })),
    ...[
      { items: employeeItems, selected: selectedEmployees, set: setSelectedEmployees },
      { items: customerItems, selected: selectedCustomers, set: setSelectedCustomers },
      { items: supplierItems, selected: selectedSuppliers, set: setSelectedSuppliers },
    ].flatMap(({ items, selected, set }) => selected.map((value) => ({
      label: items.find((item) => item.id === value)?.title ?? value,
      remove: () => set((values) => values.filter((item) => item !== value)),
    }))),
  ];

  const periodFields = (
    <>
      <div className={styles.periodControl}>
        <SearchableSelect
          aria-label="Periodo"
          className={styles.periodSelect}
          value={periodOption}
          onChange={(event) => setPeriodOption(event.target.value as PeriodOption)}
        >
          <option value="daily">Diario</option>
          <option value="weekly">Semanal</option>
          <option value="monthly">Mensual</option>
          {!isCashRegister && <option value="custom">Personalizado</option>}
        </SearchableSelect>
      </div>
      {periodOption === "custom" ? (
        <>
          <label className={styles.rangeDate}>Desde <input aria-invalid={!validRange} type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} /></label>
          <label className={styles.rangeDate}>Hasta <input aria-invalid={!validRange} type="date" value={customTo} onChange={(event) => setCustomTo(event.target.value)} /></label>
        </>
      ) : (
        <label className={styles.dateShell}>
          <input
            aria-label={`Fecha del periodo: ${formatPeriodLabel(dateRange.from, dateRange.to, periodOption)}`}
            type="date"
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
          />
          <Calendar aria-hidden="true" />
        </label>
      )}
    </>
  );

  const financeToolbar = (
    <div className={styles.financePeriod} role="group" aria-label="Período financiero">
      {periodFields}
      <button className={styles.topReportButton} type="button" onClick={openMovementDrawer}>
        <Plus aria-hidden="true" /> Nuevo movimiento
      </button>
    </div>
  );

  return (
    <>
      <RetailPageLayout
        accent="default"
        bodyClassName={styles.retailBody}
        bodyVariant="flush"
        className={styles.page}
        headerClassName={joinClassNames(styles.topBar, workspaceVisual.hero, styles.movementsHero)}
        title={<WorkspaceBusinessTitle>{isCashRegister ? "Caja" : "Movimientos"}</WorkspaceBusinessTitle>}
        actions={
          !isCashRegister ? (
            <button
              className={styles.topReportButton}
              disabled={!validRange}
              type="button"
              onClick={openReportsDrawer}
            >
              <Download aria-hidden="true" />
              Descargar reporte
            </button>
          ) : (
            <nav aria-label="Secciones de caja" className={styles.cashHeaderLinks}>
              <a href="#cash-shift-title">Turno actual</a>
              <a href="#cash-closures-title">Cierres de caja</a>
            </nav>
          )
        }
      >
      <section className={joinClassNames(styles.workspace, isCashRegister ? styles.cashWorkspace : styles.movementsWorkspace)}>
        {isCashRegister ? (
          <section className={styles.shiftCard} aria-labelledby="cash-shift-title">
            <div className={styles.shiftHeader}>
              {currentSession ? (
                <CashRegisterOperatorAvatar name={currentSession.responsibleUserName} />
              ) : (
                <span className={styles.shiftIcon}><Store aria-hidden="true" /></span>
              )}
              <div>
                <div className={styles.shiftTitle}>
                  <h2 id="cash-shift-title" className={workspaceVisual.anchorTarget} tabIndex={-1}>Turno de caja</h2>
                  {!currentSessionQuery.isError && !currentSessionQuery.isLoading ? (
                    <span className={styles.shiftStatus} data-open={Boolean(currentSession)}>
                      {currentSession ? "Abierta" : "Cerrada"}
                    </span>
                  ) : null}
                </div>
                {currentSessionQuery.isError ? (
                  <p role="alert">No pudimos consultar el turno actual.</p>
                ) : currentSessionQuery.isLoading ? (
                  <p>Consultando estado de caja…</p>
                ) : currentSession ? (
                  <p className={styles.shiftMeta}>
                    <strong>{currentSession.responsibleUserName || "Responsable sin asignar"}</strong>
                    <span><Clock3 aria-hidden="true" /> Desde {formatCashRegisterDateTime(currentSession.openedAt)}</span>
                  </p>
                ) : (
                  <p>No hay un turno abierto.</p>
                )}
              </div>
              {currentSessionQuery.isError ? (
                <button className={styles.topReportButton} type="button" onClick={() => void currentSessionQuery.refetch()}>
                  Reintentar
                </button>
              ) : !currentSessionQuery.isLoading && canManageShift ? (
                <div className={styles.shiftActions}>
                  {currentSession ? (
                    <button className={joinClassNames(styles.topReportButton, styles.closeShiftButton)} type="button" onClick={() => openSessionDrawer("close")}>
                      <LockKeyhole aria-hidden="true" /> Cerrar caja
                    </button>
                  ) : (
                    <button className={styles.cashButton} type="button" onClick={() => openSessionDrawer("manage")}>
                      <Store aria-hidden="true" /> Abrir caja
                    </button>
                  )}
                </div>
              ) : null}
            </div>
            {!currentSessionQuery.isError && currentSession ? (
              <CashRegisterSummaryPanel
                key={currentSession.id}
                reserveSummary={reserveSummaryQuery.isError ? undefined : reserveSummaryQuery.data}
                session={currentSession}
              >
                {canManageShift ? (
                  <section className={styles.shiftOperations} aria-labelledby="cash-operations-title">
                    <div className={styles.shiftOperationsHeader}>
                      <h3 id="cash-operations-title">Operaciones de caja</h3>
                      <Link className={styles.transferHistoryLink} to={`${routePaths.movements}?tab=transfers`}>
                        <History aria-hidden="true" /> Historial de transferencias
                      </Link>
                    </div>
                    <div className={styles.shiftOperationGrid}>
                      {shiftOperations.map(({ section, label, detail, Icon }) => (
                        <button data-operation={section} key={section} type="button" onClick={() => openSessionDrawer("manage", section)}>
                          <span className={styles.shiftOperationIcon} data-operation={section}>
                            <Icon aria-hidden="true" />
                          </span>
                          <span className={styles.shiftOperationText}>
                            <strong>{label}</strong><small>{detail}</small>
                          </span>
                          <ArrowRight aria-hidden="true" className={styles.shiftOperationArrow} />
                        </button>
                      ))}
                      <button data-operation="count" type="button" onClick={() => setCashCountOpen(true)}>
                        <span className={styles.shiftOperationIcon} data-operation="count"><Calculator aria-hidden="true" /></span>
                        <span className={styles.shiftOperationText}><strong>{countDraft ? "Continuar conteo" : "Contar efectivo"}</strong><small>{countDraft ? "Borrador guardado · retoma las cantidades." : "Billetes, monedas y diferencia del turno."}</small></span>
                        <ArrowRight aria-hidden="true" className={styles.shiftOperationArrow} />
                      </button>
                    </div>
                  </section>
                ) : null}
              </CashRegisterSummaryPanel>
            ) : null}
          </section>
        ) : (
          <>
            <MovementsFinanceOverview
              overview={validRange ? movementsOverview ?? undefined : undefined}
              toolbar={financeToolbar}
              previous={comparisonQuery.data}
              period={formatPeriodLabel(dateRange.from, dateRange.to, periodOption)}
              loading={validRange && isLoading}
              comparing={comparing}
              comparisonLoading={comparisonQuery.isLoading}
              comparisonError={comparisonQuery.isError}
              onCompare={() => setComparing((current) => !current)}
              onLedger={(tab) => {
                showLedger(tab);
                requestAnimationFrame(() => document.getElementById("movement-ledger-title")?.focus());
              }}
            />
            {!validRange && <p role="alert" className={styles.infoBox}>Selecciona un rango válido. «Hasta» debe ser igual o posterior a «Desde».</p>}
          </>
        )}

        {!isCashRegister ? (validRange && (
          <section className={styles.ledgerCard} aria-labelledby="movement-ledger-title">
            <h2 className={styles.ledgerTitle} id="movement-ledger-title" tabIndex={-1}>Registro de movimientos</h2>
            <div
              aria-label="Filtros de movimientos"
              role="group"
              className={joinClassNames(
                styles.filtersBar,
                activeLedgerTab === "transfers" && styles.filtersBarWithoutButton,
              )}
            >
              {activeLedgerTab !== "transfers" ? (
                <button
                  className={styles.filterButton}
                  type="button"
                  onClick={() => setFilterDrawerOpen(true)}
                >
                  <SlidersHorizontal aria-hidden="true" />
                  Filtrar
                  {activeFiltersCount > 0 ? (
                    <strong className={styles.filterCount}>{activeFiltersCount}</strong>
                  ) : null}
                </button>
              ) : null}

              <label className={styles.searchShell}>
                <Search aria-hidden="true" />
                <input
                  aria-label="Buscar concepto"
                  placeholder="Buscar concepto"
                  type="search"
                  value={searchValue}
                  onChange={(event) => setSearchValue(event.target.value)}
                />
              </label>
            </div>
            {activeFilterChips.length > 0 && (
              <div className={styles.activeFilterChips} aria-label="Filtros activos">
                {activeFilterChips.map(({ label, remove }, index) => (
                  <button type="button" key={`${label}-${index}`} aria-label={`Quitar filtro ${label}`} onClick={remove}>
                    {label} <X aria-hidden="true" />
                  </button>
                ))}
                <button type="button" onClick={() => { clearFilters(); setSearchValue(""); }}>Limpiar filtros</button>
              </div>
            )}
            <div aria-label="Tipos de movimientos" className={styles.ledgerTabs} role="group">
              {ledgerTabs.map((tab) => (
                <button
                  className={activeLedgerTab === tab.id ? styles.ledgerTabActive : styles.ledgerTab}
                  key={tab.id}
                  aria-pressed={activeLedgerTab === tab.id}
                  type="button"
                  onClick={() => showLedger(tab.id)}
                >
                  <tab.Icon aria-hidden="true" /> {tab.label}
                </button>
              ))}
            </div>

            {activeLedgerTab === "transfers" ? (
              historyQuery.isError || reserveSummaryQuery.isError ? (
                <div className={styles.feedbackPanel}>
                  <RetailEmptyState
                    title="No pudimos cargar las transferencias"
                    description={getErrorMessage(
                      historyQuery.error ?? reserveSummaryQuery.error,
                      "Intenta actualizar la pantalla o revisar que el backend siga respondiendo.",
                    )}
                  />
                  <button
                    className={styles.drawerPrimaryButton}
                    type="button"
                    onClick={() => void handleRefresh()}
                  >
                    Reintentar
                  </button>
                </div>
              ) : historyQuery.isLoading || reserveSummaryQuery.isLoading ? (
                <div className={styles.ledgerLoading}><MovementSkeleton label="Cargando transferencias" /></div>
              ) : (
                <CashRegisterTransferHistoryTable
                  items={transferHistoryItems}
                  onDetail={setDetail}
                />
              )
            ) : hasError ? (
              <div className={styles.feedbackPanel}>
                <RetailEmptyState
                  title="No pudimos cargar los movimientos"
                  description={getErrorMessage(
                    error,
                    "Intenta actualizar la pantalla o revisar que el backend siga respondiendo.",
                  )}
                />
                <button className={styles.drawerPrimaryButton} type="button" onClick={() => void handleRefresh()}>
                  Reintentar
                </button>
              </div>
            ) : isLoading ? (
              <div className={styles.ledgerLoading}><MovementSkeleton label="Cargando movimientos" /></div>
            ) : activeLedgerTab === "receivables" || activeLedgerTab === "payables" ? (
              <div className={styles.debtPanel}>
                {activeLedgerTab === "payables" ? (
                  <OwnerLoansPanel
                    isLoading={ownerLoansQuery.isLoading}
                    isSubmitting={
                      createOwnerLoanMutation.isPending ||
                      createOwnerLoanPaymentMutation.isPending
                    }
                    loans={ownerLoansQuery.data ?? []}
                    onCreate={async (input) => {
                      await createOwnerLoanMutation.mutateAsync(input);
                    }}
                    onPayment={async (ownerLoanId, input) => {
                      await createOwnerLoanPaymentMutation.mutateAsync({
                        ownerLoanId,
                        input,
                      });
                    }}
                  />
                ) : null}
                <SummaryCard
                  label={activeLedgerTab === "receivables" ? "Total por cobrar" : "Total por pagar"}
                  value={formatCashRegisterCurrency(
                    activeLedgerTab === "receivables"
                      ? movementsOverview?.receivablesTotal ?? 0
                      : movementsOverview?.payablesTotal ?? 0,
                  )}
                />
                <CashRegisterRetailTransactionsTable
                  emptyActionLabel="Crear un movimiento"
                  transactions={visibleTransactions}
                  onEmptyAction={openMovementDrawer}
                  onOpenSale={setSelectedSaleId}
                  onDetail={setDetail}
                />
              </div>
            ) : (
              <CashRegisterRetailTransactionsTable
                emptyActionLabel="Crear un movimiento"
                transactions={visibleTransactions}
                onEmptyAction={openMovementDrawer}
                onOpenSale={setSelectedSaleId}
                onDetail={setDetail}
              />
            )}
          </section>
        )) : (
          <section className={styles.closureCard} aria-labelledby="cash-closures-title">
            <div className={styles.closureHeader}>
              <h2 id="cash-closures-title" className={workspaceVisual.anchorTarget} tabIndex={-1}><History aria-hidden="true" /> Cierres de caja</h2>
              <button
                className={styles.topReportButton}
                disabled={isPreparingReport}
                type="button"
                onClick={() => void downloadClosures()}
              >
                <Download aria-hidden="true" />
                {isPreparingReport ? "Descargando…" : "Descargar cierres"}
              </button>
            </div>
            <div className={styles.closureFilters}>{periodFields}</div>
            {closureReportError ? <p role="alert">{closureReportError}</p> : null}
            {hasClosuresError ? (
              <div className={styles.feedbackPanel}>
                <RetailEmptyState
                  title="No pudimos cargar los cierres de caja"
                  description={getErrorMessage(
                    closuresError,
                    "Intenta actualizar la pantalla o revisar que el backend siga respondiendo.",
                  )}
                />
                <button className={styles.drawerPrimaryButton} type="button" onClick={() => void handleRefresh()}>
                  Reintentar
                </button>
              </div>
            ) : isClosuresLoading ? (
              <div className={styles.feedbackPanel}>
                <RetailEmptyState
                  title="Preparando cierres de caja..."
                  description="Estamos consultando el historial de cierres del negocio."
                />
              </div>
            ) : (
              <CashRegisterHistoryList sessions={closedSessions} />
            )}
          </section>
        )}
      </section>
      </RetailPageLayout>

      {isCashCountOpen && currentSession && canManageShift && (
        <CashDenominationDialog
          key={currentSession.id}
          expectedAmount={currentSession.cashExpectedTotal}
          draftScope={countDraftScope}
          applyLabel="Usar en cierre"
          onClose={() => setCashCountOpen(false)}
          onApply={(amount) => {
            setCashCountOpen(false);
            openSessionDrawer("close", "movement", amount);
          }}
        />
      )}
      <CashRegisterSessionDrawer
        assignees={assigneesQuery.data ?? []}
        businessLogoUrl={resolveApiAssetUrl(businessSettingsQuery.data?.logoUrl)}
        businessName={businessSettingsQuery.data?.businessName}
        currentSession={currentSession}
        latestClosedSession={latestClosedSession}
        reserveSummary={reserveSummaryQuery.data ?? null}
        initialMode={sessionDrawerMode}
        initialClosingCash={initialClosingCash}
        initialManagementSection={managementSection}
        isOpen={isSessionDrawerOpen}
        isSubmitting={isSubmitting}
        onClose={() => { setSessionDrawerOpen(false); setInitialClosingCash(undefined); }}
        onCloseSession={handleClose}
        onManualEntry={async (input) => {
          await manualEntryMutation.mutateAsync(input);
        }}
        onOpenSession={handleOpen}
        onTransfer={async (input) => {
          await paymentMethodTransferMutation.mutateAsync(input);
        }}
        onReserveTransfer={async (input) => {
          await reserveTransferMutation.mutateAsync(input);
        }}
        onReserveAdjust={async (input) => {
          await reserveAdjustmentMutation.mutateAsync(input);
        }}
        onViewTransferHistory={() => {
          setSessionDrawerOpen(false);
          navigate(`${routePaths.movements}?tab=transfers`);
        }}
      />

      <MovementCreateDrawer
        canCreateIncome={Boolean(currentSession)}
        customers={customersQuery.data ?? []}
        isOpen={isMovementCreateDrawerOpen}
        isSubmitting={isCreatingMovement}
        kind={movementKind}
        onKindChange={setMovementKind}
        movementDate={periodOption === "custom" && validRange ? customTo : selectedDate}
        suppliers={suppliersQuery.data ?? []}
        onClose={() => setMovementCreateDrawerOpen(false)}
        onOpenInventoryPurchase={() => {
          navigate(`${routePaths.inventory}?mode=purchase`);
        }}
        onSubmit={handleCreateMovement}
      />

      <MovementFiltersDrawer
        isOpen={isFilterDrawerOpen && selectionDrawerType === null}
        selectedCustomers={selectedCustomers}
        selectedEmployees={selectedEmployees}
        selectedPaymentFilters={selectedPaymentFilters}
        selectedSaleOrigins={selectedSaleOrigins}
        selectedSuppliers={selectedSuppliers}
        onClear={clearFilters}
        onClose={() => setFilterDrawerOpen(false)}
        onConfirm={() => setFilterDrawerOpen(false)}
        onOpenSelector={setSelectionDrawerType}
        onTogglePaymentFilter={(value) =>
          setSelectedPaymentFilters((currentValues) => toggleArrayValue(currentValues, value))
        }
        onToggleSaleOrigin={(value) =>
          setSelectedSaleOrigins((currentValues) => toggleArrayValue(currentValues, value))
        }
      />

      <SelectionDrawer
        isOpen={selectionDrawerType !== null}
        items={selectedDrawerItems}
        searchPlaceholder={
          selectionDrawerType === "employees"
            ? "Buscar empleado..."
            : selectionDrawerType === "customers"
              ? "Buscar cliente..."
              : "Buscar proveedor..."
        }
        selectedIds={selectedDrawerIds}
        title={selectedDrawerTitle}
        onBack={() => setSelectionDrawerType(null)}
        onConfirm={() => setSelectionDrawerType(null)}
        onToggle={toggleSelectionDrawerItem}
      />

      <ReportsDrawer
        isOpen={isReportDrawerOpen}
        isSubmitting={
          isPreparingReport
        }
        reportStep={reportStep}
        periodLabel={validRange ? formatPeriodLabel(dateRange.from, dateRange.to, periodOption) : "—"}
        onClose={() => setReportDrawerOpen(false)}
        onDownloadBalance={() =>
          handleDownloadReport({
            view: "transactions",
            from: dateRange.from,
            to: dateRange.to,
            search: searchValue.trim() || undefined,
            type: selectedType,
          })
        }
        onDownloadDebts={() =>
          handleDownloadReport({
            view: "transactions",
            from: dateRange.from,
            to: dateRange.to,
            search: searchValue.trim() || undefined,
            type: "ALL",
          })
        }
        onPrintReport={() => window.print()}
        onSelectStep={setReportStep}
      />

      <MovementDetailDrawer
        detail={detail && "movement" in detail ? transferHistoryItems.find(item => item.id === detail.id) ?? detail : detail}
        reserveSummary={reserveSummaryQuery.data}
        canAdjustReserve={canAssignShift}
        onClose={() => setDetail(null)}
        onOpenSale={(id) => { setDetail(null); setSelectedSaleId(id); }}
      />

      <SalesHistoryDrawer
        initialSaleId={selectedSaleId}
        isOpen={selectedSaleId !== null}
        sales={salesQuery.data ?? []}
        onClose={() => setSelectedSaleId(null)}
      />
    </>
  );
}
