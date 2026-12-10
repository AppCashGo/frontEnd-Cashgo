import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Monitor, Save, Smartphone, Upload } from 'lucide-react'
import { PublicCatalogPage } from '@/modules/catalog/pages/PublicCatalogPage'
import { publicCatalogQueryKey, usePublicCatalogQuery } from '@/modules/catalog/hooks/use-public-catalog-query'
import {
  defaultCatalogWebsiteDesign, websiteSectionLabels,
  type CatalogWebsiteDesign, type WebsiteSectionId,
} from '@/modules/catalog/types/catalog-website'
import type { PublicCatalogDetail } from '@/modules/catalog/types/public-catalog'
import { getCatalogWebsite, saveCatalogWebsite, uploadCatalogWebsiteImage } from '@/modules/settings/services/catalog-website-api'
import type { BusinessSettings } from '@/modules/settings/types/settings'
import { buildCatalogUrl, buildDefaultCatalogSlug } from '@/modules/settings/utils/virtual-catalog'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AsyncStateBlock } from '@/shared/components/states/AsyncStateBlock'
import { resolveApiAssetUrl } from '@/shared/services/api-client'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './CatalogWebsiteEditor.module.css'

type ImageField = 'logoImage' | 'heroImage' | 'aboutImage'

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
  const [previewSize, setPreviewSize] = useState<'desktop' | 'mobile'>(() =>
    window.matchMedia('(max-width: 840px)').matches ? 'mobile' : 'desktop',
  )
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const current = versions.data
  const design = changes ?? current?.draft ?? current?.published ?? defaultCatalogWebsiteDesign
  const hasUnpublishedChanges = JSON.stringify(design) !== JSON.stringify(current?.published)
  const hasVisibleSection = design.sections.some((section) => section.visible)

  const saving = useMutation({
    mutationFn: (publish: boolean) => saveCatalogWebsite(businessId, design, publish),
    onMutate: () => queryClient.cancelQueries({ queryKey: versionsKey }),
    onSuccess: (result, publish) => {
      queryClient.setQueryData(versionsKey, result)
      setChanges(null)
      setNotice({
        tone: 'success',
        text: publish ? 'Cambios publicados en el sitio.' : 'Borrador guardado. El sitio público conserva el diseño publicado.',
      })
      if (publish) void queryClient.invalidateQueries({ queryKey: [...publicCatalogQueryKey, slug] })
    },
    onError: (error) => setNotice({ tone: 'error', text: getErrorMessage(error, 'No pudimos guardar el diseño. Intenta nuevamente.') }),
  })
  const uploading = useMutation({
    mutationFn: ({ file }: { field: ImageField; file: File }) => uploadCatalogWebsiteImage(businessId, file),
    onSuccess: ({ url }, { field }) => setChanges((previous) => ({ ...(previous ?? design), [field]: url })),
    onError: (error) => setNotice({ tone: 'error', text: getErrorMessage(error, 'No pudimos cargar la imagen. Intenta nuevamente.') }),
  })
  const isBusy = saving.isPending || uploading.isPending

  function update(patch: Partial<CatalogWebsiteDesign>) {
    setNotice(null)
    setChanges({ ...design, ...patch })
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

  function selectImage(field: ImageField, file: File | undefined) {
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
          <AppButton variant="secondary" disabled={isBusy || !changes || !hasVisibleSection}
            isLoading={saving.isPending && saving.variables === false} loadingLabel="Guardando…"
            startIcon={<Save aria-hidden="true" />} onClick={() => saving.mutate(false)}>
            Guardar borrador
          </AppButton>
          <AppButton disabled={isBusy || !hasUnpublishedChanges || !hasVisibleSection}
            isLoading={saving.isPending && saving.variables === true} loadingLabel="Publicando…"
            startIcon={<Upload aria-hidden="true" />} onClick={() => saving.mutate(true)}>
            Publicar
          </AppButton>
        </div>
        <div aria-live="polite" className={styles.feedback}>
          {!hasVisibleSection ? <p data-tone="error">Deja visible al menos una sección.</p> : null}
          {notice ? <p data-tone={notice.tone}>{notice.text}</p> : null}
        </div>
      </header>

      <div className={styles.workspace}>
        <div className={styles.controls}>
          <fieldset disabled={isBusy}>
            <legend>Colores</legend>
            <div className={styles.colors}>
              <label><span>Color principal</span><input type="color" value={design.accent} onChange={(event) => update({ accent: event.target.value })} /></label>
              <label><span>Fondo del sitio</span><input type="color" value={design.background} onChange={(event) => update({ background: event.target.value })} /></label>
            </div>
          </fieldset>

          <fieldset disabled={isBusy}>
            <legend>Secciones y orden</legend>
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

          <fieldset disabled={isBusy}>
            <legend>Textos e imágenes</legend>
            {imageControl('logoImage', 'Logo del sitio')}
            <label className={styles.field}><span>Título de portada</span><input maxLength={100} placeholder={businessName} value={design.heroTitle} onChange={(event) => update({ heroTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Texto de portada</span><textarea rows={3} maxLength={280} value={design.heroText} onChange={(event) => update({ heroText: event.target.value })} /></label>
            {imageControl('heroImage', 'Imagen de portada')}
            <label className={styles.field}><span>Título de «Sobre el negocio»</span><input maxLength={100} value={design.aboutTitle} onChange={(event) => update({ aboutTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Texto sobre el negocio</span><textarea rows={4} maxLength={1800} value={design.aboutText} onChange={(event) => update({ aboutText: event.target.value })} /></label>
            {imageControl('aboutImage', 'Imagen sobre el negocio')}
            <label className={styles.field}><span>Título de productos</span><input maxLength={100} value={design.productsTitle} onChange={(event) => update({ productsTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Título de contacto</span><input maxLength={100} value={design.contactTitle} onChange={(event) => update({ contactTitle: event.target.value })} /></label>
            <label className={styles.field}><span>Título de horarios</span><input maxLength={100} value={design.hoursTitle} onChange={(event) => update({ hoursTitle: event.target.value })} /></label>
          </fieldset>
        </div>

        <aside className={styles.preview} aria-labelledby="website-preview-heading">
          <div className={styles.previewHeader}>
            <h3 id="website-preview-heading">Vista previa</h3>
            <div aria-label="Tamaño de vista previa" role="group">
              <AppButton iconOnly size="sm" variant={previewSize === 'desktop' ? 'primary' : 'secondary'}
                aria-label="Vista de escritorio" aria-pressed={previewSize === 'desktop'}
                startIcon={<Monitor aria-hidden="true" />} onClick={() => setPreviewSize('desktop')} />
              <AppButton iconOnly size="sm" variant={previewSize === 'mobile' ? 'primary' : 'secondary'}
                aria-label="Vista móvil" aria-pressed={previewSize === 'mobile'}
                startIcon={<Smartphone aria-hidden="true" />} onClick={() => setPreviewSize('mobile')} />
            </div>
          </div>
          <div className={styles.previewScroll} aria-label="Vista previa del sitio" role="region" tabIndex={0}>
            <div className={styles.previewFrame} data-size={previewSize} ref={(element) => {
              if (element) element.inert = true
            }}>
              <PublicCatalogPage preview={{ catalog, design }} />
            </div>
          </div>
        </aside>
      </div>
    </section>
  )

  function imageControl(field: ImageField, label: string) {
    const url = resolveApiAssetUrl(design[field])
    const pending = uploading.isPending && uploading.variables?.field === field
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
        {url ? <AppButton size="sm" variant="ghost" aria-label={`Quitar ${label.toLowerCase()}`} onClick={() => update({ [field]: null })}>Quitar</AppButton> : null}
      </div>
    )
  }
}
