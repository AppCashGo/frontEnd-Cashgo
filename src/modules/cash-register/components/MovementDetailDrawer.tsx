import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, ReceiptText } from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { AppDrawer } from "@/shared/components/ui/AppDrawer";
import { formatSystemGeneratedText } from "@/shared/utils/format-system-generated-text";
import { SalesPaymentIcon } from "@/modules/sales/components/SalesVisuals";
import type { ReserveSummary, MovementLedgerItem } from "../types/cash-register";
import { formatCashRegisterCurrency as money, formatCashRegisterDateTime, getPaymentMethodLabel } from "../utils/format-cash-register";
import { movementCashAmount } from "../utils/movement-flow";
import type { CashRegisterTransferHistoryItem } from "./CashRegisterTransferHistoryTable";
import { ReserveAdjustmentActions } from "./ReserveAdjustmentActions";
import styles from "./MovementDetailDrawer.module.css";

export function MovementDetailDrawer({ detail, onClose, onOpenSale, reserveSummary, canAdjustReserve }: {
  detail: MovementLedgerItem | CashRegisterTransferHistoryItem | null;
  onClose: () => void;
  onOpenSale: (id: string) => void;
  reserveSummary?: ReserveSummary;
  canAdjustReserve?: boolean;
}) {
  if (!detail) return null;

  const item = "scope" in detail ? detail : null;
  const transfer = "movement" in detail ? detail : null;
  const cash = item ? movementCashAmount(item) : null;
  const tone = transfer ? "transfer" : cash === null ? "neutral" : item?.direction === "OUT" ? "out" : "in";
  const Icon = tone === "transfer" ? ArrowRightLeft : tone === "out" ? ArrowUpRight : tone === "in" ? ArrowDownLeft : ReceiptText;
  const title = item ? formatSystemGeneratedText(item.concept) : transfer?.movement;
  const saleId = item?.referenceType === "SALE" ? item.referenceId : null;
  const methods = item?.paymentMethods?.length ? item.paymentMethods : item?.paymentMethod ? [item.paymentMethod] : [];
  const products = item?.productNames?.length ? item.productNames : item?.productName ? [item.productName] : [];

  return (
    <AppDrawer
      isOpen
      title={title ?? "Detalle del movimiento"}
      description={formatCashRegisterDateTime(detail.createdAt)}
      onClose={onClose}
      footer={saleId ? <AppButton onClick={() => onOpenSale(String(saleId))}>Gestionar venta</AppButton> : undefined}
    >
      <section className={styles.amount} data-tone={tone}>
        <Icon aria-hidden="true" />
        <div>
          <span>{transfer ? (transfer.kind === "RESERVE" ? "Movimiento de reserva" : "Traslado interno") : item?.kind === "SALE" ? "Valor de la venta" : "Valor registrado"}</span>
          <strong>{detail.amount === null ? (item?.quantity == null ? "—" : `${item.quantity} und`) : money(detail.amount)}</strong>
        </div>
      </section>
      {(cash !== null || (item?.pendingAmount ?? 0) > 0) && (
        <dl className={styles.dl}>
          {cash !== null && <div><dt>{tone === "out" ? "Salida identificada" : "Entrada identificada"}</dt><dd>{money(cash)}</dd></div>}
          {(item?.pendingAmount ?? 0) > 0 && <div><dt>Saldo pendiente</dt><dd>{money(item?.pendingAmount ?? 0)}</dd></div>}
        </dl>
      )}
      {transfer?.reserveMovement?.kind === "ADJUSTMENT" && reserveSummary && (
        <ReserveAdjustmentActions key={transfer.id} movement={transfer.reserveMovement}
          summary={reserveSummary} canAdjust={Boolean(canAdjustReserve)} />
      )}
      {methods.length > 0 && (
        <div><h3 className={styles.heading}>Medios de pago</h3>
          <ul className={styles.methods}>{methods.map((method) => <li key={method}><SalesPaymentIcon method={method} /> {getPaymentMethodLabel(method)}</li>)}</ul>
        </div>
      )}
      {(transfer?.responsible || item?.userName || item?.referenceId) && (
        <dl className={styles.dl}>
          {(transfer?.responsible || item?.userName) && <div><dt>Responsable</dt><dd>{transfer?.responsible ?? item?.userName}</dd></div>}
          {item?.referenceId && <div><dt>Referencia</dt><dd>#{item.referenceId}</dd></div>}
        </dl>
      )}
      {products.length > 0 && <div><h3 className={styles.heading}>Productos</h3><p className={styles.note}>{products.join(", ")}</p></div>}
      {(transfer?.notes || item?.details) && <div><h3 className={styles.heading}>Información del registro</h3><p className={styles.note}>{transfer?.notes ?? item?.details}</p></div>}
    </AppDrawer>
  );
}
