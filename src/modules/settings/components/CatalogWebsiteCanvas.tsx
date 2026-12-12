import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Eye, ImagePlus, Maximize2, Minimize2, Monitor, MoveHorizontal, MoveVertical, Pencil, Plus, RectangleHorizontal, Smartphone, Trash2, Type } from 'lucide-react'
import { PublicCatalogPage } from '@/modules/catalog/pages/PublicCatalogPage'
import type { PublicCatalogDetail } from '@/modules/catalog/types/public-catalog'
import {
  getWebsiteDestinations, getWebsiteMenu, websiteBlockLabels, websiteSectionLabels,
  type CatalogWebsiteDesign, type WebsiteBlock, type WebsiteCanvasTarget, type WebsiteHomeBlock, type WebsiteSectionId,
} from '@/modules/catalog/types/catalog-website'
import { AppButton } from '@/shared/components/ui/AppButton'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import styles from './CatalogWebsiteEditor.module.css'

const sectionFields = {
  hero: { title: 'heroTitle', text: 'heroText', image: 'heroImage' },
  products: { title: 'productsTitle' },
  about: { title: 'aboutTitle', text: 'aboutText', image: 'aboutImage' },
  contact: { title: 'contactTitle' },
  hours: { title: 'hoursTitle' },
} as const

const blockIcons = { text: Type, image: ImagePlus, button: RectangleHorizontal, strip: RectangleHorizontal }
const blockTypes = Object.keys(websiteBlockLabels) as WebsiteBlock['type'][]

export function CatalogWebsiteCanvas({ catalog, design, pageId, onPage, onChange, onMoveSection, imageControl, busy, expanded, onExpand, onSelection, chatReveal }: {
  catalog: PublicCatalogDetail
  design: CatalogWebsiteDesign
  pageId: string
  onPage: (page: string) => void
  onChange: (patch: Partial<CatalogWebsiteDesign>) => void
  onMoveSection: (index: number, offset: number) => void
  imageControl: (target: 'heroImage' | 'aboutImage' | { slug: string; blockId: string }, label: string, image: string | null) => ReactNode
  busy: boolean
  expanded: boolean
  onExpand?: () => void
  onSelection?: (selection: WebsiteCanvasTarget | null) => void
  chatReveal?: { id?: string } | null
}) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>(() => window.matchMedia('(max-width: 840px)').matches ? 'mobile' : 'desktop')
  const [editing, setEditing] = useState(true)
  const [showElements, setShowElements] = useState(false)
  const [selection, setSelection] = useState<{ page: string; target: WebsiteCanvasTarget } | null>(null)
  const scrollArea = useRef<HTMLDivElement>(null)
  const revealItem = useRef<string | null>(null)
  const { confirm, confirmationDialog } = useConfirmDialog()
  const destinations = getWebsiteDestinations(design, catalog.settings.shoppingEnabled)
  const customPage = design.pages?.find(({ slug }) => slug === pageId)
  const home = pageId === 'inicio'
  const blocks: WebsiteHomeBlock[] = home ? design.homeBlocks ?? [] : customPage?.blocks ?? []
  const candidate = selection?.page === pageId ? selection.target : null
  const sectionIndex = candidate?.kind === 'section' ? design.sections.findIndex(({ id }) => id === candidate.id) : -1
  const section = design.sections[sectionIndex]
  const blockIndex = candidate?.kind === 'block' ? blocks.findIndex(({ id }) => id === candidate.id) : -1
  const block = blocks[blockIndex]
  const target = (candidate?.kind === 'block' && !block) ||
    (candidate?.kind === 'section' && home && !section?.visible) ? null : candidate
  const fields = section ? sectionFields[section.id] : null
  const canAdd = home || Boolean(customPage)
  const sectionCount = design.sections.filter(({ visible }) => visible).length
  const size = block ? block.width : section?.minHeight

  useEffect(() => { onSelection?.(editing ? target : null) }, [editing, target, onSelection])

  useLayoutEffect(() => {
    const area = scrollArea.current
    if (!chatReveal || !area) return
    setShowElements(false)
    const item = Array.from(area.querySelectorAll<HTMLElement>('[data-canvas-item-id], [data-website-section], [data-website-block]'))
      .find((element) => [element.dataset.canvasItemId, element.dataset.websiteSection, element.dataset.websiteBlock]
        .some((id) => id !== undefined && id === chatReveal.id))
    area.scrollTop = item
      ? Math.max(0, area.scrollTop + item.getBoundingClientRect().top - area.getBoundingClientRect().top - 10)
      : 0
  }, [chatReveal])

  useLayoutEffect(() => {
    const area = scrollArea.current
    if (!area || !revealItem.current) return
    const item = Array.from(area.querySelectorAll<HTMLElement>('[data-canvas-item-id]'))
      .find((element) => element.dataset.canvasItemId === revealItem.current)
    revealItem.current = null
    if (!item) return
    const view = area.getBoundingClientRect()
    const bounds = item.getBoundingClientRect()
    if (bounds.top < view.top || bounds.bottom > view.bottom) {
      area.scrollTop += bounds.top - view.top - 12
    }
  })

  function select(next: WebsiteCanvasTarget) {
    setSelection({ page: pageId, target: next })
    setShowElements(false)
  }

  function updateBlocks(next: WebsiteHomeBlock[]) {
    if (home) onChange({ homeBlocks: next })
    else updatePage({ blocks: next })
  }

  function updatePage(patch: { title?: string; blocks?: WebsiteBlock[] }) {
    onChange({ pages: design.pages?.map((page) => page.slug === pageId ? { ...page, ...patch } : page) })
  }

  function updateBlock(patch: Partial<WebsiteHomeBlock>) {
    updateBlocks(blocks.map((current, index) => index === blockIndex ? { ...current, ...patch } : current))
  }

  function addBlock(type: WebsiteBlock['type']) {
    if (!canAdd || blocks.length >= 16) return
    const id = crypto.randomUUID()
    const after = home && target?.kind === 'section' ? target.id : block?.after
    const newBlock: WebsiteHomeBlock = {
      id, type, title: type === 'button' ? 'Ver productos' : '', text: '', image: null,
      ...(type === 'button' && { target: 'productos' }),
      ...(after && { after }),
    }
    const next = [...blocks]
    const position = blockIndex < 0 ? blocks.length : blockIndex + 1
    next.splice(position, 0, newBlock)
    revealItem.current = id
    updateBlocks(next)
    select({ kind: 'block', id, slug: pageId, label: websiteBlockLabels[type] })
  }

  function setDimension(value?: number) {
    if (block) updateBlock({ width: value })
    else if (section) onChange({
      sections: design.sections.map((current) => current.id === section.id ? { ...current, minHeight: value } : current),
    })
  }

  function setSectionVisible(id: WebsiteSectionId, visible: boolean) {
    onChange({ sections: design.sections.map((current) => current.id === id ? { ...current, visible } : current) })
  }

  const siblingIndices = blocks.map((item, index) => item.after === block?.after ? index : -1).filter((index) => index >= 0)
  const blockPosition = siblingIndices.indexOf(blockIndex)
  function move(offset: number) {
    if (!block) {
      onMoveSection(sectionIndex, offset)
      return
    }
    const next = [...blocks]
    const sibling = siblingIndices[blockPosition + offset]
    if (sibling === undefined) return
    next[blockIndex] = next[sibling]
    next[sibling] = block
    updateBlocks(next)
  }

  async function remove() {
    if (block) {
      if (!await confirm({
        title: '¿Eliminar este elemento?',
        description: 'El elemento se quitará de la página que estás editando.',
        confirmLabel: 'Eliminar elemento',
        tone: 'danger',
      })) return
      updateBlocks(blocks.filter(({ id }) => id !== block.id))
    } else if (home && section && sectionCount > 1) {
      setSectionVisible(section.id, false)
    }
    setSelection(null)
  }

  function decorate(item: WebsiteCanvasTarget, content: ReactNode) {
    const selected = target?.kind === item.kind && target.id === item.id
    const label = item.kind === 'section' ? websiteSectionLabels[item.id] : item.kind === 'page-title' ? 'Título de la página' : item.label
    return (
      <CanvasItem id={item.id} kind={item.kind} label={label} selected={selected} busy={busy}
        onSelect={() => select(item)} onResize={selected && item.kind !== 'page-title' ? setDimension : undefined}
        blockWidth={selected && item.kind === 'block' ? block?.width : undefined}>
        {content}
      </CanvasItem>
    )
  }

  return (
    <aside className={styles.preview} aria-labelledby="website-preview-heading">
      {confirmationDialog}
      <div className={styles.previewHeader}>
        <h3 id="website-preview-heading">{editing ? 'Lienzo del sitio' : 'Vista previa'}</h3>
        <div className={styles.canvasToolbar}>
          <AppButton size="sm" variant={showElements && editing ? 'primary' : 'secondary'} startIcon={<Plus aria-hidden="true" />}
            disabled={!editing || !canAdd || busy} aria-expanded={editing && showElements} onClick={() => setShowElements(!showElements)}>
            Agregar elementos
          </AppButton>
          <div className={styles.order} aria-label="Modo del lienzo" role="group">
            <AppButton iconOnly size="sm" variant={editing ? 'primary' : 'secondary'} aria-label="Editar en el lienzo" aria-pressed={editing}
              startIcon={<Pencil aria-hidden="true" />} onClick={() => setEditing(true)} />
            <AppButton iconOnly size="sm" variant={editing ? 'secondary' : 'primary'} aria-label="Solo vista previa" aria-pressed={!editing}
              startIcon={<Eye aria-hidden="true" />} onClick={() => setEditing(false)} />
          </div>
          <div className={styles.order} aria-label="Tamaño de vista previa" role="group">
            <AppButton iconOnly size="sm" variant={device === 'desktop' ? 'primary' : 'secondary'} aria-label="Vista de escritorio" aria-pressed={device === 'desktop'}
              startIcon={<Monitor aria-hidden="true" />} onClick={() => setDevice('desktop')} />
            <AppButton iconOnly size="sm" variant={device === 'mobile' ? 'primary' : 'secondary'} aria-label="Vista móvil" aria-pressed={device === 'mobile'}
              startIcon={<Smartphone aria-hidden="true" />} onClick={() => setDevice('mobile')} />
          </div>
          {onExpand ? <AppButton iconOnly size="sm" variant="secondary" aria-label={expanded ? 'Volver al editor completo' : 'Ampliar el lienzo'}
            aria-pressed={expanded} startIcon={expanded ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />} onClick={onExpand} /> : null}
        </div>
      </div>
      <label className={`${styles.field} ${styles.previewPage}`}>
        <span>Página en vista previa</span>
        <select value={pageId} disabled={busy} onChange={(event) => { setShowElements(false); setSelection(null); onPage(event.target.value) }}>
          {[...destinations].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>

      <div className={styles.canvasBody} data-inspector={editing && (showElements || Boolean(target)) ? '' : undefined}>
        <div key={pageId} ref={scrollArea} className={styles.previewScroll} aria-label="Vista previa del sitio" role="region" tabIndex={0}>
          <div className={styles.previewFrame} data-size={device} ref={(element) => { if (element) element.inert = !editing }}>
            <PublicCatalogPage preview={{ catalog, design: { ...design, menu: getWebsiteMenu(design) }, page: pageId, decorate: editing ? decorate : undefined }} />
          </div>
        </div>

        {editing && (showElements || target) ? (
          <fieldset className={styles.canvasInspector} disabled={busy} aria-label={showElements ? 'Elementos del sitio' : 'Edición del elemento seleccionado'}>
            {showElements ? <>
              <div className={styles.builderRow}>
                <h4>Agregar elementos</h4>
                <AppButton size="sm" variant="ghost" onClick={() => setShowElements(false)}>Cerrar</AppButton>
              </div>
              {canAdd ? <div className={styles.elementsGrid}>
                {blockTypes.map((type) => {
                  const Icon = blockIcons[type]
                  return <AppButton key={type} variant="secondary" size="sm" startIcon={<Icon aria-hidden="true" />}
                    disabled={blocks.length >= 16} onClick={() => addBlock(type)}>Agregar {websiteBlockLabels[type].toLowerCase()}</AppButton>
                })}
              </div> : null}
              {home && design.sections.some(({ visible }) => !visible) ? <>
                <h4>Secciones disponibles</h4>
                <div className={styles.elementsGrid}>
                  {design.sections.filter(({ visible }) => !visible).map(({ id }) => (
                    <AppButton key={id} variant="secondary" size="sm" onClick={() => {
                      revealItem.current = id
                      setSectionVisible(id, true)
                      select({ kind: 'section', id })
                    }}>Agregar {websiteSectionLabels[id].toLowerCase()}</AppButton>
                  ))}
                </div>
              </> : null}
            </> : target ? <>
              <div className={styles.builderRow}>
                <h4>{section ? websiteSectionLabels[section.id] : block ? websiteBlockLabels[block.type] : 'Título de la página'}</h4>
                <AppButton size="sm" variant="ghost" onClick={() => setSelection(null)}>Cerrar</AppButton>
              </div>
              {fields || block || customPage ? (
                <label className={styles.field}>
                  <span>{block?.type === 'image' ? 'Descripción de la imagen seleccionada' : block?.type === 'button' ? 'Texto del botón' : 'Título seleccionado'}</span>
                  <input maxLength={100} placeholder={section?.id === 'hero' ? catalog.business.businessName : undefined}
                    value={fields ? design[fields.title] : block ? block.title : customPage?.title ?? ''}
                    onChange={(event) => {
                      const title = event.target.value
                      if (fields) onChange({ [fields.title]: title })
                      else if (block) updateBlock({ title })
                      else updatePage({ title })
                    }} />
                </label>
              ) : null}
              {fields && 'text' in fields || block?.type === 'text' || block?.type === 'strip' ? (
                <label className={styles.field}><span>Contenido seleccionado</span>
                  <textarea rows={3} maxLength={fields && 'text' in fields ? (fields.text === 'heroText' ? 280 : 1800) : 3000}
                    value={fields && 'text' in fields ? design[fields.text] : block?.text ?? ''}
                    onChange={(event) => {
                      if (fields && 'text' in fields) onChange({ [fields.text]: event.target.value })
                      else updateBlock({ text: event.target.value })
                    }} />
                </label>
              ) : null}
              {fields && 'image' in fields ? imageControl(fields.image, 'Imagen seleccionada', design[fields.image]) : null}
              {block?.type === 'image' ? imageControl({ slug: pageId, blockId: block.id }, 'Imagen seleccionada', block.image) : null}
              {block?.type === 'strip' ? <label className={styles.field}>
                <span>Fondo de la franja</span><input type="color" value={block.color ?? design.accent} onChange={(event) => updateBlock({ color: event.target.value })} />
              </label> : null}
              {block?.type === 'button' ? <label className={styles.field}>
                <span>Destino del botón</span>
                <select value={block.target ?? ''} onChange={(event) => updateBlock({ target: event.target.value || undefined })}>
                  <option value="">Elige una página</option>
                  {[...destinations].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </label> : null}
              {block && home ? <label className={styles.field}>
                <span>Ubicación del elemento</span>
                <select value={block.after ?? ''} onChange={(event) => updateBlock({ after: (event.target.value || undefined) as WebsiteSectionId | undefined })}>
                  <option value="">Al final del inicio</option>
                  {design.sections.map(({ id }) => <option key={id} value={id}>Después de {websiteSectionLabels[id].toLowerCase()}</option>)}
                </select>
              </label> : null}
              {block || section ? <>
                <label className={styles.field}>
                  <span>{block ? 'Ancho del elemento' : 'Altura mínima de la sección'}</span>
                  <input type="range" min={block ? 30 : 120} max={block ? 100 : 960} step={block ? 1 : 10}
                    value={size ?? (block ? 100 : 120)} onChange={(event) => setDimension(Number(event.target.value))} />
                  <small>{size === undefined ? 'Automático' : `${size}${block ? '%' : ' px'}`}</small>
                </label>
                {size !== undefined ? <AppButton size="sm" variant="ghost" onClick={() => setDimension()}>Restablecer tamaño</AppButton> : null}
              </> : null}
              {block || (home && section) ? <div className={styles.builderActions}>
                <AppButton size="sm" variant="secondary" startIcon={<ArrowUp aria-hidden="true" />}
                  disabled={(block ? blockPosition : sectionIndex) <= 0} onClick={() => move(-1)}>Subir</AppButton>
                <AppButton size="sm" variant="secondary" startIcon={<ArrowDown aria-hidden="true" />}
                  disabled={block ? blockPosition >= siblingIndices.length - 1 : sectionIndex >= design.sections.length - 1}
                  onClick={() => move(1)}>Bajar</AppButton>
                <AppButton size="sm" variant="ghost" startIcon={<Trash2 aria-hidden="true" />} disabled={!block && sectionCount <= 1}
                  onClick={() => void remove()}>{block ? 'Eliminar elemento' : 'Quitar del inicio'}</AppButton>
              </div> : null}
            </> : null}
          </fieldset>
        ) : null}
      </div>
      {editing && !showElements && !target ? <p className={styles.canvasHint}>Selecciona una sección o un elemento del sitio para editarlo.</p> : null}
    </aside>
  )
}

function CanvasItem({ id, kind, label, selected, busy, onSelect, onResize, blockWidth, children }: {
  id: string
  kind: WebsiteCanvasTarget['kind']
  label: string
  selected: boolean
  busy: boolean
  onSelect: () => void
  onResize?: (value: number) => void
  blockWidth?: number
  children: ReactNode
}) {
  const content = useRef<HTMLDivElement | null>(null)
  const drag = useRef<{ origin: number; initial: number; scale: number } | null>(null)
  const vertical = kind === 'section'
  return (
    <div className={styles.canvasItem} data-canvas-item-id={id} data-kind={kind} data-selected={selected ? '' : undefined}>
      <div ref={(element) => { content.current = element; if (element) element.inert = true }}>{children}</div>
      <button className={styles.canvasSelection} type="button" aria-label={`Editar ${label}`} aria-pressed={selected} disabled={busy} onClick={onSelect}>
        <span><Pencil aria-hidden="true" />{label}</span>
      </button>
      {onResize ? (
        <span className={styles.resizeHandle} aria-hidden="true" title={vertical ? 'Arrastra para cambiar la altura' : 'Arrastra para cambiar el ancho'}
          data-axis={vertical ? 'vertical' : 'horizontal'}
          style={!vertical ? { right: `max(2px, calc(${(100 - (blockWidth ?? 100)) / 2}% - 1rem))` } : undefined}
          onPointerDown={(event) => {
            if (busy || event.button !== 0 || !content.current) return
            const outer = content.current.getBoundingClientRect()
            const inner = content.current.firstElementChild?.getBoundingClientRect() ?? outer
            drag.current = vertical
              ? { origin: event.clientY, initial: inner.height, scale: 1 }
              : { origin: event.clientX, initial: inner.width / Math.max(1, outer.width) * 100, scale: 200 / Math.max(1, outer.width) }
            event.currentTarget.setPointerCapture(event.pointerId)
            event.preventDefault()
          }}
          onPointerMove={(event) => {
            if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
            const { origin, initial, scale } = drag.current
            const delta = (vertical ? event.clientY : event.clientX) - origin
            const next = Math.round(initial + delta * scale)
            onResize(Math.max(vertical ? 120 : 30, Math.min(vertical ? 960 : 100, next)))
          }}
          onLostPointerCapture={() => { drag.current = null }}
        >{vertical ? <MoveVertical /> : <MoveHorizontal />}</span>
      ) : null}
    </div>
  )
}
