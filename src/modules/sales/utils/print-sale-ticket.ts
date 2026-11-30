export async function printSaleTicket(html: string) {
  await new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.title = 'Ticket de venta'
    frame.setAttribute('aria-hidden', 'true')
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
    frame.style.cssText = 'position:fixed;width:1px;height:1px;bottom:0;right:0;opacity:0;pointer-events:none;border:0'
    frame.tabIndex = -1

    const loadTimeout = window.setTimeout(() => {
      frame.remove()
      reject(new Error('El ticket tardó demasiado en cargar.'))
    }, 12_000)

    frame.addEventListener('load', () => {
      window.clearTimeout(loadTimeout)
      try {
        const printWindow = frame.contentWindow
        if (!printWindow) throw new Error('El navegador no pudo abrir el ticket.')
        const cleanup = () => frame.remove()
        printWindow.addEventListener('afterprint', cleanup, { once: true })
        window.setTimeout(cleanup, 120_000)
        printWindow.print()
        resolve()
      } catch (error) {
        frame.remove()
        reject(error)
      }
    }, { once: true })
    frame.srcdoc = html
    document.body.append(frame)
  })
}
