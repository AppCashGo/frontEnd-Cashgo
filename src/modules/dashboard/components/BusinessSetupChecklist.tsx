import { ArrowUpRight, Check, PackagePlus, ReceiptText, Store } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { SalesBusinessMark } from '@/modules/sales/components/SalesVisuals'
import { ConfirmationArtwork } from '@/shared/components/ui/ConfirmationArtwork'
import { useToast } from '@/shared/hooks/use-toast'
import type { BusinessSetupProgress } from '@/shared/types/business-setup-progress'
import { routePaths } from '@/routes/route-paths'
import styles from './BusinessSetupChecklist.module.css'

type BusinessSetupChecklistProps = {
  businessId: string
  businessName: string
  logoUrl?: string | null
  progress?: BusinessSetupProgress
}

export function BusinessSetupChecklist({
  businessId,
  businessName,
  logoUrl,
  progress,
}: BusinessSetupChecklistProps) {
  const { show } = useToast()
  const seenProgress = useRef<string | null>(null)
  const [newlyCompleted, setNewlyCompleted] = useState<string[]>([])

  const tasks = [
    {
      kind: 'inventory',
      complete: progress?.hasAddedProduct,
      description: 'Agrega un producto o importa tu catálogo desde Excel o CSV.',
      icon: <PackagePlus aria-hidden="true" />,
      label: 'Cargar productos',
      actions: [
        { label: 'Crear producto', path: `${routePaths.products}?mode=create&tab=basic` },
        { label: 'Carga masiva', path: `${routePaths.products}?mode=import` },
      ],
    },
    {
      kind: 'cash',
      complete: progress?.hasOpenedCashRegister,
      description: 'Ingresa el saldo inicial y abre tu primer turno.',
      icon: <Store aria-hidden="true" />,
      label: 'Abrir caja',
      actions: [{ label: 'Abrir caja', path: `${routePaths.cashRegister}?session=open` }],
    },
    {
      kind: 'payment',
      complete: progress?.hasRecordedSale,
      description: 'Agrega productos a la venta y registra el pago o el crédito.',
      icon: <ReceiptText aria-hidden="true" />,
      label: 'Registrar la primera venta',
      actions: [{ label: 'Nueva venta', path: routePaths.salesNew }],
    },
  ] as const
  const completed = tasks.filter((task) => task.complete).length
  const completedKinds = tasks.filter((task) => task.complete).map((task) => task.kind).join(',')
  const isComplete = completed === tasks.length
  const hasProgress = Boolean(progress)

  useEffect(() => {
    if (!hasProgress) return

    const storageKey = `cashgo:setup-celebration:${businessId}`
    let previous = seenProgress.current
    const completedSteps = completedKinds.split(',').filter(Boolean)
    const seenSteps = new Set(previous?.split(',').filter(Boolean))

    try {
      const stored = window.localStorage.getItem(storageKey)
      previous ??= stored
      stored?.split(',').filter(Boolean).forEach((kind) => seenSteps.add(kind))
    } catch {
      // In-memory tracking still works when storage is unavailable.
    }

    const added = completedSteps.filter((kind) => !seenSteps.has(kind))
    if (previous !== null && added.length === 0) return

    const next = [...seenSteps, ...added].join(',')
    seenProgress.current = next
    try {
      window.localStorage.setItem(storageKey, next)
    } catch {
      // The current session can still track completed steps.
    }

    if (previous === null) return
    setNewlyCompleted(added)

    if (isComplete && added.length > 0) {
      show({
        tone: 'success',
        title: '¡Tu negocio está listo!',
        message: `Completaste los primeros pasos de ${businessName}.`,
        illustration: (
          <span aria-hidden="true" className={styles.completionArtwork}>
            <ConfirmationArtwork kind="setup" />
            <span className={styles.completionLogo}><SalesBusinessMark logoUrl={logoUrl} /></span>
          </span>
        ),
      })
    }
  }, [businessId, businessName, completedKinds, hasProgress, isComplete, logoUrl, show])

  if (!progress || isComplete) return null

  return (
    <section className={styles.card} aria-labelledby="business-setup-title">
      <div className={styles.header}>
        <h2 id="business-setup-title">Primeros pasos</h2>
        <span aria-live="polite" className={styles.progressSummary}>
          {completed} de {tasks.length} completados
        </span>
      </div>
      <div
        aria-label="Progreso de primeros pasos"
        aria-valuemax={tasks.length}
        aria-valuemin={0}
        aria-valuenow={completed}
        className={styles.progressTrack}
        role="progressbar"
      >
        <span style={{ width: `${(completed / tasks.length) * 100}%` }} />
      </div>
      <ol className={styles.tasks}>
        {tasks.map((task) => (
          <li className={styles.task} data-complete={task.complete || undefined} key={task.label}>
            <div className={styles.taskHeader}>
              <span className={styles.taskIcon}>{task.icon}</span>
              <div>
                <h3>{task.label}</h3>
                <p>{task.description}</p>
              </div>
            </div>
            {task.complete ? (
              <span className={styles.taskStatus}>
                {newlyCompleted.includes(task.kind) ? (
                  <ConfirmationArtwork kind={task.kind} />
                ) : <Check aria-hidden="true" />}
                Completado
              </span>
            ) : (
              <div className={styles.taskActions}>
                {task.actions.map(({ label, path }) => (
                  <Link className={styles.action} key={path} to={path}>
                    {label} <ArrowUpRight aria-hidden="true" />
                  </Link>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
