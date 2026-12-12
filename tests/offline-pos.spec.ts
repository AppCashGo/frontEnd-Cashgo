import { expect, test, type Page } from '@playwright/test'

const queuePath = '/src/modules/sales/services/offline-sales-queue.ts'
const authPath = '/src/modules/auth/hooks/use-auth-session-store.ts'

async function setCashier(page: Page, businessId: string, userId: string) {
  await page.evaluate(async ({ authPath, businessId, userId }) => {
    const { useAuthSessionStore } = await import(authPath)
    useAuthSessionStore.getState().setSession({
      accessToken: `local-session-${userId}`,
      user: { id: userId, businessId },
    })
  }, { authPath, businessId, userId })
}

async function queueSale(page: Page, key: string) {
  await page.evaluate(async ({ queuePath, key }) => {
    const { queueOfflineSale } = await import(queuePath)
    await queueOfflineSale({
      businessId: '11',
      userId: '7',
      input: { idempotencyKey: key, cashRegisterId: '20', manualSubtotal: 100 },
      itemCount: 0,
      total: 100,
    })
  }, { queuePath, key })
}

async function synchronize(page: Page) {
  return page.evaluate(async (path) => {
    const { syncOfflineSales } = await import(path)
    return syncOfflineSales('11', '7')
  }, queuePath)
}

async function readQueue(page: Page) {
  return page.evaluate(async (path) => {
    const { getOfflineSales } = await import(path)
    const records: { id: string; status: string; saleNumber: string | null }[] =
      await getOfflineSales('11', '7')
    return records.map(({ id, status, saleNumber }) => ({ id, status, saleNumber }))
  }, queuePath)
}

const receipt = {
  id: '101',
  saleNumber: 'POS-0101',
  subtotal: 100,
  total: 100,
  items: [],
  payments: [],
  accountReceivable: null,
}

test.beforeEach(async ({ page }) => {
  await page.route('**/offline-queue-test', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>POS offline test</title>' }),
  )
  await page.goto('/offline-queue-test')
  await setCashier(page, '11', '7')
})

for (const scenario of [
  { label: 'negocio', businessId: '12', userId: '7' },
  { label: 'cajero', businessId: '11', userId: '8' },
]) {
  test(`pausa los siguientes envíos al cambiar de ${scenario.label}`, async ({ page }) => {
    await queueSale(page, 'first')
    await queueSale(page, 'second')

    let releaseFirst!: () => void
    const holdFirst = new Promise<void>((resolve) => { releaseFirst = resolve })
    let firstStarted!: () => void
    const firstRequest = new Promise<void>((resolve) => { firstStarted = resolve })
    const sent: string[] = []
    await page.route('**/api/sales', async (route) => {
      const request = route.request()
      const body = request.postDataJSON()
      expect(body).toMatchObject({ offlineBusinessId: '11', offlineUserId: '7', cashRegisterId: '20' })
      expect(request.headers()['x-business-id']).toBe('11')
      expect(request.headers().authorization).toBe('Bearer local-session-7')
      sent.push(body.idempotencyKey)
      if (sent.length === 1) {
        firstStarted()
        await holdFirst
      }
      await route.fulfill({ json: receipt })
    })

    const sync = synchronize(page)
    await firstRequest
    try {
      await setCashier(page, scenario.businessId, scenario.userId)
    } finally {
      releaseFirst()
    }
    await expect(sync).resolves.toMatchObject({ synced: 1, failed: 0 })
    expect(sent).toEqual(['first'])
    expect(await readQueue(page)).toContainEqual({ id: 'second', status: 'PENDING', saleNumber: null })

    await setCashier(page, '11', '7')
    await expect(synchronize(page)).resolves.toMatchObject({ synced: 1 })
    expect(sent).toEqual(['first', 'second'])
  })
}

test('retiene la venta sin red y reintenta con la misma clave cuando vuelve la conexión', async ({ page, context }) => {
  await readQueue(page)
  await context.setOffline(true)
  await queueSale(page, 'same-operation')
  await expect(synchronize(page)).resolves.toMatchObject({ synced: 0 })
  expect(await readQueue(page)).toEqual([
    { id: 'same-operation', status: 'PENDING', saleNumber: null },
  ])
  await context.setOffline(false)

  const keys: string[] = []
  await page.route('**/api/sales', async (route) => {
    keys.push(route.request().postDataJSON().idempotencyKey)
    if (keys.length === 1) {
      await route.abort('connectionreset')
    } else {
      await route.fulfill({ json: receipt })
    }
  })

  await expect(synchronize(page)).resolves.toMatchObject({ synced: 0, pending: 1 })
  await expect(synchronize(page)).resolves.toMatchObject({ synced: 1, failed: 0 })
  expect(keys).toEqual(['same-operation', 'same-operation'])
  expect(await readQueue(page)).toEqual([
    { id: 'same-operation', status: 'SYNCED', saleNumber: 'POS-0101' },
  ])
})
