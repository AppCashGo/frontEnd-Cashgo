export type AppRouteChild = {
  label: string
  path?: string
  isDisabled?: boolean
}

export type AppRoute = {
  label: string
  shortLabel: string
  path: string
  segment: string
  description: string
  group: "operation" | "finance" | "inventory" | "contacts" | "administration"
  children?: AppRouteChild[]
  isVisible?: boolean
}
