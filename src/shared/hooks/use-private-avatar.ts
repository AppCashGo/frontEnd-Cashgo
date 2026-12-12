import { useEffect, useState } from 'react'
import { useAuthSessionStore } from '@/modules/auth/hooks/use-auth-session-store'
import { getBlob, resolveApiAssetUrl } from '@/shared/services/api-client'

const avatarPath = /^\/uploads\/([1-9]\d*)\/(customer-avatars|employee-avatars|supplier-avatars)\/([a-z\d][a-z\d._-]*\.(?:png|jpe?g|webp))$/i

export function usePrivateAvatar(path?: string | null, customerToken?: string | null) {
  const staffToken = useAuthSessionStore((state) => state.accessToken)
  const businessId = useAuthSessionStore((state) => state.user?.businessId)
  const isCustomer = customerToken !== undefined
  const token = isCustomer ? customerToken : staffToken
  const requestBusinessId = isCustomer ? '' : businessId
  const match = path ? avatarPath.exec(path) : null
  const endpoint = match && (isCustomer || match[1] === String(businessId))
    ? `/private-media/${isCustomer ? 'customer' : 'staff'}/${match[2]}/${encodeURIComponent(match[3])}`
    : null
  const [result, setResult] = useState<{ path: string; endpoint: string; token: string; url: string }>()

  useEffect(() => {
    if (!endpoint || !path || !token) return

    let active = true
    let objectUrl: string | undefined
    void getBlob(endpoint, { accessToken: token, businessId: requestBusinessId, accept: 'image/*' })
      .then(({ blob }) => {
        if (!active || !['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) return
        objectUrl = URL.createObjectURL(blob)
        setResult({ path, endpoint, token, url: objectUrl })
      })
      .catch(() => {
        // Render the initials when the avatar is absent or inaccessible.
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [requestBusinessId, endpoint, path, token])

  if (!match) return resolveApiAssetUrl(path)
  return result && result.path === path && result.endpoint === endpoint && result.token === token
    ? result.url
    : null
}
