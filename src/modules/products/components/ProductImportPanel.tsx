import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  Search,
  FileUp,
  X,
} from 'lucide-react'
import { AppButton } from '@/shared/components/ui/AppButton'
import { ConfirmationArtwork } from '@/shared/components/ui/ConfirmationArtwork'
import {
  getProductImportTemplateRows,
  productImportColumns,
  productImportTemplateCopy,
} from '@/modules/products/i18n/product-import-template'
import type {
  ProductImportMutationInput,
  ProductImportResult,
  ProductImportRowInput,
} from '@/modules/products/types/product'
import { productUnits } from '@/modules/products/types/product'
import {
  MAX_PRODUCT_IMPORT_ROWS,
  parseProductsImportFile,
} from '@/modules/products/utils/parse-products-import-csv'
import { downloadImportWorkbook } from '@/shared/utils/download-workbook'
import { getProductUnitLabel } from '@/modules/products/utils/product-unit-options'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { useLanguageStore } from '@/shared/i18n/use-language-store'
import styles from './ProductImportPanel.module.css'

type ProductImportPanelProps = {
  isImporting: boolean
  onImport: (input: ProductImportMutationInput) => Promise<ProductImportResult>
}

const previewSize = 10
const priceFormat = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

export function ProductImportPanel({
  isImporting,
  onImport,
}: ProductImportPanelProps) {
  const language = useLanguageStore((state) => state.code)
  const templateCopy = productImportTemplateCopy[language]
  const fileInput = useRef<HTMLInputElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)
  const readingId = useRef(0)
  const submitting = useRef(false)
  const [fileName, setFileName] = useState('')
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [rows, setRows] = useState<ProductImportRowInput[]>([])
  const [issues, setIssues] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [visibleRows, setVisibleRows] = useState(previewSize)
  const [result, setResult] = useState<ProductImportResult>()
  const [submitError, setSubmitError] = useState('')
  const [templateError, setTemplateError] = useState('')
  const [downloading, setDownloading] = useState(false)
  const canImport =
    rows.length > 0 && !issues.length && !reading && !isImporting && !result
  const search = normalizePreviewText(query.trim())
  const matchingRows = search
    ? rows.filter((row) =>
        [row.variantName ? `${row.name} ${row.variantName}` : row.name, row.sku, row.barcode].some((value) =>
          value && normalizePreviewText(value).includes(search),
        ),
      )
    : rows
  const stage = result ? 2 : rows.length ? 1 : 0

  useEffect(() => {
    if (result) resultHeading.current?.focus()
  }, [result])

  function clear() {
    readingId.current += 1
    setReading(false)
    setFileName('')
    setRows([])
    setIssues([])
    setQuery('')
    setVisibleRows(previewSize)
    setResult(undefined)
    setSubmitError('')
    if (fileInput.current) fileInput.current.value = ''
  }

  async function readFile(file: File) {
    if (submitting.current) return
    clear()
    const id = readingId.current
    setFileName(file.name)
    setReading(true)
    try {
      const parsed = await parseProductsImportFile(file)
      if (id !== readingId.current) return
      setRows(parsed.rows)
      setIssues(parsed.issues)
    } catch {
      if (id === readingId.current)
        setIssues([
          'No pudimos leer el archivo. Ábrelo en Excel, guárdalo de nuevo y vuelve a seleccionarlo.',
        ])
    } finally {
      if (id === readingId.current) setReading(false)
    }
  }

  async function downloadTemplate() {
    setTemplateError('')
    setDownloading(true)
    try {
      const { headers, examples } = getProductImportTemplateRows(language)
      await downloadImportWorkbook({
        ...templateCopy,
        filename: templateCopy.fileName,
        headers,
        rows: examples,
        maxRows: MAX_PRODUCT_IMPORT_ROWS,
        dropdowns: [
          { column: productImportColumns.findIndex(({ key }) => key === 'importType') + 1, choices: templateCopy.types },
          { column: productImportColumns.findIndex(({ key }) => key === 'unit') + 1, choices: productUnits },
        ],
        formats: { 2: 'text', 3: 'text', 4: 'money', 5: 'money', 6: 'number', 7: 'number' },
      })
    } catch {
      setTemplateError(templateCopy.error)
    } finally {
      setDownloading(false)
    }
  }

  async function importProducts() {
    if (!canImport || submitting.current) return
    submitting.current = true
    setSubmitError('')
    try {
      setResult(await onImport({ rows }))
      setVisibleRows(previewSize)
    } catch (error) {
      setSubmitError(
        getErrorMessage(
          error,
          'No pudimos importar el archivo. Inténtalo de nuevo.',
        ),
      )
    } finally {
      submitting.current = false
    }
  }

  return (
    <div className={styles.panel} aria-busy={reading || isImporting}>
      <ol aria-label="Pasos de la carga" className={styles.steps}>
        {['Archivo', 'Vista previa', 'Resultado'].map((label, index) => (
          <li
            aria-current={index === stage ? 'step' : undefined}
            className={styles.step}
            data-complete={index < stage}
            key={label}
          >
            <span aria-hidden="true">{index + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <div className={styles.toolbar}>
        <p>
          Prepara hasta <strong>{MAX_PRODUCT_IMPORT_ROWS} productos</strong> por
          archivo. Los campos obligatorios son nombre, precio y existencias.
        </p>
        <AppButton
          size="sm"
          variant="secondary"
          isLoading={downloading}
          startIcon={<Download aria-hidden="true" />}
          onClick={() => void downloadTemplate()}
        >
          {templateCopy.button}
        </AppButton>
      </div>
      {templateError ? (
        <p className={styles.error} role="alert">
          {templateError}
        </p>
      ) : null}

      <div
        className={styles.dropzone}
        data-dragging={dragging}
        onDragOver={(event) => {
          event.preventDefault()
          if (!isImporting) setDragging(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragging(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          const files = event.dataTransfer.files
          if (submitting.current || !files.length) return
          if (files.length > 1) {
            clear()
            setIssues(['Selecciona un solo archivo por carga.'])
          } else {
            void readFile(files[0])
          }
        }}
      >
        <span className={styles.fileIcon}>
          <FileSpreadsheet aria-hidden="true" />
        </span>
        <div className={styles.fileDetails}>
          <strong>{fileName || 'Selecciona o arrastra un archivo'}</strong>
          <span>
            {reading
              ? 'Validando el archivo…'
              : 'CSV, XLSX o XLS · Hasta 10 MB'}
          </span>
        </div>
        <div className={styles.fileActions}>
          <AppButton
            size="sm"
            className={fileName ? styles.changeFileButton : undefined}
            variant={fileName ? 'secondary' : 'primary'}
            disabled={isImporting}
            startIcon={<FileUp aria-hidden="true" />}
            onClick={() => fileInput.current?.click()}
          >
            {fileName ? 'Cambiar archivo' : 'Elegir archivo'}
          </AppButton>
          {fileName ? (
            <AppButton
              size="sm"
              variant="ghost"
              disabled={isImporting}
              iconOnly
              aria-label="Quitar archivo"
              onClick={clear}
            >
              <X aria-hidden="true" />
            </AppButton>
          ) : null}
        </div>
        <input
          aria-label="Archivo de productos"
          type="file"
          hidden
          ref={fileInput}
          accept=".csv,.xlsx,.xls"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) void readFile(file)
          }}
        />
      </div>

      {!fileName && !issues.length ? (
        <details className={styles.notes}>
          <summary>¿Cómo se actualizan los productos?</summary>
          <p>
            CashGo busca primero el SKU o el código de barras. Si no incluyes
            ninguno, busca un nombre único. Las columnas opcionales vacías
            conservan los datos guardados. Las existencias del archivo
            reemplazan las actuales.
          </p>
        </details>
      ) : null}

      {issues.length > 0 ? (
        <section className={styles.error} role="alert">
          <h3>
            <AlertCircle aria-hidden="true" /> Corrige el archivo para importar
          </h3>
          <ul>
            {issues.slice(0, 5).map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
          </ul>
          {issues.length > 5 ? (
            <details>
              <summary>Ver {issues.length - 5} avisos más</summary>
              <ul>
                {issues.slice(5).map((issue, index) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
      ) : null}

      {result ? (
        <section className={styles.section}>
          <div className={styles.success} role="status">
            <h3 ref={resultHeading} tabIndex={-1}>
              <ConfirmationArtwork kind="inventory" /> Importación completada
            </h3>
            <dl>
              <div>
                <dt>Creados</dt>
                <dd>{result.createdCount}</dd>
              </div>
              <div>
                <dt>Actualizados</dt>
                <dd>{result.updatedCount}</dd>
              </div>
              <div>
                <dt>Stock ajustado</dt>
                <dd>{result.stockAdjustedCount}</dd>
              </div>
            </dl>
          </div>
          <ul className={styles.rows}>
            {result.results.slice(0, visibleRows).map((row) => (
              <li className={styles.resultRow} key={row.rowNumber}>
                <strong>
                  Fila {row.rowNumber} · {row.productName}
                </strong>
                <span>{row.message}</span>
              </li>
            ))}
          </ul>
          <MoreRows
            count={result.results.length}
            visible={visibleRows}
            onMore={() => setVisibleRows((current) => current + previewSize)}
          />
        </section>
      ) : rows.length ? (
        <section className={styles.section} aria-label="Vista previa">
          <div className={styles.sectionHeader}>
            <h3>Vista previa</h3>
            <span>
              {rows.length}{' '}
              {rows.length === 1 ? 'fila válida' : 'filas válidas'}
            </span>
          </div>
          {rows.length > 1 ? (
            <div className={styles.previewFilter}>
              <label className="ui-field-group">
                <Search aria-hidden="true" />
                <input
                  aria-label="Buscar en la vista previa"
                  placeholder="Nombre, SKU o código de barras"
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    setVisibleRows(previewSize)
                  }}
                />
              </label>
              {search ? (
                <p aria-live="polite">
                  {matchingRows.length} de {rows.length} filas visibles. Se importará el archivo completo.
                </p>
              ) : null}
            </div>
          ) : null}
          {matchingRows.length === 0 ? (
            <div className={styles.previewEmpty}>
              <p>Ninguna fila coincide con la búsqueda.</p>
              <AppButton
                size="sm"
                variant="secondary"
                onClick={() => setQuery('')}
              >
                Limpiar búsqueda
              </AppButton>
            </div>
          ) : (
            <ul className={styles.rows}>
              {matchingRows.slice(0, visibleRows).map((row) => (
                <li className={styles.previewRow} key={row.rowNumber}>
                  <div className={styles.product}>
                    <strong>{row.variantName ? `${row.name} · ${row.variantName}` : row.name}</strong>
                    <span>
                      Fila {row.rowNumber}
                      {row.importType ? ` · ${templateCopy.types[{ BASIC: 0, VARIANT: 1, MEASURED: 2 }[row.importType]]}` : ''}
                      {row.sku ? ` · SKU ${row.sku}` : ''}
                      {row.barcode ? ` · Código ${row.barcode}` : ''}
                    </span>
                  </div>
                  <div>
                    <span>Precio</span>
                    <strong>{priceFormat.format(row.price)}</strong>
                  </div>
                  <div>
                    <span>Existencias</span>
                    <strong>{row.stock}</strong>
                  </div>
                  {row.description ||
                  row.cost !== undefined ||
                  row.minStock !== undefined ||
                  row.unit ||
                  row.isActive !== undefined ? (
                    <details className={styles.rowDetails}>
                      <summary>Más datos</summary>
                      {row.description ? <span>{row.description}</span> : null}
                      {row.cost !== undefined ? (
                        <span>Costo: {priceFormat.format(row.cost)}</span>
                      ) : null}
                      {row.minStock !== undefined ? (
                        <span>Stock mínimo: {row.minStock}</span>
                      ) : null}
                      {row.unit ? (
                        <span>Unidad: {getProductUnitLabel(row.unit)}</span>
                      ) : null}
                      {row.isActive !== undefined ? (
                        <span>
                          Estado: {row.isActive ? 'Activo' : 'Inactivo'}
                        </span>
                      ) : null}
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <MoreRows
            count={matchingRows.length}
            visible={visibleRows}
            onMore={() => setVisibleRows((current) => current + previewSize)}
          />
        </section>
      ) : null}

      {submitError ? (
        <p className={styles.error} role="alert">
          {submitError}
        </p>
      ) : null}
      {!result && rows.length > 0 ? (
        <div className={styles.confirmBar}>
          <p>
            {issues.length
              ? 'Corrige los errores antes de importar.'
              : 'Las existencias de este archivo reemplazarán las actuales.'}
          </p>
          <AppButton
            disabled={!canImport}
            isLoading={isImporting}
            loadingLabel="Importando…"
            onClick={() => void importProducts()}
          >
            Importar {rows.length}{' '}
            {rows.length === 1 ? 'producto' : 'productos'}
          </AppButton>
        </div>
      ) : null}
    </div>
  )
}

function normalizePreviewText(value: string) {
  return value.toLocaleLowerCase('es').normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

function MoreRows({
  count,
  visible,
  onMore,
}: {
  count: number
  visible: number
  onMore: () => void
}) {
  return count > previewSize ? (
    <div className={styles.more}>
      <span>
        Mostrando {Math.min(visible, count)} de {count}
      </span>
      {visible < count ? (
        <AppButton size="sm" variant="secondary" onClick={onMore}>
          Ver más filas
        </AppButton>
      ) : null}
    </div>
  ) : null
}
