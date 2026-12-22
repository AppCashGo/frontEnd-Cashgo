import { createHmac } from "node:crypto";
import { chromium, expect, type APIRequestContext, type Page, test } from "@playwright/test";

test.setTimeout(90_000);

type BrowserSmokeLoginResponse = {
  accessToken: string;
  user: unknown;
};

type SmokeProductRecord = {
  id: number | string;
  name: string;
  cost: number | string;
  price: number | string;
  stock: number | string;
};

type SmokeCustomerReceivableRecord = {
  id: number | string;
  saleId: number | string;
  saleNumber: string;
  amount: number | string;
  paidAmount: number | string;
  balance: number | string;
  dueDate?: string | null;
  notes?: string | null;
  status: string;
};

type SmokeCustomerRecord = {
  id: number | string;
  name: string;
  balance: number | string;
  receivables?: SmokeCustomerReceivableRecord[];
};

type SmokeSaleRecord = {
  id: number | string;
  saleNumber: string;
  status?: string;
  payments?: Array<{
    id: number | string;
    amount: number | string;
    method: string;
  }>;
  accountReceivable?: SmokeCustomerReceivableRecord | null;
  total: number | string;
};

type SmokeCashRegisterPaymentSummary = {
  method: string;
  amount: number | string;
};

type SmokeCashRegisterSession = {
  id: number | string;
  status?: string;
  cashExpectedTotal: number | string;
  closingAmount?: number | string | null;
  difference?: number | string | null;
  salesTotal: number | string;
  paymentMethods: SmokeCashRegisterPaymentSummary[];
};

type SmokeMovementLedgerItem = {
  concept: string;
  amount: number | string | null;
  direction: string;
  kind: string;
  paymentMethod: string | null;
  productName: string | null;
  referenceId: number | string | null;
  referenceType: string | null;
};

type SmokeMovementsOverview = {
  receivablesTotal?: number | string;
  transactions: SmokeMovementLedgerItem[];
};

type SmokeInventoryMovementRecord = {
  id: number | string;
  productId: number | string;
  type: string;
  referenceType: string | null;
  quantity: number | string;
  previousStock: number | string;
  newStock: number | string;
  unitCost: number | string | null;
  reason: string | null;
};

type SmokeSupplierPurchaseRecord = {
  id: number | string;
  supplierId: number | string;
  status: string;
  total: number | string;
  inventoryReturnTotal?: number | string;
  paidAmount: number | string;
  balance: number | string;
  items: Array<{
    productId: number | string;
    quantity: number | string;
    unitCost: number | string;
    subtotal: number | string;
  }>;
};

type SmokeSupplierRecord = {
  id: number | string;
  name: string;
  email: string | null;
  phone: string | null;
};

type SmokeBusinessSettingsRecord = {
  businessName: string;
  currency: string;
  defaultLowStockThreshold: number;
  cashRegisterOpeningReminderEnabled: boolean;
  catalogShoppingEnabled: boolean;
  saleCompletionSoundEnabled: boolean;
  printTicketWidth: "58mm" | "80mm";
  printShowLogo: boolean;
  printShowTaxDetail: boolean;
  printFooterMessage: string;
};

let developmentSessionPromise: Promise<BrowserSmokeLoginResponse> | null = null;

function collectBrowserErrors(page: Page) {
  const browserErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") {
      const errorText = message.text();

      if (
        errorText.includes(
          "Support for defaultProps will be removed from function components",
        ) &&
        (errorText.includes("YAxis") || errorText.includes("XAxis"))
      ) {
        return;
      }

      browserErrors.push(errorText);
    }
  });
  page.on("pageerror", (error) => {
    browserErrors.push(error.message);
  });

  return browserErrors;
}

test("shows recovery controls when the application cannot start", async ({
  page,
}) => {
  await page.route("**/src/main.tsx*", async (route) => {
    await route.abort("failed");
  });

  await page.goto("/auth");

  const recovery = page.getByRole("alert", {
    name: "CashGo no pudo iniciar",
  });

  await expect(recovery).toBeVisible({ timeout: 6_000 });
  await expect(
    recovery.getByRole("link", { name: "Reintentar" }),
  ).toBeVisible();
  await expect(
    recovery.getByRole("link", { name: "Ir al acceso" }),
  ).toHaveAttribute("href", "/auth");
});

async function loginWithDevelopmentAccount(
  page: Page,
  request: APIRequestContext,
) {
  await page.goto("/auth");
  await expect(page.locator("body")).toContainText(/Cashgo/);

  const session = await fetchDevelopmentSession(request);
  await installAuthSession(page, session);

  return session;
}

async function fetchDevelopmentSession(request: APIRequestContext) {
  developmentSessionPromise ??= request
    .post(apiUrl("/auth/login"), {
      data: {
        identifier: "admin@cashgo.test",
        password: "admin12345",
      },
    })
    .then(async (loginResponse) => {
      const body = await loginResponse.text();

      if (!loginResponse.ok()) {
        throw new Error(
          `Development login failed with ${loginResponse.status()}: ${body}`,
        );
      }

      return JSON.parse(body) as BrowserSmokeLoginResponse;
    })
    .catch((error: unknown) => {
      developmentSessionPromise = null;
      throw error;
    });

  return developmentSessionPromise;
}

async function installAuthSession(
  page: Page,
  session: BrowserSmokeLoginResponse,
) {
  await page.addInitScript((authSession) => {
    window.localStorage.setItem(
      "cashgo-auth-session",
      JSON.stringify({
        state: authSession,
        version: 0,
      }),
    );
  }, session);
}

function apiUrl(path: string) {
  const backendPort = process.env.SMOKE_BACKEND_PORT ?? "3209";
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  return `http://127.0.0.1:${backendPort}/api${normalizedPath}`;
}

function authHeaders(session: BrowserSmokeLoginResponse) {
  return {
    Authorization: `Bearer ${session.accessToken}`,
  };
}

async function apiGet<T>(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  path: string,
) {
  const response = await request.get(apiUrl(path), {
    headers: authHeaders(session),
  });
  expect(response.ok()).toBe(true);

  return (await response.json()) as T;
}

async function apiGetNullable<T>(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  path: string,
) {
  const response = await request.get(apiUrl(path), {
    headers: authHeaders(session),
  });
  expect(response.ok()).toBe(true);

  const body = await response.text();
  if (!body.trim()) {
    return null;
  }

  return JSON.parse(body) as T;
}

async function apiPost<T>(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  path: string,
  data: unknown,
) {
  const response = await request.post(apiUrl(path), {
    data,
    headers: authHeaders(session),
  });
  expect(response.ok()).toBe(true);

  return (await response.json()) as T;
}

async function safeApiPatch(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  path: string,
  data: unknown,
) {
  try {
    await request.patch(apiUrl(path), {
      data,
      headers: authHeaders(session),
      timeout: 15_000,
    });
  } catch {
    // Cleanup requests must never hide the UI/API assertion that ran first.
  }
}

async function safeApiDelete(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  path: string,
) {
  try {
    await request.delete(apiUrl(path), {
      headers: authHeaders(session),
      timeout: 15_000,
    });
  } catch {
    // Cleanup requests must never hide the UI/API assertion that ran first.
  }
}

async function generateUniqueSupplierPhone(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  prefix: string,
) {
  const suppliers = await apiGet<SmokeSupplierRecord[]>(
    request,
    session,
    "/suppliers",
  );
  const existingPhones = new Set(
    suppliers.map((supplier) => supplier.phone).filter(Boolean),
  );

  for (let attempt = 0; attempt < 30; attempt += 1) {
    const suffix = String(
      Date.now() + Math.floor(Math.random() * 1_000_000) + attempt,
    )
      .slice(-7)
      .padStart(7, "0");
    const candidate = `${prefix}${suffix}`;

    if (!existingPhones.has(candidate)) {
      return candidate;
    }
  }

  throw new Error("Unable to generate a unique supplier phone for smoke test.");
}

async function closeCurrentCashRegisterIfAny(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
) {
  const currentSession = await apiGetNullable<SmokeCashRegisterSession>(
    request,
    session,
    "/cash-register/current",
  );

  if (!currentSession) {
    return null;
  }

  return apiPost<SmokeCashRegisterSession>(
    request,
    session,
    "/cash-register/close",
    {
      closingAmount: toNumber(currentSession.cashExpectedTotal),
      closingNote: "Browser smoke cleanup before opening a new register",
    },
  );
}

async function ensureOpenCashRegister(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
) {
  const currentSession = await apiGetNullable<SmokeCashRegisterSession>(
    request,
    session,
    "/cash-register/current",
  );

  if (currentSession) {
    return currentSession;
  }

  return apiPost<SmokeCashRegisterSession>(
    request,
    session,
    "/cash-register/open",
    {
      openingAmount: 0,
      openingNote: "Browser smoke cash register session",
    },
  );
}

async function createSmokeProduct(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  runId: string,
  isVisibleInCatalog = false,
) {
  return apiPost<SmokeProductRecord>(request, session, "/products", {
    name: `Smoke POS ${runId}`,
    sku: `SMOKE-POS-${runId}`,
    cost: 400,
    price: 1200,
    stock: 3,
    minStock: 0,
    unit: "UNIT",
    isActive: true,
    isVisibleInCatalog,
    taxLabel: "Sin impuesto",
    taxRate: 0,
  });
}

async function createSmokeCustomer(
  request: APIRequestContext,
  session: BrowserSmokeLoginResponse,
  runId: string,
) {
  const uniqueDigits = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;

  return apiPost<SmokeCustomerRecord>(request, session, "/customers", {
    name: `Smoke Credit ${runId}`,
    phone: `320${uniqueDigits.slice(-7)}`,
    email: `smoke-credit-${uniqueDigits.slice(-8)}@cashgo.test`,
    notes: "Browser smoke credit sale customer",
  });
}

function toNumber(value: number | string | null | undefined) {
  return Number(value ?? 0);
}

function getPaymentSummaryAmount(
  session: SmokeCashRegisterSession,
  method: string,
) {
  return toNumber(
    session.paymentMethods.find(
      (paymentSummary) => paymentSummary.method === method,
    )?.amount,
  );
}

test("logs in with the development account and loads the sales workspace", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
  await expect(
    page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
  ).toBeVisible();
  const categoryFilter = page.getByRole("group", {
    name: "Filtrar productos por categoría",
  });
  await expect(categoryFilter).toBeVisible();
  expect(await categoryFilter.getByRole("button").count()).toBeLessThanOrEqual(7);
  expect(browserErrors).toEqual([]);
});

test("adds a scanned product once and keeps checkout inside a tablet viewport", async ({
  page,
  request,
}) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 1024, height: 844 });

  const barcode = "7701234567890";
  const product = {
    id: 900001,
    barcode,
    name: "Producto de prueba del lector",
    sku: "SMOKE-LECTOR",
    price: 1200,
    cost: 400,
    stock: 3,
    minStock: 0,
    unit: "UNIT",
    isActive: true,
    isVisibleInCatalog: true,
    taxRate: 0,
  };
  await page.route("**/api/products", (route) => route.fulfill({ json: [product] }));
  await page.goto("/sales/new");

  const search = page.getByRole("searchbox", { name: "Buscar o escanear código" });
  await expect(page.getByRole("button", { name: /^Producto de prueba del lector/ })).toBeVisible();
  await page.keyboard.press("F2");
  await expect(search).toBeFocused();
  await search.pressSequentially(barcode.slice(0, 6), { delay: 10 });
  await page.waitForTimeout(115); // Outlast the background reader's key interval.
  await search.pressSequentially(barcode.slice(6), { delay: 10 });
  await expect(search).toHaveValue(barcode);
  await search.press("Enter");
  await expect(page.getByText(product.name + " se agregó a la venta.")).toBeVisible();

  const cart = page.getByRole("complementary", { name: "Canasta y cobro" });
  await expect(cart.getByRole("spinbutton")).toHaveValue("1");
  await page.keyboard.press("F4");
  await expect(cart.getByRole("heading", { name: "Finalizar venta" })).toBeFocused();
  await expect(cart.getByRole("button", { name: /crear venta/i })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);
});

for (const width of [390, 1440]) {
  test(`uses the full barcode and retries fiscal availability without clearing checkout at ${width}px`, async ({ page, request }) => {
    await loginWithDevelopmentAccount(page, request);
    await page.setViewportSize({ width, height: 900 });
    const barcode = "7701234567890";
    await page.route("**/api/products", (route) => route.fulfill({
      json: [{
        id: 900001, name: "Producto del lector", barcode, sku: "SMOKE-FISCAL-RETRY",
        price: 1200, stock: 3, minStock: 0, unit: "UNIT", isActive: true,
        isVisibleInCatalog: true, taxRate: 0,
      }],
    }));
    let checks = 0;
    const retryResponse = Promise.withResolvers<void>();
    await page.route("**/api/billing/alegra/checkout", async (route) => {
      checks += 1;
      if (checks === 1) return route.fulfill({ status: 502, json: { message: "Error temporal" } });
      await retryResponse.promise;
      return route.fulfill({ json: { issuanceEnabled: true } });
    });
    await page.goto("/sales/new");
    await expect(page.getByRole("button", { name: /^Producto del lector/ })).toBeVisible();
    const search = page.getByRole("searchbox", { name: "Buscar o escanear código" });
    await search.pressSequentially(barcode.slice(0, 6), { delay: 8 });
    await page.waitForTimeout(115);
    await search.pressSequentially(barcode.slice(6), { delay: 8 });
    await search.press("Enter");
    await expect(page.getByText("Producto del lector se agregó a la venta.")).toBeVisible();
    if (width === 390) await page.getByRole("button", { name: /Ver canasta/ }).click();
    const cart = page.getByRole("complementary", { name: "Canasta y cobro" });
    await expect(cart.getByRole("spinbutton")).toHaveValue("1");
    await cart.getByRole("button", { name: "Ir al cobro" }).click();
    const invoice = cart.getByRole("checkbox", { name: "Facturar electrónicamente" });
    await expect(invoice).toBeDisabled();
    await expect(invoice).toHaveAccessibleDescription(/No pudimos verificar/);
    await expect(page.getByText("Emisión desactivada para este negocio.", { exact: true })).toHaveCount(0);
    try {
      await cart.getByRole("button", { name: "Reintentar verificación" }).click();
      await expect(invoice).toHaveAccessibleDescription(/Verificando la disponibilidad/);
    } finally {
      retryResponse.resolve();
    }
    await expect(invoice).toHaveAccessibleDescription(/Selecciona un cliente con documento y correo/);
    await expect(cart.getByRole("heading", { name: "Finalizar venta" })).toBeVisible();
    await expect(cart.getByText("1 unidad en la canasta")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });

  test(`separates billing errors from an empty history and retries the active filter at ${width}px`, async ({ page, request }) => {
    await loginWithDevelopmentAccount(page, request);
    await page.setViewportSize({ width, height: 900 });
    let recovered = false;
    let lastFilter: string | null = null;
    const recover = Promise.withResolvers<void>();
    await page.route(/\/api\/billing(?:\?|$)/, async (route) => {
      const search = new URL(route.request().url()).searchParams.get("search");
      if (!search) return route.fulfill({ json: [] });
      lastFilter = search;
      if (!recovered) return route.fulfill({ status: 500, json: { message: "Error temporal" } });
      await recover.promise;
      return route.fulfill({ json: [] });
    });
    await page.goto("/billing");
    const empty = page.getByText("Todavía no hay comprobantes registrados.", { exact: true });
    await expect(empty).toBeVisible();
    const search = page.getByRole("searchbox", { name: "Buscar comprobante o cliente" });
    await search.fill("CG-123");
    await expect(page.getByRole("alert").filter({ hasText: "No pudimos cargar la facturación" })).toBeVisible();
    await expect(empty).toHaveCount(0);
    await expect(page.getByText("Totales de facturación no disponibles.")).toBeVisible();
    recovered = true;
    try {
      await page.getByRole("button", { name: "Reintentar", exact: true }).click();
      await expect(page.getByRole("status").filter({ hasText: "Cargando comprobantes" })).toBeVisible();
    } finally {
      recover.resolve();
    }
    await expect(empty).toBeVisible();
    await expect(search).toHaveValue("CG-123");
    expect(lastFilter).toBe("CG-123");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const width of [390, 1440]) {
  test(`previews and prints a draft without leaving checkout at ${width}px`, async ({ page, request }) => {
    await loginWithDevelopmentAccount(page, request);
    await page.setViewportSize({ width, height: 900 });
    await page.route("**/api/products", (route) => route.fulfill({ json: [{
      id: 900001, name: "Producto <especial>", sku: "PREF-1", price: 1200, stock: 3,
      minStock: 0, unit: "UNIT", isActive: true, isVisibleInCatalog: true, taxRate: 0,
    }] }));

    await page.goto("/sales/new");
    await page.getByRole("button", { name: /^Producto <especial>/ }).click();
    if (width === 390) await page.getByRole("button", { name: /Ver canasta/ }).click();
    await page.getByRole("button", { name: "Ir al cobro" }).click();
    await page.getByLabel("Nota del comprobante").fill("Entregar por la tarde");
    const opener = page.getByRole("button", { name: "Imprimir prefactura" });
    const initialTabs = page.context().pages().length;
    await opener.click();

    const preview = page.getByRole("dialog", { name: "Vista previa de la prefactura" });
    const documentFrame = preview.frameLocator('iframe[title="Documento de prefactura"]');
    await expect(documentFrame.getByRole("columnheader", { name: "Precio unit." })).toBeVisible();
    await expect(documentFrame.getByRole("rowheader", { name: "Producto <especial>" })).toBeVisible();
    await expect(documentFrame.getByText("Entregar por la tarde")).toBeVisible();
    await expect(documentFrame.getByRole("heading", { name: "Forma de pago prevista" })).toBeVisible();
    await expect(preview.getByRole("button", { name: "Volver a la venta" })).toBeInViewport();
    await expect(preview.getByRole("button", { name: "Imprimir o guardar PDF" })).toBeEnabled();
    await preview.locator("iframe").evaluate((element) => {
      const printFrame = (element as HTMLIFrameElement).contentWindow!;
      printFrame.print = () => printFrame.document.body.setAttribute("data-print-called", "true");
    });
    await preview.getByRole("button", { name: "Imprimir o guardar PDF" }).click();
    await expect(documentFrame.locator("body")).toHaveAttribute("data-print-called", "true");
    expect(page.context().pages()).toHaveLength(initialTabs);
    await expect(page).toHaveURL(/\/sales\/new$/);

    await preview.getByLabel("Formato").selectOption("thermal");
    await expect(documentFrame.locator("main")).toHaveClass(/thermal/);
    await preview.getByRole("button", { name: "Volver a la venta" }).click();
    await expect(preview).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(page.getByLabel("Nota del comprobante")).toHaveValue("Entregar por la tarde");
    await expect(page.getByText("1 unidad en la canasta")).toBeVisible();

    await opener.click();
    await preview.press("Escape");
    await expect(preview).toBeHidden();
  });
}

test("looks up a new POS customer on document blur and clears DIAN data when it changes", async ({
  page,
  request,
}) => {
  await loginWithDevelopmentAccount(page, request);
  await page.route("**/api/billing/alegra/checkout", (route) =>
    route.fulfill({ json: { issuanceEnabled: true } }),
  );
  await page.route("**/api/customers", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/products", (route) => route.fulfill({
    json: [{
      id: 900001, name: "Producto fiscal de prueba", sku: "SMOKE-FISCAL",
      price: 1200, stock: 3, minStock: 0, unit: "UNIT", isActive: true,
      isVisibleInCatalog: true, taxRate: 0,
    }],
  }));
  let lookups = 0;
  const firstLookup = Promise.withResolvers<void>();
  await page.route("**/api/billing/alanube/production/checkout/buyer-lookup", async (route) => {
    lookups += 1;
    const isFirstLookup = lookups === 1;
    expect(route.request().postDataJSON()).toEqual({
      documentType: "CC",
      documentNumber: isFirstLookup ? "1399991" : "1399992",
    });
    if (isFirstLookup) await firstLookup.promise;
    return route.fulfill({
      json: isFirstLookup
        ? { name: "Cliente de prueba", email: "cliente@example.com" }
        : { name: null, email: null },
    });
  });

  await page.goto("/sales/new");
  await page.getByRole("button", { name: /^Producto fiscal de prueba/ }).click();
  await page.getByRole("button", { name: "Ir al cobro" }).click();
  await page.getByRole("button", { name: "Crear cliente sin salir de la venta" }).click();
  const drawer = page.getByRole("dialog", { name: "Crear cliente" });
  const document = drawer.getByLabel("Número de documento");
  const name = drawer.getByLabel("Nombre o razón social");
  const email = drawer.getByLabel("Correo electrónico");
  const status = drawer.getByRole("status", { name: "Consulta DIAN" });
  await document.fill("1.399.991");
  expect(lookups).toBe(0);
  await document.press("Tab");
  try {
    await expect(status).toContainText("Consultando la DIAN");
    await expect(status.locator("[data-state=loading]")).toBeVisible();
    await expect(name).toBeFocused();
    await expect(drawer.getByRole("button", { name: "Crear y seleccionar" })).toBeDisabled();
  } finally {
    firstLookup.resolve();
  }
  await expect(status).toContainText("Datos encontrados");
  await expect(name).toHaveValue("Cliente de prueba");
  await expect(email).toHaveValue("cliente@example.com");

  await document.fill("1399991");
  await email.click();
  await expect(name).toHaveValue("Cliente de prueba");
  expect(lookups).toBe(1);

  await document.fill("1399992");
  await expect(name).toHaveValue("");
  await expect(email).toHaveValue("");
  await name.click();
  await expect(status).toContainText("Sin datos para este documento");
  expect(lookups).toBe(2);
  await expect(name).toBeEditable();
  await expect(email).toBeEditable();
});

test("keeps keyboard focus inside the POS drawer and restores focus after closing", async ({
  page,
  request,
}) => {
  await loginWithDevelopmentAccount(page, request);
  await page.goto("/sales/new");

  const skip = page.getByRole("button", { name: "Ir al contenido" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const trigger = page.getByRole("button", { name: "Ordenar inventario" });
  await trigger.click();
  const drawer = page.getByRole("dialog", { name: "Ordenar inventario" });
  await expect(drawer).toBeFocused();
  const drawerButtons = drawer.getByRole("button");
  await page.keyboard.press("Shift+Tab");
  await expect(drawerButtons.last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(drawerButtons.first()).toBeFocused();
  await page.keyboard.press("Escape");
  const confirmation = page.getByRole("dialog", { name: "¿Descartar los cambios?" });
  await expect(confirmation).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(drawerButtons.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await confirmation.getByRole("button", { name: "Sí, salir" }).click();
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("clears sales filters without changing the selected period", async ({
  page,
  request,
}) => {
  await loginWithDevelopmentAccount(page, request);
  await page.goto("/sales");
  const week = page.getByRole("button", { name: "Esta semana" });
  await week.click();
  const search = page.getByRole("searchbox", { name: "Buscar" });
  await search.fill("Prueba de filtro");
  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(search).toHaveValue("");
  await expect(week).toHaveAttribute("aria-pressed", "true");
});

test("uses production billing when opening an old testing link", async ({ page, request }) => {
  const session = await loginWithDevelopmentAccount(page, request);
  const headers = authHeaders(session);
  expect((await request.get(apiUrl("/billing/alanube/sandbox/invoices"), { headers })).status()).toBe(404);
  expect((await request.post(apiUrl("/billing/alanube/sandbox/checkout/sales/901234"), { headers })).status()).toBe(404);
  expect((await request.post(apiUrl("/billing/dian-habilitation/buyers"), { headers })).status()).toBe(404);
  expect((await request.get(apiUrl("/billing/alanube/production"), { headers })).ok()).toBe(true);

  const legacyCalls: string[] = [];
  page.on("request", (call) => {
    if (/\/billing\/(alanube\/sandbox|dian-habilitation)/.test(call.url())) {
      legacyCalls.push(call.url());
    }
  });

  await page.goto("/billing?sandboxSale=901234");
  await expect(page.getByRole("heading", { name: "Resumen de facturación" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Vistas de facturación" })).toHaveCount(0);

  await page.route("**/api/billing/alanube/production", (route) => route.fulfill({
    json: { available: true, permitted: true, issuanceEnabled: false, autoInvoiceSales: false, testSetId: null, resolution: null },
  }));
  await page.goto("/settings?tab=billing");
  const dian = page.getByRole("region", { name: "Habilitación de la DIAN" });
  await expect(dian.getByLabel("TestSetId de la DIAN", { exact: false })).toBeVisible();
  await expect(dian.getByRole("button", { name: "Guardar y verificar" })).toBeVisible();
  expect(legacyCalls).toEqual([]);
});

test("uses a DIAN resolution number and reviews only the RUT before saving", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 1440, height: 900 });
  let saved: unknown;
  await page.route("**/api/billing/alanube/production", (route) => route.fulfill({
    json: { available: true, permitted: true, issuanceEnabled: true, autoInvoiceSales: false, testSetId: null,
      resolution: saved
        ? { number: "18760000000002", prefix: "FAC", nextNumber: 11, remaining: 90, verified: true }
        : { number: "18760000000001", prefix: "CG", nextNumber: 10, remaining: 90, verified: true } },
  }));
  await page.route("**/api/billing/alanube/production/fiscal-documents/rut/review", (route) => route.fulfill({
    json: { nit: "900123456", verificationDigit: "8", name: "Comercio ficticio", address: "Calle 1",
      email: "fiscal@example.test", city: "11001", department: "11", regimeCode: "R-99-PN", organizationType: "2" },
  }));
  await page.route("**/api/billing/alanube/production/setup", (route) => {
    saved = route.request().postDataJSON();
    return route.fulfill({ json: { status: "ready" } });
  });
  await page.goto("/settings?tab=billing");
  const dian = page.getByRole("region", { name: "Habilitación de la DIAN" });
  const numbering = page.getByRole("region", { name: "Numeración autorizada" });
  await expect(numbering).toBeVisible();
  const dianBox = await dian.boundingBox();
  const numberingBox = await numbering.boundingBox();
  expect(numberingBox?.x ?? 0).toBeGreaterThan((dianBox?.x ?? 0) + (dianBox?.width ?? 0));
  await page.getByLabel("Número de resolución", { exact: false }).click();
  const assistant = page.getByRole("region", { name: "Asistente de configuración fiscal" });
  const pdf = { name: "ficticio.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") };
  await expect(assistant.locator('input[type="file"]')).toHaveCount(1);
  await expect(assistant.getByLabel("Prefijo de la resolución")).toHaveCount(0);
  await page.getByLabel("Número de resolución", { exact: false }).fill("18760000000002");
  await expect(page.getByLabel("Próximo consecutivo", { exact: false })).toHaveValue("");
  const upload = assistant.getByLabel("Registro Único Tributario (RUT)", { exact: true });
  await expect(assistant.getByRole("button", { name: "Leer RUT con IA" })).toHaveCount(0);
  await upload.focus();
  await expect(upload).toBeFocused();
  await upload.setInputFiles(pdf);
  await expect(assistant.getByText(pdf.name, { exact: true })).toBeVisible();
  await assistant.getByRole("button", { name: "Quitar PDF" }).click();
  await expect(assistant.getByText(pdf.name, { exact: true })).toHaveCount(0);
  await upload.setInputFiles(pdf);
  await assistant.getByRole("button", { name: "Leer RUT con IA" }).click();
  await expect(assistant.getByLabel("Nombre legal según el RUT")).toHaveValue("Comercio ficticio");
  const responsibility = assistant.getByLabel("Responsabilidad fiscal", { exact: true });
  await expect(responsibility).toHaveValue("R-99-PN");
  const guidance = assistant.getByText(/Consulta la casilla 53 del RUT/);
  await expect(guidance).toBeHidden();
  await assistant.getByText("Ayuda con el código fiscal", { exact: true }).click();
  await expect(guidance).toBeVisible();
  expect(saved).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await assistant.evaluate((el) => el.getBoundingClientRect().width)).toBeLessThanOrEqual(390);
  await page.getByLabel("Próximo consecutivo", { exact: false }).fill("11");
  await page.getByRole("button", { name: "Guardar y verificar" }).click();
  await expect(page.getByText("La numeración fue verificada. Ya puedes facturar desde Caja.")).toBeVisible();
  await expect(page.getByText("Próximo número en CashGo FAC11")).toBeVisible();
  expect(saved).not.toHaveProperty("expectedPrefix");
  expect(saved).toMatchObject({ resolutionNumber: "18760000000002", nextNumber: 11,
    fiscalProfile: { nit: "900123456", name: "Comercio ficticio", organizationType: 2, regimeCode: "R-99-PN" } });
});

test("loads the operational sales summary and opens the existing POS", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  const session = await loginWithDevelopmentAccount(page, request);
  await ensureOpenCashRegister(request, session);
  await page.goto("/sales");

  await expect(page).toHaveURL(/\/sales$/);
  await expect(
    page.getByRole("heading", { name: "Ventas", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Ventas totales", { exact: true })).toBeVisible();
  await expect(page.getByText("Ganancias totales", { exact: true })).toBeVisible();
  await expect(page.getByText("N.º de ventas", { exact: true })).toBeVisible();
  await expect(page.getByText("Cobrado", { exact: true })).toBeVisible();
  await expect(page.getByText("Por cobrar", { exact: true })).toBeVisible();

  const metricLabels = [
    "Ventas totales",
    "Ganancias totales",
    "N.º de ventas",
    "Cobrado",
    "Por cobrar",
  ];
  for (const label of metricLabels) {
    const metricCard = page.getByText(label, { exact: true }).locator("..");
    const box = await metricCard.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(200);
    expect(box?.height ?? Number.POSITIVE_INFINITY).toBeLessThan(320);
  }

  await expect(
    page.getByRole("heading", { name: "Historial de ventas" }),
  ).toBeVisible();
  await expect(
    page.locator("label").filter({ hasText: /^Vendedor/ }).first(),
  ).toBeVisible();
  await expect(
    page.locator("label").filter({ hasText: /^Estado/ }).first(),
  ).toBeVisible();
  await expect(
    page.locator("label").filter({ hasText: /^Medio de pago/ }).first(),
  ).toBeVisible();

  await page.getByRole("button", { name: /registrar venta/i }).click();
  await expect(page).toHaveURL(/\/sales\/new$/);
  await expect(
    page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
  ).toBeVisible();
  expect(browserErrors).toEqual([]);
});

test("opens the responsive sales history and returns workspace", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sales/new");
  await expect(
    page.getByRole("button", { name: "Filtrar por categoría" }),
  ).toBeVisible();
  await page.getByText("Operaciones", { exact: true }).click();
  await page.getByRole("button", { name: "Historial de ventas" }).click();

  const drawer = page.getByRole("dialog", { name: "Historial de ventas" });
  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByPlaceholder("Buscar por venta o cliente"),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText(
    "Unexpected Application Error",
  );
  expect(browserErrors).toEqual([]);
});

test("closes the current cash register from the sales workspace", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const cashRegister = await ensureOpenCashRegister(request, session);
  const expectedCashAmount = toNumber(cashRegister.cashExpectedTotal);

  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
  await expect(
    page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
  ).toBeVisible();

  await page.getByRole("button", { name: /caja abierta/i }).click();
  await expect(page).toHaveURL(/\/cash-register$/);
  await page.getByRole("button", { name: "Cerrar caja", exact: true }).click();

  const closeDrawer = page.getByRole("dialog", { name: "Cerrar caja" });
  await expect(closeDrawer).toBeVisible();
  await closeDrawer
    .locator("label")
    .filter({ hasText: /^Efectivo/ })
    .locator('input[inputmode="decimal"]')
    .fill(expectedCashAmount.toFixed(2));
  await closeDrawer.getByRole("button", { name: "Revisar arqueo", exact: true }).click();

  const reviewDrawer = page.getByRole("dialog", {
    name: "Revisar arqueo",
  });
  await expect(reviewDrawer).toBeVisible();
  await expect(reviewDrawer.getByText("Conteo por medio de pago")).toBeVisible();
  await expect(reviewDrawer.getByText("Resumen del turno")).toBeVisible();

  const closeResponsePromise = page.waitForResponse((response) => {
    const requestInfo = response.request();
    const pathname = new URL(response.url()).pathname;

    return (
      requestInfo.method() === "POST" &&
      pathname.endsWith("/api/cash-register/close") &&
      response.ok()
    );
  });

  await reviewDrawer
    .getByRole("button", { name: "Confirmar cierre" })
    .click();

  const closeResponse = await closeResponsePromise;
  const closedCashRegister =
    (await closeResponse.json()) as SmokeCashRegisterSession;

  expect(String(closedCashRegister.id)).toBe(String(cashRegister.id));
  expect(closedCashRegister.status).toBe("CLOSED");
  expect(toNumber(closedCashRegister.closingAmount)).toBe(expectedCashAmount);
  expect(toNumber(closedCashRegister.difference)).toBe(0);

  await expect(reviewDrawer).toBeHidden();
  await expect(
    page.getByRole("button", { name: /abrir caja/i }),
  ).toBeVisible();

  const currentCashRegister = await apiGetNullable<SmokeCashRegisterSession>(
    request,
    session,
    "/cash-register/current",
  );
  expect(currentCashRegister).toBeNull();
  expect(browserErrors).toEqual([]);
});

test("opens a cash register from sales and rejects duplicate sessions", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);

  await closeCurrentCashRegisterIfAny(request, session);

  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
  await expect(
    page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
  ).toBeVisible();

  const openDrawer = page.getByRole("dialog", { name: "Abrir caja" });
  await expect(openDrawer).toBeVisible();
  await openDrawer
    .locator("label")
    .filter({ hasText: /^Efectivo/ })
    .locator('input[inputmode="decimal"]')
    .fill("25000");

  const openResponsePromise = page.waitForResponse((response) => {
    const requestInfo = response.request();
    const pathname = new URL(response.url()).pathname;

    return (
      requestInfo.method() === "POST" &&
      pathname.endsWith("/api/cash-register/open") &&
      response.ok()
    );
  });

  await openDrawer.getByRole("button", { name: "Empezar turno" }).click();

  const openResponse = await openResponsePromise;
  const openedSession = (await openResponse.json()) as SmokeCashRegisterSession;

  expect(openedSession.status).toBe("OPEN");
  expect(toNumber(openedSession.cashExpectedTotal)).toBe(25000);
  await expect(openDrawer).toBeHidden();
  await expect(
    page.getByRole("button", { name: /caja abierta/i }),
  ).toBeVisible();

  await page.getByRole("button", { name: /caja abierta/i }).click();
  await expect(page).toHaveURL(/\/cash-register$/);
  await expect(
    page.getByRole("heading", { name: "Caja", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cerrar caja", exact: true }),
  ).toBeVisible();

  const duplicateOpenResponse = await request.post(
    apiUrl("/cash-register/open"),
    {
      data: {
        openingAmount: 1000,
        openingNote: "Browser smoke duplicate open guard",
      },
      headers: authHeaders(session),
    },
  );
  expect(duplicateOpenResponse.status()).toBe(400);

  const currentSession = await apiGetNullable<SmokeCashRegisterSession>(
    request,
    session,
    "/cash-register/current",
  );
  expect(String(currentSession?.id)).toBe(String(openedSession.id));
  expect(browserErrors).toEqual([]);
});

test("creates a POS cash sale, decrements stock and records the movement", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const product = await createSmokeProduct(request, session, runId, true);
  const cashRegister = await ensureOpenCashRegister(request, session);
  let createdSale: SmokeSaleRecord | null = null;

  try {
  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
    ).toBeVisible();

    await page.getByRole("searchbox", { name: "Buscar o escanear código" }).fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    const cartPanel = page.getByRole("complementary", { name: "Canasta y cobro" });
    await expect(cartPanel.getByText(product.name)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ir al cobro" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Ir al cobro" }).click();

    await expect(
      page.getByRole("heading", { name: /finalizar venta/i }),
    ).toBeVisible();

    const saleResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/sales") &&
        response.ok()
      );
    });

    await page.getByRole("button", { name: /crear venta/i }).click();

    const changeModal = page.getByRole("dialog", {
      name: "Calcula el cambio de tu venta",
    });
    await expect(changeModal).toBeVisible();
    await expect(changeModal.getByText("Valor a devolver")).toBeVisible();
    await changeModal.getByRole("button", { name: "Confirmar" }).click();

    const saleResponse = await saleResponsePromise;
    createdSale = (await saleResponse.json()) as SmokeSaleRecord;

    const successDrawer = page.getByRole("dialog", {
      name: "Venta creada con éxito",
    });
    await expect(successDrawer).toBeVisible();
    await expect(successDrawer).toContainText(createdSale.saleNumber);
    await expect(successDrawer).toContainText("$ 1.200");

    const receiptDownloadPromise = page.waitForEvent("download");
    await successDrawer
      .getByRole("button", { name: "Descargar", exact: true })
      .click();
    const receiptDownload = await receiptDownloadPromise;
    expect(receiptDownload.suggestedFilename()).toMatch(/\.pdf$/i);

    const productsAfterSale = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const soldProduct = productsAfterSale.find(
      (candidate) => String(candidate.id) === String(product.id),
    );
    expect(soldProduct).toBeDefined();
    expect(toNumber(soldProduct?.stock)).toBe(toNumber(product.stock) - 1);

    const cashRegisterAfterSale = await apiGet<SmokeCashRegisterSession>(
      request,
      session,
      "/cash-register/current",
    );
    const cashSummary = cashRegisterAfterSale.paymentMethods.find(
      (paymentSummary) => paymentSummary.method === "CASH",
    );
    expect(String(cashRegisterAfterSale.id)).toBe(String(cashRegister.id));
    expect(toNumber(cashRegisterAfterSale.salesTotal)).toBeGreaterThanOrEqual(
      toNumber(product.price),
    );
    expect(toNumber(cashSummary?.amount)).toBeGreaterThanOrEqual(
      toNumber(product.price),
    );

    const movementsOverview = await apiGet<SmokeMovementsOverview>(
      request,
      session,
      `/movements/overview?search=${encodeURIComponent(
        createdSale.saleNumber,
      )}`,
    );
    const saleMovement = movementsOverview.transactions.find(
      (transaction) =>
        transaction.kind === "SALE" &&
        transaction.direction === "IN" &&
        String(transaction.referenceId) === String(createdSale?.id),
    );

    expect(saleMovement).toBeDefined();
    expect(saleMovement?.concept).toContain(createdSale.saleNumber);
    expect(saleMovement?.paymentMethod).toBe("CASH");
    expect(toNumber(saleMovement?.amount)).toBe(toNumber(product.price));
    expect(browserErrors).toEqual([]);
  } finally {
    if (createdSale) {
      await safeApiPatch(request, session, `/sales/${createdSale.id}/cancel`, {
        reason: "Browser smoke cleanup",
      });
    }

    await safeApiDelete(request, session, `/products/${product.id}`);
  }
});

test("creates a POS split-payment sale and records each payment method", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const product = await createSmokeProduct(request, session, runId, true);
  const cashRegisterBeforeSale = await ensureOpenCashRegister(request, session);
  const cardTotalBeforeSale = getPaymentSummaryAmount(
    cashRegisterBeforeSale,
    "CARD",
  );
  const transferTotalBeforeSale = getPaymentSummaryAmount(
    cashRegisterBeforeSale,
    "TRANSFER",
  );
  let createdSale: SmokeSaleRecord | null = null;

  try {
  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
    ).toBeVisible();

    await page.getByRole("searchbox", { name: "Buscar o escanear código" }).fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    await expect(
      page.getByRole("button", { name: "Ir al cobro" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Ir al cobro" }).click();

    const paymentPanel = page.getByRole("complementary", { name: "Canasta y cobro" });
    await expect(
      paymentPanel.getByRole("heading", { name: /finalizar venta/i }),
    ).toBeVisible();

    await paymentPanel.getByRole("button", { exact: true, name: "2" }).click();

    const splitPaymentItems = paymentPanel.locator("label", {
      hasText: "Método de pago",
    });
    await splitPaymentItems.nth(0).locator("select").selectOption({
      label: "Tarjeta",
    });
    await splitPaymentItems.nth(1).locator("select").selectOption({
      label: "Transferencia bancaria",
    });
    await expect(
      paymentPanel.getByText("Los pagos suman el total de la orden:"),
    ).toBeVisible();

    const saleResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/sales") &&
        response.ok()
      );
    });

    await paymentPanel.getByRole("button", { name: /crear venta/i }).click();

    const saleResponse = await saleResponsePromise;
    createdSale = (await saleResponse.json()) as SmokeSaleRecord;

    const successDrawer = page.getByRole("dialog", {
      name: "Venta creada con éxito",
    });
    await expect(successDrawer).toBeVisible();
    await expect(successDrawer).toContainText(createdSale.saleNumber);
    await expect(successDrawer).toContainText("$ 1.200");

    expect(createdSale.status).toBe("COMPLETED");
    expect(createdSale.payments ?? []).toHaveLength(2);
    expect(createdSale.accountReceivable ?? null).toBeNull();

    const cardPayment = createdSale.payments?.find(
      (payment) => payment.method === "CARD",
    );
    const transferPayment = createdSale.payments?.find(
      (payment) => payment.method === "TRANSFER",
    );
    expect(toNumber(cardPayment?.amount)).toBe(600);
    expect(toNumber(transferPayment?.amount)).toBe(600);

    const productsAfterSale = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const soldProduct = productsAfterSale.find(
      (candidate) => String(candidate.id) === String(product.id),
    );
    expect(soldProduct).toBeDefined();
    expect(toNumber(soldProduct?.stock)).toBe(toNumber(product.stock) - 1);

    const cashRegisterAfterSale = await apiGet<SmokeCashRegisterSession>(
      request,
      session,
      "/cash-register/current",
    );
    expect(String(cashRegisterAfterSale.id)).toBe(
      String(cashRegisterBeforeSale.id),
    );
    expect(
      getPaymentSummaryAmount(cashRegisterAfterSale, "CARD") -
        cardTotalBeforeSale,
    ).toBe(600);
    expect(
      getPaymentSummaryAmount(cashRegisterAfterSale, "TRANSFER") -
        transferTotalBeforeSale,
    ).toBe(600);

    const movementsOverview = await apiGet<SmokeMovementsOverview>(
      request,
      session,
      `/movements/overview?search=${encodeURIComponent(
        createdSale.saleNumber,
      )}`,
    );
    const saleMovement = movementsOverview.transactions.find(
      (transaction) =>
        transaction.kind === "SALE" &&
        transaction.direction === "IN" &&
        String(transaction.referenceId) === String(createdSale?.id),
    );

    expect(saleMovement).toBeDefined();
    expect(saleMovement?.concept).toContain(createdSale.saleNumber);
    expect(saleMovement?.paymentMethod).toBeNull();
    expect(toNumber(saleMovement?.amount)).toBe(toNumber(product.price));
    expect(browserErrors).toEqual([]);
  } finally {
    if (createdSale) {
      await safeApiPatch(request, session, `/sales/${createdSale.id}/cancel`, {
        reason: "Browser smoke cleanup",
      });
    }

    await safeApiDelete(request, session, `/products/${product.id}`);
  }
});

test("cancels a POS sale from movements and restores stock", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const product = await createSmokeProduct(request, session, runId, true);
  let createdSale: SmokeSaleRecord | null = null;
  let wasCancelledFromUi = false;

  try {
    await ensureOpenCashRegister(request, session);

  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
    ).toBeVisible();

    await page.getByRole("searchbox", { name: "Buscar o escanear código" }).fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    await expect(
      page.getByRole("button", { name: "Ir al cobro" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Ir al cobro" }).click();

    const paymentPanel = page.getByRole("complementary", { name: "Canasta y cobro" });
    await expect(
      paymentPanel.getByRole("heading", { name: /finalizar venta/i }),
    ).toBeVisible();
    await paymentPanel.getByRole("button", { name: "Tarjeta" }).click();

    const saleResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/sales") &&
        response.ok()
      );
    });

    await paymentPanel.getByRole("button", { name: /crear venta/i }).click();

    const saleResponse = await saleResponsePromise;
    createdSale = (await saleResponse.json()) as SmokeSaleRecord;

    const successDrawer = page.getByRole("dialog", {
      name: "Venta creada con éxito",
    });
    await expect(successDrawer).toBeVisible();
    await expect(successDrawer).toContainText(createdSale.saleNumber);

    await successDrawer
      .getByRole("button", { name: "Registrar otra venta", exact: true })
      .click();
    await expect(successDrawer).toBeHidden();

    await page.goto("/movements");
    await expect(page).toHaveURL(/\/movements$/);

    const manageSale = page.getByRole("button", {
      name: `Gestionar Venta ${createdSale.saleNumber}`,
      exact: true,
    });
    await manageSale.click();

    const saleDrawer = page.getByRole("dialog", {
      name: createdSale.saleNumber,
    });
    await expect(saleDrawer).toBeVisible();
    await saleDrawer.getByRole("tab", { name: "Documentos y ajustes" }).click();
    await saleDrawer.getByRole("button", { name: "Anular venta" }).click();
    await saleDrawer.getByRole("textbox", { name: "Motivo de la anulación", exact: true }).fill(
      "Browser smoke cancellation",
    );

    const cancelDialogPromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "PATCH" &&
        pathname.endsWith(`/api/sales/${createdSale?.id}/cancel`) &&
        response.ok()
      );
    });

    await saleDrawer
      .getByRole("button", { name: "Confirmar anulación" })
      .click();

    const cancelResponse = await cancelDialogPromise;
    const cancelledSale = (await cancelResponse.json()) as SmokeSaleRecord;
    wasCancelledFromUi = true;

    await expect(
      saleDrawer.getByText(
        "La venta fue anulada y el inventario quedó restaurado.",
      ),
    ).toBeVisible();
    expect(cancelledSale.status).toBe("CANCELLED");

    const productsAfterCancel = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const restoredProduct = productsAfterCancel.find(
      (candidate) => String(candidate.id) === String(product.id),
    );
    expect(restoredProduct).toBeDefined();
    expect(toNumber(restoredProduct?.stock)).toBe(toNumber(product.stock));
    expect(browserErrors).toEqual([]);
  } finally {
    if (createdSale && !wasCancelledFromUi) {
      await safeApiPatch(request, session, `/sales/${createdSale.id}/cancel`, {
        reason: "Browser smoke cleanup",
      });
    }

    await safeApiDelete(request, session, `/products/${product.id}`);
  }
});

test("creates a POS credit sale and records the customer receivable", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const product = await createSmokeProduct(request, session, runId, true);
  const customer = await createSmokeCustomer(request, session, runId);
  const receivablesBeforeSale = await apiGet<SmokeMovementsOverview>(
    request,
    session,
    "/movements/overview",
  );
  let createdSale: SmokeSaleRecord | null = null;

  try {
  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
    ).toBeVisible();

    await page.getByRole("searchbox", { name: "Buscar o escanear código" }).fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    const cartPanel = page.getByRole("complementary", { name: "Canasta y cobro" });
    await expect(cartPanel.getByText(product.name)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ir al cobro" }),
    ).toBeEnabled();
    await page.getByRole("button", { name: "Ir al cobro" }).click();

    const paymentPanel = page.getByRole("complementary", { name: "Canasta y cobro" });
    await expect(
      paymentPanel.getByRole("heading", { name: /finalizar venta/i }),
    ).toBeVisible();
    await paymentPanel
      .getByRole("button", { name: /venta a crédito/i })
      .click();
    const optionalDueDate = paymentPanel.getByLabel(
      /fecha acordada de pago/i,
    );
    await expect(optionalDueDate).toBeVisible();
    await expect(optionalDueDate).toHaveValue("");
    await paymentPanel.getByRole("button", { name: "Cliente", exact: true }).click();
    await page.getByRole("option").filter({
      has: page.getByText(customer.name, { exact: true }),
    }).click();

    const saleResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/sales") &&
        response.ok()
      );
    });

    await paymentPanel.getByRole("button", { name: /crear venta/i }).click();

    const saleResponse = await saleResponsePromise;
    createdSale = (await saleResponse.json()) as SmokeSaleRecord;

    const successDrawer = page.getByRole("dialog", {
      name: "Venta creada con éxito",
    });
    await expect(successDrawer).toBeVisible();
    await expect(successDrawer).toContainText(createdSale.saleNumber);
    await expect(successDrawer).toContainText("$ 1.200");

    expect(createdSale.status).toBe("PENDING_PAYMENT");
    expect(createdSale.payments ?? []).toHaveLength(0);
    expect(createdSale.accountReceivable).toBeTruthy();
    expect(createdSale.accountReceivable?.dueDate ?? null).toBeNull();
    expect(createdSale.accountReceivable?.status).toBe("PENDING");
    expect(toNumber(createdSale.accountReceivable?.amount)).toBe(
      toNumber(product.price),
    );
    expect(toNumber(createdSale.accountReceivable?.paidAmount)).toBe(0);
    expect(toNumber(createdSale.accountReceivable?.balance)).toBe(
      toNumber(product.price),
    );

    const productsAfterSale = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const soldProduct = productsAfterSale.find(
      (candidate) => String(candidate.id) === String(product.id),
    );
    expect(soldProduct).toBeDefined();
    expect(toNumber(soldProduct?.stock)).toBe(toNumber(product.stock) - 1);

    const customerAfterSale = await apiGet<SmokeCustomerRecord>(
      request,
      session,
      `/customers/${customer.id}`,
    );
    const customerReceivable = customerAfterSale.receivables?.find(
      (receivable) => String(receivable.saleId) === String(createdSale?.id),
    );
    expect(toNumber(customerAfterSale.balance)).toBe(toNumber(product.price));
    expect(customerReceivable).toBeDefined();
    const customerReceivableId = String(customerReceivable?.id);
    expect(customerReceivable?.saleNumber).toBe(createdSale.saleNumber);
    expect(toNumber(customerReceivable?.balance)).toBe(toNumber(product.price));

    await ensureOpenCashRegister(request, session);
    await page.goto("/customers");
    await expect(page).toHaveURL(/\/customers$/);
    await expect(
      page.getByRole("heading", { name: "Clientes", exact: true }),
    ).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar cliente", exact: true }).fill(customer.name);

    const customerRow = page
      .getByRole("row")
      .filter({ hasText: customer.name })
      .first();
    await expect(customerRow).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Antigüedad de cartera" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /1–30 días/ })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Más de 60 días/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Exportar cartera" }),
    ).toBeVisible();
    const agingDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar cartera" }).click();
    const agingDownload = await agingDownloadPromise;
    expect(agingDownload.suggestedFilename()).toMatch(
      /cartera-por-antiguedad.*\.xlsx/i,
    );
    await page.getByRole("button", { name: "Al día", exact: true }).click();
    await expect(customerRow).toBeHidden();
    await page.getByRole("button", { name: "Por cobrar", exact: true }).click();
    await expect(customerRow).toBeVisible();
    await customerRow.getByRole("button", { name: "Detalle" }).click();

    const customerDrawer = page.getByRole("dialog", {
      name: "Detalle del cliente",
    });
    await expect(customerDrawer).toBeVisible();
    await expect(
      customerDrawer.getByRole("tab", { name: "Resumen" }),
    ).toHaveAttribute("aria-selected", "true");
    await customerDrawer.getByRole("tab", { name: /Por cobrar/ }).click();
    await expect(
      customerDrawer.getByRole("button", { name: "Registrar abono", exact: true }),
    ).toBeVisible();

    const invoiceActions = customerDrawer.locator("summary").and(
      customerDrawer.getByLabel(`Factura · ${createdSale.saleNumber}`, { exact: true }),
    );
    await invoiceActions.click();
    await customerDrawer
      .getByRole("button", { name: "Editar vencimiento" })
      .click();
    await customerDrawer.getByLabel("Fecha de vencimiento").fill("2099-08-20");
    await customerDrawer
      .getByLabel("Nota interna")
      .fill(`Acuerdo de pago smoke ${runId}`);

    const termsResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "PATCH" &&
        pathname.endsWith(
          `/api/accounts-receivable/${customerReceivableId}/terms`,
        ) &&
        response.ok()
      );
    });

    await customerDrawer
      .getByRole("button", { name: "Guardar condiciones" })
      .click();
    await termsResponsePromise;
    await expect(customerDrawer.getByText(/Vence el Aug 20, 2099/)).toBeVisible();

    await customerDrawer
      .getByRole("button", { name: "Recordatorio", exact: true })
      .click();
    const reminderMessage = customerDrawer.getByLabel("Mensaje para el cliente");
    await expect(reminderMessage).toHaveValue(new RegExp(createdSale.saleNumber));
    await expect(reminderMessage).toHaveValue(/20 de agosto de 2099/);
    await expect(
      customerDrawer.getByRole("link", { name: "Abrir WhatsApp" }),
    ).toHaveAttribute("href", /wa\.me\/57320\d+\?text=/);
    await expect(
      customerDrawer.getByRole("link", { name: "Preparar correo" }),
    ).toHaveAttribute("href", /^mailto:smoke-credit-/);
    await expect(
      customerDrawer.getByText(/El envío directo aún no está configurado/),
    ).toBeVisible();
    await expect(
      customerDrawer.getByRole("button", { name: "Enviar correo con CashGo" }),
    ).toHaveCount(0);

    const reminderActivityResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith(
          `/api/accounts-receivable/customers/${customer.id}/reminders/activity`,
        ) &&
        response.ok()
      );
    });
    const whatsAppReminder = customerDrawer.getByRole("link", { name: "Abrir WhatsApp" });
    await whatsAppReminder.evaluate((link) => {
      link.addEventListener("click", (event) => event.preventDefault(), { once: true });
    });
    await whatsAppReminder.click();
    await reminderActivityResponsePromise;
    await expect(
      customerDrawer.getByText("Recordatorio · WhatsApp").first(),
    ).toBeVisible();

    await invoiceActions.click();
    await customerDrawer.getByRole("button", { name: "Registrar compromiso", exact: true }).click();
    await customerDrawer.getByLabel("Fecha prometida").fill("2099-09-10");
    await customerDrawer.getByLabel("Valor prometido").fill("200");
    await customerDrawer
      .getByLabel("Nota del acuerdo")
      .fill(`Compromiso smoke ${runId}`);

    const promiseActivityResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith(
          `/api/accounts-receivable/${customerReceivableId}/collection-activities`,
        ) &&
        response.ok()
      );
    });
    await customerDrawer
      .getByRole("button", { name: "Guardar compromiso" })
      .click();
    await promiseActivityResponsePromise;
    await expect(customerDrawer.getByText(/Compromiso por/).first()).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      customerDrawer.getByText("Recordatorio · WhatsApp").first(),
    ).toBeVisible();
    await expect(
      invoiceActions,
    ).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });

    await customerDrawer.getByRole("button", { name: "Registrar abono", exact: true }).click();
    await customerDrawer.getByLabel("Valor recibido").fill("600");
    await customerDrawer.getByRole("button", { name: "Medio de pago", exact: true }).click();
    await page.getByRole("option", { name: "Efectivo", exact: true }).click();
    await customerDrawer
      .getByLabel("Nota del comprobante")
      .fill(`Browser smoke receivable payment ${runId}`);

    const paymentResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith(
          `/api/accounts-receivable/${customerReceivableId}/payments`,
        ) &&
        response.ok()
      );
    });

    await customerDrawer
      .getByRole("button", { name: "Guardar abono", exact: true })
      .click();
    await paymentResponsePromise;

    await expect(
      customerDrawer.getByText("Abono registrado", { exact: true }),
    ).toBeVisible();
    await expect(
      customerDrawer.getByText(/600 aplicado a 1 factura/),
    ).toBeVisible();
    const paymentReceiptDownloadPromise = page.waitForEvent("download");
    await customerDrawer.getByLabel("Comprobante · Último abono", { exact: true }).click();
    await customerDrawer
      .getByRole("button", { name: "Descargar comprobante" })
      .click();
    const paymentReceiptDownload = await paymentReceiptDownloadPromise;
    expect(paymentReceiptDownload.suggestedFilename()).toMatch(
      /^ABO-\d+-SAL-\d+\.pdf$/i,
    );
    expect(paymentReceiptDownload.suggestedFilename()).toContain(createdSale.saleNumber);

    await customerDrawer.getByRole("button", { name: "Listo" }).click();
    const collectionAgenda = page.getByRole("region", {
      name: "Agenda de cobranza",
    });
    await expect(collectionAgenda).toBeVisible();
    await collectionAgenda
      .getByRole("button", { name: /Cumplidos/ })
      .click();
    await expect(collectionAgenda.getByText(customer.name).first()).toBeVisible();
    await expect(collectionAgenda.getByText("Cumplido").first()).toBeVisible();

    const customerAfterPayment = await apiGet<SmokeCustomerRecord>(
      request,
      session,
      `/customers/${customer.id}`,
    );
    const receivableAfterPayment = customerAfterPayment.receivables?.find(
      (receivable) => String(receivable.saleId) === String(createdSale?.id),
    );
    expect(toNumber(customerAfterPayment.balance)).toBe(600);
    expect(toNumber(receivableAfterPayment?.paidAmount)).toBe(600);
    expect(toNumber(receivableAfterPayment?.balance)).toBe(600);
    expect(receivableAfterPayment?.status).toBe("PARTIAL");

    const movementsOverview = await apiGet<SmokeMovementsOverview>(
      request,
      session,
      `/movements/overview?search=${encodeURIComponent(
        createdSale.saleNumber,
      )}`,
    );
    const creditSaleMovement = movementsOverview.transactions.find(
      (transaction) =>
        transaction.kind === "SALE" &&
        transaction.direction === "IN" &&
        String(transaction.referenceId) === String(createdSale?.id),
    );

    expect(creditSaleMovement).toBeDefined();
    expect(creditSaleMovement?.concept).toContain(createdSale.saleNumber);
    expect(creditSaleMovement?.paymentMethod).toBeNull();
    expect(toNumber(creditSaleMovement?.amount)).toBe(toNumber(product.price));
    expect(toNumber(movementsOverview.receivablesTotal)).toBe(
      toNumber(receivablesBeforeSale.receivablesTotal) + toNumber(receivableAfterPayment?.balance),
    );
    expect(browserErrors).toEqual([]);
  } finally {
    if (createdSale) {
      await safeApiPatch(request, session, `/sales/${createdSale.id}/cancel`, {
        reason: "Browser smoke cleanup",
      });
    }

    await safeApiDelete(request, session, `/products/${product.id}`);
  }
});

test("blocks a cash purchase above the register balance in the UI and API", async ({
  page,
  request,
}, testInfo) => {
  const session = await loginWithDevelopmentAccount(page, request);
  await closeCurrentCashRegisterIfAny(request, session);
  await apiPost(request, session, "/cash-register/open", { openingAmount: 4000 });
  const [supplier] = await apiGet<SmokeSupplierRecord[]>(request, session, "/suppliers");
  expect(supplier).toBeDefined();
  const product = await createSmokeProduct(request, session, `${Date.now().toString(36)}-cash`);

  await page.goto("/inventory");
  await page.getByRole("button", { name: "Registrar compra", exact: true }).click();
  await page.getByRole("button", { name: "Registrar manualmente", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Registrar compra" });
  await drawer.locator("#purchase-supplier").click();
  await page.getByRole("option", { name: supplier.name, exact: true }).click();
  await drawer.getByRole("button", { name: "Agregar productos", exact: true }).click();
  await drawer.getByRole("searchbox").fill(product.name);
  await drawer.getByRole("checkbox", { name: new RegExp(`^${product.name} `) }).check();
  await drawer.getByRole("button", { name: /Agregar seleccionados/ }).click();
  await drawer.getByLabel(`Cantidad: ${product.name}`, { exact: true }).fill("1");
  const cost = drawer.getByLabel(`Costo unitario: ${product.name}`, { exact: true });
  await cost.fill("5000");
  const submit = drawer.getByRole("button", { name: "Registrar compra", exact: true });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveAccessibleDescription(/Saldo insuficiente en caja/);
  await page.screenshot({ path: testInfo.outputPath("compra-bloqueada.png") });

  const blocked = await request.post(apiUrl("/inventory/purchase"), {
    headers: authHeaders(session),
    data: {
      supplierId: Number(supplier.id), status: "PAID", paymentMethod: "CASH", fundSource: "REGISTER",
      items: [{ productId: Number(product.id), quantity: 1, unitCost: 5000 }],
    },
  });
  expect(blocked.status()).toBe(409);
  expect(await blocked.json()).toMatchObject({ code: "INSUFFICIENT_PURCHASE_CASH_BALANCE" });
  const getStock = async () => toNumber((await apiGet<SmokeProductRecord>(request, session, `/products/${product.id}`)).stock);
  const getCash = async () => toNumber((await apiGet<SmokeCashRegisterSession>(request, session, "/cash-register/current")).cashExpectedTotal);
  expect(await getStock()).toBe(toNumber(product.stock));
  expect(await getCash()).toBe(4000);

  await cost.fill("4000");
  await expect(submit).toBeEnabled();
  const accepted = page.waitForResponse((response) =>
    response.request().method() === "POST" && new URL(response.url()).pathname.endsWith("/api/inventory/purchase"),
  );
  await submit.click();
  const saved = await accepted;
  expect(saved.status()).toBe(201);
  const purchase = await saved.json() as SmokeSupplierPurchaseRecord;
  try {
    expect(await getCash()).toBe(0);
    expect(await getStock()).toBe(toNumber(product.stock) + 1);
  } finally {
    const reversal = await request.patch(apiUrl(`/suppliers/${supplier.id}/purchases/${purchase.id}/cancel`), {
      headers: authHeaders(session), data: { reason: "Cleanup cash purchase regression" },
    });
    expect(reversal.ok()).toBeTruthy();
  }
});

test("registers and cancels a multi-product purchase safely", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  await closeCurrentCashRegisterIfAny(request, session);
  await apiPost(request, session, "/cash-register/open", { openingAmount: 10000 });
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const product = await createSmokeProduct(request, session, runId);
  const secondProduct = await createSmokeProduct(
    request,
    session,
    `${runId}-second`,
  );
  const suppliers = await apiGet<SmokeSupplierRecord[]>(
    request,
    session,
    "/suppliers",
  );
  const supplier = suppliers[0];
  if (!supplier) {
    throw new Error("The inventory purchase smoke test requires one supplier.");
  }
  const purchaseQuantity = 2;
  const purchaseUnitCost = 900;
  const secondPurchaseQuantity = 3;
  const secondPurchaseUnitCost = 725;
  const purchaseReason = `Browser smoke inventory purchase ${runId}`;
  const expectedStock = toNumber(product.stock) + purchaseQuantity;
  const secondExpectedStock =
    toNumber(secondProduct.stock) + secondPurchaseQuantity;
  const expectedWeightedCost =
    (toNumber(product.stock) * toNumber(product.cost) +
      purchaseQuantity * purchaseUnitCost) /
    expectedStock;
  const secondExpectedWeightedCost =
    (toNumber(secondProduct.stock) * toNumber(secondProduct.cost) +
      secondPurchaseQuantity * secondPurchaseUnitCost) /
    secondExpectedStock;
  const expectedTotal =
    purchaseQuantity * purchaseUnitCost +
    secondPurchaseQuantity * secondPurchaseUnitCost;

  try {
    await page.goto("/inventory");
    await expect(page).toHaveURL(/\/inventory$/);
    await expect(
      page.getByRole("heading", { name: "Inventario", exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Registrar compra" }).click();
    await page.getByRole("button", { name: "Registrar manualmente" }).click();

    const purchaseDrawer = page.getByRole("dialog", {
      name: "Registrar compra",
    });
    await expect(purchaseDrawer).toBeVisible();

    await purchaseDrawer.locator("#purchase-supplier").click();
    await page.getByRole("option", { name: supplier.name, exact: true }).click();

    await purchaseDrawer
      .getByRole("button", { name: "Agregar productos" })
      .click();
    const productSearch = purchaseDrawer.getByRole("searchbox");
    for (const item of [product, secondProduct]) {
      await productSearch.fill(item.name);
      await purchaseDrawer
        .getByRole("checkbox", { name: new RegExp(`^${item.name} `) })
        .check();
    }
    await purchaseDrawer
      .getByRole("button", { name: /Agregar seleccionados/ })
      .click();

    for (const [item, quantity, unitCost] of [
      [product, purchaseQuantity, purchaseUnitCost],
      [secondProduct, secondPurchaseQuantity, secondPurchaseUnitCost],
    ] as const) {
      await purchaseDrawer
        .getByLabel(`Cantidad: ${item.name}`, { exact: true })
        .fill(String(quantity));
      await purchaseDrawer
        .getByLabel(`Costo unitario: ${item.name}`, { exact: true })
        .fill(String(unitCost));
    }
    await purchaseDrawer
      .getByLabel("Factura o referencia")
      .fill(`SMOKE-${runId}`);
    await purchaseDrawer.getByLabel("Notas de la compra").fill(purchaseReason);

    const purchaseResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/inventory/purchase") &&
        response.ok()
      );
    });

    await purchaseDrawer
      .getByRole("button", { name: "Registrar compra" })
      .click();

    const purchaseResponse = await purchaseResponsePromise;
    const purchase =
      (await purchaseResponse.json()) as SmokeSupplierPurchaseRecord;

    expect(String(purchase.supplierId)).toBe(String(supplier.id));
    expect(purchase.status).toBe("PAID");
    expect(toNumber(purchase.total)).toBe(expectedTotal);
    expect(toNumber(purchase.paidAmount)).toBe(expectedTotal);
    expect(toNumber(purchase.balance)).toBe(0);
    expect(purchase.items).toHaveLength(2);
    expect(
      purchase.items.map((item) => String(item.productId)).sort(),
    ).toEqual([String(product.id), String(secondProduct.id)].sort());

    await expect(purchaseDrawer).toBeHidden();

    const productsAfterPurchase = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const purchasedProduct = productsAfterPurchase.find(
      (candidate) => String(candidate.id) === String(product.id),
    );
    const secondPurchasedProduct = productsAfterPurchase.find(
      (candidate) => String(candidate.id) === String(secondProduct.id),
    );

    expect(purchasedProduct).toBeDefined();
    expect(toNumber(purchasedProduct?.stock)).toBe(expectedStock);
    expect(toNumber(purchasedProduct?.cost)).toBe(expectedWeightedCost);
    expect(secondPurchasedProduct).toBeDefined();
    expect(toNumber(secondPurchasedProduct?.stock)).toBe(secondExpectedStock);
    expect(toNumber(secondPurchasedProduct?.cost)).toBe(
      secondExpectedWeightedCost,
    );

    await page.goto("/suppliers");
    const supplierRow = page.getByRole("row").filter({ hasText: supplier.name });
    await supplierRow.getByRole("button", { name: "Detalle" }).click();

    const purchaseCard = page
      .getByRole("article")
      .filter({ hasText: `SMOKE-${runId}` });
    await expect(purchaseCard).toBeVisible();
    await purchaseCard.locator("summary").filter({ hasText: /^Compra$/ }).click();
    await purchaseCard.getByRole("button", { name: "Anular compra", exact: true }).click();
    await purchaseCard
      .getByLabel("Motivo de la anulación")
      .fill("Browser smoke cancellation");

    const cancellationResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "PATCH" &&
        pathname.endsWith(
          `/api/suppliers/${supplier.id}/purchases/${purchase.id}/cancel`,
        ) &&
        response.ok()
      );
    });
    await purchaseCard
      .getByRole("button", { name: "Confirmar anulación" })
      .click();
    await cancellationResponsePromise;
    await expect(purchaseCard).toContainText("Compra anulada");

    const productsAfterCancellation = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const restoredProduct = productsAfterCancellation.find(
      (candidate) => String(candidate.id) === String(product.id),
    );
    const restoredSecondProduct = productsAfterCancellation.find(
      (candidate) => String(candidate.id) === String(secondProduct.id),
    );
    expect(toNumber(restoredProduct?.stock)).toBe(toNumber(product.stock));
    expect(toNumber(restoredProduct?.cost)).toBe(toNumber(product.cost));
    expect(toNumber(restoredSecondProduct?.stock)).toBe(
      toNumber(secondProduct.stock),
    );
    expect(toNumber(restoredSecondProduct?.cost)).toBe(
      toNumber(secondProduct.cost),
    );
    expect(browserErrors).toEqual([]);
  } finally {
    await safeApiDelete(request, session, `/products/${product.id}`);
    await safeApiDelete(request, session, `/products/${secondProduct.id}`);
  }
});

test("applies inventory returns to a purchase and restores stock on cancellation", async ({
  page,
  request,
}) => {
  const session = await loginWithDevelopmentAccount(page, request);
  await closeCurrentCashRegisterIfAny(request, session);
  const register = await apiPost<SmokeCashRegisterSession>(request, session, "/cash-register/open", { openingAmount: 150000 });
  const cashBeforePurchase = toNumber(register.cashExpectedTotal);
  const currentCash = async () => toNumber(
    (await apiGet<SmokeCashRegisterSession>(request, session, "/cash-register/current")).cashExpectedTotal,
  );
  const runId = Date.now().toString(36);
  const replenished = await createSmokeProduct(request, session, `${runId}-in`);
  const returned = await createSmokeProduct(request, session, `${runId}-return`);
  const [supplier] = await apiGet<SmokeSupplierRecord[]>(request, session, "/suppliers");
  expect(supplier).toBeDefined();
  const purchasePath = `/suppliers/${supplier.id}/purchases`;
  let purchaseId: string | undefined;

  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/inventory");
    await page.getByRole("button", { name: "Registrar compra" }).click();
    await page.getByRole("button", { name: "Registrar manualmente" }).click();
    const drawer = page.getByRole("dialog", { name: "Registrar compra" });
    await drawer.locator("#purchase-supplier").click();
    await page.getByRole("option", { name: supplier.name, exact: true }).click();

    await drawer.getByRole("button", { name: "Agregar productos", exact: true }).click();
    await drawer.getByRole("searchbox").fill(replenished.name);
    await drawer.getByRole("checkbox", { name: new RegExp(replenished.name) }).check();
    await drawer.getByRole("button", { name: /Agregar seleccionados/ }).click();
    await drawer.getByLabel(`Cantidad: ${replenished.name}`, { exact: true }).fill("2");
    await drawer.getByLabel(`Costo unitario: ${replenished.name}`, { exact: true }).fill("60000");

    await drawer.getByRole("button", { name: "Aplicar devolución" }).click();
    const picker = drawer.getByRole("region", { name: "Seleccionar productos para devolver" });
    for (const product of [replenished, returned]) {
      await picker.getByRole("searchbox").fill(product.name);
      await picker.getByRole("checkbox", { name: new RegExp(product.name) }).check();
    }
    await picker.getByRole("button", { name: /Agregar seleccionados/ }).click();
    const quantityToReturn = drawer.getByLabel(`Cantidad a devolver: ${returned.name}`, { exact: true });
    await quantityToReturn.fill("4");
    await expect(drawer.getByText("Revisa las cantidades y existencias de los productos devueltos.")).toBeVisible();
    await quantityToReturn.fill("1");
    await expect(drawer.getByText("Devolución aplicada", { exact: true })).toBeVisible();
    await expect(drawer.getByText("Total a pagar", { exact: true })).toBeVisible();
    await expect(drawer.locator("dd").getByText(/119[.,]200/)).toBeVisible();

    const responsePromise = page.waitForResponse((response) =>
      response.request().method() === "POST" &&
      new URL(response.url()).pathname.endsWith("/api/inventory/purchase"),
    );
    await drawer.getByRole("button", { name: "Registrar compra", exact: true }).click();
    const response = await responsePromise;
    expect(response.ok()).toBe(true);
    const purchase = await response.json() as SmokeSupplierPurchaseRecord;
    purchaseId = String(purchase.id);
    expect(toNumber(purchase.inventoryReturnTotal)).toBe(800);
    expect(toNumber(purchase.total)).toBe(119200);
    expect(toNumber(purchase.paidAmount)).toBe(119200);
    expect(toNumber(purchase.balance)).toBe(0);
    expect(await currentCash()).toBe(cashBeforePurchase - 119200);

    const stock = async (id: string | number) =>
      toNumber((await apiGet<SmokeProductRecord>(request, session, `/products/${id}`)).stock);
    expect(await stock(replenished.id)).toBe(toNumber(replenished.stock) + 1);
    expect(await stock(returned.id)).toBe(toNumber(returned.stock) - 1);

    const cancellation = await request.patch(apiUrl(`${purchasePath}/${purchaseId}/cancel`), {
      headers: authHeaders(session),
      data: { reason: "Reversión de compra de prueba" },
    });
    expect(cancellation.ok()).toBe(true);
    purchaseId = undefined;
    expect(await stock(replenished.id)).toBe(toNumber(replenished.stock));
    expect(await stock(returned.id)).toBe(toNumber(returned.stock));
    expect(await currentCash()).toBe(cashBeforePurchase);
  } finally {
    if (purchaseId) {
      await safeApiPatch(request, session, `${purchasePath}/${purchaseId}/cancel`, {
        reason: "Limpieza de compra de prueba",
      });
    }
    await safeApiDelete(request, session, `/products/${replenished.id}`);
    await safeApiDelete(request, session, `/products/${returned.id}`);
  }
});

test("records manual inventory exits and absolute stock adjustments", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const product = await createSmokeProduct(request, session, runId);
  const exitQuantity = 1;
  const exitReason = `Browser smoke inventory exit ${runId}`;
  const stockAfterExit = toNumber(product.stock) - exitQuantity;
  const finalTargetStock = 6;
  const adjustmentReason = `Browser smoke inventory absolute adjustment ${runId}`;

  try {
    await page.goto("/inventory");
    await expect(page).toHaveURL(/\/inventory$/);
    await expect(
      page.getByRole("heading", { name: "Inventario", exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Ajustar inventario" }).click();

    const adjustmentDrawer = page.getByRole("dialog", {
      name: "Ajustar inventario",
    });
    await expect(adjustmentDrawer).toBeVisible();

    await adjustmentDrawer.getByRole("button", { name: "Producto", exact: true }).click();
    await page.getByRole("option", { name: product.name, exact: true }).click();
    await adjustmentDrawer.getByRole("button", { name: "Tipo de movimiento", exact: true }).click();
    await page.getByRole("option", { name: "Salida de inventario", exact: true }).click();
    await adjustmentDrawer.getByLabel("Cantidad").fill(String(exitQuantity));
    await adjustmentDrawer.getByLabel("Nota del ajuste").fill(exitReason);

    const exitResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/inventory/adjustment") &&
        response.ok()
      );
    });

    await adjustmentDrawer
      .getByRole("button", { name: "Guardar ajuste" })
      .click();

    const exitResponse = await exitResponsePromise;
    const exitMovement =
      (await exitResponse.json()) as SmokeInventoryMovementRecord;

    expect(String(exitMovement.productId)).toBe(String(product.id));
    expect(exitMovement.type).toBe("OUT");
    expect(exitMovement.referenceType).toBe("MANUAL");
    expect(toNumber(exitMovement.quantity)).toBe(-exitQuantity);
    expect(toNumber(exitMovement.previousStock)).toBe(toNumber(product.stock));
    expect(toNumber(exitMovement.newStock)).toBe(stockAfterExit);
    expect(exitMovement.reason).toBe(exitReason);

    await expect(adjustmentDrawer).toBeHidden();

    await page.getByRole("button", { name: "Ajustar inventario" }).click();
    await expect(adjustmentDrawer).toBeVisible();

    await adjustmentDrawer.getByRole("button", { name: "Producto", exact: true }).click();
    await page.getByRole("option", { name: product.name, exact: true }).click();
    await adjustmentDrawer.getByRole("button", { name: "Tipo de movimiento", exact: true }).click();
    await page.getByRole("option", { name: "Ajustar stock", exact: true }).click();
    await adjustmentDrawer
      .getByLabel("Stock final")
      .fill(String(finalTargetStock));
    await adjustmentDrawer
      .getByLabel("Nota del ajuste")
      .fill(adjustmentReason);

    const adjustmentResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "POST" &&
        pathname.endsWith("/api/inventory/adjustment") &&
        response.ok()
      );
    });

    await adjustmentDrawer
      .getByRole("button", { name: "Guardar ajuste" })
      .click();

    const adjustmentResponse = await adjustmentResponsePromise;
    const adjustmentMovement =
      (await adjustmentResponse.json()) as SmokeInventoryMovementRecord;

    expect(String(adjustmentMovement.productId)).toBe(String(product.id));
    expect(adjustmentMovement.type).toBe("ADJUSTMENT");
    expect(adjustmentMovement.referenceType).toBe("MANUAL");
    expect(toNumber(adjustmentMovement.quantity)).toBe(
      finalTargetStock - stockAfterExit,
    );
    expect(toNumber(adjustmentMovement.previousStock)).toBe(stockAfterExit);
    expect(toNumber(adjustmentMovement.newStock)).toBe(finalTargetStock);
    expect(adjustmentMovement.reason).toBe(adjustmentReason);

    await expect(adjustmentDrawer).toBeHidden();

    const productsAfterAdjustment = await apiGet<SmokeProductRecord[]>(
      request,
      session,
      "/products",
    );
    const adjustedProduct = productsAfterAdjustment.find(
      (candidate) => String(candidate.id) === String(product.id),
    );

    expect(adjustedProduct).toBeDefined();
    expect(toNumber(adjustedProduct?.stock)).toBe(finalTargetStock);
    expect(browserErrors).toEqual([]);
  } finally {
    await safeApiDelete(request, session, `/products/${product.id}`);
  }
});

test("loads the retail settings flow and opens product tax selection", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings$/);
  await expect(
    page.getByRole("heading", { name: /configuraciones/i }),
  ).toBeVisible();

  await expect(page.getByRole("tab", { name: /^general$/i })).toBeVisible();
  await expect(
    page.getByRole("tab", { name: /facturación electrónica/i }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: /impresión/i })).toBeVisible();

  const settingsContent = page.getByRole("tabpanel", { name: "General" });
  await expect(settingsContent.getByText("Datos del negocio")).toBeVisible();
  await expect(settingsContent.getByText("Impuestos")).toBeVisible();
  await expect(settingsContent.getByText("Catálogo virtual")).toBeVisible();
  await expect(settingsContent.getByText("Inventario")).toBeVisible();
  await expect(settingsContent.getByText("Recordatorios")).toBeVisible();
  await expect(
    settingsContent.getByText("Configuraciones adicionales"),
  ).toBeVisible();

  await settingsContent
    .getByText("Impuestos", { exact: true })
    .click();
  await settingsContent
    .getByRole("button", { exact: true, name: "Seleccionar productos" })
    .click();

  const taxDrawer = page.getByRole("dialog", { name: "Modificar impuestos" });
  await expect(taxDrawer).toBeVisible();
  await expect(
    taxDrawer.getByText("Selecciona los productos a modificar"),
  ).toBeVisible();
  await expect(
    taxDrawer.getByText("Selecciona los impuestos aplicables"),
  ).toBeVisible();

  await taxDrawer
    .getByRole("button", { exact: true, name: "Seleccionar productos" })
    .click();

  const productSelector = page.getByRole("dialog", {
    name: "Seleccionar productos a modificar",
  });
  await expect(productSelector).toBeVisible();
  await expect(page.getByRole("button", { name: /ver todos/i })).toBeVisible();
  const productSelectorHeader = productSelector.locator("thead");
  await expect(productSelectorHeader).toContainText("Producto");
  await expect(productSelectorHeader).toContainText("Precio");
  await expect(productSelectorHeader).toContainText("Costo");
  await expect(productSelectorHeader).toContainText("Impuesto");

  await productSelector
    .getByLabel("Seleccionar todos los productos visibles")
    .check();
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(productSelector).toBeHidden();
  await expect(taxDrawer.getByText(/productos seleccionados/)).toBeVisible();
  expect(browserErrors).toEqual([]);
});

test("updates an existing supplier from the retail suppliers table", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const runId = `${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
  const supplierPhone = await generateUniqueSupplierPhone(
    request,
    session,
    "300",
  );
  const supplier = await apiPost<SmokeSupplierRecord>(
    request,
    session,
    "/suppliers",
    {
      name: `Smoke Supplier ${runId}`,
      email: `supplier-${runId}@cashgo.test`,
      phone: supplierPhone,
    },
  );
  const updatedSupplierName = `${supplier.name} Editado`;
  const updatedSupplierPhone = await generateUniqueSupplierPhone(
    request,
    session,
    "301",
  );

  await page.goto("/suppliers");
  await expect(page).toHaveURL(/\/suppliers$/);
  await expect(
    page.getByRole("heading", { name: "Proveedores", exact: true }),
  ).toBeVisible();

  await page.getByPlaceholder("Busca un proveedor").fill(supplier.name);

  const supplierRow = page
    .getByRole("row")
    .filter({ hasText: supplier.name })
    .first();
  await expect(supplierRow).toBeVisible();
  await supplierRow.getByRole("button", { name: "Editar" }).click();

  const supplierDrawer = page.getByRole("dialog", {
    name: "Editar proveedor",
  });
  await expect(supplierDrawer).toBeVisible();
  await supplierDrawer.getByLabel("Nombre del proveedor *").fill(
    updatedSupplierName,
  );
  await supplierDrawer.getByLabel("Número celular").fill(updatedSupplierPhone);
  await supplierDrawer
    .getByLabel("Correo electrónico")
    .fill(`supplier-updated-${runId}@cashgo.test`);

  await supplierDrawer.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(supplierDrawer).toBeHidden();

  const updatedSupplier = await apiGet<SmokeSupplierRecord>(
    request,
    session,
    `/suppliers/${supplier.id}`,
  );

  expect(updatedSupplier.name).toBe(updatedSupplierName);
  expect(updatedSupplier.phone).toBe(updatedSupplierPhone);
  expect(updatedSupplier.email).toBe(`supplier-updated-${runId}@cashgo.test`);
  expect(browserErrors).toEqual([]);
});

test("saves print settings used by receipts and documents", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
  const previousSettings = await apiGetNullable<SmokeBusinessSettingsRecord>(
    request,
    session,
    "/settings/business",
  );
  expect(previousSettings).not.toBeNull();
  const footerMessage = `Smoke print footer ${Date.now().toString(36)}`;

  try {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole("tab", { name: "Impresión" }).click();

    await expect(
      page.getByRole("heading", {
        name: "Formato del ticket",
      }),
    ).toBeVisible();
    await page.getByRole("radio", { name: /58 mm/ }).check();
    await page.getByLabel("Mensaje al pie").fill(footerMessage);

    const settingsResponsePromise = page.waitForResponse((response) => {
      const requestInfo = response.request();
      const pathname = new URL(response.url()).pathname;

      return (
        requestInfo.method() === "PATCH" &&
        pathname.endsWith("/api/settings/business") &&
        response.ok()
      );
    });

    await page.getByRole("button", { name: "Guardar formato" }).click();
    const settingsResponse = await settingsResponsePromise;
    const updatedSettings =
      (await settingsResponse.json()) as SmokeBusinessSettingsRecord;

    expect(updatedSettings.printTicketWidth).toBe("58mm");
    expect(updatedSettings.printFooterMessage).toBe(footerMessage);
    await expect(
      page.getByText("Configuración de impresión guardada."),
    ).toBeVisible();
    expect(browserErrors).toEqual([]);
  } finally {
    if (previousSettings) {
      await safeApiPatch(request, session, "/settings/business", {
        printTicketWidth: previousSettings.printTicketWidth,
        printShowLogo: previousSettings.printShowLogo,
        printShowTaxDetail: previousSettings.printShowTaxDetail,
        printFooterMessage: previousSettings.printFooterMessage,
      });
    }
  }
});

test("shows movements statistics first and separates collections from obligations", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  const cashRow = {
    scope: "CASH", createdAt: "2026-12-04T01:00:00Z", paymentMethod: "CASH",
    paymentMethods: ["CASH"], productNames: [], userName: "Cajero",
  };
  await page.route("**/api/movements/overview?*", (route) => route.fulfill({ json: {
    balance: 45, salesTotal: 150, expensesTotal: 25, receivablesTotal: 100, payablesTotal: 300,
    transactions: [
      { ...cashRow, id: "sale-test", kind: "SALE", source: "SALE", direction: "IN", status: "PARTIALLY_PAID", amount: 150, collectedAmount: 50, pendingAmount: 100, concept: "Venta de prueba" },
      { ...cashRow, id: "abono-test", kind: "DEBT_PAYMENT", source: "DEBT_PAYMENT", direction: "IN", status: "PAID", amount: 20, concept: "Abono de prueba" },
      { ...cashRow, id: "gasto-test", kind: "EXPENSE", source: "EXPENSE", direction: "OUT", status: "PAID", amount: 25, concept: "Gasto de prueba" },
      { ...cashRow, id: "obligacion-test", kind: "EXPENSE", source: "EXPENSE", direction: "OUT", status: "PENDING", amount: 300, concept: "Gasto pendiente" },
      { ...cashRow, scope: "INVENTORY", id: "compra-test", kind: "SUPPLIER_PURCHASE", source: "SUPPLIER_PURCHASE", direction: "IN", status: "ACTIVE", amount: 900, concept: "Mercancía de prueba" },
    ],
  } }));
  await page.goto("/movements");
  const summary = page.getByRole("region", { name: "Resumen financiero" });
  const flow = summary.getByRole("heading", { name: "Flujo registrado" });
  await expect(flow).toBeVisible();
  const flowPosition = await flow.boundingBox();
  expect(flowPosition).not.toBeNull();

  for (const [label, value] of [
    ["Balance del período", "45"], ["Ventas totales", "150"], ["Egresos operativos", "25"],
    ["Entradas identificadas", "70"], ["Salidas identificadas", "25"], ["Por cobrar", "100"], ["Por pagar", "300"],
  ]) {
    const statLabel = summary.getByText(label, { exact: true });
    await expect(statLabel.locator("..").locator("strong")).toContainText(value);
    expect((await statLabel.boundingBox())?.y ?? Infinity).toBeLessThan(flowPosition!.y);
  }

  const netToggle = summary.getByRole("button", { name: "Flujo neto" });
  await netToggle.click();
  await expect(netToggle).toHaveAttribute("aria-pressed", "true");
  await summary.getByText("Ver cifras por día").click();
  await expect(summary.getByRole("row").last()).toContainText(/3.*dic.*70.*25.*45/);

  const ledger = page.getByRole("region", { name: "Registro de movimientos" });
  await ledger.getByRole("button", { name: "Egresos", exact: true }).click();
  await expect(ledger.getByText("Gasto pendiente")).toHaveCount(0);
  await expect(ledger.getByText("Mercancía de prueba")).toHaveCount(0);
  await ledger.getByRole("button", { name: /ver detalle/i }).click();
  await expect(page.getByRole("dialog")).toContainText("Gasto de prueba");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const search = ledger.getByRole("searchbox", { name: "Buscar concepto" });
  await search.fill("concepto inexistente");
  await expect(ledger.getByText("Gasto de prueba")).toHaveCount(0);
  await ledger.getByRole("button", { name: /quitar filtro.*concepto inexistente/i }).click();
  await expect(search).toHaveValue("");

  await summary.getByRole("button", { name: "Comparar período anterior" }).click();
  await expect(summary.getByRole("status")).toContainText("frente al período anterior");
  await summary.getByRole("button", { name: "Periodo", exact: true }).click();
  await page.getByRole("option", { name: "Personalizado", exact: true }).click();
  await summary.getByLabel("Desde", { exact: true }).fill("2026-12-05");
  await summary.getByLabel("Hasta", { exact: true }).fill("2026-12-04");
  await expect(page.getByRole("alert")).toContainText("Selecciona un rango válido");
  const rangeRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname.endsWith("/movements/overview")
      && url.searchParams.get("from") === "2026-12-05"
      && url.searchParams.get("to") === "2026-12-06";
  });
  await summary.getByLabel("Hasta", { exact: true }).fill("2026-12-06");
  await rangeRequest;
  await expect(flow).toBeVisible();
});

test("downloads the movements balance report from the retail drawer", async ({
  page,
  request,
}, testInfo) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);
  await page.route("**/api/movements/report?*", (route) => route.fulfill({
    contentType: "text/csv",
    headers: { "access-control-allow-origin": "*" },
    body: '\uFEFFFecha,Alcance,Dirección,Tipo,Origen,Concepto,Detalle,Productos,Cantidad,Stock anterior,Stock nuevo,Valor,Método de pago,Usuario,Estado\r\n2026-12-01T19:05:00.000Z,FINANCE,OUT,EXPENSE,EXTERNAL,=1+1,"Flete, cajas\ny bolsas",,0,,,-13400.50,Efectivo,Operador,CONFIRMED',
  }));

  await page.goto("/movements");
  await expect(page).toHaveURL(/\/movements$/);
  await expect(
    page.getByRole("heading", { name: "Movimientos", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: /descargar reporte/i }).click();
  const reportDrawer = page.getByRole("dialog", {
    name: "Descargar reporte",
  });
  await expect(reportDrawer).toBeVisible();
  await reportDrawer.getByRole("button", { name: /reporte de balance/i }).click();

  const downloadPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: /descargar balance en excel/i })
    .click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("movements-transactions.xlsx");
  const exportedPath = testInfo.outputPath("movimientos.xlsx");
  await download.saveAs(exportedPath);
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(exportedPath);
  const sheet = workbook.getWorksheet(1)!;
  expect(sheet.getCell("A2").text).toBe("Reporte de movimientos");
  expect(sheet.getCell("A5").value).toEqual(new Date("2026-12-01T19:05:00.000Z"));
  expect(sheet.getCell("F5").value).toBe("=1+1");
  expect(sheet.getCell("G5").value).toBe("Flete, cajas\ny bolsas");
  expect(sheet.getCell("I5").value).toBe(0);
  expect(sheet.getCell("J5").value).toBeNull();
  expect(sheet.getCell("L5").value).toBe(-13400.5);
  expect(sheet.getCell("L5").numFmt).toContain("#,##0.00");
  expect(sheet.views[0].state).toBe("frozen");
  expect(browserErrors).toEqual([]);
});

test("downloads styled Excel files from inventory, billing, receivables and cash closures", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  const reports = [
    { pagePath: "/inventory", apiPath: /\/api\/inventory\/export(?:\?|$)/, button: "Descargar inventario",
      header: "Producto,SKU,Categoría,Precio,Costo,Cantidad,Ganancia,Margen %,Impuesto,Impuesto %,Catálogo",
      row: "Café,000123,Alimentos,20000,12000,4,8000,40,IVA,19,Sí", cell: "H5", value: 0.4 },
    { pagePath: "/billing", apiPath: /\/api\/billing\/report\/export(?:\?|$)/, button: "Descargar reporte",
      header: "Documento,Venta,Cliente,Tipo,Estado,Total,Créditos,Neto,Pagado,Saldo,Método,Fecha",
      row: "00015,00111,Cliente,Factura,Pagada,18000,0,18000,18000,0,Efectivo,2026-12-01T10:00:00.000Z", cell: "F5", value: 18000 },
    { pagePath: "/customers", apiPath: /\/api\/customers\/receivables\/aging\/export(?:\?|$)/, button: "Exportar cartera",
      header: "Cliente,Documento,Celular,Total,Por vencer,1-30,31-60,60+,Sin fecha,Vencimiento",
      row: "Cliente,NIT 00001,0312345678,21000,0,21000,0,0,0,2026-12-01", cell: "C5", value: "0312345678" },
    { pagePath: "/cash-register", apiPath: /\/api\/cash-register\/report\?/, button: "Descargar cierres",
      header: "Fecha,Responsable,Inicial,Esperado,Contado,Diferencia,Ventas,Gastos,Nota",
      row: "2026-12-01 19:00,Operador,10000,20000,21000,1000,10000,0,Verificado", cell: "F5", value: 1000 },
  ];
  const { default: ExcelJS } = await import("exceljs");
  for (const report of reports) {
    await page.route(report.apiPath, (route) => route.fulfill({
      contentType: "text/csv", headers: { "access-control-allow-origin": "*" },
      body: `${report.header}\n${report.row}`,
    }));
    await page.goto(report.pagePath);
    if (report.pagePath === "/cash-register") {
      await page.getByRole("navigation", { name: "Secciones de caja" }).getByRole("link", { name: "Cierres de caja" }).click();
    }
    const pending = page.waitForEvent("download");
    await page.getByRole("button", { name: report.button, exact: true }).click();
    const file = await pending;
    expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
    const path = await file.path();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path);
    expect(workbook.worksheets[0].getCell(report.cell).value).toEqual(report.value);
  }
});

test("downloads the bakery daily close with a totals row on mobile", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const session = await loginWithDevelopmentAccount(page, request);
  const user = session.user as { businessId: string; businesses: { id: string }[] };
  await page.route("**/api/auth/me", (route) => route.fulfill({ json: {
    ...user,
    businessCategory: "bakery_pastry",
    businesses: user.businesses.map((business) => business.id === user.businessId
      ? { ...business, businessCategory: "bakery_pastry" }
      : business),
  } }));
  await page.route("**/api/inventory/bakery-daily-summary?*", (route) => {
    const date = new URL(route.request().url()).searchParams.get("date");
    const totals = { produced: 15, sold: 12, returned: 0, waste: 1, netDailyFlow: 2, wasteRate: 6.67 };
    return route.fulfill({ json: {
      date, generatedAt: `${date}T00:00:00.000Z`, totals,
      products: [{ ...totals, productId: "1", name: "Pan", stock: 2, salesVsProductionRate: 80, status: "BALANCED" }],
    } });
  });
  await page.goto("/inventory");
  await expect(page.getByRole("button", { name: "Cierre diario", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Ir a Panadería", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Panadería", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cierre diario", exact: true }).click();
  await expect(page).toHaveURL(/\/bakery\?bakeryTab=CLOSE$/);
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar Excel", exact: true }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toMatch(/^cierre-panaderia-.*\.xlsx$/);
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(await file.path());
  const [sheet] = workbook.worksheets;
  expect(sheet.getCell("A5").value).toBe("Pan");
  expect(sheet.getCell("A6").value).toBe("Totales");
  expect(sheet.getCell("B6").value).toBe(15);
  expect(sheet.getCell("H6").value).toBe("Merma 6.67%");
});

test("downloads a branded product template and imports its data sheet", async ({ page, request }, testInfo) => {
  const session = await loginWithDevelopmentAccount(page, request);
  const user = session.user as { businessId: string; businesses: { id: string }[] };
  const { randomUUID } = await import("node:crypto");
  const { mkdir, unlink, writeFile } = await import("node:fs/promises");
  const { resolve, dirname } = await import("node:path");
  const logoUrl = `/uploads/${user.businessId}/business-logos/excel-smoke-${randomUUID()}.png`;
  const logoPath = resolve(process.cwd(), `../BackEnd-Cashgo/public${logoUrl}`);
  await mkdir(dirname(logoPath), { recursive: true });
  await writeFile(logoPath, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAC0lEQVR4nGNgAAIAAAQAAfYXdasAAAAASUVORK5CYII=", "base64"));
  try {
    await page.route("**/api/auth/me", (route) => route.fulfill({ json: {
      ...user,
      businessName: "Comercio Excel",
      logoUrl,
      businesses: user.businesses.map((business) => String(business.id) === String(user.businessId)
        ? { ...business, businessName: "Comercio Excel", logoUrl } : business),
    } }));
    await page.goto("/products?mode=import");
    const importer = page.getByRole("dialog", { name: "Carga masiva de productos" });
    await expect(page.getByText("Comercio Excel", { exact: true }).first()).toBeVisible();
    const pending = page.waitForEvent("download");
    await importer.getByRole("button", { name: "Descargar plantilla Excel" }).click();
    const file = await pending;
    const path = testInfo.outputPath("plantilla-productos.xlsx");
    await file.saveAs(path);
    expect(file.suggestedFilename()).toBe("cashgo-plantilla-productos.xlsx");
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Productos", "Instrucciones"]);
    expect(workbook.views[0].activeTab).toBe(1);
    expect(workbook.worksheets[0].getCell("A1").text).toBe("Nombre del producto");
    expect(workbook.worksheets[0].getCell("D2").value).toBe("0770000000001");
    expect(workbook.worksheets[0].getCell("K2").dataValidation.formulae).toEqual(['"Básico,Con variantes,Con medidas"']);
    expect(workbook.worksheets[0].getCell("L3").value).toBe("Azul / M");
    expect(workbook.worksheets[1].getCell("B1").text).toBe("Comercio Excel");
    expect(workbook.worksheets[1].getImages()).toHaveLength(1);
    await importer.getByLabel("Archivo de productos").setInputFiles(path);
    await expect(importer.getByRole("button", { name: "Importar 4 productos" })).toBeVisible();
    await expect(importer.getByText("Camiseta cuello redondo · Azul / M")).toBeVisible();
    await expect(importer.getByText(/Fila 5 · Con medidas/)).toBeVisible();
  } finally {
    await unlink(logoPath);
  }
});

test("renders core retail routes across desktop, tablet and mobile widths", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  const viewports = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1920, height: 950 },
  ];
  const routes = [
    { path: "/dashboard", heading: "Tu negocio hoy" },
    { path: "/products", heading: "Productos" },
    { path: "/sales", heading: "Ventas" },
    { path: "/sales/new", heading: "Punto de venta" },
    { path: "/inventory", heading: "Inventario" },
    { path: "/inventory/purchase-orders", heading: "Abastecimiento" },
    { path: "/billing", heading: "Facturación" },
    { path: "/quotes", heading: "Cotizaciones" },
    { path: "/deliveries", heading: "Domicilios" },
    { path: "/cash-register", heading: "Caja" },
    { path: "/expenses", heading: "Gastos" },
    { path: "/customers", heading: "Clientes" },
    { path: "/suppliers", heading: "Proveedores" },
    { path: "/employees", heading: "Empleados" },
    { path: "/movements", heading: "Movimientos" },
    { path: "/reports", heading: "Estadísticas" },
    { path: "/settings", heading: "Configuraciones" },
  ];

  const sectionOrder: Record<string, [summary: string, list: string]> = {
    "/sales": ["Resumen del período", "Historial de ventas"],
    "/inventory": ["Resumen de existencias", "Existencias de productos"],
    "/billing": ["Resumen de facturación", "Comprobantes emitidos"],
  };

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page).toHaveURL(new RegExp(`${route.path}$`));
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      await expect(heading).toContainText(route.heading);
      const width = await page.locator('main[tabindex="-1"] > div > :first-child').first().evaluate((workspace) => {
        return workspace.getBoundingClientRect().width / workspace.parentElement!.getBoundingClientRect().width;
      });
      expect(width, route.path).toBeGreaterThanOrEqual(0.96);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), route.path).toBeLessThanOrEqual(viewport.width + 1);
      const sections = sectionOrder[route.path];
      if (sections) {
        const [summaryName, listName] = sections;
        const summaryHeading = page.getByRole("heading", { name: summaryName, exact: true });
        const historyHeading = page.getByRole("heading", { name: listName, exact: true });
        await expect(summaryHeading).toBeVisible();
        await expect(historyHeading).toBeVisible();
        expect((await summaryHeading.boundingBox())?.y ?? Infinity).toBeLessThan((await historyHeading.boundingBox())?.y ?? -Infinity);
      }
      await expect(page.locator("body")).not.toContainText(
        "Unexpected Application Error",
      );
    }
  }

  expect(browserErrors).toEqual([]);
});

test("uses the same settings workspace across business categories", async ({ page, request }) => {
  const session = await loginWithDevelopmentAccount(page, request);
  const user = session.user as { businessId: string; businesses: { id: string }[] };
  for (const businessCategory of ["corner_store", "restaurant_fast_food", "marketing_advertising", "simple_cash"]) {
    await page.unroute("**/api/auth/me");
    await page.route("**/api/auth/me", (route) => route.fulfill({ json: {
      ...user,
      businessCategory,
      businesses: user.businesses.map((business) => String(business.id) === String(user.businessId)
        ? { ...business, businessCategory } : business),
    } }));
    for (const width of [1920, 390]) {
      await page.setViewportSize({ width, height: 950 });
      await page.goto("/settings");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const tabs = page.getByRole("tablist", { name: "Secciones de configuración" });
      await expect(tabs).toBeVisible();
      for (const name of ["General", "Facturación electrónica", "Impresión", "Sitio web"]) {
        await expect(tabs.getByRole("tab", { name, exact: true })).toBeVisible();
      }
      const general = page.getByRole("tabpanel", { name: "General" });
      await expect(general).toBeVisible();
      for (const title of ["Negocio", "Operación", "Preferencias"]) {
        await expect(general.getByRole("heading", { name: title, exact: true })).toBeVisible();
      }
      const main = page.locator('main[tabindex="-1"]').first();
      const inset = await main.evaluate((element) => {
        const workspace = element.firstElementChild!;
        const styles = getComputedStyle(element);
        return element.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight) - workspace.getBoundingClientRect().width;
      });
      expect(Math.abs(inset), businessCategory).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  }
});

test("loads and saves the active business settings when switching businesses", async ({ page, request }) => {
  const session = await loginWithDevelopmentAccount(page, request);
  const user = session.user as { businessId: string; businesses: Array<{ id: string; businessName: string; businessCategory: string }> };
  const businesses = user.businesses.slice(0, 3);
  expect(businesses.length).toBeGreaterThanOrEqual(2);
  const settingsByBusiness = new Map<string, SmokeBusinessSettingsRecord>();
  for (const business of businesses) {
    const response = await request.get(apiUrl("/settings/business"), {
      headers: { ...authHeaders(session), "X-Business-Id": String(business.id) },
    });
    expect(response.ok()).toBe(true);
    settingsByBusiness.set(String(business.id), await response.json());
  }
  // Exercise the real business selector while simulating different navigation presets.
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const freshUser = await response.json();
    const categories = ["corner_store", "restaurant_fast_food", "simple_cash"];
    const memberships = freshUser.businesses.map((business: { id: string; businessCategory: string }) => {
      const index = businesses.findIndex((item) => String(item.id) === String(business.id));
      return index < 0 ? business : { ...business, businessCategory: categories[index] };
    });
    const active = memberships.find((business: { id: string }) => String(business.id) === String(freshUser.businessId));
    await route.fulfill({ response, json: { ...freshUser, businesses: memberships, businessCategory: active?.businessCategory ?? freshUser.businessCategory } });
  });
  await page.goto("/settings");
  let activeBusiness = user.businesses.find((item) => String(item.id) === String(user.businessId))!;
  try {
    for (const business of [...businesses, businesses[0]]) {
      if (String(activeBusiness.id) !== String(business.id)) {
        await page.locator('button[class*="businessIdentityButton"]').filter({ hasText: activeBusiness.businessName }).click();
        await page.locator('button[class*="businessDropdownItem"]').filter({ hasText: business.businessName }).click();
        activeBusiness = business;
      }
      await expect(page).toHaveURL(/\/settings(?:\?tab=general)?$/);
      const original = settingsByBusiness.get(String(business.id))!;
      const general = page.getByRole("tabpanel", { name: "General" });
      await general.getByText("Datos del negocio", { exact: true }).click();
      await expect(general.getByLabel("Nombre del negocio*")).toHaveValue(business.businessName);
      for (const section of ["Impuestos", "Catálogo virtual", "Inventario", "Recordatorios", "Configuraciones adicionales"]) {
        await general.getByText(section, { exact: true }).click();
      }
      await expect(general.getByLabel("Mínimo predeterminado de inventario")).toHaveValue(String(original.defaultLowStockThreshold));
      await expect(general.getByRole("checkbox", { name: /Apertura de caja/ })).toBeChecked({ checked: original.cashRegisterOpeningReminderEnabled });
      await expect(general.getByRole("checkbox", { name: "Activar carrito de compras" })).toBeChecked({ checked: original.catalogShoppingEnabled });
      await expect(general.getByRole("checkbox", { name: /Sonido al crear venta/ })).toBeChecked({ checked: original.saleCompletionSoundEnabled });
      await page.getByRole("tab", { name: "Impresión" }).click();
      const footer = page.getByLabel("Mensaje al pie");
      await expect(footer).toHaveValue(original.printFooterMessage || "Gracias por tu compra.");
      const marker = `Prueba configuración ${business.id}`;
      await footer.fill(marker);
      const saved = page.waitForResponse((response) => response.url().endsWith("/settings/business") && response.request().method() === "PATCH");
      await page.getByRole("button", { name: "Guardar formato" }).click();
      const result = await saved;
      expect(result.ok()).toBe(true);
      expect(result.request().headers()["x-business-id"]).toBe(String(business.id));
      expect((await result.json()).printFooterMessage).toBe(marker);
      for (const other of businesses.filter((item) => String(item.id) !== String(business.id))) {
        const untouched = await request.get(apiUrl("/settings/business"), {
          headers: { ...authHeaders(session), "X-Business-Id": String(other.id) },
        });
        expect(untouched.ok()).toBe(true);
        expect((await untouched.json()).printFooterMessage).toBe(settingsByBusiness.get(String(other.id))!.printFooterMessage);
      }
      await request.patch(apiUrl("/settings/business"), {
        headers: { ...authHeaders(session), "X-Business-Id": String(business.id) },
        data: { printFooterMessage: original.printFooterMessage },
      });
      await page.getByRole("tab", { name: "Facturación electrónica" }).click();
      await expect(page.getByRole("tabpanel", { name: "Facturación electrónica" })).toBeVisible();
      await page.getByRole("tab", { name: "Sitio web" }).click();
      await expect(page.getByRole("heading", { name: "Editor del sitio web" })).toBeVisible();
      await page.getByRole("tab", { name: "General" }).click();
    }
  } finally {
    for (const business of businesses) {
      const original = settingsByBusiness.get(String(business.id))!;
      await request.patch(apiUrl("/settings/business"), {
        headers: { ...authHeaders(session), "X-Business-Id": String(business.id) },
        data: { printFooterMessage: original.printFooterMessage },
      });
    }
  }
});

test("reloads each operational module for the selected business and rejects foreign records", async ({ page, request }) => {
  test.setTimeout(120_000);
  const login = await request.post(apiUrl("/auth/login"), { data: { identifier: "admin@cashgo.test", password: "admin12345", businessId: 1 } });
  expect(login.ok()).toBe(true);
  const session = await login.json() as BrowserSmokeLoginResponse;
  const user = session.user as { businessId: string; businesses: Array<{ id: string; businessName: string }> };
  const first = user.businesses.find((business) => String(business.id) === "1")!;
  const second = user.businesses.find((business) => String(business.id) === "2")!;
  expect(first && second).toBeTruthy();
  const scopedHeaders = (id: string) => ({ ...authHeaders(session), "X-Business-Id": String(id) });

  const recordEndpoints = ["/products", "/sales", "/customers", "/suppliers", "/expenses", "/quotations", "/billing"];
  let testedForeignRecords = 0;
  for (const path of recordEndpoints) {
    const responses = await Promise.all([first, second].map((business) => request.get(apiUrl(path), { headers: scopedHeaders(business.id) })));
    for (const response of responses) expect(response.ok(), path).toBe(true);
    const [left, right] = await Promise.all(responses.map((response) => response.json())) as [Array<{ id: string | number }>, Array<{ id: string | number }>];
    expect(Array.isArray(left) && Array.isArray(right), path).toBe(true);
    const rightIds = new Set(right.map((record) => String(record.id)));
    expect(left.filter((record) => rightIds.has(String(record.id))), path).toEqual([]);
    if (left.length) {
      const foreign = await request.get(apiUrl(`${path}/${left[0].id}`), { headers: scopedHeaders(second.id) });
      expect([403, 404], `Foreign record: ${path}`).toContain(foreign.status());
      testedForeignRecords += 1;
    }
  }
  expect(testedForeignRecords).toBeGreaterThanOrEqual(3);
  const unauthorized = await request.get(apiUrl("/products"), { headers: scopedHeaders("999999999") });
  expect(unauthorized.status()).toBe(401);

  await installAuthSession(page, session);
  const modules = [
    ["/dashboard", "/dashboard/summary"],
    ["/sales", "/sales/history"],
    ["/sales/new", "/products"],
    ["/cash-register", "/cash-register/history"],
    ["/movements", "/movements/overview"],
    ["/inventory", "/inventory/categories"],
    ["/products", "/products"],
    ["/customers", "/customers"],
    ["/suppliers", "/suppliers"],
    ["/expenses", "/expenses"],
    ["/employees", "/employees"],
    ["/reports", "/reports/overview"],
    ["/billing", "/billing"],
    ["/quotes", "/quotations"],
    ["/deliveries", "/restaurant/delivery-orders"],
    ["/operational-audit", "/operational-audit/actors"],
  ];
  const waitForModule = (endpoint: string, businessId: string) => page.waitForResponse((response) => {
    const request = response.request();
    return request.method() === "GET" && new URL(response.url()).pathname === `/api${endpoint}` && request.headers()["x-business-id"] === String(businessId);
  }, { timeout: 15_000 });
  for (const [path, endpoint] of modules) {
    await test.step(`Switch business in ${path}`, async () => {
    const firstResponse = waitForModule(endpoint, first.id);
    await page.goto(path);
    expect((await firstResponse).ok(), path).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const nextResponse = waitForModule(endpoint, second.id);
    await page.locator('button[class*="businessIdentityButton"]').filter({ hasText: first.businessName }).click();
    await page.locator('button[class*="businessDropdownItem"]').filter({ hasText: second.businessName }).click();
    expect((await nextResponse).ok(), path).toBe(true);
    await expect(page.locator('button[class*="businessIdentityButton"]')).toContainText(second.businessName);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname, path).toBe(path);
    });
  }
});

test("ignores a late response from the previous business and waits for pending writes", async ({ page, request }) => {
  const login = await request.post(apiUrl("/auth/login"), { data: { identifier: "admin@cashgo.test", password: "admin12345", businessId: 1 } });
  expect(login.ok()).toBe(true);
  const session = await login.json() as BrowserSmokeLoginResponse;
  const user = session.user as { businesses: Array<{ id: string; businessName: string }> };
  const first = user.businesses.find((business) => String(business.id) === "1")!;
  const second = user.businesses.find((business) => String(business.id) === "2")!;
  await installAuthSession(page, session);
  const switchTo = async (name: string) => {
    await page.locator('button[class*="businessIdentityButton"]').click();
    await page.locator('button[class*="businessDropdownItem"]').filter({ hasText: name }).click();
  };

  let releaseRead!: () => void;
  let readStarted!: () => void;
  let readFinished!: () => void;
  const readHeld = new Promise<void>((resolve) => { readStarted = resolve; });
  const readReleased = new Promise<void>((resolve) => { releaseRead = resolve; });
  const readCompleted = new Promise<void>((resolve) => { readFinished = resolve; });
  let heldOnce = false;
  await page.route("**/api/products", async (route) => {
    if (heldOnce || route.request().headers()["x-business-id"] !== String(first.id)) return route.continue();
    heldOnce = true;
    readStarted();
    await readReleased;
    await route.fulfill({ status: 401, json: { message: "Respuesta antigua del negocio anterior" } }).catch(() => {});
    readFinished();
  });
  try {
    await page.goto("/products");
    await readHeld;
    const nextProducts = page.waitForResponse((response) => response.url().endsWith("/api/products") && response.request().headers()["x-business-id"] === String(second.id));
    await switchTo(second.businessName);
    expect((await nextProducts).ok()).toBe(true);
    const returningProducts = page.waitForResponse((response) => response.url().endsWith("/api/products") && response.request().headers()["x-business-id"] === String(first.id));
    await switchTo(first.businessName);
    expect((await returningProducts).ok()).toBe(true);
    releaseRead();
    await readCompleted;
    await expect(page.locator('button[class*="businessIdentityButton"]')).toContainText(first.businessName);
    await expect(page).toHaveURL(/\/products$/);
    await switchTo(second.businessName);
  } finally {
    releaseRead();
    await page.unroute("**/api/products");
  }

  await page.locator('a[href="/settings"]').click();
  await page.getByRole("tab", { name: "Impresión" }).click();
  const footer = page.getByLabel("Mensaje al pie");
  await expect(footer).toBeVisible();
  const originalFooter = await footer.inputValue();
  let releaseWrite!: () => void;
  let writeStarted!: () => void;
  const writeHeld = new Promise<void>((resolve) => { writeStarted = resolve; });
  const writeReleased = new Promise<void>((resolve) => { releaseWrite = resolve; });
  await page.route("**/api/settings/business", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    expect(route.request().headers()["x-business-id"]).toBe(String(second.id));
    writeStarted();
    await writeReleased;
    await route.continue();
  });
  try {
    await footer.fill("Prueba de operación pendiente");
    await page.getByRole("button", { name: "Guardar formato" }).click();
    await writeHeld;
    await switchTo(first.businessName);
    await expect(page.getByText("Espera a que se termine de guardar la operación antes de cambiar de negocio.")).toBeVisible();
    await expect(page.locator('button[class*="businessIdentityButton"]')).toContainText(second.businessName);
    releaseWrite();
    await expect(page.getByText("Configuración de impresión guardada.")).toBeVisible();
    await switchTo(first.businessName);
    await expect(page.locator('button[class*="businessIdentityButton"]')).toContainText(first.businessName);
  } finally {
    releaseWrite();
    await page.unroute("**/api/settings/business");
    await request.patch(apiUrl("/settings/business"), { headers: { ...authHeaders(session), "X-Business-Id": String(second.id) }, data: { printFooterMessage: originalFooter } });
  }
});

test("switches specialized bakery, restaurant and simple cash workspaces", async ({ page, request }) => {
  const login = await request.post(apiUrl("/auth/login"), { data: { identifier: "admin@cashgo.test", password: "admin12345", businessId: 3 } });
  expect(login.ok()).toBe(true);
  const session = await login.json() as BrowserSmokeLoginResponse;
  const user = session.user as { businesses: Array<{ id: string; businessName: string; businessCategory: string }> };
  const bakery = user.businesses.find((business) => String(business.id) === "3")!;
  const restaurant = user.businesses.find((business) => String(business.id) === "2")!;
  const simpleCash = user.businesses.find((business) => String(business.id) === "1")!;
  expect(bakery && restaurant && simpleCash).toBeTruthy();
  const headers = (id: string) => ({ ...authHeaders(session), "X-Business-Id": String(id) });
  const switchTo = async (name: string) => {
    await page.locator('button[class*="businessIdentityButton"]').click();
    await page.locator('button[class*="businessDropdownItem"]').filter({ hasText: name }).click();
  };
  const waitForRead = (path: string, id: string) => page.waitForResponse((response) => new URL(response.url()).pathname === `/api${path}` && response.request().headers()["x-business-id"] === String(id), { timeout: 15_000 });
  try {
    for (const [business, category] of [[restaurant, "restaurant_fast_food"], [simpleCash, "simple_cash"]] as const) {
      const result = await request.patch(apiUrl("/settings/business"), { headers: headers(business.id), data: { businessCategory: category } });
      expect(result.ok()).toBe(true);
    }
    const refreshedLogin = await request.post(apiUrl("/auth/login"), { data: { identifier: "admin@cashgo.test", password: "admin12345", businessId: 3 } });
    expect(refreshedLogin.ok()).toBe(true);
    await installAuthSession(page, await refreshedLogin.json());
    const bakeryProducts = waitForRead("/products", bakery.id);
    await page.goto("/bakery");
    expect((await bakeryProducts).ok()).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const bakeryRecipes = await request.get(apiUrl("/inventory/bakery-batches/recipes"), { headers: headers(bakery.id) });
    expect(bakeryRecipes.ok()).toBe(true);

    const restaurantSales = waitForRead("/sales/history", restaurant.id);
    await switchTo(restaurant.businessName);
    expect((await restaurantSales).ok()).toBe(true);
    await expect(page).toHaveURL(/\/sales$/);
    const restaurantWorkspace = await request.get(apiUrl("/restaurant/workspace"), { headers: headers(restaurant.id) });
    expect(restaurantWorkspace.ok()).toBe(true);

    const simpleConfig = waitForRead("/cash-register/simple-config", simpleCash.id);
    await switchTo(simpleCash.businessName);
    expect((await simpleConfig).ok()).toBe(true);
    await expect(page).toHaveURL(/\/caja-resumen$/);
    expect((await request.get(apiUrl("/products"), { headers: headers(simpleCash.id) })).status()).toBe(403);
    await expect(page.locator('a[href="/inventory"]')).toHaveCount(0);

    await switchTo(bakery.businessName);
    await expect(page.locator('button[class*="businessIdentityButton"]')).toContainText(bakery.businessName);
    const newBakeryProducts = waitForRead("/products", bakery.id);
    await page.locator('a[href="/bakery"]').click();
    expect((await newBakeryProducts).ok()).toBe(true);
    await expect(page).toHaveURL(/\/bakery$/);
  } finally {
    for (const business of [restaurant, simpleCash]) {
      const restored = await request.patch(apiUrl("/settings/business"), { headers: headers(business.id), data: { businessCategory: business.businessCategory } });
      expect(restored.ok()).toBe(true);
    }
  }
});

test("keeps every inventory workspace responsive without page overflow", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  const viewports = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1466, height: 900 },
  ];
  const inventoryViews = [
    { path: "/inventory", heading: "Inventario" },
    {
      path: "/inventory?create=manual&tab=basic",
      heading: "Producto básico",
    },
    {
      path: "/inventory?create=manual&tab=variants",
      heading: "Producto con variantes",
    },
    {
      path: "/inventory?create=manual&tab=measures",
      heading: "Producto con medidas",
    },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);

    for (const view of inventoryViews) {
      await page.goto(view.path);
      await expect(
        page.getByRole("heading", { name: view.heading, exact: true }),
      ).toBeVisible();
      await expect(page.locator("body")).not.toContainText(
        "Unexpected Application Error",
      );

      const hasPageOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(hasPageOverflow, `${view.path} overflows at ${viewport.width}px`).toBe(
        false,
      );
    }
  }

  expect(browserErrors).toEqual([]);
});

test("preloads a module when the user shows navigation intent", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const productModuleRequests: string[] = [];

  page.on("request", (browserRequest) => {
    if (browserRequest.url().includes("/products/pages/ProductsPage.tsx")) {
      productModuleRequests.push(browserRequest.url());
    }
  });

  await loginWithDevelopmentAccount(page, request);
  await page.goto("/sales/new");
  await expect(
    page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
  ).toBeVisible();
  expect(productModuleRequests).toHaveLength(0);

  await page.getByRole("link", { name: /^productos/i }).hover();

  await expect.poll(() => productModuleRequests.length).toBeGreaterThan(0);
  await expect(page).toHaveURL(/\/sales\/new$/);
  expect(browserErrors).toEqual([]);
});

test("logs out from the sidebar and clears the persisted session", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  await page.goto("/sales/new");
  await expect(
    page.getByRole("heading", { name: /punto de venta|nueva venta/i }),
  ).toBeVisible();

  await page.getByRole("button", { name: /cerrar sesión/i }).click();

  await expect(page).toHaveURL(/\/auth$/);

  const persistedSession = await page.evaluate(() => {
    const rawSession = window.localStorage.getItem("cashgo-auth-session");

    return rawSession ? JSON.parse(rawSession) : null;
  });

  expect(persistedSession?.state?.accessToken ?? null).toBeNull();
  expect(persistedSession?.state?.user ?? null).toBeNull();
  expect(browserErrors).toEqual([]);
});

test("redirects to auth when a protected request rejects the stored token", async ({
  page,
  request,
}) => {
  const session = await fetchDevelopmentSession(request);

  await installAuthSession(page, {
    ...session,
    accessToken: "expired-smoke-token",
  });

  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/auth$/);
  await expect(page.locator("body")).toContainText(/Cashgo/);

  const persistedSession = await page.evaluate(() => {
    const rawSession = window.localStorage.getItem("cashgo-auth-session");

    return rawSession ? JSON.parse(rawSession) : null;
  });

  expect(persistedSession?.state?.accessToken ?? null).toBeNull();
  expect(persistedSession?.state?.user ?? null).toBeNull();
});

test("loads dashboard, reports and movements entry points with seeded data", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("region", { name: "Resumen del negocio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tu negocio hoy" })).toBeVisible();

  await page.goto("/reports");
  await expect(page).toHaveURL(/\/reports$/);
  await expect(
    page.getByRole("heading", { name: /estadísticas/i }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^ventas$/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /^gastos$/i })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^empleados$/i }),
  ).toBeVisible();

  await page.goto("/movements");
  await expect(page).toHaveURL(/\/movements$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Movimientos", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Nuevo movimiento", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /descargar reporte/i }),
  ).toBeVisible();

  expect(browserErrors).toEqual([]);
});

test("keeps mobile navigation in focus until dismissed", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/dashboard");

  const menu = page.getByRole("button", { name: "Menú", exact: true });
  await menu.focus();
  await page.keyboard.press("Enter");

  const navigation = page.getByRole("dialog", { name: "Menú" });
  await expect(navigation).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(navigation.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(navigation.locator(":focus")).toHaveCount(1);
  await page.keyboard.press("Escape");

  await expect(navigation).toBeHidden();
  await expect(menu).toBeFocused();

  const quickActions = page.getByRole("button", { name: "Accesos rápidos" });
  const activity = page.getByRole("button", { name: "Abrir centro de actividad" });
  await expect(activity).toBeHidden();
  await quickActions.click();
  await expect(activity).toBeVisible();
  await activity.focus();
  await page.keyboard.press("Escape");
  await expect(activity).toBeHidden();
  await expect(quickActions).toBeFocused();
});

test("keeps a narrow searchable select inside the viewport", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto("/reports");
  const trigger = page.getByRole("button", { name: "Período" });
  await trigger.evaluate((button) => {
    // Exercise a trigger aligned to the viewport edge, as in compact filter bars.
    button.style.cssText = "position:fixed;right:12px;bottom:12px;width:82px;height:48px;z-index:9900";
  });
  await trigger.click();
  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  const box = await listbox.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  expect(box!.y + box!.height).toBeLessThanOrEqual(480);
  const search = page.getByRole("combobox", { name: "Buscar opciones" });
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(listbox).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("keeps quotation empty states and listed actions usable at 320px", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 640 });
  let empty = true;
  await page.route(/\/api\/quotations(?:\?|$)/, (route) => route.fulfill({
    json: empty ? [] : [{
      id: "test-quotation", fullNumber: "COT-TEST", status: "DRAFT",
      concept: "Servicio de prueba", total: 12000, createdAt: "2026-12-03T15:00:00Z",
      customer: { name: "Cliente de prueba", phone: null },
    }],
  }));

  await page.goto("/quotes");
  const emptyHeading = page.getByText("Todavía no hay cotizaciones registradas.", { exact: true });
  await expect(emptyHeading).toBeVisible();
  await emptyHeading.scrollIntoViewIfNeeded();
  await expect(emptyHeading).toBeInViewport({ ratio: 0.95 });
  empty = false;
  await page.reload();

  const row = page.getByRole("row").filter({ hasText: "Cliente de prueba" });
  const action = row.getByRole("button");
  await expect(row.getByText("COT-TEST")).toBeVisible();
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport({ ratio: 1 });

  await page.goto("/quotes/new/free");
  await expect(page.getByRole("spinbutton", { name: "Cantidad", exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Aumentar cantidad" }).click();
  await expect(page.getByRole("spinbutton", { name: "Cantidad", exact: true })).toHaveValue("2");
});

test("keeps the reports header legible and lets users switch report tabs", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.goto("/reports");
  const title = page.getByRole("heading", { name: "Estadísticas", exact: true });
  await expect(title).toBeVisible();
  const header = page.locator("header").filter({ has: title });
  await expect(header).toHaveCSS("background-image", /rgb\(18, 45, 59\)/);
  const tabs = page.getByRole("group", { name: "Estadísticas" });
  for (const name of ["Gastos", "Empleados", "Ventas"]) {
    const tab = tabs.getByRole("button", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-pressed", "true");
  }
});

test("keeps the seeded sale detail and its line items readable on mobile", async ({ page, request }) => {
  const session = await loginWithDevelopmentAccount(page, request);
  const sales = await apiGet<{ items: Array<{ id: string | number; saleNumber: string }> }>(
    request, session, "/sales/history",
  );
  const sale = sales.items[0];
  expect(sale).toBeDefined();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/sales/${sale.id}`);
  const drawer = page.getByRole("dialog", { name: sale.saleNumber });
  const products = drawer.getByRole("table", { name: "Productos de la venta" });
  await expect(products).toBeVisible();
  const tableBounds = await products.boundingBox();
  expect(tableBounds!.x + tableBounds!.width).toBeLessThanOrEqual(390);
  await expect(drawer.getByRole("heading", { name: "Resumen" })).toBeVisible();
});

test("shows and accepts a shared quote with a readable mobile breakdown", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  let accepted = false;
  const path = "**/api/quotations/public/cotizacion-ui-demo";
  await page.route(path, (route) => route.fulfill({ json: {
    id: "quote-demo", fullNumber: "COT-000042", status: accepted ? "ACCEPTED" : "SENT",
    canRespond: !accepted, isExpired: false, subtotal: 120000, total: 120000, taxTotal: 0, discountTotal: 0,
    createdAt: "2026-12-04T15:00:00Z", validUntil: "2026-12-12T00:00:00.000Z",
    items: [{ id: "line", name: "Mantenimiento", quantity: 2, unitPrice: 60000, discount: 0, total: 120000 }],
    business: { businessName: "Servicios de prueba", logoUrl: null }, customer: { name: "Cliente de prueba" },
  } }));
  await page.route(`${path}/accept`, (route) => {
    expect(route.request().method()).toBe("POST");
    accepted = true;
    return route.fulfill({ json: { status: "ACCEPTED" } });
  });
  await page.goto("/quote/cotizacion-ui-demo");
  await expect(page.getByRole("heading", { name: "COT-000042" })).toBeVisible();
  await expect(page.getByText(/12\/12\/2026/)).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Mantenimiento" });
  await expect(row).toContainText("120.000");
  expect((await row.boundingBox())!.width).toBeLessThan(320);
  await page.getByRole("button", { name: "Aceptar cotización" }).click();
  await expect(page.getByRole("status")).toContainText("La cotización fue aceptada.");
  await expect(page.getByRole("button", { name: "Aceptar cotización" })).toHaveCount(0);
});

test("recovers from an unavailable shared quote request and handles a missing link", async ({ page }) => {
  let missing = false;
  await page.route("**/api/quotations/public/cotizacion-ui-error", (route) => route.fulfill({
    status: missing ? 404 : 503, json: { message: "Prueba" },
  }));
  await page.goto("/quote/cotizacion-ui-error");
  await expect(page.getByRole("heading", { name: "No pudimos cargar la cotización." })).toBeVisible();
  missing = true;
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No encontramos la cotización compartida." })).toBeVisible();
});

test("verifies recovery and employee activation forms using local fixtures", async ({ page }) => {
  const token = "a".repeat(64);
  let recoveryRequests = 0;
  await page.route("**/api/auth/password-reset/complete", (route) => {
    recoveryRequests += 1;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/employee-invitations/accept", (route) => route.fulfill({
    json: { email: "empleado@example.test" },
  }));
  await page.goto(`/restablecer-contrasena#${token}`);
  const password = page.getByLabel("Nueva contraseña", { exact: true });
  await password.fill("Prueba12345");
  await page.getByRole("button", { name: "Mostrar nueva contraseña" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByLabel("Repite la contraseña", { exact: true }).fill("Prueba98765");
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(page.getByRole("alert")).toContainText("Las contraseñas deben coincidir.");
  expect(recoveryRequests).toBe(0);
  await page.getByLabel("Repite la contraseña", { exact: true }).fill("Prueba12345");
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(page.getByRole("status")).toContainText("Tu contraseña se actualizó.");
  expect(recoveryRequests).toBe(1);

  await page.goto("/invitacion-empleado");
  await expect(page.getByRole("link", { name: "Volver a iniciar sesión" })).toBeVisible();
  await page.goto(`/invitacion-empleado#${token}`);
  await page.getByLabel("Contraseña", { exact: true }).fill("Prueba12345");
  await page.getByLabel("Repite la contraseña", { exact: true }).fill("Prueba12345");
  await page.getByRole("button", { name: "Crear contraseña y activar acceso" }).click();
  await expect(page.getByRole("heading", { name: "Tu acceso está listo" })).toBeVisible();
});

test("completes the owner invitation interface with a mock account", async ({ page }) => {
  await page.route("**/api/owner-invitations/inspect", (route) => route.fulfill({
    json: { businessName: "Negocio de prueba", email: "propietario@example.test", needsAccount: true },
  }));
  await page.route("**/api/owner-invitations/accept", (route) => route.fulfill({
    json: { businessName: "Negocio de prueba" },
  }));
  await page.goto(`/invitacion-propietario#${"b".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "Crea tu cuenta de propietario" })).toBeVisible();
  await page.getByLabel("Nombre completo").fill("Propietario de prueba");
  await page.getByLabel("Contraseña", { exact: true }).fill("Prueba12345");
  await page.getByRole("button", { name: "Crear cuenta y aceptar" }).click();
  await expect(page.getByRole("heading", { name: "¡Ya tienes acceso!" })).toBeFocused();
  await expect(page.getByRole("link", { name: "Iniciar sesión" })).toBeVisible();
});

test("filters the complete purchase history and jumps to delivery stages", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  const orders = Array.from({ length: 8 }, (_, index) => ({
    id: index + 1, supplierId: 1, supplier: { id: 1, name: "Proveedor de prueba" },
    status: index < 7 ? "DRAFT" : "RECEIVED", reference: `OC-UI-${index + 1}`, items: [], purchases: [],
  }));
  await page.route("**/api/inventory/purchase-orders", (route) => route.fulfill({ json: orders }));
  await page.goto("/inventory/purchase-orders");
  const filters = page.getByRole("group", { name: "Filtrar órdenes de compra" });
  await expect(page.getByText("OC-UI-8", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver las 8 órdenes" }).click();
  await expect(page.getByText("OC-UI-8", { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: "Cerradas" }).click();
  await expect(page.getByText("OC-UI-8", { exact: true })).toBeVisible();
  await expect(page.getByText("OC-UI-1", { exact: true })).toHaveCount(0);

  await page.goto("/deliveries");
  const summary = page.getByRole("navigation", { name: "Resumen de domicilios" });
  await summary.getByRole("link", { name: /órdenes en reparto/i }).click();
  await expect(page.getByRole("heading", { name: "Órdenes en reparto" })).toBeFocused();
});

test("lets a platform admin find a mock business and reach its mobile editor", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.route("**/api/platform-admin/access", (route) => route.fulfill({ json: { allowed: true } }));
  await page.route("**/api/platform-admin/businesses", (route) => route.fulfill({ json: [{
    id: 9001, businessName: "Comercio de prueba", businessCategory: "minimarket",
    _count: { memberships: 1 }, platformSettings: null, ownerInvitations: [],
  }] }));
  await page.route("**/api/platform-admin/businesses/9001/*", (route) => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 1920, height: 950 });
  await page.goto("/platform-admin");
  await expect(page.getByRole("heading", { name: "Administración CashGo" })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: "Buscar empresa" })).toBeVisible();
  const header = page.locator("header").filter({ has: page.getByRole("heading", { name: "Administración CashGo" }) });
  const headerWidth = (await header.boundingBox())!.width;
  await page.getByRole("button", { name: /Comercio de prueba/ }).click();
  const list = page.getByRole("region", { name: "Empresas", exact: true });
  const detail = page.getByRole("region", { name: "Ficha comercial de la empresa" });
  const listBox = (await list.boundingBox())!;
  const detailBox = (await detail.boundingBox())!;
  expect(headerWidth).toBeGreaterThan(1920 * 0.95);
  expect(detailBox.x + detailBox.width - listBox.x).toBeGreaterThan(headerWidth * 0.95);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("searchbox", { name: "Buscar empresa" }).fill("9001");
  await page.getByRole("button", { name: /Comercio de prueba/ }).click();
  const editor = page.getByRole("region", { name: "Ficha comercial de la empresa" });
  await expect(editor).toBeFocused();
  await expect(editor.getByRole("heading", { name: "Comercio de prueba" })).toBeVisible();
  await expect(editor.getByRole("switch", { name: "Facturación electrónica" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("clears product filters from the empty catalog view on mobile", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/products");
  const catalog = page.getByRole("region", { name: "Catálogo de productos" });
  const search = catalog.getByRole("searchbox", { name: "Buscar producto" });
  await search.fill("inexistente para la auditoría");
  await expect(catalog.getByText("No encontramos productos", { exact: true })).toBeVisible();
  await catalog.getByRole("button", { name: /quitar filtro inexistente/i }).click();
  await expect(search).toHaveValue("");
  await expect(catalog.getByRole("table")).toBeVisible();
});

test("combines employee role and activation filters", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.route("**/api/employees", (route) => route.fulfill({ json: [
    { id: "staff1", name: "Persona Activa", email: "activa@example.test", role: "SELLER", activationStatus: "ACTIVE" },
    { id: "staff2", name: "Persona Pendiente", email: "pendiente@example.test", role: "SELLER", activationStatus: "PENDING_ACCESS" },
    { id: "staff3", name: "Persona sin celular", email: "sin-celular@example.test", role: "CASHIER", activationStatus: "PHONE_REQUIRED" },
  ] }));
  await page.goto("/employees");
  await page.getByRole("button", { name: /activación pendiente/i }).click();
  await expect(page.getByText("Falta celular", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Filtrar empleados por rol", exact: true }).click();
  await page.getByRole("option", { name: "Mesero o vendedor", exact: true }).click();
  await expect(page.getByText("Persona Pendiente", { exact: true })).toBeVisible();
  await expect(page.getByText("Persona sin celular", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Limpiar filtros", exact: true }).click();
  await expect(page.getByText("3 de 3 empleados", { exact: true })).toBeVisible();
});

test("finds expenses by supplier, validates dates, and submits optional notes to a mock API", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 700 });
  const record = {
    id: "expense-demo", businessId: "1", concept: "Material administrativo",
    supplier: { id: "2", name: "Proveedor Lucero" }, category: null,
    amount: 12000, paymentMethod: "CASH", fundSource: "REGISTER", status: "PAID",
    expenseDate: "2026-12-03T18:00:00Z", createdAt: "2026-12-03T18:00:00Z",
  };
  let created = false;
  await page.route("**/api/expenses", (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.notes).toBe("Recibo de prueba");
      created = true;
      return route.fulfill({ status: 201, json: { ...record, ...body } });
    }
    return route.fulfill({ json: [record] });
  });
  await page.goto("/expenses");
  const search = page.getByRole("searchbox", { name: "Buscar gasto" });
  await search.fill("Proveedor Lucero");
  await expect(page.getByText("Material administrativo", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByLabel("Desde", { exact: true }).fill("2026-12-05");
  await page.getByLabel("Hasta", { exact: true }).fill("2026-12-01");
  await expect(page.getByRole("alert")).toContainText("La fecha final debe ser igual o posterior");
  await page.getByRole("button", { name: "Limpiar filtros", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.getByRole("button", { name: "Nuevo gasto", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel(/valor del gasto/i).fill("12000");
  await drawer.getByLabel("Concepto del gasto", { exact: true }).fill("Material administrativo");
  await drawer.getByLabel("Notas (opcional)", { exact: true }).fill("Recibo de prueba");
  await drawer.getByRole("button", { name: "Crear gasto", exact: true }).click();
  await expect(drawer).toBeHidden();
  expect(created).toBe(true);
});

test("opens settings directly and keeps the general section anchors usable", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/settings?tab=print");
  const print = page.getByRole("tab", { name: "Impresión", exact: true });
  await expect(print).toHaveAttribute("aria-selected", "true");
  await page.reload();
  await expect(print).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "General", exact: true }).click();
  await page.getByRole("navigation", { name: "Configuración general" }).getByRole("link", { name: "Preferencias" }).click();
  await expect(page.getByRole("heading", { name: "Preferencias", exact: true })).toBeFocused();
});

test.describe("voice messages in the CashGo assistant", () => {
  test("releases the microphone and sends only the reviewed transcription", async ({ request, baseURL }) => {
    const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
    try {
      const page = await browser.newPage({ baseURL, permissions: ["microphone"] });

      const session = await loginWithDevelopmentAccount(page, request);
      await page.addInitScript(() => {
        const media = navigator.mediaDevices;
        const capture = media.getUserMedia.bind(media);
        const tracks: MediaStreamTrack[] = [];
        media.getUserMedia = async (options) => {
          const stream = await capture(options);
          tracks.push(...stream.getTracks());
          return stream;
        };
        Object.defineProperty(window, "__cashgoLiveTestTracks", {
          get: () => tracks.filter(({ readyState }) => readyState === "live").length,
        });
      });
      const invalid = await request.post(apiUrl("/assistant/audio/transcriptions"), {
        headers: authHeaders(session), multipart: { file: {
          name: "invalido.webm", mimeType: "audio/webm", buffer: Buffer.from("invalid"),
        } },
      });
      expect(invalid.status()).toBe(400);
      expect(await invalid.text()).toContain("El audio debe estar en formato");

      let transcriptions = 0;
      let sent: unknown;
      await page.route("**/api/assistant/audio/transcriptions", (route) => {
        transcriptions += 1;
        expect(route.request().postData()).toContain('filename="grabacion.webm"');
        return route.fulfill({ json: { text: "¿Cuánto vendí hoy?" } });
      });
      await page.route("**/api/assistant/chat", (route) => {
        sent = route.request().postDataJSON();
        return route.fulfill({ json: { message: "Consulta de prueba", model: "cashgo-local" } });
      });
      for (const width of [390, 1440]) {
        sent = undefined;
        await page.setViewportSize({ width, height: 850 });
        await page.goto("/dashboard");
        if (width === 390) await page.getByRole("button", { name: "Accesos rápidos" }).click();
        await page.getByRole("button", { name: "Abrir asistente de ayuda" }).click();
        const drawer = page.getByRole("dialog", { name: "Asistente CashGo" });
        const mic = drawer.getByRole("button", { name: "Grabar audio" });
        const stoppedBefore = transcriptions;
        await mic.click();
        await expect(drawer.getByText(/Grabando/)).toBeVisible();
        const liveTracks = () => page.evaluate(() => Reflect.get(window, "__cashgoLiveTestTracks"));
        expect(await liveTracks()).toBe(1);
        await drawer.getByRole("button", { name: "Cancelar audio" }).click();
        await expect(mic).toBeEnabled();
        expect(await liveTracks()).toBe(0);
        expect(transcriptions).toBe(stoppedBefore);

        await mic.click();
        await expect(drawer.getByText(/Grabando/)).toBeVisible();
        await drawer.getByRole("button", { name: "Detener y transcribir" }).click();
        const draft = drawer.getByRole("textbox", { name: "Escribe tu pregunta" });
        await expect(draft).toHaveValue("¿Cuánto vendí hoy?");
        expect(await liveTracks()).toBe(0);
        expect(sent).toBeUndefined();
        await draft.fill("¿Cuánto vendí y cobré hoy?");
        await drawer.getByRole("button", { name: "Enviar pregunta" }).click();
        await expect(drawer.getByText("Consulta de prueba", { exact: true })).toBeVisible();
        expect(sent).toEqual({ message: "¿Cuánto vendí y cobré hoy?", history: [] });
        expect(transcriptions).toBe(stoppedBefore + 1);
      }
    } finally {
      await browser.close();
    }
  });
});

test("gives settings the same workspace width as reports on desktop and mobile", async ({ page, request }, testInfo) => {
  await loginWithDevelopmentAccount(page, request);
  await page.route("**/api/billing/alanube/production", (route) => route.fulfill({ json: {
    available: true, permitted: true, issuanceEnabled: true, autoInvoiceSales: false,
    testSetId: null, resolution: { number: "18760000000001", prefix: "CG", nextNumber: 10, remaining: 90, verified: true },
  } }));

  for (const width of [1920, 1440, 390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    await page.goto("/reports");
    const reportsHeader = page.locator("header").filter({ has: page.getByRole("heading", { name: "Estadísticas", level: 1 }) });
    await expect(reportsHeader).toBeVisible();
    const reportsBox = (await reportsHeader.boundingBox())!;
    await page.goto("/settings?tab=billing");
    const settingsHeader = page.locator("header").filter({ has: page.getByRole("heading", { name: "Configuraciones", level: 1 }) });
    await expect(settingsHeader).toBeVisible();
    const settingsBox = (await settingsHeader.boundingBox())!;
    expect(Math.abs(settingsBox.width - reportsBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(settingsBox.x - reportsBox.x)).toBeLessThanOrEqual(1);
    const dian = page.getByRole("region", { name: "Habilitación de la DIAN" });
    const numbering = page.getByRole("region", { name: "Numeración autorizada" });
    await expect(numbering).toBeVisible();
    const dianBox = (await dian.boundingBox())!;
    const numberingBox = (await numbering.boundingBox())!;
    if (width > 1000) expect(numberingBox.x).toBeGreaterThan(dianBox.x + dianBox.width);
    else expect(numberingBox.y).toBeGreaterThan(dianBox.y + dianBox.height);

    for (const name of ["Facturación electrónica", "General", "Impresión"]) {
      const tab = page.getByRole("tab", { name, exact: true });
      await tab.click();
      const panel = page.getByRole("tabpanel", { name, exact: true });
      await expect(panel).toBeVisible();
      const box = (await panel.boundingBox())!;
      expect(box.width).toBeGreaterThan(settingsBox.width * 0.85);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    if (width === 1920 || width === 390) {
      await page.getByRole("tab", { name: "Facturación electrónica", exact: true }).click();
      await expect(numbering).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`configuraciones-${width}.png`) });
    }
  }
});

test("shows discrepancies while counting a cash-register closing without closing the shift", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/cash-register");
  await page.getByRole("navigation", { name: "Secciones de caja" }).getByRole("link", { name: "Cierres de caja" }).click();
  await expect(page.getByRole("heading", { name: "Cierres de caja", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Cerrar caja", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Cerrar caja" });
  const cash = drawer.getByRole("textbox", { name: /^Efectivo/ });
  const initial = await cash.inputValue();
  await cash.fill(String(Number(initial) + 1000));
  await expect(drawer.getByText(/Diferencia:.*1[.,]000/)).toBeVisible();
  const transfer = drawer.getByRole("textbox", { name: "Transferencia bancaria", exact: true });
  if (Number(await transfer.inputValue()) < 0) {
    await expect(transfer).toHaveAttribute("aria-invalid", "true");
    await transfer.fill("0");
  }
  await drawer.getByRole("button", { name: "Revisar arqueo", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Revisar arqueo" })).toBeVisible();
});

test("filters the mobile help library and focuses the chosen tutorial", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/help");
  await page.getByRole("combobox", { name: "Categoría", exact: true }).selectOption("Operación diaria");
  await expect(page.getByRole("button", { name: "Ver tutorial: Inicio y resumen del negocio", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver tutorial: Vender y gestionar mesas", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Tutorial seleccionado" })).toBeFocused();
});

test("uses keyboard navigation in customer and supplier account details", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  const timestamp = "2026-12-01T15:00:00.000Z";
  const contact = {
    id: "166", name: "Comercial Aurora", email: "aurora@example.test",
    phone: "3004445555", documentNumber: "1010101010", purchaseCount: 0,
    balance: 0, overdueBalance: 0, currentBalance: 0, overdue1To30Balance: 0,
    overdue31To60Balance: 0, overdueOver60Balance: 0, undatedBalance: 0,
    overdueReceivablesCount: 0, openReceivablesCount: 0, nextDueDate: null,
    outstandingBalance: 0, lastPurchaseAt: null, createdAt: timestamp,
    updatedAt: timestamp, purchaseHistory: [], receivables: [],
  };

  await page.setViewportSize({ width: 320, height: 850 });
  await page.route(/\/api\/(customers|suppliers)(?:\/166)?(?:\?.*)?$/, (route) =>
    route.fulfill({ json: new URL(route.request().url()).pathname.endsWith("/166") ? contact : [contact] }),
  );

  await page.goto("/customers");
  await page.getByRole("button", { name: /^(Detalle|Ver detalle)$/ }).first().click();
  const customer = page.getByRole("dialog", { name: "Detalle del cliente" });
  await customer.getByRole("tab", { name: "Resumen" }).press("ArrowRight");
  const receivables = customer.getByRole("tab", { name: /Por cobrar/ });
  await expect(receivables).toBeFocused();
  await expect(receivables).toHaveAttribute("aria-selected", "true");
  await expect(customer.getByRole("tabpanel", { name: /Por cobrar/ })).toBeVisible();
  await receivables.press("End");
  await expect(customer.getByRole("tab", { name: /Compras/ })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(customer.getByRole("tabpanel", { name: /Compras/ })).toBeFocused();

  await page.goto("/suppliers");
  await page.getByRole("button", { name: "Detalle", exact: true }).first().click();
  const supplier = page.getByRole("dialog", { name: "Detalle del proveedor" });
  await expect(supplier.getByText("Saldo por pagar")).toBeVisible();
  await supplier.getByRole("tab", { name: /Compras/ }).press("ArrowLeft");
  const payments = supplier.getByRole("tab", { name: /Pagos/ });
  await expect(payments).toBeFocused();
  await expect(supplier.getByRole("tabpanel", { name: /Pagos/ })).toBeVisible();
  await payments.press("Home");
  await expect(supplier.getByRole("tab", { name: /Compras/ })).toBeFocused();
  await supplier.getByText("Datos del proveedor", { exact: true }).click();
  await expect(supplier.getByText(contact.email)).toBeVisible();
});

for (const format of ["csv", "xlsx"] as const) {
  test(`filters the ${format} import preview and submits the entire file to a mock API`, async ({ page, request }) => {
    await loginWithDevelopmentAccount(page, request);
    await page.setViewportSize({ width: 320, height: 850 });
    let submittedNames: string[] = [];
    await page.route("**/api/products/import", async (route) => {
      const { rows } = route.request().postDataJSON() as { rows: { name: string }[] };
      submittedNames = rows.map((row) => row.name);
      await route.fulfill({ json: {
        rowsReceived: 2, createdCount: 2, updatedCount: 0, stockAdjustedCount: 0, results: [],
      } });
    });

    await page.goto("/products?mode=import");
    const importer = page.getByRole("dialog", { name: "Carga masiva de productos" });
    await expect(importer.locator("[aria-current='step']")).toHaveText(/Archivo/);
    const sheetRows = [
      ["Nombre", "Precio", "Existencias", "SKU"],
      ["Café de prueba", 5000, 4, "CAFE"],
      ["Pan de prueba", 3500, 8, "PAN"],
    ];
    let buffer = Buffer.from(sheetRows.map((row) => row.join(",")).join("\n"));
    let mimeType = "text/csv";
    if (format === "xlsx") {
      const xlsx = await import("xlsx");
      const workbook = xlsx.utils.book_new();
      xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(sheetRows), "Productos");
      buffer = xlsx.write(workbook, { bookType: "xlsx", type: "buffer" }) as typeof buffer;
      mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }
    await importer.getByLabel("Archivo de productos").setInputFiles({
      name: `catalogo.${format}`, mimeType, buffer,
    });
    await expect(importer.locator("[aria-current='step']")).toHaveText(/Vista previa/);
    await expect(importer.getByRole("button", { name: "Cambiar archivo" })).toBeVisible();
    const filter = importer.getByRole("searchbox", { name: "Buscar en la vista previa" });
    await filter.fill("galletas");
    await expect(importer.getByText("Ninguna fila coincide con la búsqueda.")).toBeVisible();
    await importer.getByRole("button", { name: "Limpiar búsqueda" }).click();
    await expect(importer.getByText("Pan de prueba")).toBeVisible();
    await filter.fill("cafe");
    await expect(importer.getByText("Café de prueba")).toBeVisible();
    await expect(importer.getByText("Pan de prueba")).toBeHidden();
    await importer.getByRole("button", { name: "Importar 2 productos" }).click();
    await expect(importer.getByRole("heading", { name: "Importación completada" })).toBeVisible();
    await expect(importer.locator("[aria-current='step']")).toHaveText(/Resultado/);
    expect(submittedNames).toEqual(["Café de prueba", "Pan de prueba"]);
  });
}

test("shows real report comparisons and readable report rows on mobile and desktop", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  let previousRevenue = 0;
  let currentFails = false;
  await page.route("**/api/reports/overview?**", (route) => {
    const date = new URL(route.request().url()).searchParams.get("from");
    const isCurrent = date === "2026-12-18";
    if (isCurrent && currentFails) return route.fulfill({ status: 503, json: { message: "Reporte no disponible" } });
    const revenue = isCurrent ? 15400 : date === "2026-12-11" ? previousRevenue : 0;
    return route.fulfill({ json: {
      sales: {
        salesCount: revenue > 0 ? 1 : 0, totalRevenue: revenue, grossProfit: revenue / 2,
        detailGranularity: "HOUR", paymentMethods: [],
        detail: revenue > 0 ? [{ bucketStart: date + "T15:00:00Z", revenue }] : [],
      },
      topProducts: { items: revenue > 0 ? [{ productId: "p1", name: "Kit para punto de venta", quantitySold: 2, revenue }] : [] },
      expenses: { categories: [] }, cashflow: {}, inventory: { lowStockItems: [] },
      customers: { topCustomers: [] }, debts: { topDebtors: [] }, employees: { employees: [] },
    } });
  });

  for (const width of [320, 1440]) {
    previousRevenue = 0;
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/reports");
    await page.getByLabel("Fecha del reporte").fill("2026-12-18");
    await expect(page.getByText("Sin datos anteriores para comparar.")).toHaveCount(2);
    await expect(page.getByText("+100%", { exact: true })).toHaveCount(0);
    const table = page.getByRole("table").filter({ hasText: "Kit para punto de venta" });
    const row = table.getByRole("row").filter({ hasText: "Kit para punto de venta" });
    await expect(row.getByRole("cell").last()).toHaveText("2");
    await row.scrollIntoViewIfNeeded();
    const bounds = await row.boundingBox();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);

    previousRevenue = 7700;
    await page.reload();
    await page.getByLabel("Fecha del reporte").fill("2026-12-18");
    await expect(page.getByText("+100%", { exact: true })).toHaveCount(3);
  }

  currentFails = true;
  await page.reload();
  await page.getByLabel("Fecha del reporte").fill("2026-12-18");
  await expect(page.getByRole("alert").getByText("No pudimos cargar el reporte")).toBeVisible();
  await expect(page.getByText("Total ventas", { exact: true })).toHaveCount(0);
  currentFails = false;
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(page.getByRole("paragraph").filter({ hasText: /^Total ventas$/ })).toBeVisible();
});

test("reviews and converts a quote safely on mobile and desktop with a mock API", async ({ page, request }) => {
  await loginWithDevelopmentAccount(page, request);
  const quote = {
    id: "audit-quote", fullNumber: "COT-00042", status: "ACCEPTED", canConvert: true,
    concept: "Abastecimiento de prueba", createdAt: "2026-12-04T15:00:00Z", validUntil: "2026-12-30",
    subtotal: 12000, total: 12000, discountTotal: 0, itemCount: 1,
    creatorName: "Cajero de demostración", customer: null, notes: "Entregar en recepción.",
    items: [{ id: "1", name: "Kit de instalación", quantity: 2, unitPrice: 6000, total: 12000 }],
  };
  let converted = false;
  let submissions: unknown[] = [];
  const currentQuote = () => converted ? {
    ...quote, status: "CONVERTED", canConvert: false, convertedSaleId: "51", convertedSaleNumber: "SAL-00051",
  } : quote;

  await page.route(/\/api\/quotations(?:\/audit-quote)?(?:\?.*)?$/, (route) => route.fulfill({
    json: new URL(route.request().url()).pathname.endsWith("/audit-quote") ? currentQuote() : [currentQuote()],
  }));
  await page.route("**/api/quotations/audit-quote/convert-to-sale", async (route) => {
    submissions.push(route.request().postDataJSON());
    converted = true;
    await route.fulfill({ json: currentQuote() });
  });
  await page.route(/\/api\/customers(?:\?.*)?$/, (route) => route.fulfill({
    json: [{ id: "42", name: "Cliente de prueba" }],
  }));
  await page.route("**/api/quotations/audit-quote/pdf", (route) => route.fulfill({
    headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="COT-00042.pdf"' },
    body: "%PDF-1.4\n%%EOF",
  }));

  for (const width of [320, 1440]) {
    converted = false;
    submissions = [];
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/quotes");
    await page.getByRole("row").filter({ hasText: "COT-00042" }).getByRole("button").click();
    const detail = page.getByRole("dialog", { name: "Detalle de cotización" });
    await expect(detail.getByRole("heading", { name: "COT-00042" })).toBeVisible();
    await expect(detail.getByText("Entregar en recepción.")).toBeAttached();
    const downloadEvent = page.waitForEvent("download");
    await detail.getByRole("button", { name: "Descargar", exact: true }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe("cot-00042.pdf");
    await detail.getByRole("button", { name: "Registrar venta" }).click();
    const checkout = page.getByRole("dialog", { name: "Convertir en venta" });

    if (width === 320) {
      await checkout.getByRole("button", { name: "A crédito", exact: true }).click();
      await checkout.getByRole("button", { name: "Crear venta" }).click();
      await expect(checkout.getByRole("alert")).toContainText("Debes seleccionar un cliente");
      expect(submissions).toHaveLength(0);
      await checkout.getByRole("button", { name: "Cliente de la venta" }).click();
      await page.getByRole("option", { name: "Cliente de prueba", exact: true }).click();
      await checkout.getByRole("button", { name: "Crear venta" }).click();
      await expect.poll(() => submissions).toEqual([expect.objectContaining({ paymentStatus: "CREDIT", customerId: "42", dueDate: "2026-12-30" })]);
      expect(submissions[0]).not.toHaveProperty("payments");
    } else {
      const transfer = checkout.getByRole("button", { name: "Transferencia bancaria" });
      await transfer.click();
      await expect(transfer).toHaveAttribute("aria-pressed", "true");
      await checkout.getByRole("button", { name: "Crear venta" }).click();
      await expect.poll(() => submissions).toEqual([expect.objectContaining({ paymentStatus: "PAID", payments: [{ method: "TRANSFER", amount: 12000 }] })]);
    }

    await expect(checkout).toBeHidden();
    await expect(detail.getByRole("link", { name: /SAL-00051/ })).toHaveAttribute("href", "/sales/51");
    await expect(detail.getByRole("button", { name: "Registrar venta" })).toHaveCount(0);
  }
});

function localAuthenticatorCode(secret: string, step: number) {
  const bits = Array.from(secret, (char) =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(char).toString(2).padStart(5, "0"),
  ).join("");
  const seed = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", seed).update(counter).digest();
  const raw = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(raw % 1_000_000).padStart(6, "0");
}

test.describe("isolated MySQL audit", () => {
  test.skip(process.env.CASHGO_ISOLATED_AUDIT !== "1", "Requires an isolated CashGo API and database");

  test("keeps assistant usage private and filters recorded local queries in the admin tab", async ({ page, request }, testInfo) => {
    page.setDefaultTimeout(10_000);
    const session = await loginWithDevelopmentAccount(page, request);
    const user = session.user as { businessId: string | number };
    const from = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "America/Bogota" }).format(new Date());
    const query = `/platform-admin/assistant-usage?from=${from}&to=${from}`;

    expect((await request.get(apiUrl(query))).status()).toBe(401);
    const cashierLogin = await request.post(apiUrl("/auth/login"), { data: { identifier: "cashier@cashgo.test", password: "staff12345" } });
    expect(cashierLogin.ok()).toBe(true);
    const cashier = await cashierLogin.json() as BrowserSmokeLoginResponse;
    expect((await request.get(apiUrl(query), { headers: authHeaders(cashier) })).status()).toBe(403);

    const activation = process.env.CASHGO_MFA_ACTIVATION_CODE;
    if (!activation) throw new Error("Configure the isolated superadmin MFA activation fixture.");
    const headers = authHeaders(session);
    expect((await request.get(apiUrl(query), { headers })).status()).toBe(403);
    expect((await request.post(apiUrl("/platform-admin/mfa/enroll"), {
      headers: authHeaders(cashier), data: { activationCode: activation },
    })).status()).toBe(403);
    expect((await request.post(apiUrl("/platform-admin/mfa/enroll"), {
      headers, data: { activationCode: activation === "0".repeat(64) ? "1".repeat(64) : "0".repeat(64) },
    })).status()).toBe(403);

    await page.goto("/platform-admin");
    await expect(page.getByRole("heading", { name: "Configura la autenticación en dos pasos" })).toBeVisible();
    await page.getByLabel("Código de activación").fill(activation);
    await page.getByRole("button", { name: "Mostrar clave de configuración" }).click();
    const key = page.locator("main code");
    await expect(key).toBeVisible();
    const secret = (await key.textContent()) ?? "";
    const step = Math.floor(Date.now() / 30_000);
    const code = localAuthenticatorCode(secret, step);
    await page.getByLabel("Código de seis dígitos").fill(code);
    await page.getByRole("button", { name: "Verificar acceso" }).click();
    await expect(page.getByRole("heading", { name: "Empresas", exact: true })).toBeVisible();
    const cookie = (await page.context().cookies()).find(({ name }) => name === "cashgo_platform_session");
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Strict", path: "/api" });

    const verifyPath = apiUrl("/platform-admin/mfa/verify");
    expect((await request.post(verifyPath, { headers, data: { code } })).status()).toBe(403);
    const otherLogin = await request.post(apiUrl("/auth/login"), { data: {
      identifier: "admin@cashgo.test", password: "admin12345",
    } });
    expect(otherLogin.ok()).toBe(true);
    const other = await otherLogin.json() as BrowserSmokeLoginResponse;
    expect(other.accessToken).not.toBe(session.accessToken);
    expect((await request.get(apiUrl(query), {
      headers: { ...authHeaders(other), Cookie: `cashgo_platform_session=${cookie!.value}` },
    })).status()).toBe(403);
    const nextCode = localAuthenticatorCode(secret, Math.max(step + 1, Math.floor(Date.now() / 30_000)));
    const contenders = await Promise.all([
      request.post(verifyPath, { headers: authHeaders(other), data: { code: nextCode } }),
      request.post(verifyPath, { headers: authHeaders(other), data: { code: nextCode } }),
    ]);
    expect(contenders.map((response) => response.status()).sort()).toEqual([204, 403]);
    expect((await request.get(apiUrl(query), { headers: authHeaders(other) })).status()).toBe(200);
    const panelSessions = page.locator("details").filter({ hasText: "Sesiones de superadministración" });
    await panelSessions.locator("summary").click();
    await expect(panelSessions.getByText("Otra sesión", { exact: true })).toBeVisible();
    await panelSessions.getByRole("button", { name: "Revocar sesión" }).click();
    await expect(panelSessions.getByText("Otra sesión", { exact: true })).toHaveCount(0);
    expect((await request.get(apiUrl(query), { headers: authHeaders(other) })).status()).toBe(403);

    const path = `${query}&feature=CHAT&businessId=${user.businessId}`;
    type Usage = { totals: { localQueries: number; providerCalls: number; estimatedUsd: number }; businesses: { id: number; businessName: string }[] };
    const before = await apiGet<Usage>(page.request, session, path);
    const answer = await apiPost<{ model: string }>(request, session, "/assistant/chat", { message: "Hola" });
    expect(answer.model).toBe("cashgo-local");
    const after = await apiGet<Usage>(page.request, session, path);
    expect(after.totals.localQueries).toBe(before.totals.localQueries + 1);
    expect(after.totals.providerCalls).toBe(before.totals.providerCalls);
    expect(after.totals.estimatedUsd).toBe(before.totals.estimatedUsd);
    const businessName = after.businesses.find(({ id }) => String(id) === String(user.businessId))!.businessName;

    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 920 });
      await page.goto("/platform-admin");
      await page.getByRole("tab", { name: "Consumo de IA" }).click();
      const panel = page.getByRole("tabpanel", { name: "Consumo de IA" });
      await expect(panel.getByRole("table")).toBeVisible();
      await panel.getByLabel("Desde", { exact: true }).fill(from);
      await panel.getByLabel("Hasta", { exact: true }).fill(from);
      await panel.getByRole("button", { name: "Negocio", exact: true }).click();
      await page.getByRole("option", { name: `${businessName} · #${user.businessId}`, exact: true }).click();
      await panel.getByRole("combobox", { name: "Función", exact: true }).selectOption("CHAT");
      const filtered = page.waitForResponse((response) => response.url().includes(`from=${from}&to=${from}&businessId=${user.businessId}&feature=CHAT`));
      await panel.getByRole("button", { name: "Aplicar filtros" }).click();
      expect((await filtered).ok()).toBe(true);
      await expect(panel.getByRole("row").filter({ hasText: businessName })).toHaveCount(1);
      await expect(panel.getByText("Consultas sin OpenAI", { exact: true }).first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.screenshot({ path: testInfo.outputPath(`consumo-ia-${width}.png`) });
    }
    await panelSessions.locator("summary").click();
    await expect(panelSessions.getByText("Sesión actual", { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("sesiones-superadmin.png") });
    await panelSessions.getByRole("button", { name: "Cerrar sesión del panel" }).click();
    await expect(page.getByRole("heading", { name: "Verifica tu identidad" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("mfa-superadmin.png") });
    expect((await page.request.get(apiUrl(query), { headers })).status()).toBe(403);
  });

  test("downloads filtered operational audit as a styled Excel workbook", async ({ page, request }, testInfo) => {
    await loginWithDevelopmentAccount(page, request);
    const fixture = process.env.CASHGO_AUDIT_EXPORT_FIXTURE;
    if (!fixture) throw new Error("Configure the isolated audit workbook fixture.");
    const { from, actorId, reference } = JSON.parse(fixture) as {
      from: string; actorId: number; reference: string;
    };
    await page.goto("/operational-audit");
    await page.getByLabel("Desde").fill(from);
    await page.getByLabel("Hasta").fill(from);
    await expect(page.getByLabel("Usuario").locator(`option[value="${actorId}"]`)).toHaveCount(1);
    await page.getByLabel("Usuario").selectOption(String(actorId));
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByText(reference, { exact: true })).toBeVisible();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar a Excel" }).click();
    const file = await downloaded;
    expect(file.suggestedFilename()).toBe("historial-de-auditoria.xlsx");
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(await file.path());
    const sheet = workbook.getWorksheet("Reporte")!;
    expect(sheet.getCell("A2").value).toBe("Historial de auditoría");
    expect(sheet.getCell("D4").value).toBe("Referencia");
    expect(sheet.getCell("D5").value).toBe(reference);
    expect(sheet.getCell("F5").value).toBe(actorId);
    expect(sheet.getCell("I5").value).toMatch(/25/);
    expect(sheet.getCell("D6").value).toBeNull();
    expect(sheet.views[0]).toMatchObject({ state: "frozen" });
    expect(sheet.autoFilter).toBeTruthy();
    await page.screenshot({ path: testInfo.outputPath("auditoria-excel-filtrada.png") });
  });

  test("imports and updates basic, variant and measured products from the generated workbook", async ({ page, request }) => {
    const session = await loginWithDevelopmentAccount(page, request);
    const suffix = String(Date.now());
    const { default: ExcelJS } = await import("exceljs");
    let firstVariantId: SmokeProductRecord["id"] | undefined;
    let firstGroupId: string | undefined;
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/products?mode=import");
      const importer = page.getByRole("dialog", { name: "Carga masiva de productos" });
      const downloaded = page.waitForEvent("download");
      await importer.getByRole("button", { name: "Descargar plantilla Excel" }).click();
      const file = await downloaded;
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(await file.path());
      const [sheet] = workbook.worksheets;
      for (const row of [2, 3, 4, 5]) {
        sheet.getCell(`A${row}`).value = `${sheet.getCell(`A${row}`).text} ${suffix}`;
        sheet.getCell(`C${row}`).value = row === 3 ? null : `TIPOS-${suffix}-${row}`;
      }
      sheet.getCell("D2").value = `0${suffix}`;
      sheet.getCell("G3").value = width === 390 ? 9 : 14;
      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      await importer.getByLabel("Archivo de productos").setInputFiles({ name: "tipos.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer });
      await importer.getByRole("button", { name: "Importar 4 productos", exact: true }).click();
      await expect(importer.getByRole("heading", { name: "Importación completada" })).toBeFocused();

      const products = await apiGet<Array<SmokeProductRecord & {
        name: string; barcode: string | null; unit: string; productType: string;
        variantName: string | null; parentProductId: string | null;
      }>>(request, session, "/products");
      const imported = products.filter((product) => product.name.includes(suffix));
      expect(imported).toHaveLength(4);
      expect(imported).toContainEqual(expect.objectContaining({ productType: "BASIC", unit: "PACK", barcode: `0${suffix}` }));
      const measured = imported.find((product) => product.unit === "KG");
      expect(measured).toEqual(expect.objectContaining({ productType: "BASIC", stock: 25 }));
      expect(Number(measured?.price)).toBe(3900);
      const first = imported.find((product) => product.variantName === "Azul / M");
      const second = imported.find((product) => product.variantName === "Negra / L");
      expect(first).toEqual(expect.objectContaining({ productType: "VARIANT", parentProductId: expect.anything(), stock: width === 390 ? 9 : 14 }));
      expect(second).toEqual(expect.objectContaining({ productType: "VARIANT", parentProductId: first?.parentProductId, stock: 6 }));
      if (width === 1440) {
        expect(first?.id).toBe(firstVariantId);
        expect(first?.parentProductId).toBe(firstGroupId);
      }
      firstVariantId = first?.id;
      firstGroupId = first?.parentProductId ?? undefined;
    }

    const rejected = await request.post(apiUrl("/products/import"), {
      headers: authHeaders(session),
      data: { rows: [
        { rowNumber: 2, name: `Importación inválida ${suffix}`, price: 1000, stock: 1 },
        { rowNumber: 3, name: `Variante incompleta ${suffix}`, importType: "VARIANT", price: 1000, stock: 1 },
      ] },
    });
    expect(rejected.status()).toBe(400);
    expect(await rejected.text()).toContain("ingresa el nombre de la variante");
    const products = await apiGet<Array<{ name: string }>>(request, session, "/products");
    expect(products.some(({ name }) => name === `Importación inválida ${suffix}`)).toBe(false);
  });

  test("persists paid and credit quotation sales through the real API", async ({ page, request }, testInfo) => {
    page.setDefaultTimeout(10_000);
    const session = await loginWithDevelopmentAccount(page, request);
    for (const width of [320, 1440]) {
      const id = `quote-${width}-${Date.now()}`;
      const customer = await createSmokeCustomer(request, session, id);
      const product = await createSmokeProduct(request, session, id);
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/quotes/new/products");
      const search = page.getByRole("searchbox", { name: "Buscar producto" });
      await search.fill("Resultado inexistente de auditoría");
      await page.getByRole("button", { name: "Limpiar filtros" }).click();
      await expect(search).toBeFocused();
      await search.fill(product.name);
      await page.getByRole("button", { name: new RegExp(product.name) }).click();

      if (width === 320) {
        await page.getByRole("button", { name: /Ver carrito/ }).click();
        await expect(page.getByRole("heading", { name: "Carrito" })).toBeFocused();
      }
      await page.getByRole("button", { name: /Aumentar cantidad/ }).click();
      await page.getByRole("button", { name: /Continuar/ }).click();
      await expect(page.getByRole("heading", { name: "Datos de la cotización" })).toBeFocused();

      await page.getByRole("button", { name: "Cliente", exact: true }).click();
      await page.getByRole("combobox", { name: "Buscar opciones" }).fill(customer.name);
      await page.getByRole("option", { name: customer.name, exact: true }).click();
      const create = page.waitForResponse((response) =>
        response.request().method() === "POST" && response.url().endsWith("/api/quotations"),
      );
      await page.getByRole("button", { name: /Crear cotización/ }).click();
      const created = await create;
      expect(created.status()).toBe(201);
      const quote = await created.json() as { id: number; fullNumber: string; total: number };
      expect(Number(quote.total)).toBe(2400);

      await page.goto("/quotes");
      await page.getByRole("row").filter({ hasText: quote.fullNumber }).getByRole("button").click();
      const detail = page.getByRole("dialog", { name: "Detalle de cotización" });
      await detail.getByRole("button", { name: "Registrar venta" }).click();
      const checkout = page.getByRole("dialog", { name: "Convertir en venta" });
      const credit = width === 320;
      if (credit) {
        await checkout.getByRole("button", { name: "A crédito" }).click();
        await checkout.getByLabel("Fecha de vencimiento").fill("2027-03-04");
      } else {
        await checkout.getByRole("button", { name: "Transferencia bancaria" }).click();
      }
      const conversion = page.waitForResponse((response) =>
        response.request().method() === "POST" && response.url().endsWith("/convert-to-sale"),
      );
      await checkout.getByRole("button", { name: "Crear venta" }).click();
      const converted = await conversion;
      expect(converted.status()).toBe(201);
      const convertedQuote = await converted.json() as { status: string; convertedSaleId: number; convertedSaleNumber: string };
      expect(convertedQuote.status).toBe("CONVERTED");
      expect(convertedQuote.convertedSaleId).toBeGreaterThan(0);
      const link = detail.getByRole("link", { name: new RegExp(convertedQuote.convertedSaleNumber) });
      await expect(link).toHaveAttribute("href", `/sales/${convertedQuote.convertedSaleId}`);
      await page.screenshot({ path: testInfo.outputPath(`${width}-cotizacion-convertida.png`) });
      await link.click();
      await expect(page.getByRole("dialog", { name: convertedQuote.convertedSaleNumber })).toBeVisible();

      const sale = await apiGet<SmokeSaleRecord>(request, session, `/sales/${convertedQuote.convertedSaleId}`);
      expect(Number(sale.total)).toBe(2400);
      if (credit) {
        expect(sale.payments).toHaveLength(0);
        expect(Number(sale.accountReceivable?.balance)).toBe(2400);
      } else {
        expect(sale.payments).toHaveLength(1);
        expect(sale.payments?.[0].method).toBe("TRANSFER");
        expect(Number(sale.payments?.[0].amount)).toBe(2400);
        expect(sale.accountReceivable).toBeNull();
      }
      expect(Number((await apiGet<SmokeProductRecord>(request, session, `/products/${product.id}`)).stock)).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });

  test("applies one conversion when two requests target the same quotation", async ({ request }) => {
    const session = await fetchDevelopmentSession(request);
    const id = `duplicate-${Date.now()}`;
    const customer = await createSmokeCustomer(request, session, id);
    const product = await createSmokeProduct(request, session, id);
    const quote = await apiPost<{ id: number; total: number }>(request, session, "/quotations", {
      customerId: customer.id, items: [{ productId: product.id, quantity: 1 }],
    });
    const convert = () => request.post(apiUrl(`/quotations/${quote.id}/convert-to-sale`), {
      headers: authHeaders(session),
      data: { paymentStatus: "PAID", payments: [{ method: "TRANSFER", amount: quote.total }] },
    });
    const responses = await Promise.all([convert(), convert()]);
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 400]);
    const saved = await responses.find((response) => response.status() === 201)?.json();
    const persisted = await apiGet<{ convertedSaleId: number }>(request, session, `/quotations/${quote.id}`);
    expect(saved.convertedSaleId).toBeGreaterThan(0);
    expect(persisted.convertedSaleId).toBe(saved.convertedSaleId);
    expect(Number((await apiGet<SmokeProductRecord>(request, session, `/products/${product.id}`)).stock)).toBe(2);
  });

  test("persists catalog imports and stock updates across mobile and desktop", async ({ page, request }, testInfo) => {
    const session = await loginWithDevelopmentAccount(page, request);
    const sku = `IMPORT-ISOLATED-${Date.now()}`;
    const productName = "Producto importado " + sku;
    let productId: SmokeProductRecord["id"] | undefined;

    for (const { width, stock, format } of [
      { width: 320, stock: 4, format: "csv" },
      { width: 1440, stock: 7, format: "xlsx" },
    ]) {
      await page.setViewportSize({ width, height: 850 });
      await page.goto("/products?mode=import");
      const rows = [["Nombre", "Precio", "Existencias", "SKU"], [productName, 5100, stock, sku]];
      let buffer = Buffer.from(rows.map((row) => row.join(",")).join("\n"));
      let mimeType = "text/csv";
      if (format === "xlsx") {
        const xlsx = await import("xlsx");
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(rows), "Productos");
        buffer = xlsx.write(workbook, { bookType: "xlsx", type: "buffer" }) as typeof buffer;
        mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      }
      const importer = page.getByRole("dialog", { name: "Carga masiva de productos" });
      await importer.getByLabel("Archivo de productos").setInputFiles({ name: `prueba.${format}`, mimeType, buffer });
      await importer.getByRole("button", { name: "Importar 1 producto", exact: true }).click();
      await expect(importer.getByRole("heading", { name: "Importación completada" })).toBeFocused();
      await page.screenshot({ path: testInfo.outputPath(`${width}-productos-importados.png`) });

      const products = await apiGet<SmokeProductRecord[]>(request, session, "/products");
      const matches = products.filter((product) => product.name === productName);
      expect(matches).toHaveLength(1);
      expect(Number(matches[0].stock)).toBe(stock);
      if (productId) expect(matches[0].id).toBe(productId);
      productId = matches[0].id;
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
});
