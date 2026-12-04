import type { SaleReceipt } from '@/modules/sales/types/sale'

export function getSaleFiscalAdjustment(
  sale: Pick<SaleReceipt, 'invoice' | 'alanubeSandboxInvoice'> | null,
) {
  if (sale?.invoice?.type === 'ELECTRONIC_INVOICE' && sale.invoice.status !== 'REJECTED') {
    return 'ELECTRONIC'
  }
  if (sale?.alanubeSandboxInvoice && sale.alanubeSandboxInvoice.status !== 'REJECTED') {
    return 'SANDBOX'
  }
  return null
}
