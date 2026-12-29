import { useState } from "react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { useReverseReserveAdjustmentMutation } from "../hooks/use-cash-register-query";
import type { CashRegisterPaymentMethod, ReserveMovement, ReserveSummary } from "../types/cash-register";
import { cashRegisterPaymentMethods } from "../utils/cash-register-summary";
import { formatCashRegisterCurrency as money, getPaymentMethodLabel } from "../utils/format-cash-register";
import styles from "./MovementDetailDrawer.module.css";

export function ReserveAdjustmentActions({ movement, summary, canAdjust }: {
  movement: ReserveMovement;
  summary: ReserveSummary;
  canAdjust: boolean;
}) {
  const [mode, setMode] = useState<"reverse" | "correct" | null>(null);
  const [reason, setReason] = useState("");
  const [method, setMethod] = useState<CashRegisterPaymentMethod>(movement.method);
  const [amount, setAmount] = useState("");
  const mutation = useReverseReserveAdjustmentMutation();
  const current = summary.balances.find(balance => balance.method === movement.method)?.amount ?? 0;
  const restored = Math.round((current - movement.amount) * 100) / 100;
  const cancelled = movement.reversedByMovementId != null || mutation.isSuccess;
  const isReversal = movement.reversesMovementId != null;
  const canSubmit = reason.trim().length > 0 && (mode !== "correct" ||
    (amount.trim().length > 0 && Number.isFinite(Number(amount)) && Number(amount) >= 0));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSubmit || !mode || mutation.isPending) return;
    try {
      await mutation.mutateAsync({
        id: String(movement.id),
        input: {
          reason: reason.trim(),
          ...(mode === "correct" ? { replacement: { method, amount: Number(amount) } } : {}),
        },
      });
      setMode(null);
    } catch {
      // The mutation error remains visible for correction and retry.
    }
  }

  return (
    <section className={styles.adjustment}>
      <h3 className={styles.heading}>Conciliación de reserva</h3>
      <dl className={styles.dl}>
        <div><dt>Medio</dt><dd>{getPaymentMethodLabel(movement.method)}</dd></div>
        {movement.balanceBefore !== undefined && <div><dt>Saldo anterior</dt><dd>{money(movement.balanceBefore)}</dd></div>}
        {movement.balanceAfter !== undefined && <div><dt>Saldo conciliado</dt><dd>{money(movement.balanceAfter)}</dd></div>}
      </dl>
      {isReversal ? <p className={styles.note}>Anulación de la conciliación #{movement.reversesMovementId}.</p>
        : cancelled ? <p role="status" className={styles.note}>Conciliación anulada. El historial conserva el movimiento original.</p>
        : canAdjust && movement.canReverse === true ? (
          <>
            <div className={styles.adjustmentActions}>
              <AppButton type="button" variant="secondary" onClick={() => { setMode("correct"); mutation.reset(); }}>Corregir conciliación</AppButton>
              <AppButton type="button" variant="danger" onClick={() => { setMode("reverse"); mutation.reset(); }}>Anular conciliación</AppButton>
            </div>
            {mode && (
              <form className={styles.adjustmentForm} onSubmit={submit}>
                <p className={styles.note}>Al anular, el saldo actual de {getPaymentMethodLabel(movement.method)} pasará de {money(current)} a {money(restored)}. Se conservarán los movimientos posteriores.</p>
                {mode === "correct" && (
                  <>
                    <label>Medio correcto
                      <select value={method} disabled={mutation.isPending} onChange={event => setMethod(event.target.value as CashRegisterPaymentMethod)}>
                        {cashRegisterPaymentMethods.map(option => <option key={option.method} value={option.method}>{option.label}</option>)}
                      </select>
                    </label>
                    <label>Saldo real actual del medio correcto
                      <input type="number" inputMode="decimal" min="0" step="0.01" required value={amount}
                        disabled={mutation.isPending} onChange={event => setAmount(event.target.value)} placeholder="0" />
                    </label>
                  </>
                )}
                <label>Motivo de {mode === "correct" ? "la corrección" : "la anulación"}
                  <textarea value={reason} onChange={event => setReason(event.target.value)} required maxLength={180}
                    disabled={mutation.isPending} placeholder="Ej. Registré el saldo de Nequi en efectivo" />
                </label>
                {mutation.isError && <p role="alert" className={styles.adjustmentError}>{getErrorMessage(mutation.error, "No se pudo actualizar la conciliación.")}</p>}
                <div className={styles.adjustmentActions}>
                  <AppButton type="button" variant="secondary" disabled={mutation.isPending} onClick={() => setMode(null)}>Volver</AppButton>
                  <AppButton type="submit" variant={mode === "reverse" ? "danger" : "primary"} disabled={!canSubmit || mutation.isPending}>
                    {mutation.isPending ? "Guardando…" : mode === "reverse" ? "Confirmar anulación" : "Confirmar corrección"}
                  </AppButton>
                </div>
              </form>
            )}
          </>
        ) : canAdjust && movement.canReverse === false ? <p className={styles.note}>Hay una conciliación posterior de este medio. Revisa el saldo actual desde la reserva.</p> : null}
    </section>
  );
}
