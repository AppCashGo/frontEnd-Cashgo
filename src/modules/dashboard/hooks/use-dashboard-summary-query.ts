import { financialOverviewRoles } from '@/shared/constants/user-roles'
import { useQuery } from '@tanstack/react-query'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getDashboardSummary } from '@/modules/dashboard/services/dashboard-api'

export const dashboardSummaryQueryKey = ['dashboard', 'summary'] as const

export function useDashboardSummaryQuery({ enabled = true, refetchInterval }: { enabled?: boolean; refetchInterval?: number } = {}) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId)

  const role = useAuthSessionStore((state) => state.user?.role)

  return useQuery({
    queryKey: [...dashboardSummaryQueryKey, businessId],
    enabled: enabled && financialOverviewRoles.some((allowedRole) => allowedRole === role),
    refetchInterval,
    queryFn: getDashboardSummary,
  })
}
