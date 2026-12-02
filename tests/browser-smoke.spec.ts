import { expect, type APIRequestContext, type Page, test } from "@playwright/test";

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
    isVisibleInCatalog: false,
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
    page.getByRole("heading", { name: /nueva venta/i }),
  ).toBeVisible();
  const categoryFilter = page.getByRole("group", {
    name: "Filtrar productos por categoría",
  });
  await expect(categoryFilter).toBeVisible();
  expect(await categoryFilter.getByRole("button").count()).toBeLessThanOrEqual(7);
  expect(browserErrors).toEqual([]);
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
    page.getByRole("heading", { name: /nueva venta/i }),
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
    page.getByRole("heading", { name: /nueva venta/i }),
  ).toBeVisible();

  await page.getByRole("button", { name: /caja abierta/i }).click();
  await page.getByRole("menuitem", { name: "Cerrar caja" }).click();

  const closeDrawer = page.getByRole("dialog", { name: "Cerrar caja" });
  await expect(closeDrawer).toBeVisible();
  await closeDrawer
    .locator("label")
    .filter({ hasText: /^Efectivo/ })
    .locator('input[inputmode="decimal"]')
    .fill(expectedCashAmount.toFixed(2));
  await closeDrawer.getByRole("button", { name: "Continuar" }).click();

  const reviewDrawer = page.getByRole("dialog", {
    name: "Registros realizados",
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
    page.getByRole("heading", { name: /nueva venta/i }),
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
  await expect(
    page.getByRole("menuitem", { name: "Cerrar caja" }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Ver Resumen de Caja" }),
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
  const product = await createSmokeProduct(request, session, runId);
  const cashRegister = await ensureOpenCashRegister(request, session);
  let createdSale: SmokeSaleRecord | null = null;

  try {
  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /nueva venta/i }),
    ).toBeVisible();

    await page.getByPlaceholder("Buscar productos").fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    const cartPanel = page.locator("aside").filter({ hasText: "Productos" });
    await expect(cartPanel.getByText(product.name)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /continuar/i }),
    ).toBeEnabled();
    await page.getByRole("button", { name: /continuar/i }).click();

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
      .getByRole("button", { name: "Descargar comprobante" })
      .click();
    const receiptDownload = await receiptDownloadPromise;
    expect(receiptDownload.suggestedFilename()).toMatch(/receipt|comprobante|html/i);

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
  const product = await createSmokeProduct(request, session, runId);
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
      page.getByRole("heading", { name: /nueva venta/i }),
    ).toBeVisible();

    await page.getByPlaceholder("Buscar productos").fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    await expect(
      page.getByRole("button", { name: /continuar/i }),
    ).toBeEnabled();
    await page.getByRole("button", { name: /continuar/i }).click();

    const paymentPanel = page.locator("aside").filter({ hasText: "Pago" });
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
  const product = await createSmokeProduct(request, session, runId);
  let createdSale: SmokeSaleRecord | null = null;
  let wasCancelledFromUi = false;

  try {
    await ensureOpenCashRegister(request, session);

  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /nueva venta/i }),
    ).toBeVisible();

    await page.getByPlaceholder("Buscar productos").fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    await expect(
      page.getByRole("button", { name: /continuar/i }),
    ).toBeEnabled();
    await page.getByRole("button", { name: /continuar/i }).click();

    const paymentPanel = page.locator("aside").filter({ hasText: "Pago" });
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
      .getByRole("button", { name: "Seguir vendiendo" })
      .click();
    await expect(successDrawer).toBeHidden();

    await page.goto("/movements");
    await expect(page).toHaveURL(/\/movements$/);

    const saleRow = page.getByRole("row").filter({
      hasText: createdSale.saleNumber,
    });
    await expect(saleRow).toBeVisible();
    await saleRow.getByRole("button", { name: /gestionar/i }).last().click();

    const saleDrawer = page.getByRole("dialog", {
      name: createdSale.saleNumber,
    });
    await expect(saleDrawer).toBeVisible();
    await saleDrawer.getByRole("button", { name: "Anular venta" }).click();
    await saleDrawer.getByLabel("Motivo de anulación").fill(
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
  const product = await createSmokeProduct(request, session, runId);
  const customer = await createSmokeCustomer(request, session, runId);
  let createdSale: SmokeSaleRecord | null = null;

  try {
  await page.goto("/sales/new");
  await expect(page).toHaveURL(/\/sales\/new$/);
    await expect(
      page.getByRole("heading", { name: /nueva venta/i }),
    ).toBeVisible();

    await page.getByPlaceholder("Buscar productos").fill(product.name);

    const productCard = page
      .getByRole("button")
      .filter({ hasText: product.name })
      .filter({ hasText: "3 disponibles" })
      .first();
    await expect(productCard).toBeVisible();
    await productCard.click();

    const cartPanel = page.locator("aside").filter({ hasText: "Productos" });
    await expect(cartPanel.getByText(product.name)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /continuar/i }),
    ).toBeEnabled();
    await page.getByRole("button", { name: /continuar/i }).click();

    const paymentPanel = page.locator("aside").filter({ hasText: "Pago" });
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
    await paymentPanel.locator("select").selectOption({ label: customer.name });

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
    await page.getByPlaceholder("Buscar cliente").fill(customer.name);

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
      /cartera-por-antiguedad.*\.csv/i,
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
      customerDrawer.getByRole("heading", { name: "Registrar abono" }),
    ).toBeVisible();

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
      .getByRole("button", { name: "Preparar recordatorio" })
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
          `/api/accounts-receivable/${customerReceivableId}/collection-activities`,
        ) &&
        response.ok()
      );
    });
    page.once("popup", (popup) => {
      void popup.close();
    });
    await customerDrawer.getByRole("link", { name: "Abrir WhatsApp" }).click();
    await reminderActivityResponsePromise;
    await expect(
      customerDrawer.getByText("Recordatorio · WhatsApp").first(),
    ).toBeVisible();

    await customerDrawer
      .getByRole("button", { name: "Registrar compromiso" })
      .first()
      .click();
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
      customerDrawer.getByRole("button", { name: "Registrar compromiso" }).first(),
    ).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });

    await customerDrawer.getByLabel("Valor recibido").fill("600");
    await customerDrawer
      .getByLabel("Medio de pago")
      .selectOption({ label: "Efectivo" });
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
      .getByRole("button", { name: "Registrar abono" })
      .click();
    await paymentResponsePromise;

    await expect(
      customerDrawer.getByText("Abono guardado correctamente"),
    ).toBeVisible();
    await expect(
      customerDrawer.getByText("El comprobante del ultimo abono esta listo."),
    ).toBeVisible();
    const paymentReceiptDownloadPromise = page.waitForEvent("download");
    await customerDrawer
      .getByRole("button", { name: "Descargar comprobante" })
      .click();
    const paymentReceiptDownload = await paymentReceiptDownloadPromise;
    expect(paymentReceiptDownload.suggestedFilename()).toMatch(
      /payment-receipt|comprobante|html/i,
    );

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
    expect(toNumber(movementsOverview.receivablesTotal)).toBeGreaterThanOrEqual(
      toNumber(product.price),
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

test("registers and cancels a multi-product purchase safely", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);
  const session = await loginWithDevelopmentAccount(page, request);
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
      page.getByRole("heading", { name: /inventario/i }),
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
        .getByRole("checkbox", { name: item.name })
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
    await purchaseCard.getByRole("button", { name: "Anular compra" }).click();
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
  const register = await ensureOpenCashRegister(request, session);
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
    await expect(drawer.getByText(/119[.,]200/)).toBeVisible();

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
      page.getByRole("heading", { name: /inventario/i }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Ajustar inventario" }).click();

    const adjustmentDrawer = page.getByRole("dialog", {
      name: "Ajustar inventario",
    });
    await expect(adjustmentDrawer).toBeVisible();

    await adjustmentDrawer.getByLabel("Producto").selectOption({
      label: product.name,
    });
    await adjustmentDrawer
      .getByLabel("Tipo de movimiento")
      .selectOption("OUT");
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

    await adjustmentDrawer.getByLabel("Producto").selectOption({
      label: product.name,
    });
    await adjustmentDrawer
      .getByLabel("Tipo de movimiento")
      .selectOption("ADJUSTMENT");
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
    await page.getByRole("button", { name: "Impresión" }).click();

    await expect(
      page.getByRole("heading", {
        name: "Formato de tickets y comprobantes",
      }),
    ).toBeVisible();
    await page.getByLabel("Ancho del ticket").selectOption("58mm");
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
      page.getByText("Configuracion de impresion guardada."),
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

test("downloads the movements balance report from the retail drawer", async ({
  page,
  request,
}) => {
  const browserErrors = collectBrowserErrors(page);

  await loginWithDevelopmentAccount(page, request);

  await page.goto("/movements");
  await expect(page).toHaveURL(/\/movements$/);
  await expect(
    page.getByRole("heading", { name: /movimientos/i }),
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
  expect(download.suggestedFilename()).toMatch(/cash-register|movements|csv/i);
  expect(browserErrors).toEqual([]);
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
    { width: 1366, height: 768 },
  ];
  const routes = [
    { path: "/sales", heading: "Ventas" },
    { path: "/sales/new", heading: "Nueva venta" },
    { path: "/inventory", heading: "Inventario" },
    { path: "/billing", heading: "Facturación" },
    { path: "/customers", heading: "Clientes" },
    { path: "/movements", heading: "Movimientos" },
    { path: "/settings", heading: "Configuraciones" },
  ];

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page).toHaveURL(new RegExp(`${route.path}$`));
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toBeVisible();
      await expect(heading).toContainText(route.heading);
      await expect(page.locator("body")).not.toContainText(
        "Unexpected Application Error",
      );
    }
  }

  expect(browserErrors).toEqual([]);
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
    page.getByRole("heading", { name: /nueva venta/i }),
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
    page.getByRole("heading", { name: /nueva venta/i }),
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
  await expect(page.getByText("Resumen del negocio")).toBeVisible();
  await expect(page.getByText("Ventas de hoy")).toBeVisible();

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
    page.getByRole("heading", { name: /movimientos/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /abrir caja|caja abierta/i }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /descargar reporte/i }),
  ).toBeVisible();

  expect(browserErrors).toEqual([]);
});
