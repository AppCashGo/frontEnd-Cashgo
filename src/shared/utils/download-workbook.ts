import type { Workbook, Worksheet } from 'exceljs'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { resolveApiAssetUrl } from '@/shared/services/api-client'
import { downloadBlobFile } from './download-blob-file'
import { parseCsvRows } from './parse-csv-rows'

type WorkbookValue = string | number | Date | null
type ColumnFormat = 'money' | 'number' | 'percent' | 'text' | 'date' | 'dateTime' | 'utc'
type Brand = { name: string; logoUrl: string | null }
type WorkbookTable = {
  title: string
  filename: string
  headers: string[]
  rows: WorkbookValue[][]
  formats?: Partial<Record<number, ColumnFormat>>
  totals?: WorkbookValue[]
}

const palette = {
  navy: 'FF122D3B',
  teal: 'FF17645B',
  ink: 'FF172033',
  muted: 'FF516378',
  border: 'FFD8E0EC',
  light: 'FFF2F7FA',
  total: 'FFE2F2EB',
  white: 'FFFFFFFF',
}

const numberFormats = {
  money: '#,##0.00;[Red]-#,##0.00',
  number: '#,##0.00##;-#,##0.00##',
  percent: '0.00%;-0.00%',
  text: '@',
  date: 'yyyy-mm-dd',
  dateTime: 'yyyy-mm-dd hh:mm',
  utc: 'yyyy-mm-dd hh:mm:ss" UTC"',
}

const workbookMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function getSpreadsheetBrand(): Brand {
  const user = useAuthSessionStore.getState().user
  const business = user?.businesses.find(({ id }) => id === user.businessId)
  return {
    name: business?.businessName || user?.businessName || 'CashGo',
    logoUrl: resolveApiAssetUrl(business ? business.logoUrl : user?.logoUrl),
  }
}

async function loadLogo(logoUrl: string | null) {
  if (!logoUrl) return null
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 3500)
  try {
    const response = await fetch(logoUrl, { signal: controller.signal })
    if (!response.ok) return null
    const blob = await response.blob()
    if (!blob.type.startsWith('image/') || blob.size > 2 * 1024 * 1024) return null
    const localUrl = URL.createObjectURL(blob)
    try {
      const image = new Image()
      image.src = localUrl
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 240
      canvas.height = 240
      const context = canvas.getContext('2d')
      if (!context) return null
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, 240, 240)
      const scale = Math.min(216 / image.naturalWidth, 216 / image.naturalHeight)
      const width = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      context.drawImage(image, (240 - width) / 2, (240 - height) / 2, width, height)
      return canvas.toDataURL('image/png')
    } finally {
      URL.revokeObjectURL(localUrl)
    }
  } catch {
    return null
  } finally {
    window.clearTimeout(timeout)
  }
}

function solid(argb: string) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } } as const
}

function addHeading(book: Workbook, sheet: Worksheet, title: string, brand: Brand, logo: string | null, columns: number) {
  const firstTextCol = logo ? 2 : 1
  sheet.getRow(1).height = 25
  sheet.getRow(2).height = 31
  for (let column = 1; column <= columns; column += 1) {
    sheet.getCell(1, column).fill = solid(palette.navy)
    sheet.getCell(2, column).fill = solid(palette.navy)
  }
  sheet.mergeCells(1, firstTextCol, 1, columns)
  sheet.mergeCells(2, firstTextCol, 2, columns)
  const nameCell = sheet.getCell(1, firstTextCol)
  const titleCell = sheet.getCell(2, firstTextCol)
  nameCell.value = brand.name
  titleCell.value = title
  nameCell.font = { name: 'Aptos', size: 11, color: { argb: 'FFB5DED7' }, bold: true }
  titleCell.font = { name: 'Aptos', size: 19, color: { argb: palette.white }, bold: true }
  for (const cell of [nameCell, titleCell]) {
    cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 }
  }
  if (logo) {
    sheet.addImage(book.addImage({ base64: logo, extension: 'png' }), {
      tl: { col: 0.1, row: 0.14 },
      ext: { width: 57, height: 57 },
    })
  }
}

function addTable(sheet: Worksheet, data: WorkbookTable, start: number) {
  const { headers, rows, formats = {}, totals } = data
  const widths = headers.map((header) => Math.max(13, header.length + 3))
  const header = sheet.getRow(start)
  header.values = headers
  header.height = 30

  headers.forEach((_, column) => {
    const cell = header.getCell(column + 1)
    cell.fill = solid(palette.teal)
    cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: palette.white } }
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 }
    const format = formats[column]
    if (format) sheet.getColumn(column + 1).numFmt = numberFormats[format]
  })

  function writeRow(values: WorkbookValue[], rowNumber: number, total = false) {
    const row = sheet.getRow(rowNumber)
    let height = 21
    for (let column = 0; column < headers.length; column += 1) {
      const raw = values[column]
      const value = raw === '' ? null : raw ?? null
      const cell = row.getCell(column + 1)
      const text = value instanceof Date ? value.toISOString() : String(value ?? '')
      const longestLine = text.split('\n').reduce((max, line) => Math.max(max, line.length), 0)
      widths[column] = Math.min(46, Math.max(widths[column], longestLine + 3))
      height = Math.max(height, 15 * Math.min(5, Math.max(text.split('\n').length, Math.ceil(text.length / 43))))
      cell.value = value
      if (formats[column] === 'number' && typeof value === 'number' && Number.isInteger(value)) {
        cell.numFmt = '#,##0'
      }
      cell.fill = solid(total ? palette.total : (rowNumber - start) % 2 === 0 ? palette.light : palette.white)
      cell.font = { name: 'Aptos', size: 11, bold: total, color: { argb: palette.ink } }
      cell.alignment = { vertical: 'middle', horizontal: typeof value === 'number' || value instanceof Date ? 'right' : 'left', wrapText: true, indent: 1 }
      cell.border = { bottom: { style: 'hair', color: { argb: palette.border } } }
    }
    row.height = height
  }

  rows.forEach((row, index) => writeRow(row, start + index + 1))
  if (totals) writeRow(totals, start + rows.length + 1, true)
  widths.forEach((width, column) => { sheet.getColumn(column + 1).width = width })
  sheet.autoFilter = {
    from: { row: start, column: 1 },
    to: { row: start + rows.length, column: headers.length },
  }
}

async function writeWorkbook(book: Workbook, filename: string) {
  const bytes = await book.xlsx.writeBuffer()
  downloadBlobFile(new Blob([new Uint8Array(bytes)], { type: workbookMime }), filename)
}

async function buildWorkbook(data: WorkbookTable, brand: Brand) {
  const [{ Workbook }, logo] = await Promise.all([import('exceljs'), loadLogo(brand.logoUrl)])
  const book = new Workbook()
  book.creator = 'CashGo'
  book.title = data.title
  const sheet = book.addWorksheet('Reporte', { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }] })
  addHeading(book, sheet, data.title, brand, logo, data.headers.length)
  addTable(sheet, data, 4)
  await writeWorkbook(book, data.filename)
}

export function downloadWorkbook(data: WorkbookTable, brand = getSpreadsheetBrand()) {
  return buildWorkbook(data, brand)
}

export async function downloadCsvAsWorkbook(
  report: Promise<{ blob: Blob; filename?: string | null }>,
  options: { title: string; filename: string; formats: Partial<Record<number, ColumnFormat>> },
) {
  const brand = getSpreadsheetBrand()
  const { blob, filename } = await report
  const parsed = parseCsvRows(await blob.text(), ',')
  if (!parsed?.length || !parsed[0].some(Boolean)) throw new Error('El reporte no contiene encabezados.')
  const [headers, ...data] = parsed
  const rows = data.map((row) => row.map((value, index) => {
    const format = options.formats[index]
    if (format === 'date' || format === 'dateTime' || format === 'utc') {
      // Excel stores dates without a time zone. Preserve the clock in local-time reports.
      const normalized = format === 'dateTime' ? `${value.replace(' ', 'T')}Z` : value
      const isExpectedDate = format === 'date'
        ? /^\d{4}-\d{2}-\d{2}$/.test(value)
        : format === 'dateTime'
          ? /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(value)
          : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)
      const date = new Date(normalized)
      return isExpectedDate && Number.isFinite(date.getTime()) ? date : value
    }
    if (!format || format === 'text' || !/^-?\d+(?:\.\d+)?$/.test(value)) return value
    const number = Number(value)
    if (!Number.isFinite(number)) return value
    return format === 'percent' ? number / 100 : number
  }))
  await buildWorkbook({ ...options, filename: filename?.replace(/\.csv$/i, '.xlsx') || options.filename, headers, rows }, brand)
}

export async function downloadImportWorkbook(data: WorkbookTable & {
  sheetName: string
  guideTitle: string
  guide: string[]
  dropdowns?: Array<{ column: number; choices: readonly string[] }>
  maxRows?: number
}) {
  const brand = getSpreadsheetBrand()
  const [{ Workbook }, logo] = await Promise.all([import('exceljs'), loadLogo(brand.logoUrl)])
  const book = new Workbook()
  book.creator = 'CashGo'
  book.title = data.title
  const table = book.addWorksheet(data.sheetName, { views: [{ state: 'frozen', xSplit: 1, ySplit: 1, showGridLines: false }] })
  addTable(table, data, 1)
  for (const { column, choices } of data.dropdowns ?? []) {
    for (let row = 2; row <= (data.maxRows ?? data.rows.length) + 1; row += 1) {
      table.getCell(row, column).dataValidation = {
        type: 'list', allowBlank: true, formulae: [`"${choices.join(',')}"`],
      }
    }
  }
  const instructions = book.addWorksheet(data.guideTitle, { views: [{ showGridLines: false }] })
  book.views = [{ x: 0, y: 0, width: 12000, height: 7800, firstSheet: 0, activeTab: 1, visibility: 'visible' }]
  for (let column = 1; column <= 5; column += 1) instructions.getColumn(column).width = 14
  addHeading(book, instructions, data.title, brand, logo, 5)
  data.guide.forEach((text, index) => {
    const row = index + 4
    instructions.mergeCells(row, 1, row, 5)
    instructions.getRow(row).height = 33
    const cell = instructions.getCell(row, 1)
    cell.value = text
    cell.fill = solid(index % 2 ? palette.white : palette.light)
    cell.font = { name: 'Aptos', size: 11, color: { argb: palette.ink } }
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true }
  })
  await writeWorkbook(book, data.filename)
}
