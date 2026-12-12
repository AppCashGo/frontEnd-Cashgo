import { useEffect, useState, type ReactNode } from 'react'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getBlob } from '@/shared/services/api-client'

const attachmentPath =
  /^\/uploads\/([1-9]\d*)\/(supplier-invoices|catalog-payment-proofs|receivable-payment-proofs)\/([a-z\d][a-z\d._-]*\.(?:png|jpe?g|webp))$/i

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp'])

type Props = {
  path: string
  children: ReactNode
  className?: string
  previewAlt?: string
  language?: 'es' | 'en'
}

export function PrivateMediaLink({
  path,
  children,
  className,
  previewAlt,
  language = 'es',
}: Props) {
  const businessId = useAuthSessionStore((state) => state.user?.businessId)
  const userId = useAuthSessionStore((state) => state.user?.id)
  const accessToken = useAuthSessionStore((state) => state.accessToken)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; url: string | null }>()
  const key = `${businessId}:${userId}:${path}:${attempt}`
  const match = attachmentPath.exec(path)
  const endpoint = match && match[1] === String(businessId) && accessToken
    ? `/private-media/staff/${match[2]}/${encodeURIComponent(match[3])}`
    : null
  const enabled = endpoint !== null && Boolean(accessToken)

  useEffect(() => {
    if (!endpoint || !accessToken) return

    let disposed = false
    let objectUrl: string | undefined

    void getBlob(endpoint, { businessId, accessToken, accept: 'image/*' })
      .then(({ blob }) => {
        if (disposed) return
        if (!imageTypes.has(blob.type)) throw new Error('Unexpected attachment type.')
        objectUrl = URL.createObjectURL(blob)
        setResult({ key, url: objectUrl })
      })
      .catch(() => {
        if (!disposed) setResult({ key, url: null })
      })

    return () => {
      disposed = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [accessToken, businessId, endpoint, key])

  const current = result?.key === key ? result : undefined
  if (enabled && current?.url) {
    return (
      <a className={className} href={current.url} rel="noopener noreferrer" target="_blank">
        {previewAlt && <img alt={previewAlt} src={current.url} />}
        {children}
      </a>
    )
  }

  if (!enabled || current?.url === null) {
    return (
      <span>
        {language === 'en' ? 'Attachment unavailable.' : 'Adjunto no disponible.'}{' '}
        {enabled && (
          <button type="button" onClick={() => setAttempt((count) => count + 1)}>
            {language === 'en' ? 'Retry' : 'Reintentar'}
          </button>
        )}
      </span>
    )
  }

  return <span role="status">{language === 'en' ? 'Loading attachment…' : 'Cargando adjunto…'}</span>
}
