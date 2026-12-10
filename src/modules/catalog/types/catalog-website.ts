export const websiteSectionLabels = {
  hero: 'Portada',
  products: 'Productos',
  about: 'Sobre el negocio',
  contact: 'Contacto',
  hours: 'Horarios',
} as const

export type WebsiteSectionId = keyof typeof websiteSectionLabels

export type CatalogWebsiteDesign = {
  accent: string
  background: string
  logoImage: string | null
  heroTitle: string
  heroText: string
  heroImage: string | null
  aboutTitle: string
  aboutText: string
  aboutImage: string | null
  productsTitle: string
  contactTitle: string
  hoursTitle: string
  sections: { id: WebsiteSectionId; visible: boolean }[]
}

export const defaultCatalogWebsiteDesign: CatalogWebsiteDesign = {
  accent: '#1d5fa7',
  background: '#f6f8fb',
  logoImage: null,
  heroTitle: '',
  heroText: '',
  heroImage: null,
  aboutTitle: 'Sobre nosotros',
  aboutText: '',
  aboutImage: null,
  productsTitle: 'Productos',
  contactTitle: 'Contacto',
  hoursTitle: 'Horarios de atención',
  sections: [
    { id: 'hero', visible: true },
    { id: 'products', visible: true },
    { id: 'about', visible: false },
    { id: 'contact', visible: true },
    { id: 'hours', visible: true },
  ],
}

export type CatalogWebsiteVersions = {
  draft: CatalogWebsiteDesign | null
  published: CatalogWebsiteDesign | null
}
