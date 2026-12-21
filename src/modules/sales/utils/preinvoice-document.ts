import { formatCurrency } from '@/shared/utils/format-currency'

export type PreinvoiceDocument = {
  businessName: string
  documentTitle?: string
  documentDescription?: string
  customerLabel?: string
  legalName?: string | null
  logoUrl?: string | null
  showLogo: boolean
  contact: string[]
  date: string
  customer: string
  items: { name: string; quantity: number; unitPrice: number }[]
  subtotal: number
  discount: number
  taxes: number | null
  total: number
  payment: { label: string; amount?: number }[]
  note: string
  footer: string
  ticketWidth: '58mm' | '80mm'
}

const entities: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}

function escapeHtml(value: string | number) {
  return String(value).replace(/[&<>"']/g, (character) => entities[character])
}

export function buildPreinvoiceDocument(data: PreinvoiceDocument, thermal: boolean) {
  const money = (amount: number) => escapeHtml(formatCurrency(amount))
  const days = new Date(`${data.date}T00:00:00Z`)
  const date = Number.isNaN(days.getTime()) ? data.date : new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'long', timeZone: 'UTC',
  }).format(days)
  const initial = escapeHtml(data.businessName.slice(0, 1).toLocaleUpperCase('es'))
  const logo = data.showLogo
    ? data.logoUrl
      ? `<img class="logo" src="${escapeHtml(data.logoUrl)}" alt="${initial}" decoding="sync">`
      : `<span class="logo initial" aria-hidden="true">${initial}</span>`
    : ''
  const legalName = data.legalName && data.legalName.toLocaleLowerCase('es') !== data.businessName.toLocaleLowerCase('es')
    ? `<p>${escapeHtml(data.legalName)}</p>`
    : ''
  const rows = data.items.map((item) => `
    <tr><th scope="row">${escapeHtml(item.name)}</th>
      <td>${escapeHtml(item.quantity)}</td><td>${money(item.unitPrice)}</td>
      <td>${money(item.unitPrice * item.quantity)}</td></tr>`).join('')
  const payments = data.payment.map(({ label, amount }) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${amount === undefined ? '' : money(amount)}</dd></div>`).join('')

  return `<!doctype html><html lang="es"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(data.documentTitle ?? "Prefactura")}</title><style>
    @page { ${thermal ? 'margin: 0' : 'size: letter; margin: 15mm 16mm'}; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #17283c; font: 13px/1.45 Arial, sans-serif; overflow-wrap: anywhere; }
    p, h1, h2, dl, dd { margin: 0; }
    .sheet { margin: 14px auto; padding: 28px; max-width: 760px; background: #fff; }
    .header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 14px 24px; padding-bottom: 18px; border-bottom: 2px solid #2856a2; }
    .merchant { display: flex; flex: 1 1 220px; gap: 13px; align-items: flex-start; }
    .merchant-name { font-size: 17px; font-weight: 700; line-height: 1.25; margin-bottom: 4px; }
    .merchant p:not(.merchant-name) { color: #465b75; font-size: 11px; }
    .logo { flex: 0 0 48px; width: 48px; height: 48px; border: 1px solid #d4deeb; border-radius: 10px; background: white; object-fit: contain; }
    .initial { display: grid; place-items: center; color: white; background: #2856a2; font-size: 23px; font-weight: 700; }
    h1 { font-size: 27px; line-height: 1.15; letter-spacing: -.02em; }
    h2, .label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: #234d90; }
    .document-heading p { margin-top: 5px; color: #465b75; font-size: 11px; }
    .metadata { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 17px 0 20px; }
    .metadata > div, .payment, .totals { min-width: 0; padding: 10px 13px; border: 1px solid #d4deeb; border-radius: 9px; background: #f5f8fc; }
    .metadata dd { margin-top: 2px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-top: 8px; }
    thead th { padding: 8px 7px; background: #eaf0f8; color: #243c5a; font-size: 10px; }
    th, td { padding: 8px 7px; text-align: left; vertical-align: top; border-bottom: 1px solid #d4deeb; }
    th:nth-child(2), td:nth-child(2) { width: 12%; text-align: right; }
    th:nth-child(n+3), td:nth-child(n+3) { width: 21%; text-align: right; }
    td { font-variant-numeric: tabular-nums; }
    tbody th { font-weight: 500; }
    tbody tr:nth-child(even) { background: #f5f8fc; }
    .bottom { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; gap: 10px; margin-top: 18px; }
    .amounts { margin-top: 5px; }
    .amounts > div { display: flex; justify-content: space-between; gap: 6px; padding-block: 3px; }
    .amounts dd { text-align: right; font-variant-numeric: tabular-nums; }
    .totals { background: #edf3fc; }
    .total { margin-top: 5px; padding-top: 7px !important; border-top: 1px solid #bfcfe3; font-size: 16px; font-weight: 700; }
    .note { margin-top: 13px; white-space: pre-wrap; }
    footer { margin-top: 18px; padding-top: 9px; border-top: 1px solid #d4deeb; color: #465b75; font-size: 11px; }
    @media screen {
      body { background: #eaf0f7; padding: 0 12px; }
      .sheet { border: 1px solid #d4deeb; border-radius: 8px; }
    }
    @media screen and (max-width: 400px) {
      .sheet { padding: 12px; }
      .bottom { grid-template-columns: 1fr; }
      table { font-size: 11px; }
      th, td, thead th { padding-inline: 3px; }
    }
    .thermal.sheet { width: ${data.ticketWidth}; max-width: 100%; padding: 3mm; font-size: 10px; line-height: 1.3; }
    .thermal .header { gap: 7px; padding-bottom: 9px; }
    .thermal .merchant { flex-basis: 100%; }
    .thermal .merchant-name { font-size: 14px; }
    .thermal .merchant p:not(.merchant-name), .thermal .document-heading p { font-size: 9px; }
    .thermal h1 { font-size: 17px; }
    .thermal .logo { width: 32px; height: 32px; flex-basis: 32px; }
    .thermal .metadata, .thermal .bottom { grid-template-columns: 1fr; gap: 5px; margin-block: 9px; }
    .thermal .metadata > div, .thermal .payment, .thermal .totals { padding: 5px; }
    .thermal th, .thermal td { padding: 4px 2px; }
    .thermal thead th { font-size: 8px; }
    .thermal thead th:nth-child(2) { white-space: nowrap; }
    .thermal .note { margin-top: 9px; }
    .thermal footer { margin-top: 9px; }
    .thermal .total { font-size: 12px; }
    @media print {
      html { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
      .sheet { margin: 0; padding: 0; max-width: none; }
      thead { display: table-header-group; }
      tr, .header, .metadata, .payment, .totals { break-inside: avoid; }
    }
  </style></head><body>
    <main class="sheet${thermal ? ' thermal' : ''}">
      <header class="header">
        <div class="merchant">${logo}<div>
          <p class="merchant-name">${escapeHtml(data.businessName)}</p>${legalName}
          ${data.contact.map((detail) => `<p>${escapeHtml(detail)}</p>`).join('')}
        </div></div>
        <div class="document-heading"><h1>${escapeHtml(data.documentTitle ?? "Prefactura")}</h1><p>${escapeHtml(data.documentDescription ?? "Vista previa de la venta")}</p></div>
      </header>
      <dl class="metadata">
        <div><dt class="label">${escapeHtml(data.customerLabel ?? "Cliente")}</dt><dd>${escapeHtml(data.customer)}</dd></div>
        <div><dt class="label">Fecha</dt><dd>${escapeHtml(date)}</dd></div>
      </dl>
      <h2>Detalle de productos</h2>
      <table><thead><tr><th scope="col">Producto</th><th scope="col">Cant.</th>
        <th scope="col">Precio unit.</th><th scope="col">Importe</th></tr></thead>
        <tbody>${rows}</tbody></table>
      <div class="bottom">
        <section class="payment"><h2>Forma de pago prevista</h2><dl class="amounts">${payments}</dl></section>
        <section class="totals"><h2>Resumen</h2><dl class="amounts">
          <div><dt>Subtotal</dt><dd>${money(data.subtotal)}</dd></div>
          ${data.discount > 0 ? `<div><dt>Descuento</dt><dd>${money(data.discount)}</dd></div>` : ''}
          ${data.taxes !== null ? `<div><dt>Impuestos incluidos</dt><dd>${money(data.taxes)}</dd></div>` : ''}
          <div class="total"><dt>Total</dt><dd>${money(data.total)}</dd></div>
        </dl></section>
      </div>
      ${data.note ? `<section class="note"><h2>Nota</h2><p>${escapeHtml(data.note)}</p></section>` : ''}
      <footer>${escapeHtml(data.footer)}</footer>
    </main>
  </body></html>`
}
