import type { CatalogWebsiteDesign, CatalogWebsiteVersions } from '@/modules/catalog/types/catalog-website'
import { getJson, patchFormData, patchJson, postJson } from '@/shared/services/api-client'
import type { WebsiteChatResponse } from '@/modules/settings/utils/website-chat-edits'

const endpoint = '/settings/business/website'

export type WebsiteProposal = Pick<CatalogWebsiteDesign,
  'accent' | 'background' | 'heroTitle' | 'heroText' | 'aboutTitle' | 'aboutText' | 'productsTitle'
> & { template: NonNullable<CatalogWebsiteDesign['template']>; pages: { title: string; text: string }[] }

type WebsiteProposalInput = { businessName: string; description: string; refinement?: string }
type WebsiteProposalResponse = { source: 'ai' | 'template'; proposal: WebsiteProposal }

type WebsiteEditRequest = { message: string; websiteContext: string; history: string[] }

export function requestWebsiteChatEdit(businessId: string, input: WebsiteEditRequest) {
  return postJson<WebsiteChatResponse, WebsiteEditRequest>(
    '/assistant/website/edits', input, { businessId, suppressWriteErrorNotification: true },
  )
}

export function generateWebsiteProposal(businessId: string, input: WebsiteProposalInput) {
  return postJson<WebsiteProposalResponse, WebsiteProposalInput>(
    '/assistant/website', input, { businessId, suppressWriteErrorNotification: true },
  )
}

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
