import { ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, Wallet } from "lucide-react";
import type { MovementLedgerItem } from "@/modules/cash-register/types/cash-register";
import {
  formatCashRegisterCurrency,
  formatCashRegisterDateTime,
  getPaymentMethodLabel,
} from "@/modules/cash-register/utils/format-cash-register";
import { joinClassNames } from "@/shared/utils/join-class-names";
import { formatSystemGeneratedText } from "@/shared/utils/format-system-generated-text";
import { SalesPaymentIcon } from "@/modules/sales/components/SalesVisuals";
import styles from "./CashRegisterRetailTransactionsTable.module.css";

type CashRegisterRetailTransactionsTableProps = {
  transactions: MovementLedgerItem[];
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  onOpenSale?: (saleId: string) => void;
  onDetail?: (item: MovementLedgerItem) => void;
};

function getSaleId(transaction: MovementLedgerItem) {
  if (
    transaction.source !== "SALE" ||
    transaction.referenceType !== "SALE" ||
    !transaction.referenceId
  ) {
    return null;
  }

  return transaction.referenceId;
}

function getStatusLabel(status: string) {
  switch (status) {
    case "COMPLETED":
    case "PAID":
      return "Pagada";
    case "PARTIALLY_PAID":
      return "Pago parcial";
    case "PENDING_PAYMENT":
    case "PENDING":
      return "En deuda";
    case "CANCELLED":
      return "Cancelada";
    case "RECORDED":
      return "Registrada";
    case "ACTIVE":
      return "Activo";
    case "REVERSED":
      return "Reversado";
    default:
      return status;
  }
}

function getKindIcon(direction: MovementLedgerItem["direction"]) {
  const Icon = direction === "IN" ? ArrowDownLeft : direction === "OUT" ? ArrowUpRight : ArrowLeftRight;
  return <Icon aria-hidden="true" />;
}

function getPaymentColumnLabel(transaction: MovementLedgerItem) {
  if (transaction.paymentMethods?.length) {
    return transaction.paymentMethods.map(getPaymentMethodLabel).join(" + ");
  }

  if (transaction.paymentMethod) {
    return getPaymentMethodLabel(transaction.paymentMethod);
  }

  if (transaction.scope === "INVENTORY") {
    return "No aplica";
  }

  if (
    transaction.previousStock !== null &&
    transaction.newStock !== null &&
    transaction.direction !== "ADJUSTMENT"
  ) {
    return `${transaction.previousStock} -> ${transaction.newStock}`;
  }

  if (transaction.newStock !== null) {
    return `Stock final ${transaction.newStock}`;
  }

  if (transaction.source === "SALE" && transaction.status === "PENDING_PAYMENT") {
    return "Crédito";
  }
  if (transaction.source === "SALE" && transaction.status === "PARTIALLY_PAID") {
    return "Pago parcial";
  }
  return "Sin especificar";
}

function getValueLabel(transaction: MovementLedgerItem) {
  if (transaction.amount !== null) {
    return formatCashRegisterCurrency(transaction.amount);
  }

  if (transaction.quantity !== null) {
    const { direction, kind, quantity } = transaction;
    const signedQuantity =
      direction === "OUT" || kind === "SALE_OUT"
        ? -Math.abs(quantity)
        : direction === "IN" ? Math.abs(quantity) : quantity;

    return `${signedQuantity > 0 ? "+" : ""}${signedQuantity} und`;
  }

  if (transaction.newStock !== null) {
    return `Ajuste a ${transaction.newStock}`;
  }

  return "—";
}

function shouldShowSaleBreakdown(transaction: MovementLedgerItem) {
  if (transaction.source !== "SALE" || transaction.amount === null) {
    return false;
  }

  return (
    transaction.pendingAmount !== null &&
    transaction.pendingAmount !== undefined &&
    transaction.pendingAmount > 0
  );
}

function getProductsLabel(transaction: MovementLedgerItem) {
  if (transaction.productNames?.length) {
    return transaction.productNames.join(", ");
  }

  return transaction.productName ?? "—";
}

export function CashRegisterRetailTransactionsTable({
  emptyActionLabel,
  emptyDescription,
  onEmptyAction,
  onOpenSale,
  onDetail,
  transactions,
}: CashRegisterRetailTransactionsTableProps) {
  if (transactions.length === 0) {
    return (
      <div className={styles.emptyState}>
        <span className={styles.emptyIcon} aria-hidden="true">
          <Wallet />
        </span>
        <p className={styles.emptyTitle}>
          No hay movimientos para el período y los filtros seleccionados.
        </p>
        {emptyDescription ? (
          <p className={styles.emptyDescription}>{emptyDescription}</p>
        ) : null}
        {emptyActionLabel && onEmptyAction ? (
          <button
            className={styles.emptyActionButton}
            type="button"
            onClick={onEmptyAction}
          >
            {emptyActionLabel}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={styles.tableScroller}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th aria-hidden="true" />
            <th>Concepto</th>
            <th>Productos</th>
            <th>Valor</th>
            <th>Medio de pago</th>
            <th>Fecha y hora</th>
            <th>Estado</th>
            {onOpenSale || onDetail ? <th>Acciones</th> : null}
          </tr>
        </thead>
        <tbody>
          {transactions.map((transaction) => {
            const saleId = getSaleId(transaction);
            const method = transaction.paymentMethods?.length === 1
              ? transaction.paymentMethods[0]
              : transaction.paymentMethods?.length
                ? null
                : transaction.paymentMethod ??
                  (transaction.source === "SALE" && transaction.status === "PENDING_PAYMENT" ? "CREDIT" : null);

            return (
              <tr key={transaction.id}>
                <td>
                  {saleId && onOpenSale ? (
                    <button
                      aria-label={`Gestionar ${transaction.concept}`}
                      className={joinClassNames(
                        styles.kindIcon,
                        styles.kindIconButton,
                        styles.kindIconIncome,
                      )}
                      title="Ver detalle de la venta"
                      type="button"
                      onClick={() => onOpenSale(saleId)}
                    >
                      {getKindIcon(transaction.direction)}
                    </button>
                  ) : (
                    <span
                      className={joinClassNames(
                        styles.kindIcon,
                        transaction.direction === "IN" && styles.kindIconIncome,
                        transaction.direction === "OUT" &&
                          styles.kindIconExpense,
                        transaction.direction === "ADJUSTMENT" &&
                          styles.kindIconAdjustment,
                      )}
                    >
                      {getKindIcon(transaction.direction)}
                    </span>
                  )}
                </td>
                <td data-label="Concepto">
                  <div className={styles.conceptCell}>
                    <strong className={styles.conceptTitle}>
                      {formatSystemGeneratedText(transaction.concept)}
                    </strong>
                    {transaction.details ? (
                      <span className={styles.conceptDetails}>
                        {transaction.details}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td data-label="Productos">
                  <span
                    className={styles.productsCell}
                    title={getProductsLabel(transaction)}
                  >
                    {getProductsLabel(transaction)}
                  </span>
                </td>
                <td data-label="Valor">
                  <div className={styles.valueCell}>
                    <strong>{getValueLabel(transaction)}</strong>
                    {shouldShowSaleBreakdown(transaction) ? (
                      <span className={styles.valueBreakdown}>
                        Ingresó {formatCashRegisterCurrency(transaction.collectedAmount ?? 0)}
                        <span className={styles.valuePending}>
                          Pendiente {formatCashRegisterCurrency(transaction.pendingAmount ?? 0)}
                        </span>
                      </span>
                    ) : null}
                  </div>
                </td>
                <td data-label="Medio de pago">
                  <span className={styles.paymentCell}>
                    {method ? <SalesPaymentIcon method={method} /> : null}
                    {getPaymentColumnLabel(transaction)}
                  </span>
                </td>
                <td data-label="Fecha y hora">{formatCashRegisterDateTime(transaction.createdAt)}</td>
                <td data-label="Estado">
                  <span
                    className={joinClassNames(
                      styles.statusPill,
                      (transaction.status === "COMPLETED" ||
                        transaction.status === "PAID" ||
                        transaction.status === "RECORDED") &&
                        styles.statusPaid,
                      transaction.status === "PARTIALLY_PAID" &&
                        styles.statusPartial,
                      (transaction.status === "PENDING_PAYMENT" ||
                        transaction.status === "PENDING") &&
                        styles.statusPending,
                      (transaction.status === "ACTIVE" ||
                        transaction.status === "REVERSED") &&
                        styles.statusNeutral,
                      transaction.status === "CANCELLED" &&
                        styles.statusCancelled,
                    )}
                  >
                    {getStatusLabel(transaction.status)}
                  </span>
                </td>
                {(onOpenSale || onDetail) && (
                  <td className={styles.actionsCell}>
                    {onDetail ? (
                      <button className={styles.saleAction} type="button" onClick={() => onDetail(transaction)}>
                        Ver detalle <ArrowRight aria-hidden="true" />
                      </button>
                    ) : saleId && onOpenSale ? (
                      <button
                        className={styles.saleAction}
                        type="button"
                        onClick={() => onOpenSale(saleId)}
                      >
                        Gestionar <ArrowRight aria-hidden="true" />
                      </button>
                    ) : (
                      <span className={styles.noAction}>—</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
