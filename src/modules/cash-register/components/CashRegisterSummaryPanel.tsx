import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Banknote,
  ChevronDown,
  CreditCard,
  HandCoins,
  Landmark,
  ReceiptText,
  Wallet,
  Vault,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type {
  CashRegisterPaymentMethod,
  CashRegisterSession,
  CashRegisterSupplierPayment,
  CashRegisterTransaction,
  PaymentFundSource,
  ReserveSummary,
} from "@/modules/cash-register/types/cash-register";
import {
  cashRegisterPaymentMethods,
  getPaymentMethodBalance,
  getPaymentMethodRows,
  getShiftBalance,
  getSignedCurrency,
} from "@/modules/cash-register/utils/cash-register-summary";
import {
  formatCashRegisterCurrency,
  getPaymentMethodLabel,
} from "@/modules/cash-register/utils/format-cash-register";
import { CashRegisterSentTransfers } from "./CashRegisterSentTransfers";
import { CashRegisterReserveBreakdown } from "./CashRegisterReserveBreakdown";
import styles from "./CashRegisterSummaryPanel.module.css";

const methodIcons = {
  CASH: Banknote,
  CARD: CreditCard,
  DIGITAL_WALLET: Wallet,
  TRANSFER: ArrowLeftRight,
  BANK_DEPOSIT: Landmark,
  OTHER: ReceiptText,
  CREDIT: HandCoins,
};

const supplierPaymentSourceLabels: Record<PaymentFundSource, string> = {
  REGISTER: "Caja del turno",
  RESERVE: "Reserva del negocio",
};

const collectionsDayFormatter = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "short",
  timeZone: "America/Bogota",
});

const collectionsDateTimeFormatter = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Bogota",
});

type CashRegisterSummaryPanelProps = {
  session: CashRegisterSession;
  reserveSummary?: ReserveSummary;
  children?: ReactNode;
};

export function CashRegisterSummaryPanel({
  session,
  reserveSummary,
  children,
}: CashRegisterSummaryPanelProps) {
  const shiftBalance = getShiftBalance(session);
  const metrics = [
    {
      label: "Ventas del turno",
      amount: session.salesTotal,
      Icon: ReceiptText,
      tone: "sales",
      hint: "Incluye ventas a crédito",
    },
    {
      label: "Abonos de clientes",
      amount: session.receivableCollectionsTotal,
      Icon: HandCoins,
      tone: "income",
      kind: "collections",
    },
    {
      label: "Otros ingresos",
      amount: session.manualIncomeTotal,
      Icon: ArrowDownLeft,
      tone: "income",
    },
    {
      label: "Gastos del turno",
      amount: session.expensesTotal,
      Icon: ArrowUpRight,
      tone: "expense",
    },
  ];
  const adjustments = [
    { label: "Préstamos recibidos", amount: session.ownerLoanProceedsTotal },
    { label: "Abonos a préstamos", amount: session.ownerLoanPaymentsTotal },
    {
      label: "Deuda con propietario",
      amount: session.ownerLoansOutstandingTotal,
    },
    { label: "Reversiones de ventas", amount: session.reversalsTotal },
  ].filter(({ amount }) => amount > 0);

  return (
    <div className={styles.panel}>
      <div className={styles.overview}>
        <dl className={styles.balance}>
          <div className={styles.balanceMain}>
            <dt>
              <Wallet aria-hidden="true" /> Saldo total del turno
            </dt>
            <dd>{formatCashRegisterCurrency(shiftBalance)}</dd>
          </div>
          <div className={styles.balanceOpening}>
            <dt>Base inicial en efectivo</dt>
            <dd>{formatCashRegisterCurrency(session.openingAmount)}</dd>
          </div>
          <div className={styles.balanceCash}>
            <dt>Efectivo esperado</dt>
            <dd>{formatCashRegisterCurrency(session.cashExpectedTotal)}</dd>
          </div>
        </dl>

        <div className={styles.metrics}>
          {metrics.map(({ label, amount, Icon, tone, hint, kind }) =>
            kind === "collections" ? (
              <CollectionsMetric session={session} key={session.id} />
            ) : (
              <dl className={styles.metric} data-tone={tone} key={label}>
                <dt>
                  <span className={styles.metricIcon}>
                    <Icon aria-hidden="true" />
                  </span>
                  {label}
                </dt>
                <dd>
                  {formatCashRegisterCurrency(amount)}
                  {hint ? (
                    <small className={styles.metricHint}>{hint}</small>
                  ) : null}
                </dd>
              </dl>
            ),
          )}
        </div>
      </div>

      <SupplierPayments
        key={session.id}
        payments={session.supplierPayments ?? []}
      />

      {reserveSummary ? (
        <div className={styles.fundsOverview}>
          <details className={styles.reserveOverview}>
            <summary>
              <Vault aria-hidden="true" />
              <span className={styles.fundsLabel}>Reserva del negocio</span>
              <strong>
                {formatCashRegisterCurrency(reserveSummary.total)}
              </strong>
              <ChevronDown className={styles.chevron} aria-hidden="true" />
            </summary>
            <div className={styles.reserveDetails}>
              <p>Dinero guardado fuera del turno.</p>
              <CashRegisterReserveBreakdown
                balances={reserveSummary.balances}
              />
            </div>
          </details>
          <div className={styles.totalFunds}>
            <Wallet aria-hidden="true" />
            <div>
              <span className={styles.fundsLabel}>
                Total disponible del negocio
              </span>
              <small>Saldo del turno más reserva</small>
            </div>
            <strong>
              {formatCashRegisterCurrency(shiftBalance + reserveSummary.total)}
            </strong>
          </div>
        </div>
      ) : null}

      {adjustments.length > 0 ? (
        <dl className={styles.adjustments}>
          {adjustments.map(({ label, amount }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{formatCashRegisterCurrency(amount)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {children}

      <section
        className={styles.methods}
        aria-labelledby="cash-payment-methods"
      >
        <div className={styles.methodsHeading}>
          <h3 id="cash-payment-methods">Saldos por medio de pago</h3>
          <span>Saldo esperado</span>
        </div>
        <div className={styles.methodGrid}>
          <PaymentMethodDetails
            label="Efectivo"
            method="CASH"
            session={session}
            reserveSummary={reserveSummary}
          />
          <div className={styles.otherMethods}>
            {cashRegisterPaymentMethods
              .filter(({ method }) => method !== "CASH")
              .map(({ method, label }) => (
                <PaymentMethodDetails
                  key={method}
                  label={label}
                  method={method}
                  session={session}
                  reserveSummary={reserveSummary}
                />
              ))}
          </div>
        </div>
      </section>
    </div>
  );
}

type Collection = CashRegisterTransaction & {
  allocations: CashRegisterTransaction[];
};

function SupplierPayments({
  payments,
}: {
  payments: CashRegisterSupplierPayment[];
}) {
  const [todayOnly, setTodayOnly] = useState(false);
  const today = collectionsDayFormatter.format();
  const visible = todayOnly
    ? payments.filter(({ paymentDate }) =>
        collectionsDayFormatter.format(new Date(paymentDate)) === today,
      )
    : payments;
  const totals = { REGISTER: 0, RESERVE: 0 };
  for (const { amount, fundSource = "REGISTER" } of visible) {
    totals[fundSource] += amount;
  }

  return (
    <details
      className={`${styles.metric} ${styles.collectionsMetric}`}
      data-tone="expense"
    >
      <summary>
        <span className={styles.collectionsTitle}>
          <span className={styles.metricIcon}>
            <ArrowUpRight aria-hidden="true" />
          </span>
          Pagos a proveedores
          <ChevronDown className={styles.collectionsChevron} aria-hidden="true" />
        </span>
        <strong>
          {formatCashRegisterCurrency(totals.REGISTER + totals.RESERVE)}
        </strong>
        <small>
          {todayOnly ? "Total de hoy en el turno" : "Total del turno"} · Caja y reserva
        </small>
      </summary>
      <div
        className={styles.collectionsFilters}
        role="group"
        aria-label="Periodo de pagos a proveedores"
      >
        <button type="button" aria-pressed={todayOnly} onClick={() => setTodayOnly(true)}>
          Hoy
        </button>
        <button type="button" aria-pressed={!todayOnly} onClick={() => setTodayOnly(false)}>
          Todo el turno
        </button>
      </div>
      <div className={styles.collectionsList} aria-live="polite">
        {visible.length === 0 ? (
          <p className={styles.collectionsEmpty}>
            {todayOnly ? "No hay pagos a proveedores hoy en este turno." : "No hay pagos a proveedores en este turno."}
          </p>
        ) : (
          <>
            <p className={styles.collectionGroupTotal}>
              <span>Caja {formatCashRegisterCurrency(totals.REGISTER)}</span>
              <span>Reserva {formatCashRegisterCurrency(totals.RESERVE)}</span>
            </p>
            <ul className={styles.supplierPaymentsList} aria-label="Pagos a proveedores">
              {visible.map(({
                id,
                supplierName,
                purchaseId,
                purchaseReference,
                amount,
                method,
                paymentDate,
                fundSource = "REGISTER",
              }) => (
                <li className={styles.supplierPayment} key={id}>
                  <div>
                    <strong>{supplierName}</strong>
                    <small>Compra {purchaseReference || `#${purchaseId}`}</small>
                    <small>{collectionsDateTimeFormatter.format(new Date(paymentDate))}</small>
                  </div>
                  <div className={styles.collectionAmount}>
                    <strong>{formatCashRegisterCurrency(amount)}</strong>
                    <small>{getPaymentMethodLabel(method)}</small>
                    <span className={styles.supplierPaymentSource} data-source={fundSource}>
                      {supplierPaymentSourceLabels[fundSource]}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}

function groupCollections(transactions: CashRegisterTransaction[]) {
  const groups = new Map<string, Collection>();
  for (const transaction of transactions) {
    if (transaction.kind !== "RECEIVABLE_PAYMENT") continue;

    const key = transaction.paymentBatchId
      ? `batch:${transaction.paymentBatchId}`
      : `payment:${transaction.id}`;
    const group = groups.get(key);
    if (!group) {
      groups.set(key, { ...transaction, allocations: [transaction] });
      continue;
    }

    group.amount += transaction.amount;
    group.allocations.push(transaction);
    if (new Date(transaction.createdAt) < new Date(group.createdAt)) {
      group.createdAt = transaction.createdAt;
    }
  }
  return Array.from(groups.values()).sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
}

function CollectionsMetric({ session }: { session: CashRegisterSession }) {
  const [todayOnly, setTodayOnly] = useState(false);
  const collections = groupCollections(session.transactions);
  const today = collectionsDayFormatter.format();
  const visibleCollections = todayOnly
    ? collections.filter(
        ({ createdAt }) =>
          collectionsDayFormatter.format(new Date(createdAt)) === today,
      )
    : collections;
  const todayTotal = todayOnly
    ? visibleCollections.reduce((total, { amount }) => total + amount, 0)
    : null;
  const customerCollections = new Map<number, Collection[]>();
  const individualCollections = [];
  for (const collection of visibleCollections) {
    const { customerId } = collection;
    if (!todayOnly || customerId == null) {
      individualCollections.push(collection);
      continue;
    }

    const payments = customerCollections.get(customerId);
    if (payments) {
      payments.push(collection);
    } else {
      customerCollections.set(customerId, [collection]);
    }
  }

  if (collections.length === 0) {
    return (
      <dl className={styles.metric} data-tone="income">
        <dt>
          <span className={styles.metricIcon}>
            <HandCoins aria-hidden="true" />
          </span>
          Abonos de clientes
        </dt>
        <dd>
          {formatCashRegisterCurrency(session.receivableCollectionsTotal)}
          <small className={styles.metricHint}>Sin abonos en esta caja</small>
        </dd>
      </dl>
    );
  }

  return (
    <details
      className={`${styles.metric} ${styles.collectionsMetric}`}
      data-tone="income"
    >
      <summary>
        <span className={styles.collectionsTitle}>
          <span className={styles.metricIcon}>
            <HandCoins aria-hidden="true" />
          </span>
          Abonos de clientes
          <ChevronDown
            className={styles.collectionsChevron}
            aria-hidden="true"
          />
        </span>
        <strong>
          {formatCashRegisterCurrency(session.receivableCollectionsTotal)}
        </strong>
        <small>
          {collections.length} {collections.length === 1 ? "abono" : "abonos"} ·
          Ver quiénes
        </small>
      </summary>
      <div
        className={styles.collectionsFilters}
        role="group"
        aria-label="Periodo de abonos"
      >
        <button
          type="button"
          aria-pressed={todayOnly}
          onClick={() => setTodayOnly(true)}
        >
          Hoy
        </button>
        <button
          type="button"
          aria-pressed={!todayOnly}
          onClick={() => setTodayOnly(false)}
        >
          Toda la caja
        </button>
      </div>
      <div role="status">
        {todayTotal !== null ? (
          <p className={styles.collectionsTotal}>
            Total de hoy <strong>{formatCashRegisterCurrency(todayTotal)}</strong>
          </p>
        ) : null}
      </div>
      <div className={styles.collectionsList} aria-live="polite">
        {visibleCollections.length === 0 ? (
          <p className={styles.collectionsEmpty}>
            No hay abonos de hoy en esta caja.
          </p>
        ) : null}
        {Array.from(customerCollections, ([customerId, payments]) => (
          <div className={styles.collectionGroup} key={customerId}>
            <p className={styles.collectionGroupTotal}>
              <strong>{getCollectionCustomerName(payments[0])}</strong>
              <span>
                Total{" "}
                {formatCashRegisterCurrency(
                  payments.reduce((total, { amount }) => total + amount, 0),
                )}
              </span>
            </p>
            {payments.map((payment) => (
              <CollectionRow collection={payment} key={payment.id} />
            ))}
          </div>
        ))}
        {individualCollections.map((collection) => (
          <CollectionRow
            collection={collection}
            key={collection.id}
            showCustomer
          />
        ))}
      </div>
    </details>
  );
}

function getCollectionCustomerName(collection: CashRegisterTransaction) {
  return collection.customerName ?? collection.concept.replace(/^Abono\s+/i, "");
}

function CollectionRow({
  collection,
  showCustomer = false,
}: {
  collection: Collection;
  showCustomer?: boolean;
}) {
  const paymentMethods = Array.from(new Set(collection.allocations.map(
    ({ paymentMethod }) =>
      paymentMethod ? getPaymentMethodLabel(paymentMethod) : "Sin especificar",
  )));

  return (
    <details className={styles.collection}>
      <summary className={styles.collectionItem}>
        <span>
          <strong>
            {showCustomer ? getCollectionCustomerName(collection) : "Abono"}
          </strong>
          <small>
            {collectionsDateTimeFormatter.format(new Date(collection.createdAt))}
          </small>
        </span>
        <span className={styles.collectionAmount}>
          <strong>{formatCashRegisterCurrency(collection.amount)}</strong>
          <small>{paymentMethods.join(" / ")}</small>
        </span>
        <ChevronDown aria-hidden="true" className={styles.chevron} />
      </summary>
      <ul className={styles.collectionApplications} aria-label="Ventas y productos del abono">
        {collection.allocations.map(({ id, amount, receivableApplication }) => (
          <li key={id}>
            <div className={styles.collectionApplicationTitle}>
              <strong>
                {receivableApplication
                  ? `Venta ${receivableApplication.saleNumber}`
                  : "Venta sin detalle disponible"}
              </strong>
              <span>Aplicado {formatCashRegisterCurrency(amount)}</span>
            </div>
            {receivableApplication?.products.length ? (
              <ul className={styles.collectionProducts}>
                {receivableApplication.products.map(({ name, quantity }, index) => (
                  <li key={index}>{quantity} × {name}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

function PaymentMethodDetails({
  label,
  method,
  session,
  reserveSummary,
}: {
  label: string;
  method: CashRegisterPaymentMethod;
  session: CashRegisterSession;
  reserveSummary?: ReserveSummary;
}) {
  const Icon = methodIcons[method];
  const isCash = method === "CASH";

  return (
    <details className={styles.method} data-method={method} open={isCash}>
      <summary>
        <span className={styles.methodIcon}>
          <Icon aria-hidden="true" />
        </span>
        <span className={styles.methodLabel}>{label}</span>
        <strong>
          {formatCashRegisterCurrency(getPaymentMethodBalance(session, method))}
        </strong>
        <ChevronDown aria-hidden="true" className={styles.chevron} />
      </summary>
      <div className={styles.methodRows}>
        {getPaymentMethodRows(session, method).map(
          ({ label: rowLabel, value, tone, kind }) => kind === "sent-transfers" ? (
            <CashRegisterSentTransfers
              key={rowLabel}
              session={session}
              method={method}
              total={value}
              reserveSummary={reserveSummary}
            />
          ) : (
            <div key={rowLabel}>
              <span>{rowLabel}</span>
              <strong data-tone={tone}>
                {tone === "danger"
                  ? getSignedCurrency(value)
                  : formatCashRegisterCurrency(value)}
              </strong>
            </div>
          ),
        )}
      </div>
    </details>
  );
}
