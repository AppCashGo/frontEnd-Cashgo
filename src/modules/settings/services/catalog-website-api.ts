import type { CatalogWebsiteDesign, CatalogWebsiteVersions } from '@/modules/catalog/types/catalog-website'
import { getJson, patchFormData, patchJson } from '@/shared/services/api-client'

const endpoint = '/settings/business/website'

export function getCatalogWebsite(businessId: string) {
  return getJson<CatalogWebsiteVersions>(endpoint, { businessId })
}

export function saveCatalogWebsite(businessId: string, design: CatalogWebsiteDesign, publish: boolean) {
  return patchJson<CatalogWebsiteVersions, { design: CatalogWebsiteDesign; publish: boolean }>(
    endpoint, { design, publish }, { businessId, suppressWriteErrorNotification: true },
  )
}

export function uploadCatalogWebsiteImage(businessId: string, file: File) {
  const data = new FormData()
  data.append('file', file)
  return patchFormData<{ url: string }>(`${endpoint}/image`, data, {
    businessId, suppressWriteErrorNotification: true,
  })
}
