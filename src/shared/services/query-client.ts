import { MutationCache, QueryClient } from '@tanstack/react-query'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { ApiError, shouldRetryApiError } from '@/shared/services/api-client'
import { getAuthWorkspaceVersion } from '@/shared/services/auth-session'

type WorkspaceScope = { userId: string; businessId: string; role: string }

export function createAppQueryClient(scope?: WorkspaceScope) {
  const workspaceVersion = getAuthWorkspaceVersion()
  return new QueryClient({
    mutationCache: new MutationCache({
      onMutate: () => {
        if (!scope) return
        const user = useAuthSessionStore.getState().user
        if (
          getAuthWorkspaceVersion() !== workspaceVersion ||
          user?.id !== scope.userId ||
          user.businessId !== scope.businessId ||
          user.role !== scope.role
        ) {
          throw new ApiError('El negocio activo cambió. Abre nuevamente la operación.', 0, undefined, {
            code: 'BUSINESS_CONTEXT_CHANGED', kind: 'unknown', isNetworkError: false,
          })
        }
      },
    }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          shouldRetryApiError(error, failureCount),
        refetchOnWindowFocus: false,
        staleTime: 30_000,
      },
    },
  })
}
