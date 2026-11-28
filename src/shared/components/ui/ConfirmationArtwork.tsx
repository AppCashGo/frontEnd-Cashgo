import welcomeMotion from '@/shared/assets/animations/setup-complete.webp'
import welcomeStill from '@/shared/assets/animations/setup-complete-still.webp'
import inventoryMotion from '@/shared/assets/animations/inventory-confirmed.webp'
import inventoryStill from '@/shared/assets/animations/inventory-confirmed-still.webp'
import paymentMotion from '@/shared/assets/animations/payment-recorded.webp'
import paymentStill from '@/shared/assets/animations/payment-recorded-still.webp'
import cashMotion from '@/shared/assets/animations/cash-closed.webp'
import cashStill from '@/shared/assets/animations/cash-closed-still.webp'
import styles from './ConfirmationArtwork.module.css'

const artwork = {
  setup: { motion: welcomeMotion, still: welcomeStill },
  inventory: { motion: inventoryMotion, still: inventoryStill },
  payment: { motion: paymentMotion, still: paymentStill },
  cash: { motion: cashMotion, still: cashStill },
}

export function ConfirmationArtwork({ kind }: { kind: keyof typeof artwork }) {
  const { motion, still } = artwork[kind]

  return (
    <picture aria-hidden="true" className={styles.artwork}>
      <source media="(prefers-reduced-motion: no-preference)" srcSet={motion} />
      <img alt="" decoding="async" height={144} src={still} width={144} />
    </picture>
  )
}
