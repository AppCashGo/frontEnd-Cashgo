import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import {
  createBusinessSettings,
  createManagedBusiness,
  deleteBusinessSettings,
  getBusinessSettings,
  uploadBusinessManualPaymentQr,
  uploadBusinessLogo,
  updateBusinessSettings,
} from '@/modules/settings/services/settings-api'
import type {
  BusinessSettings,
  BusinessSettingsCreateInput,
  BusinessSettingsUpdateInput,
} from '@/modules/settings/types/settings'

export const settingsBusinessQueryKey = ['settings', 'business'] as const
export const settingsBusinessesQueryKey = ['settings', 'businesses'] as const

export function useBusinessSettingsQuery(enabled = true) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId)
  return useQuery({
    queryKey: [...settingsBusinessQueryKey, businessId],
    queryFn: () => getBusinessSettings(businessId),
    enabled: enabled && Boolean(businessId),
  })
}

export function useCreateBusinessSettingsMutation() {
  const queryClient = useQueryClient()
  const businessId = useAuthSessionStore((state) => state.user?.businessId)

  return useMutation({
    mutationFn: (input: BusinessSettingsCreateInput) =>
      createBusinessSettings(input, businessId),
    onSuccess: async (settings) => {
      queryClient.setQueryData<BusinessSettings>(
        [...settingsBusinessQueryKey, businessId],
        settings,
      )

      await queryClient.invalidateQueries({
        queryKey: settingsBusinessQueryKey,
      })
    },
  })
}

export function useCreateManagedBusinessMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: createManagedBusiness,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: settingsBusinessQueryKey,
      })
      await queryClient.invalidateQueries({
        queryKey: settingsBusinessesQueryKey,
      })
    },
  })
}

export function useUpdateBusinessSettingsMutation() {
  const queryClient = useQueryClient()
  const businessId = useAuthSessionStore((state) => state.user?.businessId)

  return useMutation({
    mutationFn: (input: BusinessSettingsUpdateInput) =>
      updateBusinessSettings(input, businessId),
    onSuccess: async (settings) => {
      queryClient.setQueryData<BusinessSettings>(
        [...settingsBusinessQueryKey, businessId],
        settings,
      )

      await queryClient.invalidateQueries({
        queryKey: settingsBusinessQueryKey,
      })
    },
  })
}

export function useUploadBusinessLogoMutation() {
  const queryClient = useQueryClient()
  const businessId = useAuthSessionStore((state) => state.user?.businessId)

  return useMutation({
    mutationFn: (file: File) => uploadBusinessLogo(file, businessId),
    onSuccess: async (settings) => {
      queryClient.setQueryData<BusinessSettings>(
        [...settingsBusinessQueryKey, businessId],
        settings,
      )

      await queryClient.invalidateQueries({
        queryKey: settingsBusinessQueryKey,
      })
    },
  })
}

export function useUploadBusinessManualPaymentQrMutation() {
  const queryClient = useQueryClient()
  const businessId = useAuthSessionStore((state) => state.user?.businessId)

  return useMutation({
    mutationFn: (file: File) => uploadBusinessManualPaymentQr(file, businessId),
    onSuccess: async (settings) => {
      queryClient.setQueryData<BusinessSettings>(
        [...settingsBusinessQueryKey, businessId],
        settings,
      )

      await queryClient.invalidateQueries({
        queryKey: settingsBusinessQueryKey,
      })
    },
  })
}

export function useDeleteBusinessSettingsMutation() {
  const queryClient = useQueryClient()
  const businessId = useAuthSessionStore((state) => state.user?.businessId)

  return useMutation({
    mutationFn: () => deleteBusinessSettings(businessId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: settingsBusinessQueryKey,
      })
      await queryClient.invalidateQueries({
        queryKey: settingsBusinessesQueryKey,
      })
    },
  })
}
