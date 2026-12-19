import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Bell, Check, CheckCircle2, PackagePlus, RefreshCw, ShoppingCart, TriangleAlert, UserRoundPlus, Volume2, VolumeX } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { useDashboardSummaryQuery } from '@/modules/dashboard/hooks/use-dashboard-summary-query'
import { routePaths } from '@/routes/route-paths'
import { AppButton } from '@/shared/components/ui/AppButton'
import { AppDrawer } from '@/shared/components/ui/AppDrawer'
import { canManageCustomerRecords, isTeamManagementRole } from '@/shared/constants/user-roles'
import { playWorkspaceSound, prepareWorkspaceSound, useWorkspaceSound } from '@/shared/hooks/use-workspace-sound'
import { getJson, postJson } from '@/shared/services/api-client'
import { joinClassNames } from '@/shared/utils/join-class-names'
import styles from './ExperienceCenter.module.css'
import notificationStyles from './BusinessNotificationsCenter.module.css'

type Notice = { id: number; kind: 'success' | 'warning' | 'danger' | 'info'; title: string; message: string; createdAt: string; readAt: string | null }
type NoticeResponse = { items: Notice[]; unread: number }

function readCursor(key: string) {
  try { return Number(window.localStorage.getItem(key)) || 0 } catch { return 0 }
}

function useArrivalSound(key: string, notices: Notice[] | undefined, stockIds: string[] | undefined, enabled: boolean) {
  const lastSeen = useRef(readCursor(key))
  const previousStock = useRef<Set<string>>()
  const pendingSound = useRef(false)
  const interacted = useRef(typeof navigator !== 'undefined' && Boolean(navigator.userActivation?.hasBeenActive))
  useEffect(() => {
    function unlock() {
      interacted.current = true
      prepareWorkspaceSound()
      if (pendingSound.current) {
        pendingSound.current = false
        if (enabled) playWorkspaceSound('notification')
      }
    }
    document.addEventListener('pointerdown', unlock, true)
    document.addEventListener('keydown', unlock, true)
    return () => {
      document.removeEventListener('pointerdown', unlock, true)
      document.removeEventListener('keydown', unlock, true)
    }
  }, [enabled])

  useEffect(() => {
    let arrived = false
    if (notices) {
      // Persist the highest ID so refreshing the page never replays an old alert.
      const latest = Math.max(lastSeen.current, readCursor(key))
      arrived = notices.some((notice) => notice.id > latest && !notice.readAt)
      lastSeen.current = Math.max(latest, ...notices.map((notice) => notice.id))
      try { window.localStorage.setItem(key, String(lastSeen.current)) } catch { /* works for this session */ }
    }
    if (stockIds) {
      if (previousStock.current && stockIds.some((id) => !previousStock.current?.has(id))) arrived = true
      previousStock.current = new Set(stockIds)
    }
    if (!enabled) { pendingSound.current = false; return }
    if (arrived) {
      if (interacted.current || navigator.userActivation?.hasBeenActive) playWorkspaceSound('notification')
      else pendingSound.current = true
    }
  }, [enabled, key, notices, stockIds])
}

export function BusinessNotificationsCenter({ showOperational }: { showOperational: boolean }) {
  const user = useAuthSessionStore((state) => state.user)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const { soundEnabled, toggleSound } = useWorkspaceSound()
  const queryKey = ['business-notifications', user?.id, user?.businessId]
  const notices = useQuery({ queryKey, queryFn: () => getJson<NoticeResponse>('/auth/business-notifications'), enabled: Boolean(user), refetchInterval: 20_000, refetchOnWindowFocus: true })
  const summaryQuery = useDashboardSummaryQuery({ enabled: showOperational, refetchInterval: showOperational ? 30_000 : undefined })
  const summary = showOperational ? summaryQuery.data : undefined
  const readNotice = useMutation({ mutationFn: (id?: number) => postJson<{ success: boolean }, Record<string, never>>(id === undefined ? '/auth/business-notifications/read-all' : `/auth/business-notifications/${id}/read`, {}), onSuccess: (_, id) => {
    queryClient.setQueryData<NoticeResponse>(queryKey, (current) => {
      if (!current) return current
      const now = new Date().toISOString()
      const readCount = current.items.filter((item) => !item.readAt && (id === undefined || item.id === id)).length
      return { items: current.items.map((item) => item.readAt || (id !== undefined && item.id !== id) ? item : { ...item, readAt: now }), unread: id === undefined ? 0 : Math.max(0, current.unread - readCount) }
    })
    void queryClient.invalidateQueries({ queryKey })
  } })
  const stockIds = summary && isTeamManagementRole(user?.role) ? summary.lowStockAlerts.map((item) => item.productId) : undefined
  useArrivalSound(`cashgo-notices:${user?.id}:${user?.businessId}`, notices.data?.items, stockIds, soundEnabled)
  const unread = notices.data?.unread ?? 0
  const activity = []
  if (summary) {
    if (summary.activeProductsCount === 0) activity.push({ id: 'products', title: 'Configura tu catálogo', description: 'Necesitas al menos un producto activo para comenzar a vender.', label: 'Crear producto', path: `${routePaths.products}?mode=create&tab=basic`, icon: PackagePlus })
    if (isTeamManagementRole(user?.role) && summary.lowStockAlerts.length > 0) activity.push({ id: 'stock', title: 'Inventario requiere atención', description: `${summary.lowStockAlerts.length} productos necesitan reposición o ajuste.`, label: 'Revisar stock', path: routePaths.inventory, icon: TriangleAlert })
    if (user?.role !== 'ACCOUNTANT' && summary.salesToday === 0 && summary.activeProductsCount > 0) activity.push({ id: 'sales', title: 'Comienza la operación del día', description: 'Todavía no hay ventas registradas para hoy.', label: 'Registrar venta', path: routePaths.salesNew, icon: ShoppingCart })
    if (canManageCustomerRecords(user?.role) && summary.customersCount === 0) activity.push({ id: 'customers', title: 'Construye tu base de clientes', description: 'Registra clientes para llevar cartera e historial de compras.', label: 'Crear cliente', path: routePaths.customers, icon: UserRoundPlus })
  }
  function goTo(path: string) { setOpen(false); navigate(path) }

  return <>
    <button className={notificationStyles.bell} type="button" aria-label={`Notificaciones${unread ? `, ${unread} sin leer` : ''}`} aria-expanded={open} onClick={() => { setOpen(true); void notices.refetch() }}>
      <Bell aria-hidden="true" />{unread > 0 ? <span className={notificationStyles.badge}>{unread > 99 ? '99+' : unread}</span> : null}
    </button>
    <AppDrawer description="Avisos de tu suscripción, facturación y operación." isOpen={open} size="md" title="Notificaciones" titleAccessory={<span className={styles.drawerTitleIcon}><Bell aria-hidden="true" /></span>} onClose={() => setOpen(false)}>
      <div className={notificationStyles.toolbar}>
        <strong>{unread} sin leer</strong>
        <div className={notificationStyles.controls}>
          <AppButton size="sm" variant="secondary" iconOnly aria-label={soundEnabled ? 'Silenciar sonidos de CashGo' : 'Activar sonidos de CashGo'} title={soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'} startIcon={soundEnabled ? <Volume2 /> : <VolumeX />} onClick={toggleSound} />
          <AppButton size="sm" variant="secondary" iconOnly aria-label="Actualizar notificaciones" startIcon={<RefreshCw />} isLoading={notices.isFetching || (showOperational && summaryQuery.isFetching)} onClick={() => { void notices.refetch(); if (showOperational) void summaryQuery.refetch() }} />
          <AppButton size="sm" variant="secondary" disabled={!unread || readNotice.isPending} onClick={() => readNotice.mutate(undefined)} startIcon={<Check />}>Leer todo</AppButton>
        </div>
      </div>
      {notices.isError ? <p className={styles.activityError} role="alert">No pudimos actualizar las notificaciones.</p> : null}
      {readNotice.isError ? <p className={styles.activityError} role="alert">No pudimos marcar las notificaciones como leídas. Intenta nuevamente.</p> : null}
      {notices.isLoading ? <p className={notificationStyles.muted} role="status">Cargando notificaciones…</p> : null}
      <div className={styles.activityList}>
        {notices.data?.items.map((notice) => <article key={notice.id} className={joinClassNames(styles.activityItem, styles[notice.kind], !notice.readAt && notificationStyles.unread)}>
          <span className={styles.activityIcon}>{notice.kind === 'success' ? <CheckCircle2 /> : notice.kind === 'danger' || notice.kind === 'warning' ? <TriangleAlert /> : <Bell />}</span>
          <div><div className={notificationStyles.noticeHeading}><strong>{notice.title}</strong>{!notice.readAt ? <span className={notificationStyles.unreadDot} aria-label="Sin leer" /> : null}</div><p>{notice.message}</p><small className={notificationStyles.muted}>{new Date(notice.createdAt).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}</small>
            <div className={notificationStyles.noticeActions}><AppButton size="sm" variant="link" endIcon={<ArrowRight size={15} />} onClick={() => { if (!notice.readAt) readNotice.mutate(notice.id); goTo(routePaths.plans) }}>Ver mi plan</AppButton>{!notice.readAt ? <AppButton size="sm" variant="link" disabled={readNotice.isPending} onClick={() => readNotice.mutate(notice.id)}>Marcar leída</AppButton> : null}</div>
          </div>
        </article>)}
        {!notices.isLoading && !notices.isError && !notices.data?.items.length ? <p className={notificationStyles.empty}><CheckCircle2 size={21} aria-hidden="true" /> No hay notificaciones nuevas.</p> : null}
      </div>
      {activity.length > 0 ? <section className={notificationStyles.operational}><h3>Actividad del negocio</h3><div className={styles.activityList}>{activity.map(({ id, title, description, label, path, icon: Icon }) => <article key={id} className={styles.activityItem}><span className={styles.activityIcon}><Icon aria-hidden="true" /></span><div><strong>{title}</strong><p>{description}</p><AppButton size="sm" variant="link" onClick={() => goTo(path)} endIcon={<ArrowRight size={15} />}>{label}</AppButton></div></article>)}</div></section> : null}
    </AppDrawer>
  </>
}
