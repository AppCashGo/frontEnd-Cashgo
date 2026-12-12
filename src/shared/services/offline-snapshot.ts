import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'

const SNAPSHOT_PREFIX = 'cashgo-offline-snapshot-v2'

export function useOfflineSnapshotScope() {
  return useAuthSessionStore(({ user }) => user
    ? `${user.businessId}:${user.id}:${user.role}`
    : undefined)
}

function snapshotKey(scope: string, resource: string) {
  return `${SNAPSHOT_PREFIX}:${scope}:${resource}`
}

export function readOfflineSnapshot<T>(scope: string | undefined, resource: string) {
  if (!scope) return undefined

  try {
    const rawValue = window.localStorage.getItem(snapshotKey(scope, resource))
    if (!rawValue) return undefined
    const parsedValue = JSON.parse(rawValue) as { data?: T }
    return parsedValue.data
  } catch {
    return undefined
  }
}

export function writeOfflineSnapshot<T>(
  scope: string | undefined,
  resource: string,
  data: T,
) {
  if (!scope) return

  try {
    window.localStorage.setItem(
      snapshotKey(scope, resource),
      JSON.stringify({ data, updatedAt: new Date().toISOString() }),
    )
  } catch {
    // A full or restricted storage area must not interrupt the online operation.
  }
}
