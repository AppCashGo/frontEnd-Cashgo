import { expect, test, type APIRequestContext } from '@playwright/test'

const api = `http://127.0.0.1:${process.env.SMOKE_BACKEND_PORT ?? '3209'}/api`

async function grantWebsiteAi(request: APIRequestContext, token: string, businessId = 1) {
  const response = await request.put(`${api}/platform-admin/businesses/${businessId}/website-ai`, {
    headers: { Authorization: `Bearer ${token}` }, data: { enabled: true },
  })
  expect(response.ok()).toBe(true)
}

test('previews, saves and publishes a business website independently of its public catalog', async ({ page, request, context }) => {
  const response = await request.post(`${api}/auth/login`, {
    data: { identifier: 'admin@cashgo.test', password: 'admin12345', businessId: 1 },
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
  const otherSite = `${api}/catalogs/cashgo-market-lab-2`
  const otherBefore = await request.get(otherSite)
  expect(otherBefore.ok()).toBe(true)
  const otherCatalog = await otherBefore.json()
  expect(otherCatalog.website).toBeUndefined()
  await publicPage.goto(catalogPath)
  await expect(publicPage.locator('main h1')).toHaveText('Cashgo Numeric Demo')

  const heroTitle = 'Mercado de prueba'
  await page.getByRole('radio', { name: /Boutique/ }).check()
  await page.getByRole('button', { name: 'Ampliar el lienzo' }).click()
  const preview = page.getByRole('region', { name: 'Vista previa del sitio' })
  const inspector = page.getByRole('group', { name: 'Edición del elemento seleccionado' })
  await preview.getByRole('button', { name: 'Editar Portada', exact: true }).click()
  await inspector.getByLabel('Título seleccionado').fill(heroTitle)
  await expect(preview.locator('[data-website-preview] h1')).toHaveText(heroTitle)
  const handle = preview.locator('[data-axis="vertical"]')
  await handle.scrollIntoViewIfNeeded()
  const canvasCover = preview.locator('[data-website-section=hero] section')
  const heightBeforeDrag = (await canvasCover.boundingBox())!.height
  const grip = await handle.boundingBox()
  expect(grip).toBeTruthy()
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2)
  await page.mouse.down()
  await page.mouse.move(grip!.x + grip!.width / 2, grip!.y + grip!.height / 2 + 70)
  await page.mouse.up()
  await expect(preview.locator('[data-website-section=hero]')).toHaveAttribute('style', /--website-section-height: \d+px/)
  expect((await canvasCover.boundingBox())!.height).toBeGreaterThan(heightBeforeDrag + 35)
  await page.getByRole('button', { name: 'Agregar elementos' }).click()
  const palette = page.getByRole('group', { name: 'Elementos del sitio' })
  await palette.getByRole('button', { name: 'Agregar franja' }).click()
  await inspector.getByLabel('Título seleccionado').fill('Compra cerca de casa')
  await inspector.getByLabel('Fondo de la franja').fill('#e6ddae')
  await inspector.getByRole('slider', { name: 'Ancho del elemento' }).press('ArrowLeft')
  await expect(preview.getByText('Compra cerca de casa')).toBeVisible()
  await page.getByRole('button', { name: 'Agregar elementos' }).click()
  await palette.getByRole('button', { name: 'Agregar botón' }).click()
  await inspector.getByLabel('Texto del botón').fill('Ir al catálogo')
  await page.getByRole('button', { name: 'Agregar elementos' }).click()
  await palette.getByRole('button', { name: 'Agregar texto' }).click()
  await inspector.getByLabel('Contenido seleccionado').fill('Bloque que se elimina')
  await inspector.getByRole('button', { name: 'Eliminar elemento' }).click()
  await page.getByRole('dialog', { name: '¿Eliminar este elemento?' })
    .getByRole('button', { name: 'Eliminar elemento', exact: true }).click()
  await expect(preview.getByText('Bloque que se elimina')).toHaveCount(0)
  await preview.getByRole('button', { name: 'Editar Contacto', exact: true }).click()
  await inspector.getByRole('button', { name: 'Quitar del inicio' }).click()
  await expect(preview.locator('[data-website-section=contact]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Solo vista previa' }).click()
  await expect(preview.getByRole('button', { name: 'Editar Portada' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Editar en el lienzo' }).click()
  await page.getByRole('button', { name: 'Volver al editor completo' }).click()
  await page.getByLabel('Texto de portada').fill('Productos frescos del barrio.')
  await page.getByLabel('Color principal').fill('#355c27')
  await page.getByRole('checkbox', { name: 'Sobre el negocio', exact: true }).check()
  await page.getByRole('button', { name: 'Subir Sobre el negocio' }).click()
  await page.getByLabel('Texto sobre el negocio').fill('Atendemos desde 2018.')
  await page.getByLabel('Imagen de portada', { exact: true }).setInputFiles({
    name: 'portada.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKioAAAAASUVORK5CYII=', 'base64'),
  })
  await expect(preview.locator('[data-website-preview] h1')).toHaveText(heroTitle)
  await expect(preview.locator('[data-website-section=hero] img').last()).toHaveAttribute('src', /catalog-website-images/)
  await expect(preview.locator('[data-website-section]')).toHaveCount(4)
  const sections = (locator: typeof preview) => locator.locator('[data-website-section]').evaluateAll(elements =>
    elements.map(element => element.getAttribute('data-website-section')))
  expect(await sections(preview)).toEqual(['hero', 'about', 'products', 'hours'])
  await page.getByLabel('Nombre de la nueva página').fill('Políticas de entrega')
  await page.getByRole('button', { name: 'Crear página' }).click()
  await page.getByRole('button', { name: 'Agregar texto' }).click()
  await page.getByLabel('Encabezado del bloque').fill('Entregas locales')
  await page.getByLabel('Texto del bloque').fill('Consulta nuestra cobertura antes de comprar.')
  await page.getByRole('button', { name: 'Agregar imagen' }).click()
  await page.getByLabel('Descripción de la imagen').fill('Zona de entrega')
  await page.getByLabel('Imagen del bloque').setInputFiles({
    name: 'cobertura.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKioAAAAASUVORK5CYII=', 'base64'),
  })
  await expect(preview.getByText('Entregas locales')).toBeVisible()
  await expect(preview.locator('img[alt="Zona de entrega"]')).toHaveAttribute('src', /catalog-website-images/)
  await page.getByRole('button', { name: 'Subir bloque 2' }).click()
  await page.locator('#website-modules').getByRole('checkbox', { name: /^Categorías/ }).check()
  await page.locator('#website-modules').getByRole('checkbox', { name: /^PQRS/ }).check()
  await page.getByLabel('Correo para recibir PQRS').fill('soporte@cashgo.test')
  for (const target of ['politicas-de-entrega', 'categorias', 'pqrs']) {
    await page.getByRole('button', { name: 'Agregar enlace' }).click()
    await page.getByLabel(/Destino del enlace/).last().selectOption(target)
  }
  const customLinkIndex = await page.getByLabel(/Destino del enlace/).count() - 2
  await page.getByRole('button', { name: `Subir enlace ${customLinkIndex}`, exact: true }).click()
  await page.getByLabel(`Etiqueta del enlace ${customLinkIndex - 1}`, { exact: true }).fill('Entregas')
  await page.getByLabel('Página en vista previa').selectOption('inicio')
  await page.getByRole('button', { name: 'Vista móvil' }).click()
  await expect(page.getByRole('button', { name: 'Vista móvil' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByText('Borrador guardado.', { exact: false })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Título de portada')).toHaveValue(heroTitle)
  const authHeaders = { Authorization: `Bearer ${session.accessToken}`, 'X-Business-Id': String(session.user.businessId) }
  const versionsResponse = await request.get(`${api}/settings/business/website`, { headers: authHeaders })
  const { draft, published } = await versionsResponse.json()
  expect(draft.heroTitle).toBe(heroTitle)
  expect(draft.template).toBe('boutique')
  expect(draft.sections[0].minHeight).toBeGreaterThan(120)
  expect(draft.homeBlocks).toMatchObject([
    { type: 'strip', title: 'Compra cerca de casa', after: 'hero', color: '#e6ddae', width: 99 },
    { type: 'button', title: 'Ir al catálogo', target: 'productos', after: 'hero' },
  ])
  expect(draft.pages[0].blocks.map(({ type }: { type: string }) => type)).toEqual(['image', 'text'])
  expect(published).toBeNull()
  const foreignAsset = await request.patch(`${api}/settings/business/website`, {
    headers: authHeaders,
    data: { design: { ...draft, heroImage: '/uploads/99999/catalog-website-images/other.png' }, publish: true },
  })
  expect(foreignAsset.status()).toBe(400)
  const brokenMenu = await request.patch(`${api}/settings/business/website`, {
    headers: authHeaders,
    data: { design: { ...draft, menu: [{ id: 'missing', label: 'Enlace inválido', target: 'pagina-inexistente' }] }, publish: true },
  })
  expect(brokenMenu.status()).toBe(400)
  await publicPage.reload()
  await expect(publicPage.locator('main h1')).toHaveText('Cashgo Numeric Demo')
  await expect(publicPage.locator('[data-website-section]')).toHaveCount(0)
  await expect(publicPage.getByText('Compra cerca de casa')).toHaveCount(0)
  await publicPage.goto(`${catalogPath}?pagina=politicas-de-entrega`)
  await expect(publicPage.getByRole('heading', { name: 'Entregas locales' })).toHaveCount(0)
  await publicPage.goto(catalogPath)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Publicar', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await page.getByRole('button', { name: 'Publicar', exact: true }).click()
  await expect(page.getByText('Cambios publicados en el sitio.')).toBeVisible()
  await publicPage.setViewportSize({ width: 390, height: 844 })
  await publicPage.reload()
  await expect(publicPage.locator('main h1')).toHaveText(heroTitle)
  const otherAfter = await request.get(otherSite)
  expect((await otherAfter.json()).website).toBeUndefined()
  await expect(publicPage.locator('[data-website-section=about]')).toContainText('Atendemos desde 2018.')
  expect(await sections(publicPage.locator('main').first())).toEqual(['hero', 'about', 'products', 'hours'])
  expect(await publicPage.locator('main').first().evaluate(element => element.style.getPropertyValue('--catalog-accent'))).toBe('#355c27')
  expect(await publicPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
  await expect(publicPage.locator('main').first()).toHaveAttribute('data-website-template', 'boutique')
  await expect(publicPage.getByText('Compra cerca de casa')).toBeVisible()
  await expect(publicPage.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', /pagina=productos/)
  await expect(publicPage.getByRole('button', { name: 'Editar Portada' })).toHaveCount(0)

  const menu = publicPage.getByRole('navigation', { name: 'Menú de la tienda' })
  await menu.getByRole('link', { name: 'Entregas' }).click()
  await expect(publicPage).toHaveURL(/pagina=politicas-de-entrega/)
  await expect(publicPage.getByRole('heading', { name: 'Políticas de entrega' })).toBeVisible()
  await expect(publicPage.getByRole('img', { name: 'Zona de entrega' })).toBeVisible()
  await publicPage.reload()
  await expect(publicPage.getByText('Consulta nuestra cobertura antes de comprar.')).toBeVisible()
  await menu.getByRole('link', { name: 'Categorías' }).click()
  await publicPage.getByRole('link', { name: /^Bebidas/ }).click()
  await expect(publicPage).toHaveURL(/pagina=productos&categoria=/)
  await expect(publicPage.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible()
  await menu.getByRole('link', { name: 'PQRS' }).click()
  await expect(publicPage.getByRole('link', { name: 'soporte@cashgo.test' })).toHaveAttribute('href', 'mailto:soporte@cashgo.test')
  await expect(publicPage.getByRole('button', { name: 'Abrir correo' })).toBeVisible()
  await menu.getByRole('link', { name: 'Inicio' }).click()

  await page.getByLabel('Título de portada').fill('Cambio posterior sin publicar')
  await page.getByRole('button', { name: 'Guardar borrador' }).click()
  await expect(page.getByText('Borrador guardado.', { exact: false })).toBeVisible()
  await publicPage.reload()
  await expect(publicPage.locator('main h1')).toHaveText(heroTitle)
  await page.getByRole('button', { name: 'Empezar desde cero' }).click()
  await page.getByRole('button', { name: 'Empezar de cero', exact: true }).click()
  await expect(page.getByLabel('Título de portada')).toHaveValue('')
  await expect(page.locator('#website-pages').getByLabel('Página a editar')).toHaveCount(0)
  await expect(preview.locator('[data-website-section]')).toHaveCount(1)
})

test('lets an administrator refine a website proposal and apply it as unpublished changes', async ({ page, request }) => {
  const login = await request.post(`${api}/auth/login`, {
    data: { identifier: 'admin@cashgo.test', password: 'admin12345' },
  })
  const session = await login.json()
  const headers = { Authorization: `Bearer ${session.accessToken}` }
  await grantWebsiteAi(request, session.accessToken)
  const cashierLogin = await request.post(`${api}/auth/login`, {
    data: { identifier: 'cashier@cashgo.test', password: 'staff12345' },
  })
  const cashier = await cashierLogin.json()
  const brief = 'Vendemos helados artesanales hechos con fruta.'
  const unauthorized = await request.post(`${api}/assistant/website`, {
    headers: { Authorization: `Bearer ${cashier.accessToken}` },
    data: { businessName: 'Helados Luna', description: brief },
  })
  expect(unauthorized.status()).toBe(403)
  const before = await (await request.get(`${api}/settings/business/website`, { headers })).json()

  await page.addInitScript((auth) => {
    localStorage.setItem('cashgo-auth-session', JSON.stringify({ state: auth, version: 0 }))
  }, session)
  await page.goto('/settings?tab=website')
  await page.getByRole('button', { name: 'Diseñar con IA' }).click()
  const assistant = page.getByRole('dialog', { name: 'Asistente de sitio web' })
  await expect(assistant.getByRole('button', { name: 'Generar propuesta' })).toBeDisabled()
  await assistant.getByLabel('Describe tu negocio').fill(brief)
  await assistant.getByRole('button', { name: 'Generar propuesta' }).click()
  await expect(assistant.getByText('Propuesta de plantilla')).toBeVisible()

  await page.route('**/api/assistant/website', async (route) => {
    expect(route.request().postDataJSON()).toMatchObject({ description: brief, refinement: 'Usa un estilo compacto.' })
    await route.fulfill({ json: {
      source: 'ai',
      proposal: {
        template: 'compact', accent: '#245075', background: '#f2f6fa',
        heroTitle: 'Helados Luna', heroText: 'Fruta en cada sabor',
        aboutTitle: 'Nuestra heladería', aboutText: brief, productsTitle: 'Sabores',
        pages: [{ title: 'Ingredientes', text: 'Nuestros helados se preparan con fruta.' }],
      },
    } })
  })
  await assistant.getByLabel('¿Qué quieres ajustar?').fill('Usa un estilo compacto.')
  await assistant.getByRole('button', { name: 'Ajustar propuesta' }).click()
  await expect(assistant.getByText('Generada con IA')).toBeVisible()
  await expect(assistant.getByRole('heading', { name: 'Helados Luna' })).toBeVisible()
  await assistant.getByRole('button', { name: 'Aplicar al borrador' }).click()
  await expect(assistant).toHaveCount(0)
  const preview = page.getByRole('region', { name: 'Vista previa del sitio' })
  await expect(preview.locator('h1')).toHaveText('Helados Luna')
  await page.getByLabel('Página en vista previa').selectOption('ingredientes')
  await expect(preview.getByText('Nuestros helados se preparan con fruta.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Guardar borrador' })).toBeEnabled()
  const after = await (await request.get(`${api}/settings/business/website`, { headers })).json()
  expect(after).toEqual(before)
})

test('edits the visible draft from the side chat, keeps requests on topic and undoes changes', async ({ page, request }) => {
  const login = await request.post(`${api}/auth/login`, {
    data: { identifier: 'admin@cashgo.test', password: 'admin12345' },
  })
  const session = await login.json()
  const headers = { Authorization: `Bearer ${session.accessToken}` }
  await grantWebsiteAi(request, session.accessToken)
  const before = await (await request.get(`${api}/settings/business/website`, { headers })).json()
  await page.addInitScript((auth) => {
    localStorage.setItem('cashgo-auth-session', JSON.stringify({ state: auth, version: 0 }))
  }, session)
  await page.setViewportSize({ width: 1450, height: 950 })
  await page.goto('/settings?tab=website')
  await page.getByRole('button', { name: 'Chat con IA' }).click()
  const chat = page.getByRole('complementary', { name: 'Chat del asistente web' })
  const preview = page.getByRole('region', { name: 'Vista previa del sitio' })
  const cover = preview.locator('[data-website-section=hero] section').first()
  const conversation = chat.getByRole('log')
  const input = chat.getByLabel('Pide un cambio')
  const undo = chat.getByRole('button', { name: 'Deshacer último ajuste' })
  async function send(text: string) {
    await input.fill(text)
    await chat.getByRole('button', { name: 'Enviar al asistente' }).click()
  }

  await chat.getByRole('button', { name: 'Pon la portada en azul oscuro' }).click()
  await expect(cover).toHaveAttribute('style', /--website-hero-bg: #174071/)
  await expect(conversation.getByText('Cambié el color de la portada a #174071.')).toBeVisible()
  await send('Agranda el título de portada')
  await expect(cover.locator('h1')).toHaveAttribute('style', /--website-title-size: 78px/)
  await send('Un poco más')
  await expect(cover.locator('h1')).toHaveAttribute('style', /--website-title-size: 88px/)
  await undo.click()
  await expect(cover.locator('h1')).toHaveAttribute('style', /--website-title-size: 78px/)
  await send('Crea una página llamada Preguntas frecuentes')
  await expect(preview.locator('h1')).toHaveText('Preguntas frecuentes')
  await undo.click()
  await expect(page.getByLabel('Página en vista previa')).toHaveValue('inicio')
  await expect(cover).toHaveAttribute('style', /--website-hero-bg: #174071/)
  await send('¿Cuál es la capital de Francia?')
  await expect(conversation.getByText('Puedo ayudarte con el diseño', { exact: false })).toBeVisible()
  await expect(cover).toHaveAttribute('style', /--website-hero-bg: #174071/)
  await undo.click()
  await expect(cover.locator('h1')).not.toHaveAttribute('data-custom-title-size', '')
  await undo.click()
  await expect(cover).not.toHaveAttribute('data-custom-cover-background', '')
  await expect(undo).toBeDisabled()
  const after = await (await request.get(`${api}/settings/business/website`, { headers })).json()
  expect(after).toEqual(before)
})

test('requires explicit website AI approval per business and revokes it immediately', async ({ page, request }) => {
  const login = await request.post(`${api}/auth/login`, {
    data: { identifier: 'admin@cashgo.test', password: 'admin12345' },
  })
  const session = await login.json()
  const headers = { Authorization: `Bearer ${session.accessToken}` }
  const otherBusinessHeaders = { ...headers, 'x-business-id': '2' }
  const publicUrl = `${api}/catalogs/cashgo-numeric-demo-1`
  const publicBefore = await (await request.get(publicUrl)).json()
  const cashierLogin = await request.post(`${api}/auth/login`, {
    data: { identifier: 'cashier@cashgo.test', password: 'staff12345' },
  })
  const cashier = await cashierLogin.json()
  const forbiddenGrant = await request.put(`${api}/platform-admin/businesses/1/website-ai`, {
    headers: { Authorization: `Bearer ${cashier.accessToken}` }, data: { enabled: true },
  })
  expect(forbiddenGrant.status()).toBe(403)
  const toggle = (enabled: boolean) => request.put(`${api}/platform-admin/businesses/1/website-ai`, {
    headers, data: { enabled },
  })
  const propose = (businessHeaders: Record<string, string>) => request.post(`${api}/assistant/website`, {
    headers: businessHeaders, data: { businessName: 'Demo', description: 'Vendemos productos para el hogar.' },
  })
  const edit = (businessHeaders: Record<string, string>) => request.post(`${api}/assistant/website/edits`, {
    headers: businessHeaders, data: { message: 'Pon la portada en azul oscuro', websiteContext: '{}' },
  })

  expect((await toggle(false)).ok()).toBe(true)
  expect((await propose(headers)).status()).toBe(403)
  expect((await edit(headers)).status()).toBe(403)

  await page.addInitScript((auth) => {
    localStorage.setItem('cashgo-auth-session', JSON.stringify({ state: auth, version: 0 }))
  }, session)
  await page.goto('/settings?tab=website')
  await expect(page.getByText('La edición con IA requiere autorización', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Chat con IA' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Ampliar el lienzo' })).toBeVisible()

  await page.goto('/platform-admin')
  await page.getByRole('button', { name: /^Cashgo Numeric Demo/ }).click()
  const websiteAiSwitch = page.getByRole('switch', { name: 'IA para el sitio web' })
  await expect(websiteAiSwitch).not.toBeChecked()
  await websiteAiSwitch.click()
  await expect(websiteAiSwitch).toBeChecked()
  expect((await propose(headers)).ok()).toBe(true)
  expect((await edit(headers)).ok()).toBe(true)
  expect((await propose(otherBusinessHeaders)).status()).toBe(403)
  expect((await edit(otherBusinessHeaders)).status()).toBe(403)
  await page.goto('/settings?tab=website')
  await expect(page.getByRole('button', { name: 'Chat con IA' })).toBeVisible()

  expect((await toggle(false)).ok()).toBe(true)
  expect((await edit(headers)).status()).toBe(403)
  const publicBusiness = await request.get(publicUrl)
  expect(publicBusiness.ok()).toBe(true)
  expect((await publicBusiness.json()).website).toEqual(publicBefore.website)
})
