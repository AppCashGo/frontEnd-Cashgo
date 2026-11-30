import type { CustomerSummary } from '../types/customer'

export function getInvoiceCustomerIssue(customer: Pick<CustomerSummary, 'documentType' | 'documentNumber' | 'email'>) {
  const type = customer.documentType?.trim().toUpperCase() ?? ''
  const rawDocument = customer.documentNumber?.trim().toUpperCase() ?? ''
  const document = (type === 'NIT' ? rawDocument.replace(/-\d$/, '') : rawDocument).replace(/[.\s]/g, '')
  if (
    !['CC', 'CE', 'NIT', 'PP', 'PASSPORT', 'PASAPORTE'].includes(type) ||
    !/^[A-Z0-9]{4,32}$/.test(document) ||
    ((type === 'CC' || type === 'NIT') && !/^\d+$/.test(document))
  ) {
    return 'Agrega un tipo y número de documento válidos al cliente.'
  }
  if (!customer.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim())) {
    return 'Agrega un correo electrónico válido al cliente.'
  }
  return null
}
