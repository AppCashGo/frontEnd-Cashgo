import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { hasBusinessPlanModule, useBusinessPlan } from '@/modules/auth/hooks/use-business-plan'
import { ArrowLeft, ArrowRight, Check, FileText, Link2, PackagePlus, Pencil, Plus, Sparkles, TriangleAlert, Trash2, Upload } from 'lucide-react'
import { reviewPurchaseInvoice, type PurchaseInvoiceReview } from '@/modules/inventory/services/purchase-invoice-api'
import { RetailProductCreateWorkspace } from '@/modules/inventory/components/RetailProductCreateWorkspace'
import { configureInvoicePresentation, invoicePresentationUnits, getInvoiceProductLinks, getReviewedPurchase, matchInvoiceProduct, matchesInvoiceProductSearch, parseInvoiceRow, purchaseCurrency, roundMonetaryAmount, type InvoiceRow, type ReviewedPurchaseItem } from '@/modules/inventory/utils/purchase-invoice-review'
import { productsQueryKey } from '@/modules/products/hooks/use-products-query'
import type { Product } from '@/modules/products/types/product'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import { SalesProductPhoto } from '@/modules/sales/components/SalesVisuals'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppModal } from '@/shared/components/ui/AppModal'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './PurchaseInvoiceWizard.module.css'

export type InvoiceReviewDraft = { invoice: PurchaseInvoiceReview; rows: InvoiceRow[] }

export type InvoicePurchaseDraft = {
  review: InvoiceReviewDraft
  invoice: PurchaseInvoiceReview
  items: ReviewedPurchaseItem[]
  productLinks: ReturnType<typeof getInvoiceProductLinks>
  attachment: File | null
}

type Props = {
  isOpen: boolean
  isEnglish: boolean
  products: Product[]
  isLoadingProducts: boolean
  initialReview?: InvoiceReviewDraft
  initialAttachment?: File | null
  onSaveDraft: (review: InvoiceReviewDraft, photo: File | null) => Promise<void>
  onManual: (photo: File | null) => void
  onReady: (draft: InvoicePurchaseDraft) => void
  onClose: () => void
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp']
const oneMegabyte = 1024 * 1024
const emptyRow = { description: '', quantity: '1', baseCost: '', taxRate: '', icoAmount: '', ibuaAmount: '', discountAmount: '', productId: '', candidateIds: [] }

function isLinkableProduct(product: Product) {
  return product.isActive && product.inventoryBehavior === 'PURCHASED' && product.productType !== 'VARIANT_PARENT'
}

export function PurchaseInvoiceWizard({ isOpen, isEnglish, products, isLoadingProducts, onManual, onReady, onClose, initialReview, initialAttachment, onSaveDraft }: Props) {
  const t = (es: string, en: string) => isEnglish ? en : es
  const queryClient = useQueryClient()
  const plan = useBusinessPlan()
  const canReadInvoice = !plan.isLoading && hasBusinessPlanModule(plan.data?.plan, "assistant")
  const fileRef = useRef<HTMLInputElement>(null)
  const readingLock = useRef(false)
  const nextRow = useRef(Math.max(0, ...initialReview?.rows.map(row => row.id) ?? []))
  const rowPrefix = useId()
  const returnRow = useRef<number | null>(null)
  const [file, setFile] = useState<File | null>(initialAttachment ?? null)
  const [invoice, setInvoice] = useState<PurchaseInvoiceReview | null>(initialReview?.invoice ?? null)
  const [rows, setRows] = useState<InvoiceRow[]>(initialReview?.rows ?? [])
  const [savingDraft, setSavingDraft] = useState(false)
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [linkingRow, setLinkingRow] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState<{ id: number; line: { name: string; cost: number } } | null>(null)
  const catalog = products.filter(isLinkableProduct)
  const byId = new Map(catalog.map(product => [product.id, product]))
  const reviewed = getReviewedPurchase(rows.map(row => byId.has(row.productId) ? row : { ...row, productId: '' }))
  const photo = file && imageTypes.includes(file.type) ? file : null
  const foundCount = invoice?.items.length ?? 0
  const unmatchedCount = rows.filter(row => !byId.has(row.productId)).length
  const linkedCount = rows.length - unmatchedCount
  const reviewCount = rows.filter(row => !parseInvoiceRow(row).valid).length
  const declaredTotal = invoice?.invoiceTotal
  const declaredIco = invoice?.icoTotal
  const declaredIbua = invoice?.ibuaTotal
  const showIco = Boolean(invoice?.hasIco || (declaredIco ?? 0) > 0 || rows.some(row => parseInvoiceRow(row).icoAmount > 0) || invoice?.items.some(item => (item.icoAmount ?? 0) > 0))
  const showIbua = Boolean(invoice?.hasIbua || (declaredIbua ?? 0) > 0 || rows.some(row => parseInvoiceRow(row).ibuaAmount > 0) || invoice?.items.some(item => (item.ibuaAmount ?? 0) > 0))
  const showDiscount = Boolean(invoice?.items.some(item => (item.discountAmount ?? 0) > 0 || item.discountAmount === null) || rows.some(row => parseInvoiceRow(row).discountAmount > 0))
  const extraColumns = [showDiscount, showIco, showIbua].filter(Boolean).length
  const ibuaDiffers = typeof declaredIbua === 'number' && Math.abs(declaredIbua - reviewed.ibuaTotal) > 0.01
  const icoDiffers = typeof declaredIco === 'number' && Math.abs(declaredIco - reviewed.icoTotal) > 0.01
  const totalDiffers = typeof declaredTotal === 'number' && Math.abs(declaredTotal - reviewed.total) > 0.01
  const totalsMatch = !totalDiffers && !icoDiffers && !ibuaDiffers
  function editableCost(value: number) {
    return Number.isInteger(value) ? String(value) : value.toFixed(6).replace('.', ',')
  }

  useLayoutEffect(() => {
    if (!isOpen || creating || linkingRow !== null || returnRow.current === null) return
    const row = document.getElementById(`${rowPrefix}-${returnRow.current}`)
    returnRow.current = null
    row?.scrollIntoView({ block: 'nearest' })
    row?.focus({ preventScroll: true })
  }, [creating, isOpen, linkingRow, rowPrefix])

  function selectFile(candidate: File | undefined) {
    if (!candidate || readingLock.current) return
    const isPdf = candidate.type === 'application/pdf'
    if ((!isPdf && !imageTypes.includes(candidate.type)) ||
        candidate.size <= 0 || candidate.size > (isPdf ? 10 : 5) * oneMegabyte) {
      setFile(null)
      setError(t('Selecciona una imagen JPG, PNG o WEBP de hasta 5 MB, o un PDF de hasta 10 MB.', 'Choose a JPG, PNG or WEBP up to 5 MB, or a PDF up to 10 MB.'))
      return
    }
    setFile(candidate)
    setError('')
  }

  async function readInvoice() {
    if (!canReadInvoice || !file || readingLock.current) return
    readingLock.current = true
    setReading(true)
    setError('')
    try {
      const result = await reviewPurchaseInvoice(file)
      const currentCatalog = queryClient.getQueryData<Product[]>(productsQueryKey)?.filter(isLinkableProduct) ?? catalog
      const currentProductIds = new Set(currentCatalog.map(product => product.id))
      const lines = result.items.map(line => {
        const match = matchInvoiceProduct(line, currentCatalog)
        const rememberedProductId = line.rememberedProductId == null ? undefined : String(line.rememberedProductId)
        const remembered = rememberedProductId && currentProductIds.has(rememberedProductId)
        const discount = line.discountAmount ?? 0
        const grossCost = line.quantity && line.grossAmount != null
          ? line.grossAmount / line.quantity
          : line.unitCost == null ? null : line.unitCost + (line.quantity ? discount / line.quantity : 0)
        const productId = remembered ? rememberedProductId : match.id
        return configureInvoicePresentation({
          id: ++nextRow.current,
          description: line.description,
          quantity: line.quantity?.toString() ?? '',
          baseCost: grossCost === null ? '' : editableCost(grossCost),
          discountAmount: line.discountAmount == null ? '' : String(roundMonetaryAmount(line.discountAmount)).replace('.', ','),
          ibuaAmount: line.ibuaAmount == null ? '' : String(roundMonetaryAmount(line.ibuaAmount)).replace('.', ','),
          taxRate: line.taxRate == null ? '' : String(roundMonetaryAmount(line.taxRate)),
          icoAmount: line.icoAmount == null ? '' : String(roundMonetaryAmount(line.icoAmount)).replace('.', ','),
          productId,
          candidateIds: match.candidateIds,
          sourceKey: line.sourceKey,
          rememberedProductId: remembered ? rememberedProductId : undefined,
          sourcePackSize: invoicePresentationUnits(line),
        }, currentCatalog.find(product => product.id === productId))
      })
      setRows(lines)
      setInvoice(result)
    } catch (failure) {
      setError(getErrorMessage(failure, t('No pudimos leer la factura. Puedes intentar otra vez o registrarla manualmente.', 'We could not read the invoice. Try again or enter it manually.')))
    } finally {
      readingLock.current = false
      setReading(false)
    }
  }

  function patchRow(id: number, change: Partial<InvoiceRow>) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...change } : row))
  }

  function linkProduct(rowId: number, product: Product, rememberProduct: boolean) {
    setRows(current => current.map(row => {
      if (row.id !== rowId) return row
      const linked = { ...row, productId: product.id, rememberProduct }
      return row.productId === product.id ? linked : configureInvoicePresentation(linked, product)
    }))
  }

  function openProductPicker(row: InvoiceRow) {
    returnRow.current = row.id
    setLinkingRow(row.id)
    setQuery('')
    setError('')
  }

  function openCreateProduct(row: InvoiceRow) {
    const name = row.description.trim().slice(0, 120)
    const newProductRow = configureInvoicePresentation(row, { name, variantName: null, unit: 'UNIT' })
    const { unitCost } = parseInvoiceRow(newProductRow)
    returnRow.current = row.id
    setLinkingRow(null)
    setCreating({
      id: row.id,
      line: {
        name,
        cost: Number.isFinite(unitCost) && unitCost >= 0 && unitCost <= 99_999_999.99 ? unitCost : 0,
      },
    })
  }

  if (!isOpen) return null

  if (creating) {
    return createPortal(
      <section
        aria-label={t('Crear producto desde factura', 'Create product from invoice')}
        aria-modal="true"
        className={styles.productWorkspace}
        role="dialog"
      >
        <RetailProductCreateWorkspace
          purchaseLine={creating.line}
          onBack={() => setCreating(null)}
          onSaved={(product) => {
            queryClient.setQueryData<Product[]>(productsQueryKey, current =>
              current?.some(item => item.id === product.id) ? current : [...(current ?? []), product],
            )
            linkProduct(creating.id, product, true)
            setCreating(null)
          }}
        />
      </section>,
      document.body,
    )
  }

  const activeRow = rows.find(row => row.id === linkingRow)
  const isChoosing = activeRow !== undefined
  const suggestions = new Map(activeRow?.candidateIds.map((id, index) => [id, index]))
  const productMatches = isChoosing
    ? catalog.filter(product => matchesInvoiceProductSearch(product, query))
        .sort((left, right) => (suggestions.get(left.id) ?? suggestions.size) - (suggestions.get(right.id) ?? suggestions.size))
    : []
  const title = isChoosing
    ? t('Relacionar producto', 'Link a product')
    : invoice ? t('Revisar productos de la factura', 'Review invoice products') : t('Registrar compra', 'Register purchase')

  function goBack() {
    if (readingLock.current || savingDraft) return
    if (isChoosing) {
      setLinkingRow(null)
      setError('')
    } else {
      onClose()
    }
  }

  return createPortal(
    <AppModal
      isOpen
      isCloseDisabled={reading || savingDraft}
      closeLabel={t('Cerrar', 'Close')}
      panelClassName={invoice && !isChoosing ? styles.reviewPanel : styles.panel}
      bodyClassName={invoice && !isChoosing ? styles.reviewBody : styles.body}
      footerClassName={styles.footer}
      title={title}
      titleAccessory={<span className={styles.titleIcon}><FileText aria-hidden="true" /></span>}
      onClose={goBack}
      footer={isChoosing ? (
        <AppButton variant="secondary" onClick={goBack} startIcon={<ArrowLeft aria-hidden="true" />}>
          {t('Volver a los productos', 'Back to products')}
        </AppButton>
      ) : invoice ? (
        <>
          <dl className={styles.totals} aria-live="polite">
            <div><dt>{t('Productos', 'Products')}</dt><dd>{reviewed.items.length}</dd></div>
            <div><dt>{t('Unidades', 'Units')}</dt><dd>{reviewed.quantity}</dd></div>
            <div><dt>{t('Total estimado', 'Estimated total')}</dt><dd>{purchaseCurrency.format(reviewed.total)}</dd></div>
          </dl>
          <AppButton
            variant="secondary"
            disabled={savingDraft}
            onClick={async () => {
              setSavingDraft(true)
              setError('')
              try {
                await onSaveDraft({ invoice, rows }, photo)
              } catch (error) {
                setError(getErrorMessage(error, t('No fue posible guardar el borrador.', 'Could not save the draft.')))
              } finally {
                setSavingDraft(false)
              }
            }}
          >{savingDraft ? t('Guardando…', 'Saving…') : t('Guardar borrador', 'Save draft')}</AppButton>
          <AppButton
            disabled={!reviewed.valid || !totalsMatch || savingDraft}
            endIcon={<ArrowRight aria-hidden="true" />}
            onClick={() => onReady({
              invoice,
              review: { invoice, rows },
              items: reviewed.items,
              productLinks: getInvoiceProductLinks(rows),
              attachment: photo,
            })}
          >
            {t('Continuar a proveedor y pago', 'Continue to supplier and payment')}
          </AppButton>
        </>
      ) : (
        <AppButton
          disabled={!canReadInvoice || !file || isLoadingProducts}
          isLoading={reading}
          loadingLabel={t('Leyendo factura…', 'Reading invoice…')}
          startIcon={<Sparkles aria-hidden="true" />}
          onClick={() => void readInvoice()}
        >
          {canReadInvoice ? t('Leer factura', 'Read invoice') : t('Leer con IA · PRO', 'Read with AI · PRO')}
        </AppButton>
      )}
    >
      {activeRow ? (
        <div className={styles.picker}>
          <p>{activeRow.description || t('Línea manual', 'Manual line')}</p>
          <label>{t('Buscar por nombre, SKU o código', 'Search by name, SKU or barcode')}
            <input autoFocus type="search" value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <div className={styles.results}>
            {productMatches.slice(0, 24).map(product => (
              <button type="button" key={product.id} onClick={() => {
                linkProduct(activeRow.id, product, Boolean(activeRow.sourceKey))
                setLinkingRow(null)
              }}>
                <SalesProductPhoto compact src={resolveProductImageUrl(product.imageUrls) ?? resolveProductImageUrl(product.variantGroup?.imageUrls)} />
                <span>
                  {product.name}
                  {product.sku && <small>{product.sku}</small>}
                  {suggestions.has(product.id) && <small className={styles.suggested}>{t('Coincidencia sugerida', 'Suggested match')}</small>}
                </span>
                <Link2 aria-hidden="true" />
              </button>
            ))}
            {productMatches.length === 0 && <p>{t('Sin coincidencias.', 'No matches.')}</p>}
            {productMatches.length > 24 && <small>{t('Escribe más detalles para acotar los resultados.', 'Enter more details to narrow the results.')}</small>}
          </div>
          <AppButton variant="secondary" startIcon={<PackagePlus aria-hidden="true" />} onClick={() => openCreateProduct(activeRow)}>
            {t('Crear producto', 'Create product')}
          </AppButton>
        </div>
      ) : invoice ? (
        <>
          <div className={styles.stage}>{t('Paso 1 de 2 · Productos', 'Step 1 of 2 · Products')}</div>
          <div className={styles.indicators}>
            <span><Sparkles aria-hidden="true" /><strong>{foundCount}</strong> {t('Leídos', 'Read')}</span>
            <span><Check aria-hidden="true" /><strong>{linkedCount}</strong> {t('Relacionados', 'Linked')}</span>
            <span><strong>{reviewCount}</strong> {t('Por revisar', 'To review')}</span>
            <span><strong>{unmatchedCount}</strong> {t('Sin relacionar', 'Unlinked')}</span>
          </div>
          {unmatchedCount > 0 && (
            <div className={styles.unmatchedAlert} role="status">
              <TriangleAlert aria-hidden="true" />
              <div>
                <strong>{unmatchedCount === 1
                  ? t('1 línea sin relacionar', '1 unlinked line')
                  : t(`${unmatchedCount} líneas sin relacionar`, `${unmatchedCount} unlinked lines`)}</strong>
                <p>{t('Revisa las sugerencias, busca en tu catálogo o crea el producto desde la fila.', 'Review suggestions, search your catalog, or create the product from its row.')}</p>
              </div>
            </div>
          )}
          <p className={styles.instructions}>{t(
            'Revisa cantidades y costos. Los descuentos e impuestos fijos son importes totales por línea. Los campos de impuestos vacíos se calculan como cero.',
            'Review quantities and costs. Discounts and fixed taxes are total amounts per line. Blank taxes are treated as zero.',
          )}</p>
            {typeof declaredTotal === 'number' && <div className={totalDiffers ? styles.unmatchedAlert : styles.invoiceTaxSummary} role="status">
              <strong>{totalDiffers ? t('Total pendiente de cuadrar', 'Invoice total needs reconciliation') : t('Total de factura verificado', 'Invoice total verified')}</strong>
              <p>{t('Documento', 'Document')}: {purchaseCurrency.format(declaredTotal)} · {t('Calculado', 'Calculated')}: {purchaseCurrency.format(reviewed.total)}{totalDiffers && <> · {t('Diferencia', 'Difference')}: {purchaseCurrency.format(Math.abs(declaredTotal - reviewed.total))}</>}</p>
              {totalDiffers && <p>{t('Corrige cantidades, descuentos e impuestos antes de continuar.', 'Correct quantities, discounts and taxes before continuing.')}</p>}
            </div>}
            {declaredTotal == null && <p role="status">{t('El valor total no se pudo leer. Comprueba el importe calculado con tu documento antes de continuar.', 'The total could not be read. Compare the calculated amount with your document before continuing.')}</p>}
          {foundCount === 100 && (
            <p className={styles.instructions}>{t(
              'La lectura admite hasta 100 líneas. Compara la lista con la factura y agrega cualquier producto faltante.',
              'Invoice reading supports up to 100 lines. Compare the list with the invoice and add any missing products.',
            )}</p>
          )}
          {invoice.warnings.length ? (
            <details className={styles.warnings}><summary>{t('Observaciones de la lectura', 'Reading notes')} ({invoice.warnings.length})</summary>
              <ul>{invoice.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
            </details>
          ) : null}
          <div className={styles.table} style={{ "--invoice-extra-columns": extraColumns ? `repeat(${extraColumns}, minmax(4.5rem, 0.55fr))` : "" } as CSSProperties}>
            <div className={styles.tableHead} aria-hidden="true">
              <span>{t('Línea de la factura', 'Invoice line')}</span><span>{showDiscount ? t('Costo antes de descuento', 'Cost before discount') : t('Costo unitario', 'Unit cost')}</span>
              <span>{t('IVA %', 'VAT %')}</span>
              {showDiscount && <span>{t('Descuento total', 'Total discount')}</span>}
              {showIco && <span>{t('ICO total', 'Consumption tax')}</span>}
              {showIbua && <span>{t('IBUA total', 'IBUA tax')}</span>}
              <span>{t('Cantidad', 'Quantity')}</span>
              <span>{t('Producto relacionado', 'Linked product')}</span><span />
            </div>
            {rows.map((row, index) => {
              const product = byId.get(row.productId)
              const { quantityValid, conversionValid, sourceQuantity, packSize, inventorySize, quantity, unitCost, lineTotal } = parseInvoiceRow(row)
              const isPackage = row.unitsPerPackage !== undefined
              const hasSuggestions = row.candidateIds.some(id => byId.has(id))
              const status = product ? 'linked' : hasSuggestions ? 'review' : 'new'
              const lineName = `${t('Línea', 'Line')} ${index + 1}`
              return (
                <div className={styles.invoiceRow} data-package={isPackage || undefined} id={`${rowPrefix}-${row.id}`} key={row.id} tabIndex={-1}>
                  <div className={styles.lineName}>
                    <small>{lineName}</small><strong>{row.description || t('Producto manual', 'Manual product')}</strong>
                    <button type="button" className={styles.packageToggle} onClick={() => patchRow(row.id, { unitsPerPackage: isPackage ? undefined : String(row.sourcePackSize ?? ''), inventoryPresentationSize: undefined })}>
                      {isPackage ? t('Usar cantidad de la factura sin convertir', 'Use invoice quantity without conversion') : t('Convertir presentación', 'Convert presentation')}
                    </button>
                    {!isPackage && Number.isFinite(lineTotal) && <small>{t('Total línea', 'Line total')} {purchaseCurrency.format(lineTotal)}</small>}
                  </div>
                  <label><span>{isPackage ? t('Costo por empaque', 'Cost per package') : t('Costo unitario', 'Unit cost')}{showDiscount ? t(' (bruto)', ' (gross)') : ''}</span>
                    <input aria-label={`${isPackage ? t('Costo por empaque', 'Cost per package') : t('Costo unitario', 'Unit cost')} · ${lineName}`} inputMode="decimal" value={row.baseCost} onChange={event => patchRow(row.id, { baseCost: event.target.value })} />
                  </label>
                  <label><span>{t('IVA %', 'Tax %')}</span>
                    <input aria-label={`${t('IVA %', 'Tax %')} · ${lineName}`} inputMode="decimal" placeholder="0" value={row.taxRate} onChange={event => patchRow(row.id, { taxRate: event.target.value })} />
                  </label>
                  {showDiscount && <label><span>{t('Descuento total', 'Total discount')}</span>
                    <input aria-label={`${t('Descuento total', 'Total discount')} · ${lineName}`} inputMode="decimal" placeholder="0" value={row.discountAmount ?? ''} onChange={event => patchRow(row.id, { discountAmount: event.target.value })} />
                  </label>}
                  {showIco && <label><span>{t('ICO total', 'Consumption tax')}</span>
                    <input aria-label={`${t('ICO total', 'Consumption tax')} · ${lineName}`} inputMode="decimal" placeholder="0" value={row.icoAmount ?? ''} onChange={event => patchRow(row.id, { icoAmount: event.target.value })} />
                  </label>}
                  {showIbua && <label><span>{t('IBUA total', 'IBUA tax')}</span>
                    <input aria-label={`IBUA total · ${lineName}`} inputMode="decimal" placeholder="0" value={row.ibuaAmount ?? ''} onChange={event => patchRow(row.id, { ibuaAmount: event.target.value })} />
                  </label>}
                  <label><span>{isPackage ? t('Empaques', 'Packages') : t('Cantidad', 'Quantity')}</span>
                    <input aria-invalid={!quantityValid} aria-describedby={!quantityValid ? `${rowPrefix}-quantity-${row.id}` : undefined} aria-label={`${isPackage ? t('Empaques', 'Packages') : t('Cantidad', 'Quantity')} · ${lineName}`} inputMode="numeric" value={row.quantity} onChange={event => patchRow(row.id, { quantity: event.target.value })} />
                    {!quantityValid && <small className={styles.fieldIssue} id={`${rowPrefix}-quantity-${row.id}`}>{t('Ingresa una cantidad entera válida.', 'Enter a valid whole quantity.')}</small>}
                  </label>
                  <div className={styles.linkCell}>
                    {product && (
                      <div className={styles.linkedProduct}>
                        <SalesProductPhoto compact src={resolveProductImageUrl(product.imageUrls) ?? resolveProductImageUrl(product.variantGroup?.imageUrls)} />
                        <strong>{product.name}</strong>
                      </div>
                    )}
                    <div>
                      <span className={styles.status} data-status={status}>
                        {product?.id && product.id === row.rememberedProductId
                          ? t('Recordado para este proveedor', 'Remembered for this supplier')
                          : status === 'linked' ? t('Relacionado', 'Linked') : status === 'new' ? t('Sin coincidencia', 'Unmatched') : t('Posible coincidencia', 'Possible match')}
                      </span>
                    </div>
                    <div>
                      <button type="button" onClick={() => openProductPicker(row)}>
                        {product ? <Pencil aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                        {product ? t('Cambiar', 'Change') : t('Relacionar', 'Link')}
                      </button>
                      {!product && (
                        <button className={styles.createAction} type="button" onClick={() => openCreateProduct(row)}>
                          <PackagePlus aria-hidden="true" />
                          {t('Crear producto', 'Create product')}
                        </button>
                      )}
                    </div>
                    {product && row.rememberProduct !== undefined && row.sourceKey && (
                      <label className={styles.rememberOption}>
                        <input type="checkbox" checked={row.rememberProduct} onChange={event => patchRow(row.id, { rememberProduct: event.target.checked })} />
                        {t('Recordar para este proveedor al registrar', 'Remember for this supplier when registering')}
                      </label>
                    )}
                  </div>
                  <button aria-label={`${t('Quitar', 'Remove')} ${lineName.toLowerCase()}`} className={styles.remove} type="button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>
                    <Trash2 aria-hidden="true" />
                  </button>
                  {isPackage && (
                    <div className={styles.packageConversion}>
                      <label>
                        {t('Unidades físicas por empaque', 'Physical units per package')}
                        <input aria-label={`${t('Unidades por empaque', 'Units per package')} · ${lineName}`} inputMode="numeric" aria-invalid={!Number.isFinite(packSize)} value={row.unitsPerPackage} onChange={event => patchRow(row.id, { unitsPerPackage: event.target.value })} />
                      </label>
                      {row.inventoryPresentationSize !== undefined && (
                        <label>
                          {t('Unidades físicas por referencia de inventario', 'Physical units per inventory item')}
                          <input aria-label={`${t('Unidades por referencia de inventario', 'Units per inventory item')} · ${lineName}`} inputMode="numeric" aria-invalid={!Number.isFinite(inventorySize)} value={row.inventoryPresentationSize} onChange={event => patchRow(row.id, { inventoryPresentationSize: event.target.value })} />
                        </label>
                      )}
                      <div>
                        <strong>
                          {conversionValid
                            ? t(
                                `${sourceQuantity} × ${packSize}${inventorySize > 1 ? ` ÷ ${inventorySize}` : ''} = ${quantity} ${quantity === 1 ? 'unidad de inventario' : 'unidades de inventario'}`,
                                `${sourceQuantity} × ${packSize}${inventorySize > 1 ? ` ÷ ${inventorySize}` : ''} = ${quantity} inventory ${quantity === 1 ? 'unit' : 'units'}`,
                              )
                            : t('Confirma las presentaciones. La compra debe convertirse en una cantidad entera de referencias del inventario.', 'Confirm the presentations. The purchase must convert to a whole inventory quantity.')}
                        </strong>
                        {conversionValid && Number.isFinite(unitCost) && (
                          <small>{purchaseCurrency.format(unitCost)} {t('por unidad para inventario', 'per inventory unit')} · {t('Total línea', 'Line total')} {purchaseCurrency.format(lineTotal)}</small>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <div className={styles.reviewNotes}>
            <AppButton variant="secondary" startIcon={<Plus aria-hidden="true" />} onClick={() => {
              const row = { ...emptyRow, id: ++nextRow.current }
              setRows(current => [...current, row])
              openProductPicker(row)
            }}>{t('Agregar producto manual', 'Add a product manually')}</AppButton>
            {reviewed.hasDuplicates && <p>{t('Las líneas relacionadas con el mismo producto se agrupan con costo promedio por cantidad.', 'Lines linked to the same product are grouped using a quantity-weighted cost.')}</p>}
            <p className={styles.invoiceTaxSummary}>
              {t('IVA', 'VAT')}: <strong>{purchaseCurrency.format(reviewed.vatTotal)}</strong>
              {showDiscount && <> · {t('Descuentos', 'Discounts')}: <strong>{purchaseCurrency.format(reviewed.discountTotal)}</strong></>}
              {showIco && <> · ICO: <strong>{purchaseCurrency.format(reviewed.icoTotal)}</strong></>}
              {showIbua && <> · IBUA: <strong>{purchaseCurrency.format(reviewed.ibuaTotal)}</strong></>}
            </p>
            {icoDiffers && <p role="alert">{t('El ICO de las líneas difiere del ICO de la factura', 'Line consumption tax differs from the invoice')} ({purchaseCurrency.format(declaredIco)}).</p>}
            {ibuaDiffers && <p role="alert">{t('El IBUA de las líneas difiere del IBUA de la factura', 'Line IBUA differs from the invoice')} ({purchaseCurrency.format(declaredIbua)}).</p>}
            {!reviewed.valid && <p>{t('Relaciona los productos y corrige las cantidades o costos antes de continuar.', 'Link the products and correct quantities or costs before continuing.')}</p>}
          </div>
        </>
      ) : (
        <div className={styles.source}>
          <input hidden ref={fileRef} type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={event => { selectFile(event.target.files?.[0]); event.target.value = '' }} />
          <button
            className={styles.dropzone}
            data-dragging={dragging || undefined}
            disabled={reading}
            type="button"
            onClick={() => fileRef.current?.click()}
            onDragOver={event => { event.preventDefault(); if (!reading) setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => { event.preventDefault(); setDragging(false); selectFile(event.dataTransfer.files[0]) }}
          >
            <Upload aria-hidden="true" />
            <strong>{file ? file.name : t('Sube una imagen o PDF de tu factura', 'Upload an invoice image or PDF')}</strong>
            <span>{file ? t('Seleccionar otro archivo', 'Choose a different file') : t('Arrastra el archivo o toca para seleccionar', 'Drop the file or tap to choose')}</span>
            <small>{t('JPG, PNG y WEBP hasta 5 MB · PDF hasta 10 MB', 'JPG, PNG and WEBP up to 5 MB · PDF up to 10 MB')}</small>
          </button>
          {!plan.isLoading && !canReadInvoice && <p>{t('La lectura automática está incluida en Pro. Puedes registrar la compra manualmente y adjuntar su imagen con tu plan actual.', 'Automatic reading is included in Pro. You can enter the purchase manually and attach its image with your current plan.')}</p>}
          <AppButton variant="secondary" disabled={reading} onClick={() => onManual(photo)}>{t('Registrar manualmente', 'Enter manually')}</AppButton>
          <p>{t('Podrás editar los productos antes de registrar la compra.', 'You can edit the products before registering the purchase.')}</p>
          {file?.type === 'application/pdf' && (
            <p>{t('El PDF se usa para leer los datos. Para guardar un adjunto, usa una imagen de la factura.', 'The PDF is used to read invoice data. To save an attachment, use an invoice image.')}</p>
          )}
        </div>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </AppModal>,
    document.body,
  )
}
