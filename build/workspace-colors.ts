import type { AtRule, Declaration, Document, Plugin, Root, Rule } from 'postcss'

const colorLiteral = /var\((?:[^()]|\([^()]*\))*\)|#[\da-f]{3,8}\b|rgba?\([^()]+\)|\bwhite\b/gi
const workspaceFile = /\/src\/.+\.module\.css$/
const publicStyles = /\/modules\/(?:auth|catalog)\/|\/(?:Public[^/]*|OwnerInvitationPage)\.module\.css$/

function colorChannels(literal: string) {
  if (literal.startsWith('#')) {
    const hex = literal.slice(1)
    if (![3, 4, 6, 8].includes(hex.length)) return []
    const expanded = hex.length <= 4 ? [...hex].map((digit) => digit.repeat(2)).join('') : hex
    const [red, green, blue, alpha = 255] = expanded.match(/../g)!.map((pair) => parseInt(pair, 16))
    return [red, green, blue, alpha / 255]
  }
  if (literal.toLowerCase() === 'white') return [255, 255, 255, 1]
  return literal.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([.\d]+))?\s*\)$/i)
    ?.slice(1).map((value, index) => index === 3 && value === undefined ? 1 : Number(value)) ?? []
}

function declarationRole(property: string) {
  if (/^(?:background(?:-color|-image)?|color|(?:border|outline)(?:-[a-z]+)*)$/.test(property)) return property
  if (!property.startsWith('--')) return
  if (/(?:-ink|-muted)$/.test(property) || /^(?:--metric-color|--metric-accent)$/.test(property)) return 'color'
  if (/(?:-paper|-surface|-background|-bg|-tint|-soft|-wash|-chip)$/.test(property)) return 'background'
  if (/(?:-border|-stroke)$/.test(property)) return 'border'
}

function darkRole(property: string, literal: string) {
  const [red, green, blue, alpha] = colorChannels(literal)
  if (red === undefined || alpha < .5) return
  const min = Math.min(red, green, blue)
  const max = Math.max(red, green, blue)
  const lightness = (min + max) / 510
  const chroma = max - min
  const tone = red === max && blue < green
    ? green - blue > 12 ? 'warning' : 'danger'
    : red === max && green < red - 12 && blue < red - 12
      ? 'danger'
      : green === max ? 'success' : 'primary'

  if (property === 'color') {
    // Retain light foregrounds used on colored buttons, banners and overlays.
    if (lightness >= .67) return
    if (chroma > 43 && max > 100) return `${tone}-text`
    return lightness < .27 ? 'text' : 'secondary'
  }
  if (property.startsWith('border') || property.startsWith('outline')) {
    return lightness >= .74 ? 'border' : undefined
  }
  // Preserve saturated fills. The legacy overrides are for light content surfaces.
  if (lightness < .88) return
  if (chroma > 15) return `${tone}-background`
  if (lightness > .975) return 'surface'
  return lightness > .94 ? 'subtle' : 'muted'
}

function isPrintStyle(declaration: Declaration) {
  for (let parent: AtRule | Rule | Root | Document | undefined = declaration.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && parent.name === 'media' && /\bprint\b/i.test(parent.params)) return true
  }
  return false
}

// Keep legacy literals as light-mode fallbacks while those modules migrate to the UI tokens.
export function workspaceColors(): Plugin {
  return {
    postcssPlugin: 'cashgo-workspace-colors',
    Declaration(declaration) {
      const file = declaration.source?.input.file?.replaceAll('\\', '/') ?? ''
      const { prop, value } = declaration
      if (!workspaceFile.test(file) || publicStyles.test(file) || /url\(/i.test(value)) return
      const property = declarationRole(prop)
      if (!property || isPrintStyle(declaration)) return

      const translated = value.replace(colorLiteral, (literal) => {
        const role = darkRole(property, literal)
        return role ? `var(--workspace-legacy-${role}, ${literal})` : literal
      })
      if (translated !== value) declaration.value = translated
    },
  }
}
