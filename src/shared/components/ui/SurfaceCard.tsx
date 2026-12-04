import type { ComponentPropsWithoutRef } from 'react'
import { joinClassNames } from '@/shared/utils/join-class-names'
import styles from './SurfaceCard.module.css'

type SurfaceCardProps = ComponentPropsWithoutRef<'section'>

export function SurfaceCard({ className, children, ...props }: SurfaceCardProps) {
  return <section className={joinClassNames(styles.card, className)} {...props}>{children}</section>
}
