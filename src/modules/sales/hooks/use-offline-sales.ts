import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import {
  getOfflineSales,
  retryOfflineSale,
  subscribeToOfflineSales,
  syncOfflineSales,
} from '@/modules/sales/services/offline-sales-queue'
import type { OfflineSaleRecord } from '@/modules/sales/types/offline-sale'

export function useOfflineSales(businessId?: string, userId?: string) {
  const queryClient = useQueryClient()
  const [snapshot, setSnapshot] = useState<{
    businessId: string
    userId: string
    records: OfflineSaleRecord[]
  }>()
  const [syncingScope, setSyncingScope] = useState<string>()
  const scope = businessId && userId ? `${businessId}:${userId}` : undefined
  const visibleSnapshot = snapshot?.businessId === businessId && snapshot?.userId === userId
    ? snapshot
    : undefined

  const refresh = useCallback(async () => {
    if (!businessId || !userId) return
    const records = await getOfflineSales(businessId, userId)
    const activeUser = useAuthSessionStore.getState().user
    if (activeUser?.businessId === businessId && activeUser.id === userId) {
      setSnapshot({ businessId, userId, records })
    }
  }, [businessId, userId])

  useEffect(() => {
    void refresh()
    return subscribeToOfflineSales(() => void refresh())
  }, [refresh])

  const synchronize = useCallback(async () => {
    if (!businessId || !userId || !navigator.onLine) return
    setSyncingScope(scope)
    try {
      const result = await syncOfflineSales(businessId, userId)
      if (result.synced > 0) await queryClient.invalidateQueries()
      await refresh()
    } finally {
      setSyncingScope((current) => current === scope ? undefined : current)
    }
  }, [businessId, queryClient, refresh, scope, userId])

  const retry = useCallback(
    async (id: string) => {
      if (!businessId || !userId) return
      await retryOfflineSale(id, businessId, userId)
      await synchronize()
    },
    [businessId, synchronize, userId],
  )

  return {
    records: visibleSnapshot?.records ?? [],
    isLoading: Boolean(scope && !visibleSnapshot),
    isSyncing: Boolean(scope && syncingScope === scope),
    refresh,
    retry,
    synchronize,
  }
}
