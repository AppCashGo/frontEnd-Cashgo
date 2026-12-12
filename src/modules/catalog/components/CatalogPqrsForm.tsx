import { Mail } from 'lucide-react'
import styles from '../pages/PublicCatalogPage.module.css'

export function CatalogPqrsForm({ email, businessName }: { email: string; businessName: string }) {
  if (!email) return <p>El negocio aún no ha configurado el correo para recibir solicitudes.</p>

  const recipient = email.split('@').map(encodeURIComponent).join('@')
  return (
    <form className={styles.pqrsForm} onSubmit={(event) => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const subject = encodeURIComponent(`${fields.get('type')} · ${businessName.replace(/[\r\n]/g, ' ')}`)
      const reference = String(fields.get('reference') ?? '').trim()
      const message = String(fields.get('message') ?? '').trim()
      const body = encodeURIComponent(reference ? `Referencia: ${reference}\r\n\r\n${message}` : message)
      window.location.href = `mailto:${recipient}?subject=${subject}&body=${body}`
    }}>
      <p>Se abrirá tu aplicación de correo con el mensaje listo para enviar a <a href={`mailto:${recipient}`}>{email}</a>.</p>
      <label>
        Tipo de solicitud
        <select name="type">
          <option>Petición</option>
          <option>Queja</option>
          <option>Reclamo</option>
          <option>Sugerencia</option>
        </select>
      </label>
      <label>Referencia del pedido (opcional)<input name="reference" maxLength={60} /></label>
      <label>Cuéntanos qué sucedió<textarea name="message" rows={5} maxLength={1000} required /></label>
      <button className={styles.browseButton} type="submit"><Mail aria-hidden="true" /> Abrir correo</button>
    </form>
  )
}
