import {
  getBusinessNavigationPreset,
  type BusinessNavigationPreset,
} from "@/shared/constants/business-categories";
import {
  appDictionary,
  type AppLanguageCode,
} from "@/shared/i18n/app-dictionary";
import {
  financialOverviewRoles,
  isTeamManagementRole,
  type AppUserRole,
} from "@/shared/constants/user-roles";
import type { AppRoute } from "@/shared/types/app-route";
import { routePaths, routeSegments } from "@/routes/route-paths";

type BaseRoute = Omit<AppRoute, "label" | "description" | "isVisible">;

const baseModuleNavigationRoutes: BaseRoute[] = [
  {
    shortLabel: "RC",
    path: routePaths.simpleCashSummary,
    segment: routeSegments.simpleCashSummary,
    group: "operation",
  },
  {
    shortLabel: "AC",
    path: routePaths.simpleCashOpening,
    segment: routeSegments.simpleCashOpening,
    group: "operation",
  },
  {
    shortLabel: "IN",
    path: routePaths.simpleCashIncome,
    segment: routeSegments.simpleCashIncome,
    group: "finance",
  },
  {
    shortLabel: "EG",
    path: routePaths.simpleCashExpense,
    segment: routeSegments.simpleCashExpense,
    group: "finance",
  },
  {
    shortLabel: "AR",
    path: routePaths.simpleCashReconciliations,
    segment: routeSegments.simpleCashReconciliations,
    group: "finance",
  },
  {
    shortLabel: "HC",
    path: routePaths.simpleCashHistory,
    segment: routeSegments.simpleCashHistory,
    group: "finance",
  },
  {
    shortLabel: "RS",
    path: routePaths.dashboard,
    segment: routeSegments.dashboard,
    group: "operation",
  },
  {
    shortLabel: "VD",
    path: routePaths.sales,
    segment: routeSegments.sales,
    group: "operation",
  },
  {
    shortLabel: "DM",
    path: routePaths.deliveries,
    segment: routeSegments.deliveries,
    group: "operation",
  },
  {
    shortLabel: "MO",
    path: routePaths.movements,
    segment: routeSegments.movements,
    group: "finance",
  },
  {
    shortLabel: "CA",
    path: routePaths.cashRegister,
    segment: routeSegments.cashRegister,
    group: "operation",
  },
  {
    shortLabel: "GT",
    path: routePaths.expenses,
    segment: routeSegments.expenses,
    group: "finance",
  },
  {
    shortLabel: "FC",
    path: routePaths.billing,
    segment: routeSegments.billing,
    group: "finance",
  },
  {
    shortLabel: "CZ",
    path: routePaths.quotes,
    segment: routeSegments.quotes,
    group: "finance",
  },
  {
    shortLabel: "ES",
    path: routePaths.reports,
    segment: routeSegments.reports,
    group: "finance",
  },
  {
    shortLabel: "AU",
    path: routePaths.operationalAudit,
    segment: routeSegments.operationalAudit,
    group: "administration",
  },
  {
    shortLabel: "IV",
    path: routePaths.inventory,
    segment: routeSegments.inventory,
    group: "inventory",
  },
  {
    shortLabel: "PN",
    path: routePaths.bakery,
    segment: routeSegments.bakery,
    group: "inventory",
  },
  {
    shortLabel: "PD",
    path: routePaths.products,
    segment: routeSegments.products,
    group: "inventory",
  },
  {
    shortLabel: "MD",
    path: routePaths.money,
    segment: routeSegments.money,
    group: "finance",
  },
  {
    shortLabel: "CL",
    path: routePaths.customers,
    segment: routeSegments.customers,
    group: "contacts",
  },
  {
    shortLabel: "PV",
    path: routePaths.suppliers,
    segment: routeSegments.suppliers,
    group: "contacts",
  },
  {
    shortLabel: "EM",
    path: routePaths.employees,
    segment: routeSegments.employees,
    group: "contacts",
  },
  {
    shortLabel: "CF",
    path: routePaths.settings,
    segment: routeSegments.settings,
    group: "administration",
  },
];

const visibleSegmentsByPreset: Record<BusinessNavigationPreset, string[]> = {
  simpleCash: [
    routeSegments.simpleCashSummary,
    routeSegments.simpleCashOpening,
    routeSegments.simpleCashIncome,
    routeSegments.simpleCashExpense,
    routeSegments.simpleCashReconciliations,
    routeSegments.simpleCashHistory,
    routeSegments.settings,
  ],
  generic: [
    routeSegments.dashboard,
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.movements,
    routeSegments.billing,
    routeSegments.quotes,
    routeSegments.reports,
    routeSegments.operationalAudit,
    routeSegments.inventory,
    routeSegments.products,
    routeSegments.expenses,
    routeSegments.employees,
    routeSegments.customers,
    routeSegments.suppliers,
    routeSegments.settings,
  ],
  restaurant: [
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.movements,
    routeSegments.billing,
    routeSegments.reports,
    routeSegments.operationalAudit,
    routeSegments.products,
    routeSegments.inventory,
    routeSegments.quotes,
    routeSegments.expenses,
    routeSegments.employees,
    routeSegments.customers,
    routeSegments.suppliers,
    routeSegments.settings,
  ],
  retail: [
    routeSegments.dashboard,
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.movements,
    routeSegments.billing,
    routeSegments.reports,
    routeSegments.operationalAudit,
    routeSegments.inventory,
    routeSegments.products,
    routeSegments.quotes,
    routeSegments.expenses,
    routeSegments.employees,
    routeSegments.customers,
    routeSegments.suppliers,
    routeSegments.settings,
  ],
};

const visibleSegmentsByRole: Record<AppUserRole, string[]> = {
  OWNER: baseModuleNavigationRoutes.map((route) => route.segment),
  ADMIN: baseModuleNavigationRoutes.map((route) => route.segment),
  MANAGER: [
    routeSegments.dashboard,
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.movements,
    routeSegments.billing,
    routeSegments.quotes,
    routeSegments.reports,
    routeSegments.operationalAudit,
    routeSegments.inventory,
    routeSegments.products,
    routeSegments.expenses,
    routeSegments.employees,
    routeSegments.money,
    routeSegments.customers,
    routeSegments.suppliers,
  ],
  CASHIER: [
    routeSegments.dashboard,
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.movements,
    routeSegments.billing,
    routeSegments.inventory,
    routeSegments.expenses,
    routeSegments.money,
    routeSegments.customers,
  ],
  SELLER: [
    routeSegments.dashboard,
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.billing,
    routeSegments.quotes,
    routeSegments.inventory,
    routeSegments.customers,
  ],
  ACCOUNTANT: [
    routeSegments.dashboard,
    routeSegments.movements,
    routeSegments.billing,
    routeSegments.reports,
    routeSegments.operationalAudit,
    routeSegments.expenses,
    routeSegments.money,
    routeSegments.customers,
    routeSegments.suppliers,
  ],
  STAFF: [
    routeSegments.dashboard,
    routeSegments.sales,
    routeSegments.deliveries,
    routeSegments.inventory,
    routeSegments.customers,
  ],
};

const routeOverridesByPreset: Partial<
  Record<
    BusinessNavigationPreset,
    Partial<
      Record<
        AppLanguageCode,
        Partial<
          Record<string, Pick<AppRoute, "label" | "description" | "shortLabel">>
        >
      >
    >
  >
> = {
  simpleCash: {
    es: {
      [routeSegments.simpleCashSummary]: {
        label: "Resumen de caja",
        description: "Estado y cifras de la jornada.",
        shortLabel: "RC",
      },
      [routeSegments.simpleCashOpening]: {
        label: "Apertura de caja",
        description: "Inicia la jornada con una base.",
        shortLabel: "AC",
      },
      [routeSegments.simpleCashIncome]: {
        label: "Movimientos",
        description: "Consulta y registra entradas y salidas.",
        shortLabel: "MV",
      },
      [routeSegments.simpleCashExpense]: {
        label: "Egresos",
        description: "Registra salidas de dinero.",
        shortLabel: "EG",
      },
      [routeSegments.simpleCashReconciliations]: {
        label: "Arqueos de caja",
        description: "Cuenta y concilia el efectivo.",
        shortLabel: "AR",
      },
      [routeSegments.simpleCashHistory]: {
        label: "Historial de caja",
        description: "Consulta jornadas anteriores.",
        shortLabel: "HC",
      },
    },
    en: {
      [routeSegments.simpleCashSummary]: {
        label: "Cash summary",
        description: "Current shift status and figures.",
        shortLabel: "CS",
      },
      [routeSegments.simpleCashOpening]: {
        label: "Open register",
        description: "Start the day with a cash base.",
        shortLabel: "OR",
      },
      [routeSegments.simpleCashIncome]: {
        label: "Movements",
        description: "Review and record money received and paid out.",
        shortLabel: "MV",
      },
      [routeSegments.simpleCashExpense]: {
        label: "Expenses",
        description: "Record money paid out.",
        shortLabel: "EX",
      },
      [routeSegments.simpleCashReconciliations]: {
        label: "Cash counts",
        description: "Count and reconcile physical cash.",
        shortLabel: "CC",
      },
      [routeSegments.simpleCashHistory]: {
        label: "Cash history",
        description: "Review previous shifts.",
        shortLabel: "CH",
      },
    },
  },
  restaurant: {
    es: {
      [routeSegments.sales]: {
        label: "Mesas",
        description:
          "Pedidos del salón, toma rápida y flujo principal de servicio.",
        shortLabel: "MS",
      },
      [routeSegments.deliveries]: {
        label: "Domicilios",
        description: "Pedidos para entrega y operación de despacho.",
        shortLabel: "DM",
      },
      [routeSegments.billing]: {
        label: "Facturación",
        description:
          "Comprobantes, cobros y seguimiento documental del servicio.",
        shortLabel: "FC",
      },
      [routeSegments.products]: {
        label: "Menú",
        description: "Carta, productos preparados y organización de la oferta.",
        shortLabel: "MN",
      },
    },
    en: {
      [routeSegments.sales]: {
        label: "Tables",
        description: "Dine-in orders, fast capture and the main service flow.",
        shortLabel: "TB",
      },
      [routeSegments.deliveries]: {
        label: "Deliveries",
        description: "Delivery orders and dispatch operations.",
        shortLabel: "DL",
      },
      [routeSegments.billing]: {
        label: "Billing",
        description: "Receipts, collections and service documentation.",
        shortLabel: "BL",
      },
      [routeSegments.products]: {
        label: "Menu",
        description: "Menu items, prepared products and offer management.",
        shortLabel: "MN",
      },
    },
  },
  retail: {
    es: {
      [routeSegments.dashboard]: {
        label: "Inicio",
        description: "Resumen diario de ventas, inventario y alertas clave.",
        shortLabel: "IN",
      },
      [routeSegments.sales]: {
        label: "Ventas",
        description: "Resumen, historial y registro de ventas.",
        shortLabel: "VN",
      },
      [routeSegments.movements]: {
        label: "Movimientos",
        description: "Ingresos, egresos y cuentas del negocio.",
        shortLabel: "MV",
      },
      [routeSegments.billing]: {
        label: "Facturación",
        description: "Comprobantes, cobros y control documental.",
        shortLabel: "FC",
      },
      [routeSegments.reports]: {
        label: "Estadísticas",
        description: "Ventas, gastos y lectura operativa del negocio.",
        shortLabel: "ES",
      },
      [routeSegments.inventory]: {
        label: "Inventario",
        description: "Productos, stock y carga de catálogo.",
        shortLabel: "IV",
      },
      [routeSegments.products]: {
        label: "Productos",
        description: "Catálogo, precios, códigos y carga masiva.",
        shortLabel: "PD",
      },
      [routeSegments.quotes]: {
        label: "Cotizaciones",
        description: "Cotizaciones, estados y seguimiento comercial.",
        shortLabel: "CZ",
      },
      [routeSegments.expenses]: {
        label: "Gastos",
        description: "Egresos, categorías y control de costos del negocio.",
        shortLabel: "GT",
      },
      [routeSegments.employees]: {
        label: "Empleados",
        description: "Equipo, roles y accesos del negocio.",
        shortLabel: "EM",
      },
      [routeSegments.money]: {
        label: "Mi dinero",
        description: "Cobros, datáfono y soluciones financieras.",
        shortLabel: "MD",
      },
    },
    en: {
      [routeSegments.dashboard]: {
        label: "Home",
        description: "Daily sales, inventory and key alerts overview.",
        shortLabel: "HM",
      },
      [routeSegments.sales]: {
        label: "Sell",
        description: "Fast point-of-sale workflow for the storefront.",
        shortLabel: "SL",
      },
      [routeSegments.movements]: {
        label: "Movements",
        description: "Income, expenses and business accounts.",
        shortLabel: "MV",
      },
      [routeSegments.billing]: {
        label: "Billing",
        description: "Receipts, collections and document control.",
        shortLabel: "BL",
      },
      [routeSegments.reports]: {
        label: "Analytics",
        description: "Sales, expenses and operational business reading.",
        shortLabel: "AN",
      },
      [routeSegments.inventory]: {
        label: "Inventory",
        description: "Products, stock and catalog loading.",
        shortLabel: "IV",
      },
      [routeSegments.products]: {
        label: "Products",
        description: "Catalog, prices, codes and bulk import.",
        shortLabel: "PR",
      },
      [routeSegments.quotes]: {
        label: "Quotes",
        description: "Quotes, statuses and commercial follow-up.",
        shortLabel: "QT",
      },
      [routeSegments.expenses]: {
        label: "Expenses",
        description: "Outflows, categories and cost control.",
        shortLabel: "EX",
      },
      [routeSegments.employees]: {
        label: "Employees",
        description: "Team, roles and access management.",
        shortLabel: "EM",
      },
      [routeSegments.money]: {
        label: "My money",
        description: "Collections, card reader and financial tools.",
        shortLabel: "MY",
      },
    },
  },
};

function getRouteCopy(
  route: BaseRoute,
  languageCode: AppLanguageCode,
  preset: BusinessNavigationPreset,
) {
  const dictionary = appDictionary[languageCode];
  const defaultCopy =
    dictionary.layout.routes[
      route.segment as keyof typeof dictionary.layout.routes
    ];
  const override =
    routeOverridesByPreset[preset]?.[languageCode]?.[route.segment];

  return {
    label: override?.label ?? defaultCopy?.label ?? route.segment,
    description: override?.description ?? defaultCopy?.description ?? "",
    shortLabel: override?.shortLabel ?? route.shortLabel,
  };
}

function getRouteChildren(
  route: BaseRoute,
  languageCode: AppLanguageCode,
  preset: BusinessNavigationPreset,
  role?: AppUserRole | null,
) {
  if (route.segment === routeSegments.inventory && preset !== "simpleCash") {
    const es = languageCode === "es";
    return [
      { label: es ? "Existencias" : "Stock", path: routePaths.inventory },
      ...(isTeamManagementRole(role) ? [
        { label: es ? "Órdenes de compra" : "Purchase orders", path: routePaths.inventoryPurchaseOrders },
        { label: es ? "Conteo físico" : "Physical count", path: routePaths.inventoryCount },
      ] : []),
      { label: es ? "Historial de inventario" : "Inventory history", path: routePaths.inventoryMovements },
    ];
  }
  if (route.segment === routeSegments.bakery) {
    const es = languageCode === "es";
    const manages = isTeamManagementRole(role);
    const operates = manages || role === "STAFF";
    return [
      ...(manages ? [{ label: es ? "Mojes" : "Dough batches", path: `${routePaths.bakery}?bakeryTab=MOJES` }] : []),
      ...(operates ? [
        { label: es ? "Recetas y preparaciones" : "Recipes and preparations", path: `${routePaths.bakery}?bakeryTab=RECIPES` },
        { label: es ? "Merma" : "Waste", path: `${routePaths.bakery}?bakeryTab=WASTE` },
      ] : []),
      { label: es ? "Cierre diario" : "Daily close", path: `${routePaths.bakery}?bakeryTab=CLOSE` },
      ...(manages ? [{ label: es ? "Rentabilidad" : "Profitability", path: `${routePaths.bakery}?bakeryTab=COSTS` }] : []),
    ];
  }
  if (preset !== "restaurant" || route.segment !== routeSegments.products) {
    return undefined;
  }

  if (languageCode === "es") {
    return [
      {
        label: "Carta",
        path: routePaths.products,
      },
      {
        label: "Adiciones / Modificadores",
        path: routePaths.restaurantModifiers,
      },
    ];
  }

  return [
    {
      label: "Menu catalog",
      path: routePaths.products,
    },
    {
      label: "Add-ons / modifiers",
      path: routePaths.restaurantModifiers,
    },
  ];
}

export function getModuleNavigationRoutes(
  languageCode: AppLanguageCode,
  businessCategory?: string | null,
  role?: AppUserRole | null,
): AppRoute[] {
  const preset = getBusinessNavigationPreset(businessCategory);
  const visibleSegments = new Set(visibleSegmentsByPreset[preset]);
  const roleVisibleSegments = role
    ? new Set(visibleSegmentsByRole[role])
    : undefined;

  return baseModuleNavigationRoutes.map((route) => {
    const isBakeryRoute = route.segment === routeSegments.bakery;
    const isSimpleCashRoute = route.segment.startsWith("caja-");
    const accessSegment = isBakeryRoute
      ? routeSegments.inventory
      : isSimpleCashRoute
        ? routeSegments.movements
        : route.segment === routeSegments.cashRegister
          ? routeSegments.movements
          : route.segment;

    return {
      ...route,
      ...getRouteCopy(route, languageCode, preset),
      children: getRouteChildren(route, languageCode, preset, role),
      isVisible:
        (!isBakeryRoute || businessCategory === "bakery_pastry") &&
        (!isSimpleCashRoute || businessCategory === "simple_cash") &&
        visibleSegments.has(
          isSimpleCashRoute ? route.segment : accessSegment,
        ) &&
        (accessSegment !== routeSegments.dashboard ||
          !role ||
          financialOverviewRoles.some((allowedRole) => allowedRole === role)) &&
        (!roleVisibleSegments || roleVisibleSegments.has(accessSegment)),
    };
  });
}

export function getModuleLandingPath(
  languageCode: AppLanguageCode,
  businessCategory?: string | null,
  role?: AppUserRole | null,
) {
  const routes = getModuleNavigationRoutes(
    languageCode,
    businessCategory,
    role,
  );
  const firstBusinessRoute = routes.find(
    (route) => route.group !== "contacts" && route.group !== "administration" && route.isVisible,
  );

  return firstBusinessRoute?.path ?? routes.find(route => route.isVisible)?.path ?? routePaths.help;
}
