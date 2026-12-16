import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { canManageCustomerRecords, isTeamManagementRole } from '@/shared/constants/user-roles'
import {
  ArrowRight,
  Bell,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  CircleHelp,
  Clock3,
  ContactRound,
  Ellipsis,
  HandCoins,
  LoaderCircle,
  MessageCircleMore,
  Mic,
  Package,
  PackagePlus,
  Pencil,
  RefreshCw,
  ReceiptText,
  Send,
  ShoppingCart,
  Square,
  Trash2,
  TriangleAlert,
  Truck,
  UserCog,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { type ChangeEvent, type FormEvent, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDashboardSummaryQuery } from '@/modules/dashboard/hooks/use-dashboard-summary-query'
import { resolveProductImageUrl } from '@/modules/products/utils/resolve-product-image-url'
import { routePaths } from '@/routes/route-paths'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { AppButton } from '@/shared/components/ui/AppButton'
import { getApiErrorMessage, normalizeApiError } from '@/shared/services/api-client'
import { joinClassNames } from '@/shared/utils/join-class-names'
import { formatCurrency } from '@/shared/utils/format-currency'
import { confirmAssistantAction, analyzeProductPhoto, analyzePurchaseInvoice, reviewExpiredAssistantPurchase, sendAssistantMessage, type AssistantProductPreview, type AssistantPendingAction } from './assistant-api'
import styles from './ExperienceCenter.module.css'
import { assistantRecordingSeconds, useAssistantAudio } from './use-assistant-audio'

type CenterView = 'activity' | 'assistant' | null
const maxAssistantMessageLength = 1500

type ActivityItem = {
  actionLabel: string
  description: string
  icon: React.ReactNode
  id: string
  path: string
  title: string
  tone: 'danger' | 'info' | 'success' | 'warning'
}

type AssistantMessage = {
  id: string
  role: 'assistant' | 'user'
  text: string
  action?: AssistantPendingAction & {
    status: 'cancelled' | 'completed' | 'executing' | 'pending' | 'review' | 'reviewing' | 'unavailable'
    error?: string
  }
  products?: AssistantProductPreview[]
  attachment?: {
    name: string
    previewUrl: string
  }
}

function cleanAssistantText(text: string) {
  return text.replace(/\*\*/g, '')
}

const purchaseMoney = new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2,
})

function ProductPreviewList({ products, mode = 'sale' }: { products: AssistantProductPreview[]; mode?: 'purchase' | 'sale' }) {
  const money = mode === 'purchase' ? purchaseMoney.format : formatCurrency
  return (
    <div className={styles.productPreviews}>
      {products.map((product) => {
        const imageUrl = resolveProductImageUrl(product.imageUrl ? [product.imageUrl] : null)
        const roundedPurchaseCost = mode === 'purchase' && product.quantity && product.lineTotal != null &&
          Math.round(product.price * 100) * product.quantity !== Math.round(product.lineTotal * 100)
        return (
          <article className={styles.productPreview} key={product.id}>
            <div className={styles.productPreviewImage}>{imageUrl ? <img alt="" src={imageUrl} /> : <Package aria-hidden="true" />}</div>
            <div className={styles.productPreviewContent}>
              <strong>{product.name}</strong>
              <span>
                {product.quantity ? `${product.quantity} × ${money(product.price)}${roundedPurchaseCost ? ' costo promedio por unidad' : mode === 'purchase' ? ' costo unitario' : ''}` : money(product.price)}
              </span>
              <small>{product.quantity ? `Subtotal ${money(product.lineTotal ?? product.price * product.quantity)}` : `${product.stock} disponibles`}</small>
            </div>
          </article>
        )
      })}
    </div>
  )
}

const initialMessages: AssistantMessage[] = [
  {
    id: 'welcome',
    role: 'assistant',
    text: 'Hola. Puedo consultar tu inventario y preparar ventas o compras. Puedes escribir la compra o adjuntar una foto de la factura. Te mostraré el resumen para confirmar antes de guardarlo.',
  },
]

const quickQuestions = [
  '¿Cuánto vendí y cobré hoy?',
  '¿Qué productos están agotados?',
  '¿Cuáles tienen stock bajo?',
  'Stock de comida para perro',
]

function readImagePreview(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function ExperienceCenter({ assistantEnabled = true }: { assistantEnabled?: boolean }) {
  const role = useAuthSessionStore((state) => state.user?.role)
  const canSell = Boolean(role && role !== 'ACCOUNTANT')
  const canManageInventory = isTeamManagementRole(role)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const quickActionsId = useId()
  const quickActionsToggle = useRef<HTMLButtonElement>(null)
  const [quickActionsOpen, setQuickActionsOpen] = useState(false)
  useEffect(() => setQuickActionsOpen(false), [location.pathname])

  const [activeView, setActiveView] = useState<CenterView>(null)
  const [question, setQuestion] = useState('')
  const [hasVoiceDraft, setHasVoiceDraft] = useState(false)
  const voiceDraftRef = useRef<HTMLTextAreaElement>(null)
  const [messages, setMessages] = useState<AssistantMessage[]>(initialMessages)
  const [isAssistantThinking, setAssistantThinking] = useState(false)
  const [isAnalyzingInvoice, setAnalyzingInvoice] = useState(false)
  const [isAnalyzingProduct, setAnalyzingProduct] = useState(false)
  const [isCameraMenuOpen, setCameraMenuOpen] = useState(false)
  const assistantRequestInFlight = useRef(false)
  const invoiceInputRef = useRef<HTMLInputElement>(null)
  const productPhotoInputRef = useRef<HTMLInputElement>(null)
  const conversationEndRef = useRef<HTMLDivElement>(null)
  const summaryQuery = useDashboardSummaryQuery()
  const summary = summaryQuery.data
  const hasAssistantConversation = messages.length > 1
  const audio = useAssistantAudio(assistantEnabled && activeView === 'assistant', (text) => {
    setQuestion((draft) => [draft.trim(), text].filter(Boolean).join(' '))
    setHasVoiceDraft(true)
  })
  const audioBusy = audio.status !== 'idle'
  const assistantBusy = isAssistantThinking || audioBusy
  const questionTooLong = question.length > maxAssistantMessageLength

  useEffect(() => {
    if (hasVoiceDraft && !audioBusy && activeView === 'assistant') voiceDraftRef.current?.focus()
  }, [activeView, audioBusy, hasVoiceDraft])

  useEffect(() => {
    if (activeView !== 'assistant') return
    if (!hasAssistantConversation && !isAssistantThinking) return

    conversationEndRef.current?.scrollIntoView({
      behavior: isAssistantThinking ? 'smooth' : 'auto',
      block: 'end',
    })
  }, [activeView, hasAssistantConversation, isAssistantThinking, messages])

  const activityItems = useMemo<ActivityItem[]>(() => {
    if (!summary) return []

    const items: ActivityItem[] = []

    if (summary.activeProductsCount === 0) {
      items.push({
        actionLabel: 'Crear producto',
        description: 'Necesitas al menos un producto activo para comenzar a vender.',
        icon: <PackagePlus aria-hidden="true" />,
        id: 'products-empty',
        path: `${routePaths.products}?mode=create&tab=basic`,
        title: 'Configura tu catálogo',
        tone: 'info',
      })
    }

    if (canManageInventory && summary.lowStockAlerts.length > 0) {
      items.push({
        actionLabel: 'Revisar stock',
        description: `${summary.lowStockAlerts.length} producto${summary.lowStockAlerts.length === 1 ? '' : 's'} necesita${summary.lowStockAlerts.length === 1 ? '' : 'n'} reposición o ajuste.`,
        icon: <TriangleAlert aria-hidden="true" />,
        id: 'low-stock',
        path: routePaths.inventory,
        title: 'Inventario requiere atención',
        tone: 'warning',
      })
    }

    if (canSell && summary.salesToday === 0 && summary.activeProductsCount > 0) {
      items.push({
        actionLabel: 'Registrar venta',
        description: 'Todavía no hay ventas registradas para el día de hoy.',
        icon: <ShoppingCart aria-hidden="true" />,
        id: 'sales-today',
        path: routePaths.salesNew,
        title: 'Comienza la operación del día',
        tone: 'info',
      })
    }

    if (canManageCustomerRecords(role) && summary.customersCount === 0) {
      items.push({
        actionLabel: 'Crear cliente',
        description: 'Registrar clientes te permitirá llevar cartera e historial de compras.',
        icon: <UserRoundPlus aria-hidden="true" />,
        id: 'customers-empty',
        path: routePaths.customers,
        title: 'Construye tu base de clientes',
        tone: 'info',
      })
    }

    if (items.length === 0) {
      items.push({
        actionLabel: 'Ver resumen',
        description: 'No encontramos alertas prioritarias en este momento.',
        icon: <CheckCircle2 aria-hidden="true" />,
        id: 'all-clear',
        path: routePaths.dashboard,
        title: 'Tu operación está al día',
        tone: 'success',
      })
    }

    return items
  }, [summary, canManageInventory, canSell, role])

  const priorityCount = activityItems.filter((item) => item.tone !== 'success').length
  const isSalesWorkspace = location.pathname === routePaths.salesNew

  function navigateFromCenter(path: string) {
    setActiveView(null)
    if (location.pathname === path) return
    navigate(path)
  }

  async function askAssistant(rawQuestion: string) {
    const trimmedQuestion = rawQuestion.trim()
    if (!trimmedQuestion || trimmedQuestion.length > maxAssistantMessageLength || assistantBusy || assistantRequestInFlight.current) return
    assistantRequestInFlight.current = true

    const timestamp = Date.now()
    const history = messages
      .filter((message) => message.id !== 'welcome')
      .slice(-12)
      .map((message) => ({ role: message.role, content: message.text.slice(0, maxAssistantMessageLength) }))

    setMessages((currentMessages) => [...currentMessages, { id: `user-${timestamp}`, role: 'user', text: trimmedQuestion }])
    setQuestion('')
    setHasVoiceDraft(false)
    setAssistantThinking(true)

    try {
      const response = await sendAssistantMessage({
        message: trimmedQuestion,
        history,
      })
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-${timestamp}`,
          role: 'assistant',
          text: response.message,
          action: response.action ? { ...response.action, status: 'pending' } : undefined,
          products: response.products,
        },
      ])
    } catch (error) {
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-error-${timestamp}`,
          role: 'assistant',
          text: getApiErrorMessage(error, 'No pude consultar la información en este momento. Intenta nuevamente.'),
        },
      ])
    } finally {
      assistantRequestInFlight.current = false
      setAssistantThinking(false)
    }
  }

  async function handleInvoiceSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || assistantBusy) return

    const timestamp = Date.now()
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-invoice-error-${timestamp}`,
          role: 'assistant',
          text: 'La factura debe ser una foto JPG, PNG o WEBP.',
        },
      ])
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-invoice-error-${timestamp}`,
          role: 'assistant',
          text: 'La foto de la factura debe pesar máximo 5 MB.',
        },
      ])
      return
    }

    setAssistantThinking(true)
    setAnalyzingInvoice(true)
    try {
      const previewUrl = await readImagePreview(file)
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `user-invoice-${timestamp}`,
          role: 'user',
          text: 'Registrar esta factura de compra',
          attachment: { name: file.name, previewUrl },
        },
      ])

      const response = await analyzePurchaseInvoice(file)
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-invoice-${timestamp}`,
          role: 'assistant',
          text: response.message,
          action: response.action ? { ...response.action, status: 'pending' } : undefined,
          products: response.products,
        },
      ])
    } catch (error) {
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-invoice-error-${timestamp}`,
          role: 'assistant',
          text: getApiErrorMessage(error, 'No pude leer la factura. Toma una foto completa y nítida e intenta nuevamente.'),
        },
      ])
    } finally {
      setAnalyzingInvoice(false)
      setAssistantThinking(false)
    }
  }

  async function handleProductPhotoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    setCameraMenuOpen(false)
    if (!file || assistantBusy) return

    const timestamp = Date.now()
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessages((currentMessages) => [
        ...currentMessages,
        { id: `assistant-product-photo-error-${timestamp}`, role: 'assistant', text: 'La foto del producto debe ser JPG, PNG o WEBP.' },
      ])
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessages((currentMessages) => [
        ...currentMessages,
        { id: `assistant-product-photo-error-${timestamp}`, role: 'assistant', text: 'La foto del producto debe pesar máximo 5 MB.' },
      ])
      return
    }

    const instructions = question.trim()
    setQuestion('')
    setAssistantThinking(true)
    setAnalyzingProduct(true)
    try {
      const previewUrl = await readImagePreview(file)
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `user-product-photo-${timestamp}`,
          role: 'user',
          text: instructions || 'Crear producto desde esta foto',
          attachment: { name: file.name, previewUrl },
        },
      ])
      const response = await analyzeProductPhoto(file, instructions)
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-product-photo-${timestamp}`,
          role: 'assistant',
          text: response.message,
          action: response.action ? { ...response.action, status: 'pending' } : undefined,
          products: response.products,
        },
      ])
    } catch (error) {
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          id: `assistant-product-photo-error-${timestamp}`,
          role: 'assistant',
          text: getApiErrorMessage(error, 'No pude analizar la foto del producto. Toma una foto frontal y vuelve a intentarlo.'),
        },
      ])
    } finally {
      setAnalyzingProduct(false)
      setAssistantThinking(false)
    }
  }

  async function submitAssistantAction(messageId: string, action: NonNullable<AssistantMessage['action']>) {
    const review = action.status === 'review'
    if (assistantBusy || assistantRequestInFlight.current || (!review && action.status !== 'pending')) return
    assistantRequestInFlight.current = true

    setAssistantThinking(true)
    setMessages((currentMessages) =>
      currentMessages.map((message) =>
        message.id === messageId && message.action
          ? {
              ...message,
              action: { ...message.action, status: review ? 'reviewing' : 'executing', error: undefined },
            }
          : message,
      ),
    )

    try {
      if (review) {
        const response = await reviewExpiredAssistantPurchase(action.token)
        const renewedAction = response.action
        if (!renewedAction) throw new Error('No pude volver a preparar la compra.')
        setMessages((currentMessages) => currentMessages.map((message) =>
          message.id === messageId
            ? { ...message, text: response.message, action: { ...renewedAction, status: 'pending' } }
            : message,
        ))
        return
      }

      const response = await confirmAssistantAction(action.token)
      setMessages((currentMessages) => [
        ...currentMessages.map((message) =>
          message.id === messageId && message.action
            ? {
                ...message,
                action: { ...message.action, status: 'completed' as const },
              }
            : message,
        ),
        {
          id: `assistant-confirmed-${Date.now()}`,
          role: 'assistant',
          text: response.message,
        },
      ])
      void queryClient.invalidateQueries()
    } catch (error) {
      const apiError = normalizeApiError(error, 'No pude completar el cambio. Revisa los datos e intenta nuevamente.')
      const unavailable = apiError.code === 'ASSISTANT_ACTION_UNAVAILABLE' ||
        apiError.status === 403 || /la confirmación venció/i.test(apiError.userMessage)
      const needsReview = apiError.code === 'ASSISTANT_PURCHASE_REVIEW_REQUIRED'
      const status = needsReview ? 'review' : unavailable ? 'unavailable' : review ? 'review' : 'pending'
      const messageText = unavailable && action.kind === 'CREATE_PURCHASE' && apiError.status !== 403
        ? 'Esta tarjeta ya no está disponible. Revisa en Movimientos si la compra quedó registrada antes de volver a solicitarla.'
        : apiError.userMessage
      setMessages((currentMessages) =>
        currentMessages.map((message) =>
          message.id === messageId && message.action
            ? {
                ...message,
                action: { ...message.action, status, error: messageText },
              }
            : message,
        ),
      )
    } finally {
      assistantRequestInFlight.current = false
      setAssistantThinking(false)
    }
  }

  function cancelAction(messageId: string) {
    setMessages((currentMessages) =>
      currentMessages.map((message) =>
        message.id === messageId && message.action
          ? {
              ...message,
              action: { ...message.action, status: 'cancelled', error: undefined },
            }
          : message,
      ),
    )
  }

  function getActionIcon(action: AssistantPendingAction) {
    if (action.kind === 'CREATE_PRODUCT') {
      return <PackagePlus aria-hidden="true" />
    }
    if (action.kind === 'UPDATE_PRODUCT') {
      return <Pencil aria-hidden="true" />
    }
    if (
      action.kind === 'CREATE_SALE' ||
      action.kind === 'COMPLETE_HELD_SALE'
    ) {
      return <ShoppingCart aria-hidden="true" />
    }
    if (action.kind === 'HOLD_SALE') {
      return <Clock3 aria-hidden="true" />
    }
    if (action.kind === 'CREATE_PURCHASE') {
      return <ReceiptText aria-hidden="true" />
    }
    if (action.kind === 'REGISTER_RECEIVABLE_PAYMENT') {
      return <HandCoins aria-hidden="true" />
    }
    if (action.kind === 'TRANSFER_CASH_BALANCE') {
      return <RefreshCw aria-hidden="true" />
    }
    if (
      action.kind === 'CREATE_CUSTOMER' ||
      action.kind === 'UPDATE_CUSTOMER'
    ) {
      return <ContactRound aria-hidden="true" />
    }
    if (
      action.kind === 'CREATE_SUPPLIER' ||
      action.kind === 'UPDATE_SUPPLIER'
    ) {
      return <Truck aria-hidden="true" />
    }
    if (
      action.kind === 'CREATE_EMPLOYEE' ||
      action.kind === 'CREATE_USER' ||
      action.kind === 'UPDATE_TEAM_MEMBER'
    ) {
      return <UserCog aria-hidden="true" />
    }
    return <Trash2 aria-hidden="true" />
  }

  function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void askAssistant(question)
  }

  return (
    <>
      {!isSalesWorkspace ? (
        <div
          className={styles.launchers}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !quickActionsOpen) return
            event.stopPropagation()
            setQuickActionsOpen(false)
            quickActionsToggle.current?.focus()
          }}
        >
          <button
            aria-label="Accesos rápidos"
            aria-controls={quickActionsId}
            aria-expanded={quickActionsOpen}
            className={joinClassNames(styles.launcher, styles.quickActionsToggle)}
            ref={quickActionsToggle}
            type="button"
            onClick={() => setQuickActionsOpen((open) => !open)}
          >
            {quickActionsOpen ? <X aria-hidden="true" /> : <Ellipsis aria-hidden="true" />}
            {!quickActionsOpen && priorityCount > 0 ? <span aria-hidden="true">{Math.min(priorityCount, 9)}</span> : null}
          </button>
          <div className={styles.launcherOptions} data-open={quickActionsOpen} id={quickActionsId}>
            {canSell ? (<button
              aria-label="Registrar una nueva venta"
              data-label="Nueva venta"
              className={joinClassNames(styles.launcher, styles.saleLauncher)}
              type="button"
              onClick={() => navigate(routePaths.salesNew)}
            >
              <ShoppingCart aria-hidden="true" />
            </button>) : null}
            <button
              aria-expanded={activeView === 'activity'}
              aria-label="Abrir centro de actividad"
              data-label="Actividad"
              className={joinClassNames(styles.launcher, styles.activityLauncher)}
              type="button"
              onClick={() => setActiveView('activity')}
            >
              <Bell aria-hidden="true" />
              {priorityCount > 0 ? <span>{Math.min(priorityCount, 9)}</span> : null}
            </button>
            {assistantEnabled ? <button
              aria-expanded={activeView === 'assistant'}
              aria-label="Abrir asistente de ayuda"
              data-label="Asistente"
              className={joinClassNames(styles.launcher, styles.helpLauncher)}
              type="button"
              onClick={() => setActiveView('assistant')}
            >
              <MessageCircleMore aria-hidden="true" />
            </button> : null}
          </div>
        </div>
      ) : null}

      <AppDrawer
        description="Prioridades calculadas con la información actual de tu negocio."
        isOpen={activeView === 'activity'}
        size="md"
        title="Centro de actividad"
        titleAccessory={
          <span className={styles.drawerTitleIcon}>
            <Bell aria-hidden="true" />
          </span>
        }
        onClose={() => setActiveView(null)}
      >
        <div className={styles.activityHeader}>
          <div>
            <span>Acciones pendientes</span>
            <strong>{priorityCount}</strong>
          </div>
          <AppButton
            isLoading={summaryQuery.isFetching}
            loadingLabel="Actualizando"
            size="sm"
            startIcon={<RefreshCw aria-hidden="true" />}
            type="button"
            variant="secondary"
            onClick={() => void summaryQuery.refetch()}
          >
            Actualizar
          </AppButton>
        </div>

        {summaryQuery.isError ? (
          <div className={styles.activityError}>
            <TriangleAlert aria-hidden="true" />
            <div>
              <strong>No pudimos actualizar las prioridades</strong>
              <span>Revisa tu conexión e intenta nuevamente.</span>
            </div>
          </div>
        ) : (
          <div className={styles.activityList}>
            {activityItems.map((item) => (
              <article className={joinClassNames(styles.activityItem, styles[item.tone])} key={item.id}>
                <span className={styles.activityIcon}>{item.icon}</span>
                <div>
                  <strong>{item.title}</strong>
                  <p>{item.description}</p>
                  <AppButton
                    className={styles.activityAction}
                    endIcon={<ArrowRight aria-hidden="true" size={15} />}
                    size="sm"
                    type="button"
                    variant="link"
                    onClick={() => navigateFromCenter(item.path)}
                  >
                    {item.actionLabel}
                  </AppButton>
                </div>
              </article>
            ))}
          </div>
        )}
      </AppDrawer>

      <AppDrawer
        bodyClassName={styles.assistantBody}
        description="Consulta productos, prepara ventas y registra compras por texto o con una foto."
        footerClassName={styles.assistantFooter}
        isOpen={assistantEnabled && activeView === 'assistant'}
        panelClassName={styles.assistantPanel}
        size="md"
        title="Asistente CashGo"
        titleAccessory={
          <span className={styles.drawerTitleIcon}>
            <Bot aria-hidden="true" />
          </span>
        }
        footer={
          <form className={styles.assistantForm} onSubmit={submitQuestion}>
            {audioBusy || audio.error || hasVoiceDraft ? (
              <div className={styles.voiceNotice}>
                {audio.error ? <span role="alert">{audio.error}</span> : null}
                <span role="status">
                  {audio.status === 'requesting' ? 'Esperando permiso del micrófono…' :
                    audio.status === 'recording' ? `Grabando · máximo ${assistantRecordingSeconds} s` :
                    audio.status === 'transcribing' ? 'Transcribiendo audio…' :
                    questionTooLong ? `Acorta el texto a ${maxAssistantMessageLength} caracteres.` :
                    hasVoiceDraft ? 'Revisa el texto antes de enviarlo.' : ''}
                </span>
                {audioBusy ? <button type="button" onClick={audio.cancel}>Cancelar audio</button> : null}
              </div>
            ) : null}
            <input
              ref={invoiceInputRef}
              accept="image/jpeg,image/png,image/webp"
              aria-label="Seleccionar foto de factura"
              className={styles.hiddenFileInput}
              type="file"
              onChange={(event) => void handleInvoiceSelected(event)}
            />
            <input
              ref={productPhotoInputRef}
              accept="image/jpeg,image/png,image/webp"
              aria-label="Seleccionar foto de producto"
              className={styles.hiddenFileInput}
              type="file"
              onChange={(event) => void handleProductPhotoSelected(event)}
            />
            {canManageInventory ? (<div className={styles.cameraMenuAnchor}>
              <AppButton
                aria-expanded={isCameraMenuOpen}
                aria-label="Adjuntar una foto"
                disabled={assistantBusy}
                iconOnly
                startIcon={<Camera aria-hidden="true" />}
                type="button"
                variant="secondary"
                onClick={() => setCameraMenuOpen((isOpen) => !isOpen)}
              />
              {isCameraMenuOpen ? (
                <div className={styles.cameraMenu} role="menu">
                  <button role="menuitem" type="button" onClick={() => productPhotoInputRef.current?.click()}>
                    <PackagePlus aria-hidden="true" />
                    <span><strong>Foto de producto</strong><small>Crear producto con imagen</small></span>
                  </button>
                  <button role="menuitem" type="button" onClick={() => invoiceInputRef.current?.click()}>
                    <ReceiptText aria-hidden="true" />
                    <span><strong>Factura de compra</strong><small>Registrar compra e inventario</small></span>
                  </button>
                </div>
              ) : null}
            </div>) : null}
            <AppButton
              aria-label={audio.status === 'recording' ? 'Detener y transcribir' : 'Grabar audio'}
              disabled={isAssistantThinking || (audioBusy && audio.status !== 'recording')}
              iconOnly
              startIcon={audio.status === 'recording' ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
              type="button"
              variant={audio.status === 'recording' ? 'danger' : 'secondary'}
              onClick={() => {
                setCameraMenuOpen(false)
                if (audio.status === 'recording') audio.stop()
                else void audio.start()
              }}
            />
            {hasVoiceDraft ? (
              <textarea aria-label="Escribe tu pregunta" disabled={assistantBusy} ref={voiceDraftRef}
                rows={3} value={question} onChange={(event) => setQuestion(event.target.value)} />
            ) : (
              <input aria-label="Escribe tu pregunta" disabled={assistantBusy} maxLength={maxAssistantMessageLength}
                placeholder="Ej: ¿Cuánta comida para perro hay?" value={question}
                onChange={(event) => setQuestion(event.target.value)} />
            )}
            <AppButton
              aria-label="Enviar pregunta"
              disabled={!question.trim() || questionTooLong || assistantBusy}
              iconOnly
              isLoading={isAssistantThinking}
              loadingLabel="Consultando"
              startIcon={<Send aria-hidden="true" />}
              type="submit"
            />
          </form>
        }
        onClose={() => setActiveView(null)}
      >
        {!hasAssistantConversation ? (
          <div className={styles.assistantIntro}>
            <div className={styles.assistantStatus}>
              <span>
                <CircleHelp aria-hidden="true" />
              </span>
              <div>
                <strong>Asistente con confirmación</strong>
                <p>Consulta datos y prepara cambios. Nada se modifica hasta que confirmes.</p>
              </div>
            </div>

            <div className={styles.quickQuestions}>
              <button className={styles.invoiceQuickAction} disabled={assistantBusy} type="button" onClick={() => productPhotoInputRef.current?.click()}>
                <PackagePlus aria-hidden="true" />
                Crear producto con foto
              </button>
              <button className={styles.invoiceQuickAction} disabled={assistantBusy} type="button" onClick={() => invoiceInputRef.current?.click()}>
                <Camera aria-hidden="true" />
                Registrar compra con foto
              </button>
              {quickQuestions.map((quickQuestion) => (
                <button disabled={assistantBusy} key={quickQuestion} type="button" onClick={() => void askAssistant(quickQuestion)}>
                  {quickQuestion}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className={styles.conversation} aria-live="polite">
          {messages.map((message) => (
            <div className={styles.messageGroup} key={message.id}>
              <div className={joinClassNames(styles.message, styles[message.role])}>
                {message.role === 'assistant' ? <Bot aria-hidden="true" /> : null}
                <p>{cleanAssistantText(message.text)}</p>
              </div>
              {message.attachment ? (
                <figure className={styles.invoiceAttachment}>
                  <img alt={`Factura ${message.attachment.name}`} src={message.attachment.previewUrl} />
                  <figcaption>
                    <ReceiptText aria-hidden="true" />
                    <span>{message.attachment.name}</span>
                  </figcaption>
                </figure>
              ) : null}
              {message.products?.length ? <ProductPreviewList products={message.products} /> : null}
              {message.action ? (
                <article className={joinClassNames(styles.actionCard, message.action.tone === 'danger' ? styles.actionDanger : undefined)}>
                  <header>
                    <span>{getActionIcon(message.action)}</span>
                    <div>
                      <strong>{message.action.title}</strong>
                      <p>{message.action.description}</p>
                    </div>
                  </header>
                  <dl>
                    {message.action.details.map((detail) => (
                      <div key={detail.label}>
                        <dt>{detail.label}</dt>
                        <dd>{detail.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {message.action.products?.length ? (
                    <ProductPreviewList mode={message.action.kind === 'CREATE_PURCHASE' ? 'purchase' : 'sale'} products={message.action.products} />
                  ) : null}
                  {message.action.error ? (
                    <p className={styles.actionError} role="status">{message.action.error}</p>
                  ) : null}
                  {message.action.status !== 'completed' && message.action.status !== 'cancelled' && message.action.status !== 'unavailable' ? (
                    <footer>
                      <AppButton
                        disabled={message.action.status === 'executing' || message.action.status === 'reviewing'}
                        size="sm"
                        startIcon={<X aria-hidden="true" />}
                        type="button"
                        variant="secondary"
                        onClick={() => cancelAction(message.id)}
                      >
                        Cancelar
                      </AppButton>
                      <AppButton
                        disabled={audioBusy}
                        isLoading={message.action.status === 'executing' || message.action.status === 'reviewing'}
                        loadingLabel="Procesando"
                        size="sm"
                        startIcon={message.action.tone === 'danger' ? <Trash2 aria-hidden="true" /> : <Check aria-hidden="true" />}
                        type="button"
                        variant={message.action.tone === 'danger' ? 'danger' : 'primary'}
                        onClick={() => message.action && void submitAssistantAction(message.id, message.action)}
                      >
                        {message.action.status === 'review' || message.action.status === 'reviewing' ? 'Volver a revisar' : message.action.confirmLabel}
                      </AppButton>
                    </footer>
                  ) : (
                    <div className={joinClassNames(styles.actionStatus, message.action.status === 'completed' ? styles.actionCompleted : styles.actionCancelled)}>
                      {message.action.status === 'completed' ? <CheckCircle2 aria-hidden="true" /> : <X aria-hidden="true" />}
                      {message.action.status === 'completed' ? 'Cambio realizado' : message.action.status === 'unavailable' ? 'Confirmación no disponible' : 'Acción cancelada'}
                    </div>
                  )}
                </article>
              ) : null}
            </div>
          ))}
          {isAssistantThinking ? (
            <div className={joinClassNames(styles.message, styles.assistant)}>
              <Bot aria-hidden="true" />
              <p className={styles.thinkingMessage}>
                <LoaderCircle aria-hidden="true" />
                {isAnalyzingProduct ? 'Analizando la foto del producto…' : isAnalyzingInvoice ? 'Leyendo la factura y buscando productos…' : 'Consultando tu negocio…'}
              </p>
            </div>
          ) : null}
          <div aria-hidden="true" className={styles.conversationEnd} ref={conversationEndRef} />
        </div>
      </AppDrawer>
    </>
  )
}
