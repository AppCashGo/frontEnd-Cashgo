import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import {
  createWebsitePageSlug, defaultCatalogWebsiteDesign, getWebsiteDestinations, getWebsiteMenu, websiteBlockLabels, websiteTemplates,
  type CatalogWebsiteDesign, type WebsiteBlock, type WebsiteModuleId, type WebsitePage,
} from '@/modules/catalog/types/catalog-website'
import { AppButton } from '@/shared/components/ui/AppButton'
import { useConfirmDialog } from '@/shared/hooks/use-confirm-dialog'
import styles from './CatalogWebsiteEditor.module.css'

const modulesInfo: { id: WebsiteModuleId; label: string; description: string }[] = [
  { id: 'categorias', label: 'Categorías', description: 'Una página para explorar el catálogo por categoría.' },
  { id: 'favoritos', label: 'Favoritos', description: 'Una página con los productos guardados por cada cliente. Requiere compras habilitadas en el catálogo.' },
  { id: 'pqrs', label: 'PQRS', description: 'Un formulario que prepara el mensaje en la aplicación de correo del visitante.' },
]

export function CatalogWebsiteBuilderControls({ design, disabled, shoppingEnabled, businessEmail, onChange, onPreview, imageControl }: {
  design: CatalogWebsiteDesign
  disabled: boolean
  shoppingEnabled: boolean
  businessEmail: string | null
  onChange: (patch: Partial<CatalogWebsiteDesign>) => void
  onPreview: (target: string) => void
  imageControl: (page: WebsitePage, block: WebsiteBlock) => React.ReactNode
}) {
  const [newTitle, setNewTitle] = useState('')
  const [selectedSlug, setSelectedSlug] = useState('')
  const { confirm, confirmationDialog } = useConfirmDialog()
  const pages = design.pages ?? []
  const menu = getWebsiteMenu(design)
  const modules = design.modules ?? { categorias: false, favoritos: false, pqrs: false, pqrsEmail: businessEmail ?? '' }
  const destinations = getWebsiteDestinations(design, shoppingEnabled)
  const selectedPage = pages.find(({ slug }) => slug === selectedSlug) ?? pages[0]

  function addPage() {
    const title = newTitle.trim()
    if (!title) return
    const slug = createWebsitePageSlug(title, pages)
    onChange({ pages: [...pages, { slug, title, blocks: [] }] })
    setSelectedSlug(slug)
    setNewTitle('')
    onPreview(slug)
  }

  function updatePage(page: WebsitePage) {
    onChange({ pages: pages.map((current) => current.slug === page.slug ? page : current) })
  }

  async function resetDesign() {
    if (!await confirm({
      title: '¿Empezar desde cero?',
      description: 'Se reemplazará el diseño que estás editando. Tu sitio público conservará su versión hasta que publiques.',
      confirmLabel: 'Empezar de cero',
      tone: 'warning',
    })) return
    onChange({
      ...defaultCatalogWebsiteDesign,
      template: 'marketplace',
      sections: defaultCatalogWebsiteDesign.sections.map(({ id }) => ({ id, visible: id === 'hero' })),
      pages: [],
      homeBlocks: [],
      menu: [{ id: 'inicio', label: 'Inicio', target: 'inicio' }],
      modules: { categorias: false, favoritos: false, pqrs: false, pqrsEmail: businessEmail ?? '' },
    })
    setNewTitle('')
    setSelectedSlug('')
    onPreview('inicio')
  }

  return (
    <>
      {confirmationDialog}
      <fieldset id="website-templates" disabled={disabled}>
        <legend>Plantillas</legend>
        <div className={styles.templates}>
          {Object.entries(websiteTemplates).map(([id, template]) => (
            <label key={id} className={styles.template} data-template={id}>
              <input name="website-template" type="radio" checked={(design.template ?? 'marketplace') === id}
                onChange={() => onChange({ template: id as keyof typeof websiteTemplates })} />
              <span className={styles.templateSample} aria-hidden="true"><i /><i /><i /><i /></span>
              <strong>{template.label}</strong>
              <small>{template.description}</small>
            </label>
          ))}
        </div>
        <div><AppButton size="sm" variant="secondary" onClick={() => void resetDesign()}>Empezar desde cero</AppButton></div>
      </fieldset>

      <fieldset id="website-pages" disabled={disabled}>
        <legend>Páginas</legend>
        <div className={styles.inlineFields}>
          <label className={styles.field}>
            <span>Nombre de la nueva página</span>
            <input maxLength={100} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} />
          </label>
          <AppButton size="sm" variant="secondary" startIcon={<Plus />} disabled={!newTitle.trim() || pages.length >= 12} onClick={addPage}>
            Crear página
          </AppButton>
        </div>
        {pages.length >= 12 ? <small>Has llegado al límite de 12 páginas personalizadas.</small> : null}
        {selectedPage ? (
          <div className={styles.builderPanel}>
            <label className={styles.field}>
              <span>Página a editar</span>
              <select value={selectedPage.slug} onChange={(event) => {
                setSelectedSlug(event.target.value)
                onPreview(event.target.value)
              }}>
                {pages.map(({ slug, title }) => <option key={slug} value={slug}>{title || slug}</option>)}
              </select>
            </label>
            <label className={styles.field}>
              <span>Título de la página</span>
              <input maxLength={100} value={selectedPage.title} onChange={(event) => updatePage({ ...selectedPage, title: event.target.value })} />
              <small>Dirección pública <code>?pagina={selectedPage.slug}</code></small>
            </label>
            <div className={styles.order}>
              <AppButton size="sm" variant="ghost" onClick={() => onPreview(selectedPage.slug)}>Previsualizar página</AppButton>
              <AppButton size="sm" variant="ghost" startIcon={<Trash2 />} onClick={async () => {
                if (!await confirm({
                  title: '¿Eliminar esta página?',
                  description: 'Se quitarán del borrador la página y sus enlaces de menú.',
                  confirmLabel: 'Eliminar página',
                  tone: 'danger',
                })) return
                onChange({
                  pages: pages.filter(({ slug }) => slug !== selectedPage.slug),
                  menu: menu.filter(({ target }) => target !== selectedPage.slug),
                })
                setSelectedSlug('')
                onPreview('inicio')
              }}>Eliminar página</AppButton>
            </div>
            <ol className={styles.builderList}>
              {selectedPage.blocks.map((block, index) => {
                function updateBlock(patch: Partial<WebsiteBlock>) {
                  updatePage({ ...selectedPage, blocks: selectedPage.blocks.map((current) =>
                    current.id === block.id ? { ...current, ...patch } : current) })
                }
                return (
                  <li className={styles.builderPanel} key={block.id}>
                    <div className={styles.builderRow}>
                      <strong>{block.type === 'text' ? 'Bloque de texto' : block.type === 'image' ? 'Bloque de imagen' : websiteBlockLabels[block.type]}</strong>
                      <OrderControls name={`bloque ${index + 1}`} index={index} length={selectedPage.blocks.length}
                        onMove={(offset) => updatePage({ ...selectedPage, blocks: moveItem(selectedPage.blocks, index, offset) })}
                        onRemove={() => updatePage({ ...selectedPage, blocks: selectedPage.blocks.filter(({ id }) => id !== block.id) })} />
                    </div>
                    {block.type === 'text' || block.type === 'strip' ? (
                      <>
                        <label className={styles.field}><span>Encabezado del bloque</span><input maxLength={100} value={block.title} onChange={(event) => updateBlock({ title: event.target.value })} /></label>
                        <label className={styles.field}><span>Texto del bloque</span><textarea rows={4} maxLength={3000} value={block.text} onChange={(event) => updateBlock({ text: event.target.value })} /></label>
                      </>
                    ) : block.type === 'image' ? (
                      <>
                        {imageControl(selectedPage, block)}
                        <label className={styles.field}><span>Descripción de la imagen</span><input maxLength={100} value={block.title} onChange={(event) => updateBlock({ title: event.target.value })} /></label>
                      </>
                    ) : <p className={styles.hint}>Selecciona el botón en el lienzo para cambiar su texto o destino.</p>}
                  </li>
                )
              })}
            </ol>
            <div className={styles.builderActions}>
              {(['text', 'image'] as const).map((type) => (
                <AppButton key={type} size="sm" variant="secondary" disabled={selectedPage.blocks.length >= 16} startIcon={<Plus />}
                  onClick={() => updatePage({ ...selectedPage, blocks: [
                    ...selectedPage.blocks, { id: crypto.randomUUID(), type, title: '', text: '', image: null },
                  ] })}>{type === 'text' ? 'Agregar texto' : 'Agregar imagen'}</AppButton>
              ))}
            </div>
          </div>
        ) : <p className={styles.hint}>Crea páginas propias, como Preguntas frecuentes o Políticas de la tienda, y agrega bloques de texto e imagen.</p>}
      </fieldset>

      <fieldset id="website-menu" disabled={disabled}>
        <legend>Menú de navegación</legend>
        <ol className={styles.builderList}>
          {menu.map((link, index) => {
            function updateLink(patch: Partial<typeof link>) {
              onChange({ menu: menu.map((current) => current.id === link.id ? { ...current, ...patch } : current) })
            }
            return (
              <li className={styles.menuItem} key={link.id}>
                <label className={styles.field}>
                  <span>Etiqueta del enlace {index + 1}</span>
                  <input maxLength={50} value={link.label} onChange={(event) => updateLink({ label: event.target.value })} />
                </label>
                <label className={styles.field}>
                  <span>Destino del enlace {index + 1}</span>
                  <select value={link.target} onChange={(event) => {
                    const target = event.target.value
                    updateLink({ target, label: destinations.get(target)?.slice(0, 50) ?? link.label })
                  }}>
                    {!destinations.has(link.target) ? <option value={link.target}>{link.label} (no disponible)</option> : null}
                    {[...destinations].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                  </select>
                </label>
                <OrderControls name={`enlace ${index + 1}`} index={index} length={menu.length}
                  onMove={(offset) => onChange({ menu: moveItem(menu, index, offset) })}
                  onRemove={() => onChange({ menu: menu.filter(({ id }) => id !== link.id) })} />
              </li>
            )
          })}
        </ol>
        <div><AppButton size="sm" variant="secondary" startIcon={<Plus />} disabled={menu.length >= 16} onClick={() => {
          onChange({ menu: [...menu, { id: crypto.randomUUID(), label: 'Inicio', target: 'inicio' }] })
        }}>Agregar enlace</AppButton></div>
        <p className={styles.hint}>Las páginas y los módulos activos se pueden elegir como destino de un enlace.</p>
      </fieldset>

      <fieldset id="website-modules" disabled={disabled}>
        <legend>Módulos del sitio</legend>
        {modulesInfo.map(({ id, label, description }) => (
          <label className={styles.module} key={id}>
            <input type="checkbox" checked={modules[id]} onChange={(event) =>
              onChange({ modules: { ...modules, [id]: event.target.checked } })} />
            <span><strong>{label}</strong><small>{description}</small></span>
          </label>
        ))}
        {modules.pqrs ? (
          <label className={styles.field}>
            <span>Correo para recibir PQRS</span>
            <input type="email" maxLength={160} value={modules.pqrsEmail} onChange={(event) =>
              onChange({ modules: { ...modules, pqrsEmail: event.target.value.trim() } })} />
            <small>Este correo se mostrará a los visitantes de la página de PQRS.</small>
          </label>
        ) : null}
      </fieldset>
    </>
  )
}

function moveItem<T>(items: T[], index: number, offset: number) {
  const moved = [...items]
  const [item] = moved.splice(index, 1)
  moved.splice(index + offset, 0, item)
  return moved
}

function OrderControls({ name, index, length, onMove, onRemove }: {
  name: string
  index: number
  length: number
  onMove: (offset: number) => void
  onRemove: () => void
}) {
  return (
    <div className={styles.order}>
      <AppButton variant="ghost" iconOnly size="sm" aria-label={`Subir ${name}`} startIcon={<ArrowUp />} disabled={index === 0} onClick={() => onMove(-1)} />
      <AppButton variant="ghost" iconOnly size="sm" aria-label={`Bajar ${name}`} startIcon={<ArrowDown />} disabled={index === length - 1} onClick={() => onMove(1)} />
      <AppButton variant="ghost" iconOnly size="sm" aria-label={`Quitar ${name}`} startIcon={<Trash2 />} onClick={onRemove} />
    </div>
  )
}
