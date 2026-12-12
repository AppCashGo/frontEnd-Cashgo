import { expect, test } from "@playwright/test";
import { defaultCatalogWebsiteDesign } from "../src/modules/catalog/types/catalog-website";

const catalogPath = "/catalogo/cashgo-numeric-demo-1";

test.beforeEach(async ({ page }, testInfo) => {
  await page.route("**/api/catalog-customer/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/receivables")) {
      await route.fulfill({
        json: {
          summary: { originalAmount: 0, paidAmount: 0, balance: 0 },
          receivables: [],
        },
      });
      return;
    }
    if (url.includes("/notifications/read")) {
      await route.fulfill({ body: JSON.stringify({ updated: true }), contentType: "application/json", status: 200 });
      return;
    }
    if (url.endsWith("/notifications")) {
      await route.fulfill({
        body: JSON.stringify([{ id: 31, orderId: 701, type: "ORDER_STATUS", title: "Pedido confirmado", message: "Tu pedido fue confirmado.", readAt: null, createdAt: "2026-10-01T15:00:00.000Z" }]),
        contentType: "application/json",
        status: 200,
      });
      return;
    }
    await route.fulfill({ body: JSON.stringify([]), contentType: "application/json", status: 200 });
  });
  await page.route("**/api/catalog-payments/configuration", async (route) => {
    await route.fulfill({
      body: JSON.stringify({ enabled: false, provider: "WOMPI" }),
      contentType: "application/json",
      status: 200,
    });
  });
  const orders = [
    {
      id: 701,
      orderNumber: "WEB-20261001-TEST01",
      status: "PENDING_CONFIRMATION",
      fulfillmentMethod: "DELIVERY",
      paymentStatus: "PENDING",
      contactName: "Cliente Prueba",
      email: "cliente@cashgo.test",
      phone: "3001234567",
      address: "Calle 1 # 2-30",
      instructions: "",
      subtotal: 3500,
      deliveryFee: 6000,
      total: 9500,
      statusUpdatedAt: "2026-10-01T15:00:00.000Z",
      createdAt: "2026-10-01T15:00:00.000Z",
      items: [
        {
          id: 801,
          productId: 5,
          productName: "Papas chips personal",
          unitPrice: 3500,
          quantity: 1,
          lineTotal: 3500,
          imageUrl: null,
        },
      ],
    },
  ];
  await page.route("**/api/catalog-orders/customer/**", async (route) => {
    await route.fulfill({
      body: JSON.stringify(route.request().method() === "POST" ? orders[0] : orders),
      contentType: "application/json",
      status: route.request().method() === "POST" ? 201 : 200,
    });
  });
  await page.route("**/api/customer-auth/**", async (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/register")) {
      await route.fulfill({
        status: 201,
        json: {
          requiresVerification: true,
          email: "cliente@cashgo.test",
          expiresInMinutes: 15,
          developmentVerificationToken: "catalog-test-verification",
        },
      });
      return;
    }
    await route.fulfill({
      body: JSON.stringify({
        accessToken: "customer-test-token",
        customer: {
          businessId: 1,
          businessName: "Cashgo Numeric Demo",
          catalogSlug: "cashgo-numeric-demo-1",
          email: "cliente@cashgo.test",
          id: 91,
          name: "Cliente Prueba",
        },
        expiresIn: "1d",
        tokenType: "Bearer",
      }),
      contentType: "application/json",
      status: 200,
    });
  });
  const testGallery = testInfo.title.includes("opens product details");
  if (testGallery) {
    await page.route("**/catalog-test-photo/missing.png", (route) => route.fulfill({ status: 404 }));
    await page.route("**/catalog-test-photo/valid.png", (route) => route.fulfill({
      contentType: "image/png",
      body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKioAAAAASUVORK5CYII=", "base64"),
    }));
  }
  await page.route("**/api/catalogs/**", async (route) => {
    const storefront = new URL(route.request().headers().origin ?? page.url());
    await route.fulfill({
      body: JSON.stringify({
        business: {
          address: "Calle 10 # 20-30",
          businessCategory: "Tienda",
          businessName: "Cashgo Numeric Demo",
          city: "Bogotá",
          email: "tienda@cashgo.test",
          id: 1,
          logoUrl: null,
          phone: "3001234567",
        },
        categories: [{ id: 1, name: "Snacks" }],
        products: [
          {
            barcode: null,
            categoryId: 1,
            description: "Papas crocantes",
            id: 5,
            imageUrls: testGallery
              ? ["/catalog-test-photo/missing.png", "/catalog-test-photo/valid.png"]
                .map((imagePath) => new URL(imagePath, storefront).href)
              : [],
            isAvailable: true,
            name: "Papas chips personal",
            price: 3500,
            sku: "PAP-001",
            stock: 55,
            unit: "unidad",
          },
        ],
        settings: {
          businessHours: null,
          deliveryEnabled: true,
          deliveryFee: 6000,
          outOfStockBehavior: "SHOW_NORMALLY",
          pickupEnabled: true,
          shoppingEnabled: !testInfo.title.includes(
            "hides shopping controls when disabled",
          ),
        },
        slug: "cashgo-numeric-demo-1",
        ...(testInfo.title.includes("published favorites page") ? {
          website: {
            ...defaultCatalogWebsiteDesign,
            modules: { categorias: false, favoritos: true, pqrs: false, pqrsEmail: "" },
            menu: [{ id: "favoritos", label: "Favoritos", target: "favoritos" }],
          },
        } : {}),
      }),
      contentType: "application/json",
      status: 200,
    });
  });
  await page.goto(catalogPath);
  await page.evaluate(() => window.localStorage.removeItem("cashgo-public-carts"));
  await page.evaluate(() =>
    window.localStorage.removeItem("cashgo-customer-sessions"),
  );
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cashgo Numeric Demo" })).toBeVisible();
});

test("opens the published favorites page and loads the signed-in customer's saved products", async ({ page }) => {
  let saved = true;
  await page.route("**/api/catalog-customer/**/favorites", (route) =>
    route.fulfill({ json: saved ? [{ product: { id: 5 } }] : [] }));
  await page.route("**/api/catalog-customer/**/favorites/5", async (route) => {
    saved = false;
    await route.fulfill({ json: { removed: true } });
  });
  await page.getByRole("link", { name: "Favoritos", exact: true }).click();
  await expect(page).toHaveURL(/pagina=favoritos/);
  await page.getByRole("button", { name: "Ingresar a mi cuenta" }).click();
  const auth = page.getByRole("dialog", { name: "Acceso de clientes" });
  await auth.getByLabel("Correo electrónico").fill("cliente@cashgo.test");
  await auth.getByLabel("Contraseña", { exact: true }).fill("Cliente123!");
  await auth.getByRole("button", { name: "Ingresar y continuar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Papas chips personal" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar Papas chips personal de favoritos" }).click();
  await expect(page.getByText("Guarda los productos que te interesan", { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Guarda los productos que te interesan", { exact: false })).toBeVisible();
});

test("hides shopping controls when disabled", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Agregar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Abrir carrito/ })).toHaveCount(
    0,
  );
  await expect(page.getByRole("button", { name: "Ingresar" })).toHaveCount(0);
  await expect(page.getByText("Papas chips personal")).toBeVisible();
  await expect(page.getByText("$ 3.500")).toBeVisible();
});

test("filters categories and sorts the storefront on desktop and mobile", async ({ page }) => {
  await page.route("**/api/catalogs/**", async (route) => {
    const makeProduct = (id: number, categoryId: number, name: string, price: number) => ({
      id, categoryId, name, price, stock: 5, isAvailable: true, imageUrls: [],
    });
    await route.fulfill({ json: {
      slug: "cashgo-numeric-demo-1",
      business: { id: 1, businessName: "Cashgo Numeric Demo" },
      settings: { shoppingEnabled: true, pickupEnabled: true },
      categories: [{ id: 1, name: "Snacks" }, { id: 2, name: "Bebidas" }],
      products: [
        makeProduct(1, 1, "Papas", 3500),
        makeProduct(2, 2, "Agua", 2500),
        makeProduct(3, 2, "Jugo", 5000),
      ],
    } });
  });
  await page.reload();

  const products = page.getByRole("region", { name: "Productos del catálogo" });
  const headings = products.getByRole("heading", { level: 3 });
  await expect(headings).toHaveText(["Papas", "Agua", "Jugo"]);
  await page.getByLabel("Ordenar por").selectOption("price-high");
  await expect(headings).toHaveText(["Jugo", "Papas", "Agua"]);

  const beverages = page.getByRole("button", { name: /Bebidas/ });
  await beverages.click();
  await expect(beverages).toHaveAttribute("aria-pressed", "true");
  await expect(headings).toHaveText(["Jugo", "Agua"]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("searchbox", { name: "Buscar productos" }).fill("agua");
  await page.getByRole("button", { name: "Ver resultados" }).click();
  await expect(headings).toHaveText(["Agua"]);
  await expect(headings.first()).toBeInViewport();
  await expect(products.locator('[aria-live="polite"]')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("opens product details, restores focus and keeps cart controls usable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const imageButton = page.getByRole("button", { name: "Ver detalle de Papas chips personal" });
  await imageButton.click();
  const detail = page.getByRole("dialog", { name: "Papas chips personal" });
  await expect(detail.getByText("Papas crocantes")).toBeVisible();
  await expect(detail).toBeFocused();
  await expect(detail.getByRole("img", { name: "Papas chips personal" })).toHaveCount(0);
  const secondPhoto = detail.getByRole("button", { name: "Ver foto 2" });
  await secondPhoto.click();
  await expect(secondPhoto).toHaveAttribute("aria-pressed", "true");
  await expect(detail.getByRole("img", { name: "Papas chips personal" })).toHaveAttribute("src", /valid.png$/);
  await detail.getByRole("button", { name: "Agregar" }).click();
  await expect(detail.getByRole("status")).toHaveText("1");
  await page.keyboard.press("Escape");
  await expect(imageButton).toBeFocused();

  const cartButton = page.getByRole("button", { name: "Abrir carrito con 1 producto" });
  await cartButton.click();
  const cart = page.getByRole("dialog", { name: "Resumen de compra" });
  await expect(cart).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cart.getByRole("button", { name: "Cerrar carrito" })).toBeFocused();
  await cart.getByRole("button", { name: "Ingresar para continuar" }).click();
  const login = page.getByRole("dialog", { name: "Acceso de clientes" });
  await expect(login).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(login).toBeHidden();
  await expect(cart).toBeVisible();
  await expect(cart.getByRole("button", { name: "Ingresar para continuar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cartButton).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("recovers from a temporary catalog failure", async ({ page }) => {
  let requests = 0;
  await page.route("**/api/catalogs/**", async (route) => {
    if (requests++ === 0) {
      await route.fulfill({ status: 503, json: { message: "Servicio no disponible" } });
    } else {
      await route.fallback();
    }
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "No pudimos cargar la tienda" })).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("heading", { name: "Cashgo Numeric Demo" })).toBeVisible();
});

test("persists products and quantities after a reload", async ({ page }) => {
  const firstProduct = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Papas chips personal" }),
  });

  await firstProduct.getByRole("button", { name: "Agregar" }).click();
  await firstProduct.getByRole("button", { name: "Aumentar cantidad" }).click();
  await expect(firstProduct.getByRole("status")).toHaveText("2");

  await page.reload();
  await expect(firstProduct.getByRole("status")).toHaveText("2");

  await page.getByRole("button", { name: /Abrir carrito con 2 productos/ }).click();
  const cart = page.getByRole("dialog", { name: "Resumen de compra" });
  await expect(cart).toBeVisible();
  await expect(cart.getByText("Papas chips personal")).toBeVisible();
  await expect(cart.getByText("Subtotal (2 productos)")).toBeVisible();
});

test("registers a customer without losing the cart", async ({ page }) => {
  await page.getByRole("button", { name: "Agregar" }).click();
  await page.getByRole("button", { name: /Abrir carrito con 1 producto/ }).click();
  await page.getByRole("button", { name: "Ingresar para continuar" }).click();

  const authDialog = page.getByRole("dialog", { name: "Acceso de clientes" });
  await expect(authDialog).toBeVisible();
  await authDialog.getByRole("tab", { name: "Crear cuenta" }).click();
  await authDialog.getByLabel("Nombre completo").fill("Cliente Prueba");
  await authDialog.getByLabel("Correo electrónico").fill("cliente@cashgo.test");
  await authDialog.getByLabel("Contraseña", { exact: true }).fill("Cliente123!");
  await authDialog.getByLabel("Confirmar contraseña").fill("Cliente123!");
  await authDialog
    .getByRole("button", { name: "Crear cuenta y continuar" })
    .click();

  await authDialog.getByRole("button", { name: "Verificar cuenta en desarrollo" }).click();
  await expect(authDialog).toBeHidden();
  await expect(page.getByText("Compra como")).toBeVisible();
  await expect(
    page.getByText("¿Cómo quieres recibir tu compra?"),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Domicilio/ })).toBeVisible();

  await page.reload();
  await expect(page.getByText("Cliente").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Abrir carrito con 1 producto/ })).toBeVisible();
});

test("persists delivery details and includes the configured fee", async ({
  page,
}) => {
  await page.evaluate(() => {
    window.localStorage.setItem(
      "cashgo-customer-sessions",
      JSON.stringify({
        state: {
          sessions: {
            "cashgo-numeric-demo-1": {
              accessToken: "customer-test-token",
              customer: {
                businessId: 1,
                businessName: "Cashgo Numeric Demo",
                catalogSlug: "cashgo-numeric-demo-1",
                email: "cliente@cashgo.test",
                id: 91,
                name: "Cliente Prueba",
              },
            },
          },
        },
        version: 1,
      }),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Agregar" }).click();
  await page.getByRole("button", { name: /Abrir carrito con 1 producto/ }).click();
  await page.getByRole("button", { name: "Continuar con la entrega" }).click();
  await page.getByRole("button", { name: /Domicilio/ }).click();
  await page.getByLabel("Celular de contacto").fill("3001234567");
  await page.getByLabel("Dirección de entrega").fill("Calle 1 # 2-30");
  await expect(page.getByLabel("Guardar esta dirección")).toBeVisible();

  await expect(page.getByText("Domicilio").last()).toBeVisible();
  await expect(page.getByText("$ 9.500").last()).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Crear pedido" }),
  ).toBeEnabled();

  await page.reload();
  await page.getByRole("button", { name: /Abrir carrito con 1 producto/ }).click();
  await page.getByRole("button", { name: "Continuar con la entrega" }).click();
  await expect(page.getByLabel("Dirección de entrega")).toHaveValue(
    "Calle 1 # 2-30",
  );
});

test("creates an order and shows persistent tracking", async ({ page }) => {
  await page.evaluate(() => {
    window.localStorage.setItem(
      "cashgo-customer-sessions",
      JSON.stringify({
        state: {
          sessions: {
            "cashgo-numeric-demo-1": {
              accessToken: "customer-test-token",
              customer: {
                businessId: 1,
                businessName: "Cashgo Numeric Demo",
                catalogSlug: "cashgo-numeric-demo-1",
                email: "cliente@cashgo.test",
                id: 91,
                name: "Cliente Prueba",
              },
            },
          },
        },
        version: 1,
      }),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Agregar" }).click();
  await page.getByRole("button", { name: /Abrir carrito con 1 producto/ }).click();
  await page.getByRole("button", { name: "Continuar con la entrega" }).click();
  await page.getByRole("button", { name: /Domicilio/ }).click();
  await page.getByLabel("Celular de contacto").fill("3001234567");
  await page.getByLabel("Dirección de entrega").fill("Calle 1 # 2-30");
  await page.getByRole("button", { name: "Crear pedido" }).click();

  const ordersDialog = page.getByRole("dialog", { name: "Mis pedidos" });
  await expect(ordersDialog).toBeVisible();
  await expect(ordersDialog.getByText("¡Pedido creado!")).toBeVisible();
  await expect(ordersDialog.getByText("WEB-20261001-TEST01").first()).toBeVisible();
  await expect(ordersDialog.getByText("Esperando confirmación")).toBeVisible();
  await expect(ordersDialog.getByText("Pedido confirmado")).toBeVisible();
  await expect(
    ordersDialog.getByRole("button", { name: "Pagar con Wompi" }),
  ).toHaveCount(0);
  await expect(
    ordersDialog.getByRole("button", { name: "Volver a comprar" }),
  ).toBeVisible();

  await ordersDialog.getByRole("button", { name: "Cerrar pedidos" }).click();
  await expect(page.getByRole("button", { name: /Abrir carrito con 0 productos/ })).toBeVisible();
  await page.getByRole("button", { name: /Mi cuenta Cliente/ }).click();
  await page.getByRole("dialog", { name: "Mi cuenta" })
    .getByRole("button", { name: "Mis compras", exact: true }).click();
  await expect(page.getByText("WEB-20261001-TEST01")).toBeVisible();
  await page.getByRole("button", { name: "Volver a comprar" }).click();
  const reorderedCart = page.getByRole("dialog", { name: "Resumen de compra" });
  await expect(reorderedCart).toBeVisible();
  await expect(reorderedCart.getByText("Papas chips personal")).toBeVisible();
  await expect(
    reorderedCart.getByText("Agregamos nuevamente los productos con sus precios actuales."),
  ).toBeVisible();
});

test("keeps payment and tracking controls responsive on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.localStorage.setItem(
      "cashgo-customer-sessions",
      JSON.stringify({
        state: {
          sessions: {
            "cashgo-numeric-demo-1": {
              accessToken: "customer-test-token",
              customer: {
                businessId: 1,
                businessName: "Cashgo Numeric Demo",
                catalogSlug: "cashgo-numeric-demo-1",
                email: "cliente@cashgo.test",
                id: 91,
                name: "Cliente Prueba",
              },
            },
          },
        },
        version: 1,
      }),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: /Mi cuenta Cliente/ }).click();
  await page.getByRole("dialog", { name: "Mi cuenta" })
    .getByRole("button", { name: "Mis compras", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Mis pedidos" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Pagar con Wompi" })).toHaveCount(0);
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
});

for (const viewport of [
  { width: 390, height: 844 },
  { width: 320, height: 700 },
]) {
  test(`keeps the catalog and cart inside ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.getByRole("button", { name: "Agregar" }).first().click();
    await page.getByRole("button", { name: /1 producto/ }).last().click();
    await expect(page.getByRole("dialog", { name: "Resumen de compra" })).toBeVisible();

    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));

    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  });
}
