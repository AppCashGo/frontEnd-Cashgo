import { expect, test } from '@playwright/test'

const api = `http://127.0.0.1:${process.env.SMOKE_BACKEND_PORT ?? '3209'}/api`

test('previews, saves and publishes a business website independently of its public catalog', async ({ page, request, context }) => {
  const response = await request.post(`${api}/auth/login`, {
    data: { identifier: 'admin@cashgo.test', password: 'admin12345' },
  })
  expect(response.ok()).toBe(true)
  const session = await response.json()
  const anonymous = await request.get(`${api}/settings/business/website`)
  expect(anonymous.status()).toBe(401)
  const cashierLogin = await request.post(`${api}/auth/login`, {
    data: { identifier: 'cashier@cashgo.test', password: 'staff12345' },
  })
  expect(cashierLogin.ok()).toBe(true)
  const cashier = await cashierLogin.json()
  const restricted = await request.get(`${api}/settings/business/website`, {
    headers: { Authorization: `Bearer ${cashier.accessToken}` },
  })
  expect(restricted.status()).toBe(403)

  await page.addInitScript((auth) => {
    localStorage.setItem('cashgo-auth-session', JSON.stringify({ state: auth, version: 0 }))
  }, session)
  await page.setViewportSize({ width: 1440, height: 950 })
  await page.goto('/settings?tab=website')
  await expect(page.getByRole('heading', { name: 'Editor del sitio web' })).toBeVisible()
  const storefront = await page.getByRole('link', { name: 'Ver sitio público' }).getAttribute('href')
  expect(storefront).toBeTruthy()
  const catalogPath = new URL(storefront!).pathname
  const publicPage = await context.newPage()
  await publicPage.goto(catalogPath)
  await expect(publicPage.locator('main h1')).toHaveText('Cashgo Numeric Demo')

  const heroTitle = 'Mercado de prueba'
  await page.getByLabel('Título de portada').fill(heroTitle)
  await page.getByLabel('Texto de portada').fill('Productos frescos del barrio.')
  await page.getByLabel('Color principal').fill('#355c27')
  await page.getByRole('checkbox', { name: 'Sobre el negocio', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Contacto', exact: true }).uncheck()
  await page.getByRole('button', { name: 'Subir Sobre el negocio' }).click()
  await page.getByLabel('Texto sobre el negocio').fill('Atendemos desde 2018.')
  await page.getByLabel('Imagen de portada', { exact: true }).setInputFiles({
    name: 'portada.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKioAAAAASUVORK5CYII=', 'base64'),
  })
  const preview = page.getByRole('region', { name: 'Vista previa del sitio' })
  await expect(preview.locator('[data-website-preview] h1')).toHaveText(heroTitle)
  await expect(preview.locator('[data-website-section=hero] img').last()).toHaveAttribute('src', /catalog-website-images/)
  await expect(preview.locator('[data-website-section]')).toHaveCount(4)
  const sections = (locator: typeof preview) => locator.locator('[data-website-section]').evaluateAll(elements =>
    elements.map(element => element.getAttribute('data-website-section')))
  expect(await sections(preview)).toEqual(['hero', 'about', 'products', 'hours'])
  await page.getByRole('button', { name: 'Vista móvil' }).click()
  await expect(page.getByRole('button', { name: 'Vista móvil' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByText('Borrador guardado.', { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Título de portada')).toHaveValue(heroTitle)
  const authHeaders = { Authorization: `Bearer ${session.accessToken}` }
  const versionsResponse = await request.get(`${api}/settings/business/website`, { headers: authHeaders })
  const { draft, published } = await versionsResponse.json()
  expect(draft.heroTitle).toBe(heroTitle)
  expect(published).toBeNull()
  const foreignAsset = await request.patch(`${api}/settings/business/website`, {
    headers: authHeaders,
    data: { design: { ...draft, heroImage: '/uploads/99999/catalog-website-images/other.png' }, publish: true },
  })
  expect(foreignAsset.status()).toBe(400)
  await publicPage.reload()
  await expect(publicPage.locator('main h1')).toHaveText('Cashgo Numeric Demo')
  await expect(publicPage.locator('[data-website-section]')).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Publicar', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(page.getByText('Cambios publicados en el sitio.')).toBeVisible()
  await publicPage.setViewportSize({ width: 390, height: 844 })
  await publicPage.reload()
  await expect(publicPage.locator('main h1')).toHaveText(heroTitle)
  await expect(publicPage.locator('[data-website-section=about]')).toContainText('Atendemos desde 2018.')
  expect(await sections(publicPage.locator('main').first())).toEqual(['hero', 'about', 'products', 'hours'])
  expect(await publicPage.locator('main').first().evaluate(element => element.style.getPropertyValue('--catalog-accent'))).toBe('#355c27')
  expect(await publicPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)

  await page.getByLabel('Título de portada').fill('Cambio posterior sin publicar')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByText('Borrador guardado.', { exact: false })).toBeVisible()
  await publicPage.reload()
  await expect(publicPage.locator('main h1')).toHaveText(heroTitle)
})
