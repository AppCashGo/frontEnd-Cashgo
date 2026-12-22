import { hasBusinessPlanModule, useBusinessPlan } from '@/modules/auth/hooks/use-business-plan'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, MessageSquareText, Save, Sparkles, Upload } from 'lucide-react'
import { publicCatalogQueryKey, usePublicCatalogQuery } from '@/modules/catalog/hooks/use-public-catalog-query'
import {
  createWebsitePageSlug, defaultCatalogWebsiteDesign, getWebsiteDestinations, getWebsiteMenu, websiteSectionLabels,
  type CatalogWebsiteDesign, type WebsiteCanvasTarget, type WebsiteSectionId,
} from '@/modules/catalog/types/catalog-website'
import type { PublicCatalogDetail } from '@/modules/catalog/types/public-catalog'
import { getCatalogWebsite, saveCatalogWebsite, uploadCatalogWebsiteImage, type WebsiteProposal } from '@/modules/settings/services/catalog-website-api'
import type { BusinessSettings } from '@/modules/settings/types/settings'
import { buildCatalogUrl, buildDefaultCatalogSlug } from '@/modules/settings/utils/virtual-catalog'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AsyncStateBlock } from '@/shared/components/states/AsyncStateBlock'
import { resolveApiAssetUrl } from '@/shared/services/api-client'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { CatalogWebsiteBuilderControls } from './CatalogWebsiteBuilderControls'
import { CatalogWebsiteCanvas } from './CatalogWebsiteCanvas'
import { CatalogWebsiteAssistant } from './CatalogWebsiteAssistant'
import { CatalogWebsiteChat } from './CatalogWebsiteChat'
import { applyWebsiteChatEdits, getWebsiteChatContext, undoWebsiteChatEdit,
  type WebsiteChatOperation, type WebsiteChatUndo } from '@/modules/settings/utils/website-chat-edits'
import styles from './CatalogWebsiteEditor.module.css'

type ImageField = 'logoImage' | 'heroImage' | 'aboutImage'
type ImageTarget = ImageField | { slug: string; blockId: string }

function withImage(design: CatalogWebsiteDesign, target: ImageTarget, image: string | null): CatalogWebsiteDesign {
  if (typeof target === 'string') return { ...design, [target]: image }
  if (target.slug === 'inicio') return {
    ...design,
    homeBlocks: design.homeBlocks?.map((block) => block.id === target.blockId ? { ...block, image } : block),
  }
  return {
    ...design,
    pages: design.pages?.map((page) => page.slug === target.slug ? {
      ...page,
      blocks: page.blocks.map((block) => block.id === target.blockId ? { ...block, image } : block),
    } : page),
  }
}

export function CatalogWebsiteEditor({ businessId, businessName, businessSettings }: {
  businessId: string
  businessName: string
  businessSettings: BusinessSettings | null
}) {
  const settings = businessSettings && String(businessSettings.id) === String(businessId) ? businessSettings : null
  const slug = settings?.catalogSlug || buildDefaultCatalogSlug({ businessId, businessName: settings?.businessName || businessName })
  const queryClient = useQueryClient()
  const versionsKey = ['catalog-website', businessId] as const
  const versions = useQuery({ queryKey: versionsKey, queryFn: () => getCatalogWebsite(businessId) })
  const publicCatalog = usePublicCatalogQuery(slug || null)
  const [changes, setChanges] = useState<CatalogWebsiteDesign | null>(null)
  const [previewPage, setPreviewPage] = useState('inicio')
  const [canvasExpanded, setCanvasExpanded] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [chatRequested, setChatOpen] = useState(false)
  const [chatPending, setChatPending] = useState(false)
  const [chatReveal, setChatReveal] = useState<{ id?: string } | null>(null)
  const [chatUndo, setChatUndo] = useState<{ change: WebsiteChatUndo; page: string }[]>([])
  const [selectedItem, setSelectedItem] = useState<WebsiteCanvasTarget | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const current = versions.data
  const plan = useBusinessPlan()
  const planAllowsAi = !plan.isLoading && hasBusinessPlanModule(plan.data?.plan, "assistant")
  const aiEnabled = current?.aiEnabled === true && planAllowsAi
  const chatOpen = aiEnabled && chatRequested
  const design = changes ?? current?.draft ?? current?.published ?? defaultCatalogWebsiteDesign
  const hasUnpublishedChanges = JSON.stringify(design) !== JSON.stringify(current?.published)
  const hasVisibleSection = design.sections.some((section) => section.visible)
  const hasBlankLabel = design.pages?.some(({ title }) => !title.trim()) || design.menu?.some(({ label }) => !label.trim())
  const pqrsEmail = design.modules?.pqrsEmail
  const invalidEmail = Boolean(pqrsEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(pqrsEmail))
  const validation = !hasVisibleSection ? 'Deja visible al menos una sección.'
    : hasBlankLabel ? 'Completa los títulos de las páginas y las etiquetas del menú.'
    : invalidEmail ? 'Ingresa un correo válido para recibir PQRS.' : null
  const needsPqrsEmail = Boolean(design.modules?.pqrs && !pqrsEmail)

  const saving = useMutation({
    mutationFn: (publish: boolean) => saveCatalogWebsite(businessId, { ...design, menu: getWebsiteMenu(design) }, publish),
    onMutate: () => queryClient.cancelQueries({ queryKey: versionsKey }),
    onSuccess: (result, publish) => {
      queryClient.setQueryData(versionsKey, result)
      setChanges(null)
      setNotice({
        tone: 'success',
        text: publish ? 'Cambios publicados en el sitio.' : 'Borrador guardado. El sitio público conserva el diseño publicado.',
      })
      if (publish) {
        setChatUndo([])
        void queryClient.invalidateQueries({ queryKey: [...publicCatalogQueryKey, slug] })
      }
    },
    onError: (error) => setNotice({ tone: 'error', text: getErrorMessage(error, 'No pudimos guardar el diseño. Intenta nuevamente.') }),
  })
  const uploading = useMutation({
    mutationFn: ({ file }: { field: ImageTarget; file: File }) => uploadCatalogWebsiteImage(businessId, file),
    onSuccess: ({ url }, { field }) => setChanges((previous) => withImage(previous ?? design, field, url)),
    onError: (error) => setNotice({ tone: 'error', text: getErrorMessage(error, 'No pudimos cargar la imagen. Intenta nuevamente.') }),
  })
  const isBusy = saving.isPending || uploading.isPending || chatPending

  function update(patch: Partial<CatalogWebsiteDesign>) {
    setNotice(null)
    setChanges({ ...design, ...patch })
  }

  function applyWebsiteProposal({ pages: suggestedPages, ...appearance }: WebsiteProposal) {
    const sections = design.sections.map((section) =>
      ['hero', 'products', 'about'].includes(section.id) ? { ...section, visible: true } : section,
    )
    const pages = [...(design.pages ?? [])]
    const menu = [...getWebsiteMenu({ ...design, sections })]
    if (menu.length < 16 && !menu.some(({ target }) => target === 'nosotros')) {
      menu.push({ id: crypto.randomUUID(), target: 'nosotros', label: 'Sobre nosotros' })
    }
    for (const { title, text } of suggestedPages) {
      if (pages.length >= 12) break
      if (pages.some((page) => page.title.toLowerCase() === title.toLowerCase())) continue
      const slug = createWebsitePageSlug(title, pages)
      pages.push({ slug, title, blocks: [{ id: crypto.randomUUID(), type: 'text', title: '', text, image: null }] })
      if (menu.length < 16) menu.push({ id: crypto.randomUUID(), label: Array.from(title).slice(0, 50).join(''), target: slug })
    }
    update({ ...appearance, sections, pages, menu })
    setPreviewPage('inicio')
    setAssistantOpen(false)
    setNotice({ tone: 'success', text: 'Propuesta aplicada. Puedes seguir editando o guardar el borrador.' })
  }

  function applyChatChanges(operations: WebsiteChatOperation[]) {
    const result = applyWebsiteChatEdits(design, activePreviewPage, operations)
    if (result.design && result.undo) {
      setChanges(result.design)
      setPreviewPage(result.page)
      setChatReveal({ id: result.focus })
      setNotice(null)
      setChatUndo((history) => [...history.slice(-19), { change: result.undo, page: activePreviewPage }])
    }
    return result.message
  }

  function undoChatChange() {
    const last = chatUndo[chatUndo.length - 1]
    if (!last) return 'Todavía no hay ajustes del chat para deshacer.'
    const reverted = undoWebsiteChatEdit(design, last.change)
    if (!reverted) return 'Ese ajuste coincide con una edición posterior del mismo contenido. Se conservó la edición más reciente.'
    setChatUndo((history) => history.slice(0, -1))
    setChanges(reverted)
    setPreviewPage(last.page)
    setNotice(null)
    return 'Deshice el último ajuste del chat.'
  }

  function moveSection(index: number, offset: number) {
    const sections = [...design.sections]
    const destination = index + offset
    if (destination < 0 || destination >= sections.length) return
    const section = sections[index]
    sections[index] = sections[destination]
    sections[destination] = section
    update({ sections })
  }

  function toggleSection(id: WebsiteSectionId, visible: boolean) {
    update({ sections: design.sections.map((section) => section.id === id ? { ...section, visible } : section) })
  }

  function selectImage(field: ImageTarget, file: File | undefined) {
    if (!file) return
    setNotice(null)
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setNotice({ tone: 'error', text: 'Selecciona una imagen PNG, JPG o WEBP de hasta 2 MB.' })
      return
    }
    uploading.mutate({ field, file })
  }

  const catalog: PublicCatalogDetail = publicCatalog.data?.business.id === String(businessId) ? publicCatalog.data : {
    slug,
    business: {
      id: businessId, businessName, logoUrl: resolveApiAssetUrl(settings?.logoUrl),
      businessCategory: settings?.businessCategory ?? null, city: settings?.city ?? null,
      address: settings?.address ?? null, phone: settings?.phone ?? null, email: settings?.email ?? null,
      serviceRatingAverage: null, serviceRatingCount: 0,
    },
    settings: {
      businessHours: settings?.catalogBusinessHours ?? null,
      shoppingEnabled: settings?.catalogShoppingEnabled ?? false,
      pickupEnabled: settings?.catalogPickupEnabled ?? false,
      deliveryEnabled: settings?.catalogDeliveryEnabled ?? false,
      deliveryFee: settings?.catalogDeliveryFee ?? 0,
      outOfStockBehavior: settings?.catalogOutOfStockBehavior ?? 'SHOW_NORMALLY',
      manualPayment: { enabled: false, holder: null, keyMasked: null, key: null, qrUrl: null },
    },
    categories: [],
    products: [],
  }
  const destinations = getWebsiteDestinations(design, catalog.settings.shoppingEnabled)
  const activePreviewPage = destinations.has(previewPage) ? previewPage : 'inicio'
  const selectionLabel = selectedItem?.kind === 'section' ? websiteSectionLabels[selectedItem.id]
    : selectedItem?.kind === 'block' ? selectedItem.label : selectedItem ? 'Título de la página' : null

  if (versions.isPending) {
    return <div role="status"><AsyncStateBlock title="Cargando editor del sitio…" tone="loading" /></div>
  }
  if (versions.isError && !current) {
    return <AsyncStateBlock title="No pudimos abrir el editor" tone="error" actionLabel="Reintentar" onAction={() => void versions.refetch()} />
  }

  return (
    <section className={styles.editor} aria-labelledby="website-editor-heading">
      <header className={styles.header}>
        <div>
          <h2 id="website-editor-heading">Editor del sitio web</h2>
          <p>{changes ? 'Cambios sin guardar' : hasUnpublishedChanges ? 'Diseño sin publicar' : 'Diseño publicado'}</p>
        </div>
        <div className={styles.actions}>
          <a className={`${styles.publicLink} ${styles.previewJump}`} href="#website-preview-heading">Ver vista previa</a>
          {slug ? <a className={styles.publicLink} href={buildCatalogUrl(slug)} rel="noreferrer" target="_blank"><ExternalLink aria-hidden="true" /> Ver sitio público</a> : null}
          {aiEnabled ? <>
            <AppButton variant="secondary" disabled={isBusy} startIcon={<Sparkles aria-hidden="true" />}
              onClick={() => setAssistantOpen(true)}>Diseñar con IA</AppButton>
            <AppButton variant={chatOpen ? 'primary' : 'secondary'} aria-pressed={chatOpen}
              startIcon={<MessageSquareText aria-hidden="true" />} onClick={() => setChatOpen((open) => !open)}>Chat con IA</AppButton>
          </> : null}
          <AppButton variant="secondary" disabled={isBusy || !changes || Boolean(validation)}
            isLoading={saving.isPending && saving.variables === false} loadingLabel="Guardando…"
            startIcon={<Save aria-hidden="true" />} onClick={() => saving.mutate(false)}>
            Guardar borrador
          </AppButton>
          <AppButton disabled={isBusy || !hasUnpublishedChanges || Boolean(validation) || needsPqrsEmail}
            isLoading={saving.isPending && saving.variables === true} loadingLabel="Publicando…"
            startIcon={<Upload aria-hidden="true" />} onClick={() => saving.mutate(true)}>
            Publicar
          </AppButton>
        </div>
        {!aiEnabled ? <p className={styles.aiPermission}>{!planAllowsAi ? 'La edición con IA está incluida en el plan Pro.' : 'La edición con IA requiere autorización del superadministrador de CashGo.'}</p> : null}
        <div aria-live="polite" className={styles.feedback}>
          {validation ? <p data-tone="error">{validation}</p> : null}
          {needsPqrsEmail ? <p data-tone="error">Configura el correo de PQRS para publicar.</p> : null}
          {notice ? <p data-tone={notice.tone}>{notice.text}</p> : null}
        </div>
      </header>

      {aiEnabled && assistantOpen ? <CatalogWebsiteAssistant businessId={businessId} businessName={catalog.business.businessName}
        onApply={applyWebsiteProposal} onClose={() => setAssistantOpen(false)} /> : null}

      <nav className={styles.editorNav} aria-label="Herramientas del editor" hidden={canvasExpanded || chatOpen}>
        <a href="#website-templates">Plantillas</a>
        <a href="#website-colors">Colores</a>
        <a href="#website-pages">Páginas</a>
        <a href="#website-menu">Menú</a>
        <a href="#website-modules">Módulos</a>
        <a href="#website-home">Secciones de inicio</a>
        <a href="#website-content">Textos e imágenes</a>
      </nav>

      <div className={styles.workspace} data-expanded={canvasExpanded && !chatOpen ? '' : undefined} data-chat={chatOpen ? '' : undefined}>
        <div className={styles.controls} hidden={canvasExpanded || chatOpen}>
          <CatalogWebsiteBuilderControls
            design={design} disabled={isBusy} shoppingEnabled={catalog.settings.shoppingEnabled}
            businessEmail={catalog.business.email} onChange={update} onPreview={setPreviewPage}
            imageControl={(page, block) => imageControl({ slug: page.slug, blockId: block.id }, 'Imagen del bloque', block.image)}
          />
          <fieldset id="website-colors" disabled={isBusy}>
            <legend>Colores</legend>
            <div className={styles.colors}>
              <label><span>Color principal</span><input type="color" value={design.accent} onChange={(event) => update({ accent: event.target.value })} /></label>
              <label><span>Fondo del sitio</span><input type="color" value={design.background} onChange={(event) => update({ background: event.target.value })} /></label>
            </div>
          </fieldset>

          <fieldset id="website-home" disabled={isBusy}>
            <legend>Secciones de inicio y orden</legend>
            <ol className={styles.sections}>
              {design.sections.map(({ id, visible }, index) => (
                <li key={id}>
                  <label><input type="checkbox" checked={visible} onChange={(event) => toggleSection(id, event.target.checked)} /> {websiteSectionLabels[id]}</label>
                  <div className={styles.order}>
                    <AppButton variant="ghost" iconOnly size="sm" aria-label={`Subir ${websiteSectionLabels[id]}`}
                      startIcon={<ArrowUp aria-hidden="true" />} disabled={index === 0} onClick={() => moveSection(index, -1)} />
                    <AppButton variant="ghost" iconOnly size="sm" aria-label={`Bajar ${websiteSectionLabels[id]}`}
                      startIcon={<ArrowDown aria-hidden="true" />} disabled={index === design.sections.length - 1} onClick={() => moveSection(index, 1)} />
                  </div>
                </li>
              ))}
            </ol>
          </fieldset>

          <fieldset id="website-content" disabled={isBusy}>
            <legend>Textos e imágenes</legend>
            {imageControl('logoImage', 'Logo del sitio', design.logoImage)}
            <label className={styles.field}><span>Título de portada</span><input maxLength={100} placeholder={businessName} value={design.heroTitle} onChange={(event) => update({ heroTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Texto de portada</span><textarea rows={3} maxLength={280} value={design.heroText} onChange={(event) => update({ heroText: event.target.value })} /></label>
            {imageControl('heroImage', 'Imagen de portada', design.heroImage)}
            <label className={styles.field}><span>Título de «Sobre el negocio»</span><input maxLength={100} value={design.aboutTitle} onChange={(event) => update({ aboutTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Texto sobre el negocio</span><textarea rows={4} maxLength={1800} value={design.aboutText} onChange={(event) => update({ aboutText: event.target.value })} /></label>
            {imageControl('aboutImage', 'Imagen sobre el negocio', design.aboutImage)}
            <label className={styles.field}><span>Título de productos</span><input maxLength={100} value={design.productsTitle} onChange={(event) => update({ productsTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Título de contacto</span><input maxLength={100} value={design.contactTitle} onChange={(event) => update({ contactTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Título de horarios</span><input maxLength={100} value={design.hoursTitle} onChange={(event) => update({ hoursTitle: event.target.value })} /></label>
          </fieldset>
        </div>

        <CatalogWebsiteCanvas catalog={catalog} design={design} pageId={activePreviewPage} onPage={setPreviewPage}
          onChange={update} onMoveSection={moveSection} imageControl={imageControl} busy={isBusy}
          expanded={canvasExpanded} onExpand={chatOpen ? undefined : () => setCanvasExpanded((expanded) => !expanded)}
          onSelection={setSelectedItem} chatReveal={chatOpen ? chatReveal : null} />
        {aiEnabled ? <CatalogWebsiteChat open={chatOpen} busy={saving.isPending || uploading.isPending} businessId={businessId}
          context={chatOpen ? getWebsiteChatContext(design, activePreviewPage, selectedItem, destinations) : ''}
          scopeLabel={`Página: ${destinations.get(activePreviewPage)}${selectionLabel ? ` · ${selectionLabel}` : ''}`}
          onEdits={applyChatChanges} onPending={setChatPending} onUndo={undoChatChange}
          canUndo={chatUndo.length > 0} onClose={() => setChatOpen(false)} /> : null}
      </div>
    </section>
  )

  function imageControl(field: ImageTarget, label: string, image: string | null) {
    const url = resolveApiAssetUrl(image)
    const uploadingField = uploading.variables?.field
    const pending = uploading.isPending && (typeof field === 'string'
      ? uploadingField === field
      : typeof uploadingField === 'object' && uploadingField.slug === field.slug && uploadingField.blockId === field.blockId)
    return (
      <div className={styles.imageField}>
        {url ? <img src={url} alt="" /> : <ImagePlus aria-hidden="true" />}
        <label className={styles.field}>
          <span>{label}</span>
          <input aria-label={label} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
            selectImage(field, event.target.files?.[0])
            event.target.value = ''
          }} />
          <small>{pending ? 'Cargando imagen…' : 'PNG, JPG o WEBP hasta 2 MB'}</small>
        </label>
        {url ? <AppButton size="sm" variant="ghost" aria-label={`Quitar ${label.toLowerCase()}`} onClick={() => {
          setChanges((previous) => withImage(previous ?? design, field, null))
          setNotice(null)
        }}>Quitar</AppButton> : null}
      </div>
    )
  }
}
