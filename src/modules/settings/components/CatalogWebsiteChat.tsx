import { useEffect, useRef, useState } from 'react'
import { ArrowUp, MessageSquareText, Sparkles, Undo2, X } from 'lucide-react'
import { AppButton } from '@/shared/components/ui/AppButton'
import { getErrorMessage } from '@/shared/utils/get-error-message'
import { requestWebsiteChatEdit } from '@/modules/settings/services/catalog-website-api'
import type { WebsiteChatResponse } from '@/modules/settings/utils/website-chat-edits'
import styles from './CatalogWebsiteChat.module.css'

const prompts = [
  'Pon la portada en azul oscuro',
  'Cambia el título de portada a Bienvenidos a nuestra tienda',
  'Agranda el título de portada',
  'Oculta los horarios del inicio',
  'Mueve Productos al principio',
  'Crea una página llamada Preguntas frecuentes',
  'Agrega una franja con el texto Bienvenidos a nuestra tienda',
]

type Message = { id: number; role: 'user' | 'assistant'; text: string }

export function CatalogWebsiteChat({ open, busy, businessId, context, scopeLabel, onPending, onEdits, onUndo, canUndo, onClose }: {
  open: boolean
  busy: boolean
  businessId: string
  context: string
  scopeLabel: string
  onPending: (pending: boolean) => void
  onEdits: (operations: WebsiteChatResponse['operations']) => string
  onUndo: () => string
  canUndo: boolean
  onClose: () => void
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const [source, setSource] = useState<WebsiteChatResponse['source']>()
  const nextId = useRef(0)
  const messageList = useRef<HTMLDivElement>(null)

  function append(role: Message['role'], text: string) {
    const id = nextId.current++
    setMessages((previous) => [...previous, { id, role, text }])
  }

  useEffect(() => {
    const list = messageList.current
    if (open && list) list.scrollTop = list.scrollHeight
  }, [open, messages, pending])

  async function submit(text: string) {
    const request = text.trim()
    if (!request || pending || busy) return
    append('user', request)
    setMessage('')
    setPending(true)
    onPending(true)
    const history = messages.filter(({ role }) => role === 'user').slice(-4)
      .map(({ text }) => Array.from(text).slice(0, 400).join(''))
    try {
      const response = await requestWebsiteChatEdit(businessId, { message: request, websiteContext: context, history })
      setSource(response.source)
      if (response.decision === 'scope') {
        append('assistant', 'Puedo ayudarte con el diseño, los textos y las páginas del sitio. Pídeme un cambio en el borrador.')
      } else if (response.decision === 'clarify') {
        append('assistant', 'Indica qué sección, texto o página quieres cambiar y qué resultado buscas. También puedes seleccionar un elemento en el lienzo.')
      } else {
        append('assistant', onEdits(response.operations))
      }
    } catch (error) {
      setMessage(request)
      append('assistant', getErrorMessage(error, 'No pude preparar ese cambio. Intenta de nuevo.'))
    } finally {
      setPending(false)
      onPending(false)
    }
  }

  return (
    <aside className={styles.chat} hidden={!open} aria-label="Chat del asistente web">
      <header className={styles.header}>
        <span className={styles.icon}><Sparkles aria-hidden="true" /></span>
        <div><h3>Asistente web</h3><p>{scopeLabel}</p></div>
        <AppButton iconOnly size="sm" variant="ghost" startIcon={<X aria-hidden="true" />} aria-label="Cerrar chat" onClick={onClose} />
      </header>
      <div className={styles.conversation} ref={messageList} role="log" aria-label="Conversación del sitio" aria-live="polite" tabIndex={0}>
        <div className={styles.intro}>
          <MessageSquareText aria-hidden="true" />
          <p>Pídeme cambios de diseño, texto o estructura. Verás el resultado en el lienzo antes de publicar.</p>
        </div>
        {messages.map(({ id, role, text }) => (
          <div key={id} className={styles.message} data-role={role}>
            <span>{role === 'user' ? 'Tú' : 'Asistente'}</span>
            <p>{text}</p>
          </div>
        ))}
        {pending ? <p className={styles.pending} role="status">Revisando el borrador…</p> : null}
      </div>
      <details className={styles.suggestions} open={messages.length === 0 || undefined}>
        <summary>Ideas para empezar</summary>
        <div>
          {prompts.map((prompt) => (
            <button key={prompt} type="button" disabled={pending || busy} onClick={() => void submit(prompt)}>{prompt}</button>
          ))}
        </div>
      </details>
      <form className={styles.composer} onSubmit={(event) => { event.preventDefault(); void submit(message) }}>
        <label htmlFor="website-chat-request">Pide un cambio</label>
        <div>
          <textarea id="website-chat-request" rows={2} maxLength={1000} value={message} disabled={pending || busy}
            placeholder="Escribe lo que quieres cambiar…" onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void submit(message)
              }
            }} />
          <AppButton iconOnly size="sm" type="submit" aria-label="Enviar al asistente" disabled={!message.trim() || pending || busy}
            startIcon={<ArrowUp aria-hidden="true" />} />
        </div>
        <div className={styles.footer}>
          <AppButton size="sm" variant="ghost" startIcon={<Undo2 aria-hidden="true" />} disabled={!canUndo || pending || busy}
            onClick={() => append('assistant', onUndo())}>Deshacer último ajuste</AppButton>
          {source === 'local' ? <small>Demo · comandos guiados</small> : null}
        </div>
      </form>
    </aside>
  )
}
