import { useState } from "react";
import { createPortal } from "react-dom";
import {
  Banknote,
  Calculator,
  Coins,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { AppButton } from "@/shared/components/ui/AppButton";
import { ModalShell } from "@/shared/components/ui/ModalShell";
import styles from "./CashDenominationDialog.module.css";

const denominations = [
  { id: "note100000", value: 100000, kind: "note", color: "green" },
  { id: "note50000", value: 50000, kind: "note", color: "violet" },
  { id: "note20000", value: 20000, kind: "note", color: "orange" },
  { id: "note10000", value: 10000, kind: "note", color: "red" },
  { id: "note5000", value: 5000, kind: "note", color: "brown" },
  { id: "note2000", value: 2000, kind: "note", color: "blue" },
  { id: "note1000", value: 1000, kind: "note", color: "slate" },
  { id: "coin1000", value: 1000, kind: "coin" },
  { id: "coin500", value: 500, kind: "coin" },
  { id: "coin200", value: 200, kind: "coin" },
  { id: "coin100", value: 100, kind: "coin" },
  { id: "coin50", value: 50, kind: "coin" },
  { id: "coin20", value: 20, kind: "coin" },
  { id: "coin10", value: 10, kind: "coin" },
] as const;

const maxCash = 9_999_999_999;
const money = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

type DenominationId = (typeof denominations)[number]["id"];
type Counts = Partial<Record<DenominationId, string>>;

type CashDenominationDialogProps = {
  expectedAmount?: number;
  applyLabel?: string;
  onApply: (amount: number) => void;
  onClose: () => void;
};

export function CashDenominationDialog({
  expectedAmount,
  applyLabel = "Usar total",
  onApply,
  onClose,
}: CashDenominationDialogProps) {
  const [counts, setCounts] = useState<Counts>({});
  const total = denominations.reduce(
    (sum, { id, value }) => sum + Number(counts[id] || "0") * value,
    0,
  );
  const difference =
    expectedAmount === undefined
      ? undefined
      : Math.round((total - expectedAmount) * 100) / 100;
  const valid = Number.isSafeInteger(total) && total <= maxCash;

  function changeCount(id: DenominationId, value: number, raw: string) {
    if (!/^\d*$/.test(raw)) return;
    const quantity = Number(raw);
    if (
      !Number.isSafeInteger(quantity) ||
      quantity > Math.floor(maxCash / value)
    )
      return;
    setCounts((current) => ({ ...current, [id]: raw }));
  }

  function renderGroup(kind: "note" | "coin") {
    return (
      <section className={styles.group}>
        <h3>
          {kind === "note" ? <Banknote size={19} /> : <Coins size={19} />}
          {kind === "note" ? "Billetes" : "Monedas"}
        </h3>
        <div className={styles.columnHead} aria-hidden="true">
          <span>Denominación</span>
          <span>Cantidad</span>
          <span>Subtotal</span>
        </div>
        {denominations
          .filter((denomination) => denomination.kind === kind)
          .map((denomination) => {
            const { id, value } = denomination;
            const count = Number(counts[id] || "0");
            const label = `${kind === "note" ? "Billetes" : "Monedas"} de ${money.format(value)}`;
            return (
              <div className={styles.row} key={id}>
                <span className={styles.denomination}>
                  <span
                    className={styles.denominationIcon}
                    data-kind={kind}
                    data-color={
                      "color" in denomination ? denomination.color : undefined
                    }
                  >
                    {kind === "note" ? (
                      <Banknote size={18} aria-hidden="true" />
                    ) : (
                      <Coins size={17} aria-hidden="true" />
                    )}
                  </span>
                  <strong>{money.format(value)}</strong>
                </span>
                <div className={styles.quantity}>
                  <button
                    type="button"
                    aria-label={`Quitar uno de ${label}`}
                    disabled={count === 0}
                    onClick={() => changeCount(id, value, String(count - 1))}
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    aria-label={label}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    value={counts[id] ?? ""}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) =>
                      changeCount(id, value, event.target.value)
                    }
                  />
                  <button
                    type="button"
                    aria-label={`Agregar uno de ${label}`}
                    disabled={count >= Math.floor(maxCash / value)}
                    onClick={() => changeCount(id, value, String(count + 1))}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                <span className={styles.subtotal}>
                  {money.format(count * value)}
                </span>
              </div>
            );
          })}
      </section>
    );
  }

  return createPortal(
    <ModalShell
      isOpen
      ariaLabel="Contar efectivo"
      closeLabel="Cerrar contador"
      className={styles.backdrop}
      panelClassName={styles.dialog}
      onClose={onClose}
    >
      <div className={styles.header}>
        <span className={styles.headerIcon}>
          <Calculator size={24} />
        </span>
        <div>
          <h2>Contar efectivo</h2>
          <p>Ingresa la cantidad de billetes y monedas que tienes en caja.</p>
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.groups}>
          {renderGroup("note")}
          {renderGroup("coin")}
        </div>
      </div>
      <div className={styles.footer}>
        <div className={styles.summary} aria-live="polite">
          <div className={styles.total}>
            <span>Total contado</span>
            <strong>{money.format(total)}</strong>
          </div>
          {difference !== undefined && (
            <div className={styles.comparison}>
              <span>
                Efectivo esperado{" "}
                <strong>{money.format(expectedAmount!)}</strong>
              </span>
              <span
                className={styles.difference}
                data-result={
                  difference === 0 ? "match" : difference < 0 ? "short" : "over"
                }
              >
                {difference === 0
                  ? "Sin diferencia"
                  : difference < 0
                    ? "Faltante"
                    : "Sobrante"}
                <strong>{money.format(Math.abs(difference))}</strong>
              </span>
            </div>
          )}
        </div>
        {!valid && (
          <p role="alert" className={styles.error}>
            El total supera el importe máximo admitido para una caja.
          </p>
        )}
        <div className={styles.actions}>
          <AppButton
            variant="secondary"
            startIcon={<RotateCcw size={17} />}
            onClick={() => setCounts({})}
          >
            Limpiar conteo
          </AppButton>
          <AppButton disabled={!valid} onClick={() => onApply(total)}>
            {applyLabel}
          </AppButton>
        </div>
      </div>
    </ModalShell>,
    document.body,
  );
}

export function CashDenominationButton({
  expectedAmount,
  disabled,
  onApply,
}: {
  expectedAmount?: number;
  disabled?: boolean;
  onApply: (amount: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <AppButton
        size="sm"
        variant="secondary"
        startIcon={<Calculator size={17} />}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Contar billetes y monedas
      </AppButton>
      {open && (
        <CashDenominationDialog
          expectedAmount={expectedAmount}
          onClose={() => setOpen(false)}
          onApply={(amount) => {
            onApply(amount);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
