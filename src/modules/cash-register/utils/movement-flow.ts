import type { MovementLedgerItem, MovementsOverview } from "../types/cash-register";

const businessDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function movementCashAmount(item: MovementLedgerItem): number | null {
  if (item.scope !== "CASH" || item.status === "CANCELLED" || item.status === "REVERSED") return null;
  if (item.kind === "SALE") return item.collectedAmount && item.collectedAmount > 0 ? item.collectedAmount : null;
  if (item.kind === "EXPENSE" && item.status !== "PAID") return null;
  if (["EXPENSE", "DEBT_PAYMENT", "SUPPLIER_PURCHASE_PAYMENT", "OWNER_LOAN",
    "OWNER_LOAN_PAYMENT", "MANUAL_INCOME", "MANUAL_EXPENSE", "CANCELLATION"].includes(item.kind)) {
    return item.amount;
  }
  return null;
}

export function getMovementCashFlow(overview: MovementsOverview) {
  const days = new Map<string, { date: string; entradas: number; salidas: number; neto: number }>();
  let incoming = 0;
  let outgoing = 0;
  for (const item of overview.transactions) {
    const amount = movementCashAmount(item);
    if (amount === null || !Number.isFinite(amount) || (item.direction !== "IN" && item.direction !== "OUT")) continue;
    const timestamp = new Date(item.createdAt);
    if (!Number.isFinite(timestamp.getTime())) continue;
    const dateParts = businessDay.formatToParts(timestamp);
    const year = dateParts.find((part) => part.type === "year")?.value;
    const month = dateParts.find((part) => part.type === "month")?.value;
    const dayOfMonth = dateParts.find((part) => part.type === "day")?.value;
    const date = `${year}-${month}-${dayOfMonth}`;
    const day = days.get(date) ?? { date, entradas: 0, salidas: 0, neto: 0 };
    const cents = Math.round(amount * 100);
    if (item.direction === "IN") { day.entradas += cents; incoming += cents; }
    else { day.salidas += cents; outgoing += cents; }
    days.set(date, day);
  }
  return {
    entries: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).map((day) => ({
      date: day.date, entradas: day.entradas / 100, salidas: day.salidas / 100, neto: (day.entradas - day.salidas) / 100,
    })),
    incoming: incoming / 100,
    outgoing: outgoing / 100,
    reconciles: incoming - outgoing === Math.round(overview.balance * 100),
  };
}
