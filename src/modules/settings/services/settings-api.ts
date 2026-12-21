import type {
  BusinessSettings,
  BusinessSettingsCreateInput,
  BusinessSettingsUpdateInput,
  ManagedBusinessSummary,
} from '@/modules/settings/types/settings'
import {
  deleteJson,
  getJson,
  patchFormData,
  patchJson,
  postJson,
} from '@/shared/services/api-client'
import { getAuthAccessToken } from '@/shared/services/auth-session'

export function getBusinessSettings(businessId?: string) {
  return getJson<BusinessSettings | null>('/settings/business', {
    accessToken: getAuthAccessToken(),
    businessId,
  })
}

export function createBusinessSettings(input: BusinessSettingsCreateInput, businessId?: string) {
  return postJson<BusinessSettings, BusinessSettingsCreateInput>(
    '/settings/business',
    input,
    {
      accessToken: getAuthAccessToken(),
      businessId,
    },
  )
}

export function createManagedBusiness(input: BusinessSettingsCreateInput) {
  return postJson<ManagedBusinessSummary, BusinessSettingsCreateInput>(
    '/settings/businesses',
    input,
    {
      accessToken: getAuthAccessToken(),
    },
  )
}

export function updateBusinessSettings(input: BusinessSettingsUpdateInput, businessId?: string) {
  return patchJson<BusinessSettings, BusinessSettingsUpdateInput>(
    '/settings/business',
    input,
    {
      accessToken: getAuthAccessToken(),
      businessId,
    },
  )
}

export function uploadBusinessLogo(file: File, businessId?: string) {
  const formData = new FormData()

  formData.append('file', file)

  return patchFormData<BusinessSettings>('/settings/business/logo', formData, {
    accessToken: getAuthAccessToken(),
    businessId,
  })
}

export function uploadBusinessManualPaymentQr(file: File, businessId?: string) {
  const formData = new FormData()
  formData.append('file', file)
  return patchFormData<BusinessSettings>(
    '/settings/business/manual-payment-qr',
    formData,
    { accessToken: getAuthAccessToken(), businessId },
  )
}

export function deleteBusinessSettings(businessId?: string) {
  return deleteJson<void>('/settings/business', {
    accessToken: getAuthAccessToken(),
    businessId,
  })
}
