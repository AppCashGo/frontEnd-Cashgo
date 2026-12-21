import { QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { AppearanceProvider } from '@/shared/appearance/AppearanceProvider'
import { getAuthWorkspaceVersion } from '@/shared/services/auth-session'
import { routePaths } from '@/routes/route-paths'
import { createAppQueryClient } from '@/shared/services/query-client'

function BusinessWorkspace({ userId, businessId, role }: {
  userId: string
  businessId: string
  role: string
}) {
  const [queryClient] = useState(() => createAppQueryClient({ userId, businessId, role }))

  useEffect(() => () => queryClient.clear(), [queryClient])

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
    </QueryClientProvider>
  )
}

export function ProtectedRoute() {
  const location = useLocation()
  const accessToken = useAuthSessionStore((state) => state.accessToken)
  const user = useAuthSessionStore((state) => state.user)

  if (!accessToken || !user) {
    return (
      <Navigate
        replace
        state={{ from: location.pathname }}
        to={routePaths.auth}
      />
    )
  }

  return (
    <AppearanceProvider key={user.id} userId={String(user.id)}>
      <BusinessWorkspace
        key={`${user.id}:${user.businessId}:${user.role}:${getAuthWorkspaceVersion()}`}
        userId={user.id}
        businessId={user.businessId}
        role={user.role}
      />
    </AppearanceProvider>
  )
}
