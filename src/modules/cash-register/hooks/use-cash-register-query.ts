import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { dashboardSummaryQueryKey } from "@/modules/dashboard/hooks/use-dashboard-summary-query";
import {
  readOfflineSnapshot,
  useOfflineSnapshotScope,
  writeOfflineSnapshot,
} from "@/shared/services/offline-snapshot";
import type { CashRegisterSession } from "@/modules/cash-register/types/cash-register";
import {
  adjustReserveBalance,
  reverseReserveAdjustment,
  closeCashRegister,
  createCashRegisterManualEntry,
  createPaymentMethodTransfer,
  createReserveTransfer,
  downloadCashRegisterReport,
  downloadMovementsReport,
  getCashRegisterAssignees,
  getCashRegisterHistory,
  getLatestClosedCashRegister,
  getCurrentCashRegisterSession,
  getMovementsOverview,
  getReserveSummary,
  openCashRegister,
  createCashReconciliation,
  getSimpleCashConfig,
  updateSimpleCashConfig,
} from "@/modules/cash-register/services/cash-register-api";
import type {
  CashRegisterManualEntryInput,
  CashRegisterReportDownloadInput,
  CloseCashRegisterInput,
  OpenCashRegisterInput,
  PaymentMethodTransferInput,
  ReserveTransferInput,
  ReserveBalanceAdjustmentInput,
  ReverseReserveAdjustmentInput,
  CashReconciliationInput,
  SimpleCashConfig,
} from "@/modules/cash-register/types/cash-register";

export const cashRegisterCurrentQueryKey = [
  "cash-register",
  "current",
] as const;
export const cashRegisterHistoryQueryKey = [
  "cash-register",
  "history",
] as const;
export const cashRegisterAssigneesQueryKey = [
  "cash-register",
  "assignees",
] as const;
export const movementsOverviewQueryKey = ["movements", "overview"] as const;
export const reserveSummaryQueryKey = ["cash-register", "reserve"] as const;
export const simpleCashConfigQueryKey = [
  "cash-register",
  "simple-config",
] as const;

export function invalidateCashRegisterQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  return Promise.all([
    queryClient.invalidateQueries({
      queryKey: cashRegisterCurrentQueryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: cashRegisterHistoryQueryKey,
    }),
    queryClient.invalidateQueries({
      queryKey: movementsOverviewQueryKey,
    }),
    queryClient.invalidateQueries({ queryKey: reserveSummaryQueryKey }),
  ]);
}

export function useCurrentCashRegisterQuery(enabled = true) {
  const snapshotScope = useOfflineSnapshotScope();
  const businessId = useAuthSessionStore((state) => state.user?.businessId);
  const query = useQuery({
    queryKey: [...cashRegisterCurrentQueryKey, businessId],
    queryFn: () => getCurrentCashRegisterSession(businessId),
    enabled,
    initialData: () =>
      readOfflineSnapshot<CashRegisterSession | null>(
        snapshotScope,
        "cash-register-current",
      ),
  });

  useEffect(() => {
    if (enabled && query.data !== undefined) {
      writeOfflineSnapshot(snapshotScope, "cash-register-current", query.data);
    }
  }, [snapshotScope, enabled, query.data]);

  return query;
}

export function useReserveSummaryQuery() {
  return useQuery({
    queryKey: reserveSummaryQueryKey,
    queryFn: getReserveSummary,
  });
}

export function useCashRegisterHistoryQuery(enabled = true) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId);
  return useQuery({
    queryKey: [...cashRegisterHistoryQueryKey, businessId],
    queryFn: () => getCashRegisterHistory(businessId),
    enabled,
  });
}

export function useLatestClosedCashRegisterQuery(enabled: boolean) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId);
  return useQuery({
    queryKey: [...cashRegisterHistoryQueryKey, businessId, "latest-closed"],
    queryFn: () => getLatestClosedCashRegister(businessId),
    enabled: enabled && Boolean(businessId),
  });
}

export function useSimpleCashConfigQuery() {
  const businessId = useAuthSessionStore((state) => state.user?.businessId);
  return useQuery({
    queryKey: [...simpleCashConfigQueryKey, businessId],
    queryFn: () => getSimpleCashConfig(businessId),
  });
}

export function useCreateCashReconciliationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CashReconciliationInput) =>
      createCashReconciliation(input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useUpdateSimpleCashConfigMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SimpleCashConfig) => updateSimpleCashConfig(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: simpleCashConfigQueryKey,
      });
    },
  });
}

export function useCashRegisterAssigneesQuery(enabled = true) {
  return useQuery({
    queryKey: cashRegisterAssigneesQueryKey,
    queryFn: getCashRegisterAssignees,
    enabled,
  });
}

export function useMovementsOverviewQuery(
  input: {
    from?: string;
    to?: string;
    search?: string;
    type?: "ALL" | "INCOME" | "EXPENSE";
  },
  enabled = true,
) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId);
  return useQuery({
    queryKey: [...movementsOverviewQueryKey, businessId, input],
    queryFn: () => getMovementsOverview(input, businessId),
    enabled,
  });
}

export function useOpenCashRegisterMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: OpenCashRegisterInput) => openCashRegister(input),
    onSuccess: async () => {
      await Promise.all([
        invalidateCashRegisterQueries(queryClient),
        queryClient.invalidateQueries({ queryKey: dashboardSummaryQueryKey }),
      ]);
    },
  });
}

export function useCloseCashRegisterMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CloseCashRegisterInput) => closeCashRegister(input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useCreateCashRegisterManualEntryMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CashRegisterManualEntryInput) =>
      createCashRegisterManualEntry(input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useCreatePaymentMethodTransferMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: PaymentMethodTransferInput) =>
      createPaymentMethodTransfer(input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useCreateReserveTransferMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ReserveTransferInput) => createReserveTransfer(input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useAdjustReserveBalanceMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ReserveBalanceAdjustmentInput) =>
      adjustReserveBalance(input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useReverseReserveAdjustmentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReverseReserveAdjustmentInput }) =>
      reverseReserveAdjustment(id, input),
    onSuccess: async () => {
      await invalidateCashRegisterQueries(queryClient);
    },
  });
}

export function useDownloadCashRegisterReportMutation() {
  return useMutation({
    mutationFn: (input: CashRegisterReportDownloadInput) =>
      downloadCashRegisterReport(input),
  });
}

export function useDownloadMovementsReportMutation() {
  return useMutation({
    mutationFn: (input: {
      from?: string;
      to?: string;
      search?: string;
      type?: "ALL" | "INCOME" | "EXPENSE";
    }) => downloadMovementsReport(input),
  });
}
