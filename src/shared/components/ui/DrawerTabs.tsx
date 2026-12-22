import type { ReactNode } from 'react'
import { joinClassNames } from '@/shared/utils/join-class-names'
import { WorkspaceTabs } from './WorkspaceTabs'
import styles from './DrawerTabs.module.css'

type DrawerTab<Value extends string> = {
  value: Value
  label: string
  icon: ReactNode
  count?: number
}

export function DrawerTabs<Value extends string>({ id, label, value, tabs, onChange, singlePanel }: {
  id: string
  label: string
  value: Value
  tabs: DrawerTab<Value>[]
  onChange: (value: Value) => void
  singlePanel?: boolean
}) {
  return <WorkspaceTabs id={id} label={label} value={value} tabs={tabs} onChange={onChange}
    className={styles.tabs} tabClassName={styles.tab}
    activeClassName={joinClassNames(styles.tab, styles.active)}
    getPanelId={singlePanel ? undefined : tab => `${id}-${tab}-panel`}
  />
}

export function DrawerTabPanel<Value extends string>({ id, tab, activeTab, children, className }: {
  id: string
  tab: Value
  activeTab: Value
  children: ReactNode
  className?: string
}) {
  return <div id={`${id}-${tab}-panel`} aria-labelledby={`${id}-${tab}`}
    role="tabpanel" tabIndex={0} hidden={tab !== activeTab} className={joinClassNames(styles.panel, className)}>
    {children}
  </div>
}
