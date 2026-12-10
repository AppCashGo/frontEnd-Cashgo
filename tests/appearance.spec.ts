import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const api = `http://127.0.0.1:${process.env.SMOKE_BACKEND_PORT ?? '3209'}/api`

async function signIn(page: Page, request: APIRequestContext, identifier: string, password: string) {
  const response = await request.post(`${api}/auth/login`, { data: { identifier, password } })
  expect(response.ok()).toBe(true)
  await page.addInitScript((auth) => {
    localStorage.setItem('cashgo-auth-session', JSON.stringify({ state: auth, version: 0 }))
  }, await response.json())
}

test('keeps palette and night mode personal, responsive and limited to the workspace', async ({ page, request, context }) => {
  await signIn(page, request, 'admin@cashgo.test', 'admin12345')
  await page.goto('/sales')
  const appearance = page.getByRole('button', { name: 'Apariencia' })
  const nightMode = page.getByRole('button', { name: 'Modo nocturno' })
  const root = page.locator('html')
  const sidebar = page.locator('#app-sidebar')
  await expect(root).toHaveAttribute('data-app-palette', 'cashgo')
  await expect(sidebar).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.98)')

  await appearance.click()
  const dialog = page.getByRole('dialog', { name: 'Apariencia' })
  await expect(dialog.getByRole('radio')).toHaveCount(4)
  await dialog.getByText('Bosque', { exact: true }).click()
  await expect(dialog.getByRole('radio', { name: 'Bosque' })).toBeChecked()
  await expect(root).toHaveAttribute('data-app-palette', 'forest')
  await expect(root).toHaveCSS('--ui-primary', '#21704e')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(appearance).toBeFocused()

  await nightMode.click()
  await expect(nightMode).toHaveAttribute('aria-pressed', 'true')
  await expect(root).toHaveCSS('color-scheme', 'dark')
  await expect(sidebar).toHaveCSS('background-color', 'rgb(24, 34, 50)')
  await page.goto('/sales/new')
  await expect(page.getByRole('region', { name: 'Catálogo', exact: true })).toHaveCSS('background-color', 'rgb(24, 34, 50)')
  await expect(page.getByRole('heading', { name: 'Catálogo', exact: true })).toHaveCSS('color', 'rgb(239, 244, 252)')

  await page.emulateMedia({ media: 'print' })
  await expect(nightMode).toBeHidden()
  await expect(root).toHaveCSS('color-scheme', 'normal')
  await page.emulateMedia({ media: 'screen' })

  await page.reload()
  await expect(nightMode).toHaveAttribute('aria-pressed', 'true')
  await expect(root).toHaveAttribute('data-app-palette', 'forest')

  await page.route('**/api/platform-admin/access', (route) => route.fulfill({ json: { allowed: true } }))
  await page.route('**/api/platform-admin/businesses', (route) => route.fulfill({ json: [] }))
  await page.goto('/platform-admin')
  await expect(nightMode).toHaveAttribute('aria-pressed', 'true')
  await expect(appearance).toBeVisible()

  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/settings')
  await expect(nightMode).toBeVisible()
  await appearance.click()
  await expect(dialog.getByRole('radio', { name: 'Bosque' })).toBeChecked()
  await dialog.getByText('Violeta', { exact: true }).click()
  await expect(root).toHaveAttribute('data-app-palette', 'violet')
  await expect(dialog.getByRole('button', { name: 'Listo' })).toBeInViewport()
  await dialog.getByRole('button', { name: 'Listo' }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  const other = await context.newPage()
  await signIn(other, request, 'cashier@cashgo.test', 'staff12345')
  await other.goto('/sales')
  await expect(other.locator('html')).toHaveAttribute('data-app-mode', 'light')
  await expect(other.locator('html')).toHaveAttribute('data-app-palette', 'cashgo')
  await other.close()

  await page.goto('/catalogo/cashgo-numeric-demo-1')
  await expect(page.locator('main h1')).toHaveText('Cashgo Numeric Demo')
  await expect(root).not.toHaveAttribute('data-app-palette')
  await expect(root).not.toHaveAttribute('data-app-mode')
  await expect(nightMode).toHaveCount(0)

  await page.goto('/sales')
  await expect(root).toHaveAttribute('data-app-palette', 'violet')
  await expect(root).toHaveAttribute('data-app-mode', 'dark')
  await nightMode.click()
  await expect(root).toHaveAttribute('data-app-mode', 'light')
})
