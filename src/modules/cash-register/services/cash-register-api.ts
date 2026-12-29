import {
  getBlob,
  getJson,
  postJson,
  putJson,
} from "@/shared/services/api-client";
import { getAuthAccessToken } from "@/shared/services/auth-session";
import type {
  CashRegisterAssignee,
  CashRegisterManualEntryInput,
  CashRegisterReportDownloadInput,
  CashRegisterSession,
  CloseCashRegisterInput,
  MovementsOverview,
  OpenCashRegisterInput,
  PaymentMethodTransferInput,
  ReserveSummary,
  ReserveBalanceAdjustmentInput,
  ReverseReserveAdjustmentInput,
  ReserveTransferInput,
  CashReconciliationInput,
  SimpleCashConfig,
} from "@/modules/cash-register/types/cash-register";

function normalizeRequiredCashRegisterSession(
  session: CashRegisterSession,
): CashRegisterSession {
  return {
    ...session,
    paymentMethods: Array.isArray(session.paymentMethods)
      ? session.paymentMethods
      : [],
    entries: Array.isArray(session.entries) ? session.entries : [],
    transactions: Array.isArray(session.transactions)
      ? session.transactions
      : [],
    transfers: Array.isArray(session.transfers) ? session.transfers : [],
    reconciliations: Array.isArray(session.reconciliations)
      ? session.reconciliations
      : [],
  };
}

function normalizeCashRegisterSession(
  session: CashRegisterSession | null,
): CashRegisterSession | null {
  return session ? normalizeRequiredCashRegisterSession(session) : null;
}

function normalizeReserveSummary(summary: ReserveSummary): ReserveSummary {
  return {
    ...summary,
    balances: Array.isArray(summary.balances) ? summary.balances : [],
    movements: Array.isArray(summary.movements) ? summary.movements : [],
  };
}

export function getCashRegisterAssignees() {
  return getJson<CashRegisterAssignee[]>("/cash-register/assignees", {
    accessToken: getAuthAccessToken(),
  });
}

export function getCurrentCashRegisterSession(businessId?: string) {
  return getJson<CashRegisterSession | null>("/cash-register/current", {
    accessToken: getAuthAccessToken(),
    businessId,
  }).then(normalizeCashRegisterSession);
}

export function getCashRegisterHistory(businessId?: string) {
  return getJson<CashRegisterSession[]>("/cash-register/history", {
    accessToken: getAuthAccessToken(),
    businessId,
  }).then((sessions) =>
    Array.isArray(sessions)
      ? sessions.map(normalizeRequiredCashRegisterSession)
      : [],
  );
}

export function getLatestClosedCashRegister(businessId?: string) {
  return getJson<CashRegisterSession | null>(
    "/cash-register/history/latest-closed",
    {
      accessToken: getAuthAccessToken(),
      businessId,
    },
  ).then(normalizeCashRegisterSession);
}

export function downloadSimpleCashHistoryPdf(filters: {
  from?: string;
  before?: string;
  responsibleUserId?: string;
  status?: string;
  variance?: string;
}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return getBlob(`/cash-register/history/pdf?${params}`, {
    accessToken: getAuthAccessToken(),
    accept: "application/pdf",
  });
}

export function getMovementsOverview(
  input: {
    from?: string;
    to?: string;
    search?: string;
    type?: "ALL" | "INCOME" | "EXPENSE";
  },
  businessId?: string,
) {
  const searchParams = new URLSearchParams();

  if (input.from) {
    searchParams.set("from", input.from);
  }

  if (input.to) {
    searchParams.set("to", input.to);
  }

  if (input.search) {
    searchParams.set("search", input.search);
  }

  if (input.type) {
    searchParams.set("type", input.type);
  }

  return getJson<MovementsOverview>(
    `/movements/overview?${searchParams.toString()}`,
    {
      accessToken: getAuthAccessToken(),
      businessId,
    },
  );
}

export function openCashRegister(input: OpenCashRegisterInput) {
  return postJson<CashRegisterSession, OpenCashRegisterInput>(
    "/cash-register/open",
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  );
}

export function closeCashRegister(input: CloseCashRegisterInput) {
  return postJson<CashRegisterSession, CloseCashRegisterInput>(
    "/cash-register/close",
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  );
}

export function createCashRegisterManualEntry(
  input: CashRegisterManualEntryInput,
) {
  return postJson<CashRegisterSession, CashRegisterManualEntryInput>(
    "/cash-register/manual-entry",
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  );
}

export function createCashReconciliation(input: CashReconciliationInput) {
  return postJson<CashRegisterSession, CashReconciliationInput>(
    "/cash-register/reconciliations",
    input,
    { accessToken: getAuthAccessToken() },
  ).then(normalizeRequiredCashRegisterSession);
}

export function getSimpleCashConfig(businessId?: string) {
  return getJson<SimpleCashConfig>("/cash-register/simple-config", {
    accessToken: getAuthAccessToken(),
    businessId,
  });
}

export function updateSimpleCashConfig(input: SimpleCashConfig) {
  return putJson<SimpleCashConfig, SimpleCashConfig>(
    "/cash-register/simple-config",
    input,
    { accessToken: getAuthAccessToken() },
  );
}

export function createPaymentMethodTransfer(input: PaymentMethodTransferInput) {
  return postJson<CashRegisterSession, PaymentMethodTransferInput>(
    "/cash-register/transfer",
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  );
}

export function getReserveSummary() {
  return getJson<ReserveSummary>("/cash-register/reserve", {
    accessToken: getAuthAccessToken(),
  }).then(normalizeReserveSummary);
}

export function createReserveTransfer(input: ReserveTransferInput) {
  return postJson<ReserveSummary, ReserveTransferInput>(
    "/cash-register/reserve/transfer",
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  );
}

export function adjustReserveBalance(input: ReserveBalanceAdjustmentInput) {
  return postJson<ReserveSummary, ReserveBalanceAdjustmentInput>(
    "/cash-register/reserve/adjust",
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  );
}

export function reverseReserveAdjustment(id: string, input: ReverseReserveAdjustmentInput) {
  return postJson<ReserveSummary, ReverseReserveAdjustmentInput>(
    `/cash-register/reserve/adjustments/${encodeURIComponent(id)}/reverse`,
    input,
    { accessToken: getAuthAccessToken() },
  );
}

export function downloadCashRegisterReport(
  input: CashRegisterReportDownloadInput,
) {
  const searchParams = new URLSearchParams();

  searchParams.set("view", input.view);

  if (input.from) {
    searchParams.set("from", input.from);
  }

  if (input.to) {
    searchParams.set("to", input.to);
  }

  if (input.search) {
    searchParams.set("search", input.search);
  }

  if (input.type) {
    searchParams.set("type", input.type);
  }

  return getBlob(`/cash-register/report?${searchParams.toString()}`, {
    accessToken: getAuthAccessToken(),
    accept: "text/csv",
  });
}

export function downloadMovementsReport(input: {
  from?: string;
  to?: string;
  search?: string;
  type?: "ALL" | "INCOME" | "EXPENSE";
}) {
  const searchParams = new URLSearchParams();

  if (input.from) {
    searchParams.set("from", input.from);
  }

  if (input.to) {
    searchParams.set("to", input.to);
  }

  if (input.search) {
    searchParams.set("search", input.search);
  }

  if (input.type) {
    searchParams.set("type", input.type);
  }

  return getBlob(`/movements/report?${searchParams.toString()}`, {
    accessToken: getAuthAccessToken(),
    accept: "text/csv",
  });
}
