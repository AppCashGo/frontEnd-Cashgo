import type { AppLanguageCode } from '@/shared/i18n/app-dictionary'

export const productImportColumns = [
  { key: 'name', es: 'Nombre del producto', en: 'Product name' },
  { key: 'description', es: 'Descripción', en: 'Description' },
  { key: 'sku', es: 'Código SKU', en: 'SKU code' },
  { key: 'barcode', es: 'Código de barras', en: 'Barcode' },
  { key: 'cost', es: 'Costo unitario', en: 'Unit cost' },
  { key: 'price', es: 'Precio de venta', en: 'Selling price' },
  { key: 'stock', es: 'Existencias', en: 'Stock on hand' },
  { key: 'minStock', es: 'Existencias mínimas', en: 'Minimum stock' },
  { key: 'unit', es: 'Unidad de medida', en: 'Unit of measure' },
  { key: 'isActive', es: 'Producto activo', en: 'Active product' },
  { key: 'importType', es: 'Tipo de producto', en: 'Product type' },
  { key: 'variantName', es: 'Nombre de la variante', en: 'Variant name' },
] as const

type ProductImportColumn = (typeof productImportColumns)[number]['key']

export const productImportTemplateCopy = {
  es: {
    button: 'Descargar plantilla Excel',
    error: 'No pudimos descargar la plantilla. Inténtalo de nuevo.',
    fileName: 'cashgo-plantilla-productos.xlsx',
    sheetName: 'Productos',
    title: 'Plantilla de productos',
    guideTitle: 'Instrucciones',
    types: ['Básico', 'Con variantes', 'Con medidas'],
    guide: [
      'En la hoja Productos, reemplaza o elimina las filas de ejemplo. Conserva los encabezados.',
      'Elige el tipo de cada fila en la columna K, Tipo de producto.',
      'Básico: una fila por producto. Deja vacío el nombre de la variante.',
      'Con variantes: una fila por variante. Repite el nombre del producto y escribe la opción, como «Azul / M».',
      'Con medidas: selecciona la unidad de medida de venta e indica el precio por esa unidad y las existencias enteras.',
      'Ingresa SKU y códigos de barras como texto para conservar los ceros iniciales.',
      'Guarda el archivo y súbelo desde Productos → Importar.',
    ],
    example: {
      name: 'Café molido 500 g',
      description: 'Bolsa de café',
      isActive: 'Sí',
      variantGroup: 'Camiseta cuello redondo',
      firstVariant: 'Azul / M',
      secondVariant: 'Negra / L',
      measured: 'Arroz a granel',
    },
  },
  en: {
    button: 'Download Excel template',
    error: 'We could not download the template. Please try again.',
    fileName: 'cashgo-product-template.xlsx',
    sheetName: 'Products',
    title: 'Product import template',
    guideTitle: 'Instructions',
    types: ['Basic', 'With variants', 'With measures'],
    guide: [
      'On the Products sheet, replace or delete the sample rows. Keep the column headers.',
      'Choose the type for each row in column K, Product type.',
      'Basic: one row per product. Leave the variant name blank.',
      'With variants: one row per variant. Repeat the product name and enter the option, such as “Blue / M”.',
      'With measures: select the selling unit and enter the price per unit and the stock as a whole number.',
      'Enter SKUs and barcodes as text to preserve leading zeros.',
      'Save and upload the file from Products → Import.',
    ],
    example: {
      name: 'Ground coffee 500 g',
      description: 'Bag of coffee',
      isActive: 'Yes',
      variantGroup: 'Crew neck T-shirt',
      firstVariant: 'Blue / M',
      secondVariant: 'Black / L',
      measured: 'Bulk rice',
    },
  },
} satisfies Record<
  AppLanguageCode,
  {
    button: string
    error: string
    fileName: string
    sheetName: string
    title: string
    guideTitle: string
    types: [string, string, string]
    guide: string[]
    example: Record<'name' | 'description' | 'isActive' | 'variantGroup' | 'firstVariant' | 'secondVariant' | 'measured', string>
  }
>

export function getProductImportTemplateRows(language: AppLanguageCode) {
  const { example, types } = productImportTemplateCopy[language]
  const examples: Partial<Record<ProductImportColumn, string | number>>[] = [
    { name: example.name, description: example.description, unit: 'PACK',
      sku: 'CAF-500', barcode: '0770000000001', cost: 14000, price: 19800, stock: 18, minStock: 4, importType: types[0] },
    { name: example.variantGroup, variantName: example.firstVariant, sku: 'CAM-AZ-M', unit: 'UNIT',
      cost: 18000, price: 32000, stock: 9, minStock: 2, importType: types[1] },
    { name: example.variantGroup, variantName: example.secondVariant, sku: 'CAM-NE-L', unit: 'UNIT',
      cost: 18000, price: 34000, stock: 6, minStock: 2, importType: types[1] },
    { name: example.measured, sku: 'ARR-KG', unit: 'KG',
      cost: 2800, price: 3900, stock: 25, minStock: 5, importType: types[2] },
  ]

  return {
    headers: productImportColumns.map((column) => column[language]),
    examples: examples.map((row) => productImportColumns.map(({ key }) => row[key] ?? (key === 'isActive' ? example.isActive : null))),
  }
}
