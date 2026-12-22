import type { KeyboardEvent, ReactNode } from 'react'

type WorkspaceTab<Value extends string> = {
  value: Value
  label: string
  icon: ReactNode
  count?: number
}

type WorkspaceTabsProps<Value extends string> = {
  id: string
  label: string
  value: Value
  tabs: WorkspaceTab<Value>[]
  className: string
  tabClassName?: string
  activeClassName?: string
  getPanelId?: (value: Value) => string
  onChange: (value: Value) => void
}

export function WorkspaceTabs<Value extends string>({
  id,
  label,
  value,
  tabs,
  className,
  tabClassName,
  activeClassName,
  getPanelId,
  onChange,
}: WorkspaceTabsProps<Value>) {
  function handleNavigation(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number
    switch (event.key) {
      case 'ArrowRight':
        next = (index + 1) % tabs.length
        break
      case 'ArrowLeft':
        next = (index + tabs.length - 1) % tabs.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = tabs.length - 1
        break
      default: return
    }

    event.preventDefault()
    const nextValue = tabs[next].value
    onChange(nextValue)
    event.currentTarget.ownerDocument.getElementById(`${id}-${nextValue}`)?.focus()
  }

  return (
    <div className={className} role="tablist" aria-label={label}>
      {tabs.map((tab, index) => (
        <button
          aria-controls={getPanelId?.(tab.value) ?? `${id}-panel`}
          aria-selected={tab.value === value}
          className={tab.value === value ? activeClassName ?? tabClassName : tabClassName}
          id={`${id}-${tab.value}`}
          key={tab.value}
          role="tab"
          tabIndex={tab.value === value ? 0 : -1}
          type="button"
          onClick={() => onChange(tab.value)}
          onKeyDown={(event) => handleNavigation(event, index)}
        >
          {tab.icon}
          <span>{tab.label}</span>
          {tab.count === undefined ? null : <strong>{tab.count}</strong>}
        </button>
      ))}
    </div>
  )
}
