import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import type {
  CashRegisterPaymentMethod,
  CashRegisterSession,
  ReserveSummary,
} from "@/modules/cash-register/types/cash-register";
import {
  formatCashRegisterCurrency,
  getPaymentMethodLabel,
} from "@/modules/cash-register/utils/format-cash-register";
import { getSignedCurrency } from "@/modules/cash-register/utils/cash-register-summary";
import styles from "./CashRegisterSentTransfers.module.css";

const dateFormatter = new Intl.DateTimeFormat("es-CO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Bogota",
});

export function CashRegisterSentTransfers({
  session,
  method,
  total,
  reserveSummary,
}: {
  session: CashRegisterSession;
  method: CashRegisterPaymentMethod;
  total: number;
  reserveSummary?: ReserveSummary | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const movements = [
    ...session.transfers
      .filter((transfer) => transfer.fromMethod === method)
      .map((transfer) => ({
        id: `transfer-${transfer.id}`,
        destination: getPaymentMethodLabel(transfer.toMethod),
        amount: transfer.amount,
        notes: transfer.notes,
        createdAt: transfer.createdAt,
      })),
    ...(reserveSummary?.movements ?? [])
      .filter(
        (movement) =>
          String(movement.cashRegisterId) === String(session.id) &&
          movement.method === method &&
          movement.amount > 0,
      )
      .map((movement) => ({
        id: `reserve-${movement.id}`,
        destination: "Reserva del negocio",
        amount: movement.amount,
        notes: movement.notes,
        createdAt: movement.createdAt,
      })),
  ].sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));

  const detailTotal = movements.reduce((sum, movement) => sum + movement.amount, 0);
  const complete = Math.abs(detailTotal - total) < 0.01;

  return (
    <section className={styles.breakdown} data-expanded={expanded}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={() => setExpanded((current) => !current)}
      >
        <span>
          <ChevronDown aria-hidden="true" size={14} />
          Transferencias enviadas
        </span>
        <strong>{getSignedCurrency(total)}</strong>
      </button>
      <div id={detailsId} className={styles.detail} hidden={!expanded}>
        {!complete && (
          <p className={styles.notice}>
            El detalle disponible suma {formatCashRegisterCurrency(detailTotal)} de {formatCashRegisterCurrency(total)}. Actualiza la página para consultar los movimientos pendientes.
          </p>
        )}
        {movements.length ? (
          <ul aria-label="Detalle de transferencias enviadas">
            {movements.map((movement) => (
              <li key={movement.id}>
                <div className={styles.movementHeading}>
                  <strong>Hacia {movement.destination}</strong>
                  <strong>{formatCashRegisterCurrency(movement.amount)}</strong>
                </div>
                <time dateTime={movement.createdAt}>
                  {dateFormatter.format(new Date(movement.createdAt))}
                </time>
                {movement.notes && <p>{movement.notes}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.notice}>No hay movimientos disponibles para mostrar.</p>
        )}
      </div>
    </section>
  );
}
