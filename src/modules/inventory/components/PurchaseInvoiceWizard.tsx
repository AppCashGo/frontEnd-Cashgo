import { useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, FileText, Link2, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import { reviewPurchaseInvoice, type PurchaseInvoiceReview } from '@/modules/inventory/services/purchase-invoice-api'
import { getReviewedPurchase, matchInvoiceProduct, parseEditableDecimal, parseInvoiceRow, roundMonetaryAmount, type InvoiceRow, type ReviewedPurchaseItem } from '@/modules/inventory/utils/purchase-invoice-review'
import { useCreateProductMutation } from '@/modules/products/hooks/use-products-query'
import type { Product } from '@/modules/products/types/product'
import { matchesProductSearch } from '@/modules/products/utils/matches-product-search'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import { SalesProductPhoto } from '@/modules/sales/components/SalesVisuals'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppModal } from '@/shared/components/ui/AppModal'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import styles from './PurchaseInvoiceWizard.module.css'

export type InvoicePurchaseDraft = {
  invoice: PurchaseInvoiceReview
  items: ReviewedPurchaseItem[]
  attachment: File | null
}

type Props = {
  isOpen: boolean
  isEnglish: boolean
  products: Product[]
  onManual: (photo: File | null) => void
  onReady: (draft: InvoicePurchaseDraft) => void
  onClose: () => void
}

const imageTypes = ['image/jpeg', 'image/png', 'image/webp']
const oneMegabyte = 1024 * 1024
const emptyRow = { description: '', quantity: '1', baseCost: '', taxRate: '', productId: '', suggested: false }
const purchaseCurrency = new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2,
})

export function PurchaseInvoiceWizard({ isOpen, isEnglish, products, onManual, onReady, onClose }: Props) {
  const t = (es: string, en: string) => isEnglish ? en : es
  const fileRef = useRef<HTMLInputElement>(null)
  const readingLock = useRef(false)
  const creatingLock = useRef(false)
  const nextRow = useRef(0)
  const [file, setFile] = useState<File | null>(null)
  const [invoice, setInvoice] = useState<PurchaseInvoiceReview | null>(null)
  const [rows, setRows] = useState<InvoiceRow[]>([])
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [linkingRow, setLinkingRow] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [newName, setNewName] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [isCreating, setCreating] = useState(false)
  const createProduct = useCreateProductMutation()
  const catalog = products.filter(product => product.isActive && product.productType !== 'VARIANT_PARENT')
  const byId = new Map(catalog.map(product => [product.id, product]))
  const reviewed = getReviewedPurchase(rows.map(row => byId.has(row.productId) ? row : { ...row, productId: '' }))
  const photo = file && imageTypes.includes(file.type) ? file : null
  const foundCount = invoice?.items.length ?? 0
  const linkedCount = rows.filter(row => byId.has(row.productId) && parseInvoiceRow(row).valid).length
  const newCount = rows.filter(row => !byId.has(row.productId) && !row.suggested && row.description.trim() && parseInvoiceRow(row).valid).length
  const reviewCount = rows.length - linkedCount - newCount
  const declaredTotal = invoice?.invoiceTotal
  const totalDiffers = typeof declaredTotal === 'number' && Math.abs(declaredTotal - reviewed.total) > 0.01
  const busy = reading || createProduct.isPending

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
    if (!file || readingLock.current) return
    readingLock.current = true
    setReading(true)
    setError('')
    try {
      const result = await reviewPurchaseInvoice(file)
      const lines = result.items.map(line => {
        const match = matchInvoiceProduct(line, catalog)
        return {
          id: ++nextRow.current,
          description: line.description,
          quantity: line.quantity?.toString() ?? '',
          baseCost: line.unitCost === null ? '' : String(roundMonetaryAmount(line.unitCost)),
          taxRate: line.taxRate === null ? '' : String(roundMonetaryAmount(line.taxRate)),
          productId: match.id,
          suggested: match.suggested,
        }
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

  function openProductPicker(row: InvoiceRow) {
    setLinkingRow(row.id)
    setQuery('')
    setNewName(row.description.slice(0, 120))
    setNewPrice('')
    setCreating(false)
    setError('')
  }

  function linkProduct(product: Product) {
    if (linkingRow === null) return
    patchRow(linkingRow, { productId: product.id })
    setLinkingRow(null)
  }

  async function submitNewProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creatingLock.current) return
    const name = newName.trim()
    const price = roundMonetaryAmount(parseEditableDecimal(newPrice))
    if (name.length < 2 || !Number.isFinite(price) || price < 0 || price > 99_999_999.99) {
      setError(t('Escribe un nombre y un precio de venta válido.', 'Enter a name and a valid selling price.'))
      return
    }
    if (matchInvoiceProduct({ description: name, sku: null, barcode: null, quantity: null, unitCost: null, taxRate: null, lineTotal: null }, catalog).suggested) {
      setError(t('Ya hay una referencia con ese nombre. Relaciónala desde el catálogo.', 'A product with that name already exists. Link it from the catalog.'))
      return
    }

    creatingLock.current = true
    setError('')
    try {
      linkProduct(await createProduct.mutateAsync({ name, price, stock: 0, inventoryBehavior: 'PURCHASED' }))
    } catch (failure) {
      setError(getErrorMessage(failure, t('No pudimos crear el producto.', 'We could not create the product.')))
    } finally {
      creatingLock.current = false
    }
  }

  if (!isOpen) return null

  const isChoosing = linkingRow !== null
  const searchTerm = query.trim().toLowerCase()
  const productMatches = isChoosing
    ? catalog.filter(product => matchesProductSearch(product, searchTerm))
    : []
  const title = isChoosing
    ? t('Relacionar producto', 'Link a product')
    : invoice ? t('Revisar productos de la factura', 'Review invoice products') : t('Registrar compra', 'Register purchase')

  function goBack() {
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
      isCloseDisabled={busy}
      closeLabel={t('Cerrar', 'Close')}
      panelClassName={invoice && !isChoosing ? styles.reviewPanel : styles.panel}
      bodyClassName={invoice && !isChoosing ? styles.reviewBody : styles.body}
      footerClassName={styles.footer}
      title={title}
      titleAccessory={<span className={styles.titleIcon}><FileText aria-hidden="true" /></span>}
      onClose={goBack}
      footer={isChoosing ? (
        <AppButton variant="secondary" disabled={busy} onClick={goBack} startIcon={<ArrowLeft aria-hidden="true" />}>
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
            disabled={!reviewed.valid}
            endIcon={<ArrowRight aria-hidden="true" />}
            onClick={() => onReady({ invoice, items: reviewed.items, attachment: photo })}
          >
            {t('Continuar a proveedor y pago', 'Continue to supplier and payment')}
          </AppButton>
        </>
      ) : (
        <AppButton
          disabled={!file}
          isLoading={reading}
          loadingLabel={t('Leyendo factura…', 'Reading invoice…')}
          startIcon={<Sparkles aria-hidden="true" />}
          onClick={() => void readInvoice()}
        >
          {t('Leer factura', 'Read invoice')}
        </AppButton>
      )}
    >
      {isChoosing ? (
        <div className={styles.picker}>
          <p>{rows.find(row => row.id === linkingRow)?.description || t('Línea manual', 'Manual line')}</p>
          {isCreating ? (
            <form className={styles.createForm} onSubmit={submitNewProduct}>
              <label>{t('Nombre del producto', 'Product name')}
                <input maxLength={120} value={newName} onChange={event => setNewName(event.target.value)} required />
              </label>
              <label>{t('Precio de venta', 'Selling price')}
                <input inputMode="decimal" value={newPrice} onChange={event => setNewPrice(event.target.value)} required />
              </label>
              <small>{t('El producto se crea con existencias en cero. El stock se suma al registrar la compra.', 'The product starts with zero stock. Stock is added when you register the purchase.')}</small>
              <div className={styles.pickerActions}>
                <AppButton variant="secondary" disabled={busy} onClick={() => { setCreating(false); setError('') }}>{t('Buscar en el catálogo', 'Search catalog')}</AppButton>
                <AppButton type="submit" isLoading={createProduct.isPending} loadingLabel={t('Creando…', 'Creating…')}>{t('Crear y relacionar', 'Create and link')}</AppButton>
              </div>
            </form>
          ) : (
            <>
              <label>{t('Buscar por nombre, SKU o código', 'Search by name, SKU or barcode')}
                <input autoFocus type="search" value={query} onChange={event => setQuery(event.target.value)} />
              </label>
              <div className={styles.results}>
                {productMatches.slice(0, 24).map(product => (
                  <button type="button" key={product.id} onClick={() => linkProduct(product)}>
                    <SalesProductPhoto compact src={resolveProductImageUrl(product.imageUrls) ?? resolveProductImageUrl(product.variantGroup?.imageUrls)} />
                    <span>{product.name}{product.sku && <small>{product.sku}</small>}</span>
                    <Link2 aria-hidden="true" />
                  </button>
                ))}
                {productMatches.length === 0 && <p>{t('Sin coincidencias.', 'No matches.')}</p>}
                {productMatches.length > 24 && <small>{t('Escribe más detalles para acotar los resultados.', 'Enter more details to narrow the results.')}</small>}
              </div>
              <AppButton variant="secondary" startIcon={<Plus aria-hidden="true" />} onClick={() => setCreating(true)}>
                {t('Crear producto nuevo', 'Create a product')}
              </AppButton>
            </>
          )}
        </div>
      ) : invoice ? (
        <>
          <div className={styles.stage}>{t('Paso 1 de 2 · Productos', 'Step 1 of 2 · Products')}</div>
          <div className={styles.indicators}>
            <span><Sparkles aria-hidden="true" /><strong>{foundCount}</strong> {t('Leídos', 'Read')}</span>
            <span><Check aria-hidden="true" /><strong>{linkedCount}</strong> {t('Relacionados', 'Linked')}</span>
            <span><strong>{reviewCount}</strong> {t('Por revisar', 'To review')}</span>
            <span><strong>{newCount}</strong> {t('Sin coincidencia', 'Unmatched')}</span>
          </div>
          <p className={styles.instructions}>{t(
            'Revisa cantidades, costos e IVA. El IVA indicado se suma al costo de compra. Un campo de IVA vacío se calcula como 0 %.',
            'Review quantities, costs and tax. The tax shown is included in the purchase cost. A blank tax field is calculated as 0%.',
          )}</p>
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
          <div className={styles.table}>
            <div className={styles.tableHead} aria-hidden="true">
              <span>{t('Línea de la factura', 'Invoice line')}</span><span>{t('Costo unitario', 'Unit cost')}</span>
              <span>{t('IVA %', 'Tax %')}</span><span>{t('Cantidad', 'Quantity')}</span>
              <span>{t('Producto relacionado', 'Linked product')}</span><span />
            </div>
            {rows.map((row, index) => {
              const product = byId.get(row.productId)
              const valid = parseInvoiceRow(row).valid
              const status = product && valid ? 'linked' : !product && !row.suggested && row.description && valid ? 'new' : 'review'
              const lineName = `${t('Línea', 'Line')} ${index + 1}`
              return (
                <div className={styles.invoiceRow} key={row.id}>
                  <div className={styles.lineName}><small>{lineName}</small><strong>{row.description || t('Producto manual', 'Manual product')}</strong></div>
                  <label><span>{t('Costo unitario', 'Unit cost')}</span>
                    <input aria-label={`${t('Costo unitario', 'Unit cost')} · ${lineName}`} inputMode="decimal" value={row.baseCost} onChange={event => patchRow(row.id, { baseCost: event.target.value })} />
                  </label>
                  <label><span>{t('IVA %', 'Tax %')}</span>
                    <input aria-label={`${t('IVA %', 'Tax %')} · ${lineName}`} inputMode="decimal" placeholder="0" value={row.taxRate} onChange={event => patchRow(row.id, { taxRate: event.target.value })} />
                  </label>
                  <label><span>{t('Cantidad', 'Quantity')}</span>
                    <input aria-label={`${t('Cantidad', 'Quantity')} · ${lineName}`} inputMode="numeric" value={row.quantity} onChange={event => patchRow(row.id, { quantity: event.target.value })} />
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
                        {status === 'linked' ? t('Relacionado', 'Linked') : status === 'new' ? t('Sin coincidencia', 'Unmatched') : t('Por revisar', 'Review')}
                      </span>
                      <button type="button" onClick={() => openProductPicker(row)}>{product ? t('Cambiar', 'Change') : t('Relacionar', 'Link')}</button>
                    </div>
                  </div>
                  <button aria-label={`${t('Quitar', 'Remove')} ${lineName.toLowerCase()}`} className={styles.remove} type="button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>
                    <Trash2 aria-hidden="true" />
                  </button>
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
            {totalDiffers && <p>{t('El total estimado difiere de la factura', 'The estimated total differs from the invoice')} ({purchaseCurrency.format(declaredTotal)}). {t('Revisa costos, descuentos e IVA.', 'Check costs, discounts and tax.')}</p>}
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
