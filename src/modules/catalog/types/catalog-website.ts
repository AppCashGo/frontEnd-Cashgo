export const websiteSectionLabels = {
  hero: 'Portada',
  products: 'Productos',
  about: 'Sobre el negocio',
  contact: 'Contacto',
  hours: 'Horarios',
} as const

export type WebsiteSectionId = keyof typeof websiteSectionLabels
export type WebsiteCanvasTarget =
  | { kind: 'section'; id: WebsiteSectionId }
  | { kind: 'page-title'; id: string }
  | { kind: 'block'; id: string; slug: string; label: string }

export const websiteTemplates = {
  marketplace: { label: 'Marketplace', description: 'Catálogo con filtros y portada en dos columnas.' },
  boutique: { label: 'Boutique', description: 'Portada centrada de ancho completo y tarjetas amplias.' },
  compact: { label: 'Compacta', description: 'Portada breve y un catálogo con más productos por fila.' },
} as const

export const websiteDestinations = {
  inicio: 'Inicio',
  productos: 'Productos',
  nosotros: 'Sobre nosotros',
  contacto: 'Contáctanos',
  horarios: 'Horarios',
  categorias: 'Categorías',
  favoritos: 'Favoritos',
  pqrs: 'PQRS',
} as const

export type WebsiteModuleId = 'categorias' | 'favoritos' | 'pqrs'
export const websiteBlockLabels = {
  text: 'Texto',
  image: 'Imagen',
  button: 'Botón',
  strip: 'Franja',
} as const
export const websitePageSections = {
  productos: 'products',
  nosotros: 'about',
  contacto: 'contact',
  horarios: 'hours',
} as const satisfies Record<string, WebsiteSectionId>
export type WebsiteBlock = {
  id: string
  type: keyof typeof websiteBlockLabels
  title: string
  text: string
  image: string | null
  width?: number
  target?: string
  color?: string
}
export type WebsiteHomeBlock = WebsiteBlock & { after?: WebsiteSectionId }
export type WebsitePage = { slug: string; title: string; blocks: WebsiteBlock[] }
export type WebsiteMenuLink = { id: string; label: string; target: string }

export type CatalogWebsiteDesign = {
  accent: string
  background: string
  logoImage: string | null
  heroTitle: string
  heroTitleSize?: number
  heroBackground?: string
  heroText: string
  heroImage: string | null
  aboutTitle: string
  aboutText: string
  aboutImage: string | null
  productsTitle: string
  contactTitle: string
  hoursTitle: string
  sections: { id: WebsiteSectionId; visible: boolean; minHeight?: number }[]
  template?: keyof typeof websiteTemplates
  pages?: WebsitePage[]
  homeBlocks?: WebsiteHomeBlock[]
  menu?: WebsiteMenuLink[]
  modules?: Record<WebsiteModuleId, boolean> & { pqrsEmail: string }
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

export function getWebsiteDestinations(design: CatalogWebsiteDesign, shoppingEnabled: boolean) {
  const destinations = new Map<string, string>(Object.entries(websiteDestinations))
  if (!design.modules?.categorias) destinations.delete('categorias')
  if (!design.modules?.favoritos || !shoppingEnabled) destinations.delete('favoritos')
  if (!design.modules?.pqrs) destinations.delete('pqrs')
  for (const { slug, title } of design.pages ?? []) destinations.set(slug, title)
  return destinations
}

export function getWebsiteMenu(design: CatalogWebsiteDesign): WebsiteMenuLink[] {
  if (design.menu) return design.menu
  const targets = (['inicio', 'productos', 'nosotros', 'contacto'] as const).filter((target) =>
    target === 'inicio' || design.sections.some(({ id, visible }) => id === websitePageSections[target] && visible),
  )
  return targets.map((target) => ({ id: target, label: websiteDestinations[target], target }))
}

export type CatalogWebsiteVersions = {
  aiEnabled: boolean
  draft: CatalogWebsiteDesign | null
  published: CatalogWebsiteDesign | null
}

export function createWebsitePageSlug(title: string, pages: WebsitePage[]) {
  const occupied = new Set([...Object.keys(websiteDestinations), ...pages.map(({ slug }) => slug)])
  const base = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 45).replace(/^-|-$/g, '') || 'pagina'
  let slug = base
  for (let suffix = 2; occupied.has(slug); suffix += 1) slug = `${base}-${suffix}`
  return slug
}
