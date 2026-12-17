import type { CashRegisterSession } from "../types/cash-register";

export const cashPeriods = [
  ["today", "Hoy"],
  ["yesterday", "Ayer"],
  ["week", "Últimos 7 días"],
  ["monthRolling", "Últimos 30 días"],
  ["month", "Este mes"],
  ["lastMonth", "Mes anterior"],
  ["custom", "Rango personalizado"],
] as const;

export type CashPeriod = (typeof cashPeriods)[number][0];
export type CashRange = { from: string; to: string };
export type CashVariance = "pending" | "matched" | "short" | "over";

export function cashDay(value: string | Date) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function offset(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function periodRange(
  period: Exclude<CashPeriod, "custom">,
  now = new Date(),
): CashRange {
  const today = cashDay(now);
  if (period === "today") return { from: today, to: today };
  if (period === "yesterday") {
    const yesterday = cashDay(offset(now, -1));
    return { from: yesterday, to: yesterday };
  }
  if (period === "week" || period === "monthRolling") {
    return {
      from: cashDay(offset(now, period === "week" ? -6 : -29)),
      to: today,
    };
  }
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  return period === "month"
    ? { from: cashDay(start), to: today }
    : {
        from: cashDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: cashDay(offset(start, -1)),
      };
}

export function previousCashRange(range: CashRange): CashRange | null {
  if (!range.from || !range.to || range.from > range.to) return null;
  const first = Date.parse(range.from);
  const last = Date.parse(range.to);
  const day = 86_400_000;
  return {
    from: new Date(first - (last - first + day)).toISOString().slice(0, 10),
    to: new Date(first - day).toISOString().slice(0, 10),
  };
}

export function inCashRange(session: CashRegisterSession, range: CashRange) {
  const day = cashDay(session.openedAt);
  return (!range.from || day >= range.from) && (!range.to || day <= range.to);
}

export function cashDifference(session: CashRegisterSession) {
  if (session.status === "OPEN") return null;
  const difference =
    session.reconciliations.find((row) => row.type === "FINAL")?.difference ??
    session.difference;
  return difference === null ? null : Math.round(difference * 100) / 100;
}

export function cashVariance(session: CashRegisterSession): CashVariance {
  const difference = cashDifference(session);
  if (difference === null) return "pending";
  if (difference === 0) return "matched";
  return difference < 0 ? "short" : "over";
}

export function summarizeCashHistory(
  sessions: CashRegisterSession[],
  plannedCounts: number | undefined,
) {
  const days = new Map<
    string,
    {
      day: string;
      income: number;
      expense: number;
      net: number;
      short: number;
      over: number;
    }
  >();
  const methods = new Map<string, number>();
  const states: Record<CashVariance, number> = {
    pending: 0,
    matched: 0,
    short: 0,
    over: 0,
  };
  let income = 0,
    expense = 0,
    short = 0,
    over = 0,
    completed = 0,
    expected = 0;

  for (const session of sessions) {
    const key = cashDay(session.openedAt);
    const day = days.get(key) ?? {
      day: key,
      income: 0,
      expense: 0,
      net: 0,
      short: 0,
      over: 0,
    };
    const received = Math.round(session.totalIncome * 100);
    const paid = Math.round(session.expensesTotal * 100);
    const difference = Math.round((cashDifference(session) ?? 0) * 100);
    const final = session.reconciliations.find((row) => row.type === "FINAL");
    const target =
      final?.sequence ??
      (session.status === "OPEN" ? plannedCounts : undefined);
    if (target) {
      expected += target;
      completed += Math.min(target, session.reconciliations.length);
    }

    states[cashVariance(session)]++;
    income += received;
    expense += paid;
    short += Math.max(0, -difference);
    over += Math.max(0, difference);
    day.income += received / 100;
    day.expense += paid / 100;
    day.net += (received - paid) / 100;
    day.short += Math.max(0, -difference) / 100;
    day.over += Math.max(0, difference) / 100;
    days.set(key, day);

    for (const entry of session.entries) {
      if (entry.type !== "INCOME") continue;
      const method = entry.paymentMethod ?? "CASH";
      methods.set(
        method,
        (methods.get(method) ?? 0) + Math.round(entry.amount * 100),
      );
    }
  }

  return {
    income: income / 100,
    expense: expense / 100,
    net: (income - expense) / 100,
    short: short / 100,
    over: over / 100,
    completed,
    expected,
    states,
    averageIncome: days.size ? income / (days.size * 100) : 0,
    averageExpense: days.size ? expense / (days.size * 100) : 0,
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    methods: [...methods]
      .map(([method, amount]) => ({ method, amount: amount / 100 }))
      .sort((a, b) => b.amount - a.amount),
  };
}
