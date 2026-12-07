import { z } from 'zod'
import { productUnits } from '@/modules/products/types/product'

const money = (label: string) =>
  z
    .number({
      error: (issue) =>
        issue.input === undefined
          ? `Ingresa ${label.toLowerCase()}.`
          : `${label} debe ser un valor válido con hasta dos decimales.`,
    })
    .min(0, `${label} debe ser mayor o igual a cero.`)
    .max(99_999_999.99, `${label} supera el monto máximo admitido.`)

const count = (label: string) =>
  z
    .number({
      error: (issue) =>
        issue.input === undefined
          ? `Ingresa ${label.toLowerCase()}.`
          : `${label} debe ser un número entero.`,
    })
    .int(`${label} debe ser un número entero.`)
    .min(0, `${label} debe ser mayor o igual a cero.`)
    .max(2_147_483_647, `${label} supera el máximo admitido.`)

export const productImportRowSchema = z.object({
  rowNumber: z.number().int().positive(),
  importType: z.enum(['BASIC', 'VARIANT', 'MEASURED'], {
    error: 'Usa Básico, Con variantes o Con medidas en Tipo de producto.',
  }).optional(),
  variantName: z.string().trim().max(80, 'La variante supera los 80 caracteres.').optional(),
  name: z
    .string({
      error: (issue) =>
        issue.input === undefined ? 'Ingresa el nombre del producto.' : undefined,
    })
    .trim()
    .min(2, 'El nombre debe tener al menos 2 caracteres.')
    .max(120, 'El nombre supera los 120 caracteres.'),
  description: z
    .string()
    .trim()
    .max(500, 'La descripción supera los 500 caracteres.')
    .optional(),
  sku: z.string().trim().max(80, 'El SKU supera los 80 caracteres.').optional(),
  barcode: z
    .string()
    .trim()
    .max(120, 'El código de barras supera los 120 caracteres.')
    .optional(),
  cost: money('Costo').optional(),
  price: money('Precio'),
  stock: count('Existencias'),
  minStock: count('Stock mínimo').optional(),
  unit: z
    .enum(productUnits, {
      error: 'La unidad no está admitida.',
    })
    .optional(),
  isActive: z
    .boolean({
      error: 'Usa Sí o No para indicar si el producto está activo.',
    })
    .optional(),
}).superRefine((row, context) => {
  function report(message: string) {
    context.addIssue({ code: 'custom', message })
  }
  if (row.importType === 'VARIANT') {
    if (!row.variantName) report('Ingresa el nombre de la variante.')
    else if (`${row.name} ${row.variantName}`.length > 120) {
      report('El nombre del producto y la variante juntos superan los 120 caracteres.')
    }
  } else if (row.variantName) report('Selecciona Con variantes para indicar el nombre de la variante.')
  if (row.importType === 'MEASURED' && !row.unit) report('Selecciona la unidad de medida para este producto.')
})

export type ProductImportRowSchemaValues = z.infer<
  typeof productImportRowSchema
>
