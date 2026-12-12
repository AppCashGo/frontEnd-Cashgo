import {
  createWebsitePageSlug, getWebsiteMenu, websiteSectionLabels, websiteTemplates,
  type CatalogWebsiteDesign, type WebsiteBlock, type WebsiteCanvasTarget, type WebsiteHomeBlock,
} from '@/modules/catalog/types/catalog-website'

export type WebsiteChatOperation = {
  action: 'text' | 'color' | 'template' | 'visibility' | 'move' | 'height' | 'title_size'
    | 'block_width' | 'block_text' | 'block_remove' | 'block_add' | 'page_add' | 'page_title'
  target: string
  value: string
  detail: string
}
export type WebsiteChatResponse = {
  source: 'ai' | 'local'
  decision: 'edit' | 'clarify' | 'scope'
  operations: WebsiteChatOperation[]
}

const textFields = {
  heroTitle: 'el título de la portada',
  heroText: 'el texto de la portada',
  aboutTitle: 'el título de Sobre el negocio',
  aboutText: 'el texto de Sobre el negocio',
  productsTitle: 'el título de Productos',
  contactTitle: 'el título de Contacto',
  hoursTitle: 'el título de Horarios',
} as const

export function getWebsiteChatContext(
  design: CatalogWebsiteDesign, pageId: string, selected: WebsiteCanvasTarget | null, destinations: Map<string, string>,
) {
  const { accent, background, heroBackground, heroTitleSize, template, heroTitle, heroText, aboutTitle,
    aboutText, productsTitle, contactTitle, hoursTitle, sections } = design
  const page = design.pages?.find(({ slug }) => slug === pageId)
  const blocks = pageId === 'inicio' ? design.homeBlocks : page?.blocks
  return JSON.stringify({
    page: { id: pageId, title: page?.title ?? destinations.get(pageId) },
    selected,
    destinations: [...destinations],
    design: { accent, background, heroBackground, heroTitleSize, template, heroTitle, heroText,
      aboutTitle, aboutText, productsTitle, contactTitle, hoursTitle, sections },
    blocks: blocks?.map(({ id, type, title, text, width, target }) => ({
      id, type, title, text: Array.from(text).slice(0, 280).join(''), width, target,
    })),
  })
}

type EditResult = { design: CatalogWebsiteDesign; page?: string; focus?: string; summary: string }
class UnavailableEdit extends Error {}

function changeBlock(
  design: CatalogWebsiteDesign, pageId: string, update: (blocks: WebsiteHomeBlock[]) => WebsiteHomeBlock[],
): CatalogWebsiteDesign {
  if (pageId === 'inicio') return { ...design, homeBlocks: update([...design.homeBlocks ?? []]) }
  const page = design.pages?.find(({ slug }) => slug === pageId)
  if (!page) throw new UnavailableEdit('Selecciona Inicio o una página personalizada para editar sus bloques.')
  return { ...design, pages: design.pages?.map((item) => item === page ? { ...page, blocks: update([...page.blocks]) } : item) }
}

function applyEdit(design: CatalogWebsiteDesign, pageId: string, edit: WebsiteChatOperation): EditResult {
  const { action, target, value, detail } = edit
  switch (action) {
    case 'text': {
      if (!Object.prototype.hasOwnProperty.call(textFields, target)) break
      const field = target as keyof typeof textFields
      const focus = field.startsWith('hero') ? 'hero' : field.startsWith('about') ? 'about'
        : field.startsWith('products') ? 'products' : field.startsWith('contact') ? 'contact' : 'hours'
      return { design: { ...design, [field]: value.trim() }, page: 'inicio', focus, summary: `Actualicé ${textFields[field]}.` }
    }
    case 'color': {
      if (!['accent', 'background', 'heroBackground'].includes(target) || !/^#[\da-f]{6}$/i.test(value)) break
      const label = target === 'heroBackground' ? 'el color de la portada' : target === 'accent' ? 'el color principal' : 'el fondo del sitio'
      return { design: { ...design, [target]: value }, page: target === 'heroBackground' ? 'inicio' : undefined,
        focus: target === 'heroBackground' ? 'hero' : undefined,
        summary: `Cambié ${label} a ${value.toUpperCase()}.` }
    }
    case 'template': {
      if (!Object.prototype.hasOwnProperty.call(websiteTemplates, value)) break
      const template = value as keyof typeof websiteTemplates
      return { design: { ...design, template }, page: 'inicio', summary: `Apliqué la plantilla ${websiteTemplates[template].label}.` }
    }
    case 'title_size': {
      const current = design.heroTitleSize ?? (design.template === 'compact' ? 42 : 68)
      const size = value === 'reset' ? undefined : value === 'increase' ? Math.min(90, current + 10)
        : value === 'decrease' ? Math.max(24, current - 10) : Number(value)
      if (size !== undefined && (!Number.isInteger(size) || size < 24 || size > 90)) break
      return { design: { ...design, heroTitleSize: size }, page: 'inicio', focus: 'hero',
        summary: size ? `Ajusté el título de portada a ${size} px.` : 'Restablecí el tamaño del título de portada.' }
    }
    case 'visibility':
    case 'height':
    case 'move': {
      const sections = [...design.sections]
      const index = sections.findIndex(({ id }) => id === target)
      if (index < 0) break
      const section = sections[index]
      const label = websiteSectionLabels[section.id]
      let summary: string
      if (action === 'visibility') {
        if (!['hide', 'show'].includes(value)) break
        sections[index] = { ...section, visible: value === 'show' }
        if (!sections.some(({ visible }) => visible)) throw new UnavailableEdit('Inicio debe conservar al menos una sección visible.')
        summary = value === 'show' ? `Mostré «${label}» en Inicio.` : `Oculté «${label}» en Inicio.`
      } else if (action === 'height') {
        const minHeight = Number(value)
        if (!Number.isInteger(minHeight) || minHeight < 120 || minHeight > 960) break
        sections[index] = { ...section, minHeight }
        summary = `Ajusté la altura de «${label}» a ${minHeight} px.`
      } else {
        if (!['first', 'last', 'up', 'down'].includes(value)) break
        const to = value === 'first' ? 0 : value === 'last' ? sections.length - 1
          : value === 'up' ? Math.max(index - 1, 0) : Math.min(index + 1, sections.length - 1)
        sections.splice(index, 1)
        sections.splice(to, 0, section)
        summary = `Moví «${label}» en Inicio.`
      }
      return { design: { ...design, sections }, page: 'inicio', focus: value === 'hide' ? undefined : section.id, summary }
    }
    case 'page_add': {
      const pages = [...design.pages ?? []]
      const title = value.trim()
      if (!title || Array.from(title).length > 100) break
      if (pages.length >= 12) throw new UnavailableEdit('El sitio ya tiene 12 páginas personalizadas.')
      if (pages.some((page) => page.title.toLowerCase() === title.toLowerCase())) {
        throw new UnavailableEdit('Ya hay una página con ese título.')
      }
      const slug = createWebsitePageSlug(title, pages)
      const blocks: WebsiteBlock[] = detail.trim() ? [{ id: crypto.randomUUID(), type: 'text', title: '', text: detail, image: null }] : []
      const menu = [...getWebsiteMenu(design)]
      if (menu.length < 16) menu.push({ id: crypto.randomUUID(), target: slug, label: Array.from(title).slice(0, 50).join('') })
      return { design: { ...design, pages: [...pages, { slug, title, blocks }], menu }, page: slug, summary: `Creé la página «${title}».` }
    }
    case 'page_title': {
      if (!value.trim() || Array.from(value).length > 100 || !design.pages?.some(({ slug }) => slug === pageId)) break
      const pages = design.pages.map((page) => page.slug === pageId ? { ...page, title: value.trim() } : page)
      return { design: { ...design, pages }, summary: `Renombré la página a «${value.trim()}».` }
    }
    case 'block_add': {
      if (target !== 'text' && target !== 'strip' && target !== 'button') break
      const isButton = target === 'button'
      if (!value.trim() || (isButton && !['inicio', 'productos', 'nosotros', 'contacto', 'horarios',
        ...design.pages?.map(({ slug }) => slug) ?? []].includes(detail))) break
      const id = crypto.randomUUID()
      const next = changeBlock(design, pageId, (blocks) => {
        if (blocks.length >= 16) throw new UnavailableEdit('Esta página ya tiene 16 bloques.')
        blocks.push({ id, type: target, title: isButton ? value : '', text: isButton ? '' : value,
          image: null, ...(isButton && { target: detail }) })
        return blocks
      })
      return { design: next, focus: id, summary: `Agregué ${isButton ? 'un botón' : target === 'strip' ? 'una franja' : 'un bloque de texto'}.` }
    }
    case 'block_width':
    case 'block_remove':
    case 'block_text': {
      const width = Number(value)
      if (action === 'block_width' && (!Number.isInteger(width) || width < 30 || width > 100)) break
      if (action === 'block_text' && detail !== 'title' && detail !== 'body') break
      const next = changeBlock(design, pageId, (blocks) => {
        const index = blocks.findIndex(({ id }) => id === target)
        if (index < 0) throw new UnavailableEdit('El bloque ya no está en esta página.')
        if (action === 'block_remove') blocks.splice(index, 1)
        else if (action === 'block_width') blocks[index] = { ...blocks[index], width }
        else blocks[index] = { ...blocks[index], [detail === 'title' ? 'title' : 'text']: value }
        return blocks
      })
      return { design: next, focus: action === 'block_remove' ? undefined : target, summary: action === 'block_remove' ? 'Eliminé el bloque.'
        : action === 'block_width' ? `Ajusté el ancho del bloque a ${width}%.` : 'Actualicé el texto del bloque.' }
    }
  }
  throw new UnavailableEdit('Ese cambio no está disponible para el elemento indicado.')
}

function stableJson(value: unknown) {
  return JSON.stringify(value, (_key, entry: unknown) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry
    return Object.fromEntries(Object.entries(entry).sort(([left], [right]) => left.localeCompare(right)))
  })
}

function same(left: unknown, right: unknown) {
  return left === right || stableJson(left) === stableJson(right)
}

export type WebsiteChatUndo = {
  fields: (keyof CatalogWebsiteDesign)[]
  before: Partial<CatalogWebsiteDesign>
  after: Partial<CatalogWebsiteDesign>
}

export function applyWebsiteChatEdits(design: CatalogWebsiteDesign, pageId: string, edits: WebsiteChatOperation[]) {
  let next = design
  let nextPage = pageId
  let focus: string | undefined
  const summaries: string[] = []
  try {
    for (const edit of edits) {
      const result = applyEdit(next, pageId, edit)
      if (same(next, result.design)) continue
      next = result.design
      nextPage = result.page ?? nextPage
      focus = result.focus
      summaries.push(result.summary)
    }
  } catch (error) {
    if (!(error instanceof UnavailableEdit)) throw error
    return { message: error.message }
  }
  if (!summaries.length) return { message: 'El borrador ya tiene ese ajuste.' }
  const fields = (Object.keys(next) as (keyof CatalogWebsiteDesign)[]).filter((key) => !same(next[key], design[key]))
  const pick = (source: CatalogWebsiteDesign) => Object.fromEntries(fields.map((key) => [key, source[key]]))
  return {
    design: next, page: nextPage, focus, message: summaries.join(' '),
    undo: { fields, before: pick(design), after: pick(next) } satisfies WebsiteChatUndo,
  }
}

export function undoWebsiteChatEdit(design: CatalogWebsiteDesign, entry: WebsiteChatUndo) {
  if (entry.fields.some((key) => !same(design[key], entry.after[key]))) return null
  return { ...design, ...entry.before }
}
