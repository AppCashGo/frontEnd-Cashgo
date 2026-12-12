import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  Heart,
  LayoutGrid,
  Mail,
  MapPin,
  Minus,
  PackageSearch,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Star,
  Trash2,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { resolveProductImageUrl } from "@/modules/products/utils/resolve-product-image-url";
import {
  catalogWeekdayIds,
  type CatalogBusinessHour,
} from "@/modules/settings/types/settings";
import storefrontCover from "@/modules/dashboard/assets/dashboard-storefront.webp";
import { ModalShell } from "@/shared/components/ui/ModalShell";
import { useDialogFocus } from "@/shared/hooks/use-dialog-focus";
import { PageLoadingState } from "@/shared/components/states/PageLoadingState";
import { isBusinessCategoryOption } from "@/shared/constants/business-categories";
import { appDictionary } from "@/shared/i18n/app-dictionary";
import { formatTime12Hour } from "@/shared/utils/time";
import { CustomerAuthModal } from "../components/CustomerAuthModal";
import { CheckoutDeliveryPanel } from "../components/CheckoutDeliveryPanel";
import { CustomerOrdersModal } from "../components/CustomerOrdersModal";
import { CustomerAccountModal } from "../components/CustomerAccountModal";
import {
  emptyCatalogCheckout,
  useCatalogCheckoutStore,
} from "../hooks/use-catalog-checkout-store";
import { useCustomerSessionStore } from "../hooks/use-customer-session-store";
import {
  type PublicCartItem,
  usePublicCartStore,
} from "../hooks/use-public-cart-store";
import { usePublicCatalogQuery } from "../hooks/use-public-catalog-query";
import { createCatalogOrder } from "../services/catalog-orders-api";
import {
  getCatalogSavedAddresses,
  saveCatalogAddress,
  addCatalogCustomerFavorite,
  getCatalogCustomerFavorites,
  removeCatalogCustomerFavorite,
} from "../services/catalog-customer-api";
import type { CatalogOrder } from "../types/catalog-order";
import type { CatalogSavedAddress } from "../types/catalog-customer";
import {
  getApiErrorMessage,
  normalizeApiError,
  resolveApiAssetUrl,
} from "@/shared/services/api-client";
import { verifyCatalogCustomerEmail } from "../services/customer-auth-api";
import { usePrivateAvatar } from "@/shared/hooks/use-private-avatar";
import { subscribeToCustomerSessionExpired } from "../services/customer-session-expiration";
import type {
  PublicCatalogCategory,
  PublicCatalogDetail,
  PublicCatalogProduct,
} from "../types/public-catalog";
import {
  getWebsiteDestinations,
  websiteBlockLabels,
  websitePageSections,
  type CatalogWebsiteDesign,
  type WebsiteBlock,
  type WebsiteCanvasTarget,
  type WebsiteSectionId,
} from "../types/catalog-website";
import { CatalogPqrsForm } from "../components/CatalogPqrsForm";
import styles from "./PublicCatalogPage.module.css";

const allCategoriesId = "all";
type CatalogOrderBy = "catalog" | "price-low" | "price-high";
const catalogPageSize = 12;
const catalogNumberFormatter = new Intl.NumberFormat("es-CO");
const emptyCartItems: PublicCartItem[] = [];
const standaloneSections = new Map<string, WebsiteSectionId>(Object.entries(websitePageSections));

function websitePageUrl(target: string, category?: string) {
  if (target === "inicio") return { search: "" };
  const params = new URLSearchParams({ pagina: target });
  if (category) params.set("categoria", category);
  return { search: `?${params}` };
}

const currencyFormatter = new Intl.NumberFormat("es-CO", {
  currency: "COP",
  maximumFractionDigits: 0,
  style: "currency",
});

const weekdayLabels = {
  monday: "Lunes",
  tuesday: "Martes",
  wednesday: "Miércoles",
  thursday: "Jueves",
  friday: "Viernes",
  saturday: "Sábado",
  sunday: "Domingo",
} as const;

function contrastingText(color: string) {
  const channels = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

export function PublicCatalogPage({ preview }: {
  preview?: {
    catalog: PublicCatalogDetail;
    design: CatalogWebsiteDesign;
    page?: string;
    decorate?: (target: WebsiteCanvasTarget, content: ReactNode) => ReactNode;
  };
} = {}) {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const normalizedSlug = preview ? null : slug?.trim() ?? null;
  const catalogQuery = usePublicCatalogQuery(normalizedSlug);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState(allCategoriesId);
  const [page, setPage] = useState(1);
  const [orderBy, setOrderBy] = useState<CatalogOrderBy>("catalog");
  const storefrontRef = useRef<HTMLElement | null>(null);
  const resultsRef = useRef<HTMLParagraphElement>(null);
  const focusSearchResults = useRef(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [inspectedProductId, setInspectedProductId] = useState<string | null>(null);
  const [isCustomerAuthOpen, setIsCustomerAuthOpen] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [isFulfillmentOpen, setIsFulfillmentOpen] = useState(false);
  const [fulfillmentNotice, setFulfillmentNotice] = useState<string | null>(
    null,
  );
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [favoritesStatus, setFavoritesStatus] = useState<"loading" | "ready" | "error">("loading");
  const [pageNotice, setPageNotice] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<CatalogOrder | null>(null);
  const [savedAddresses, setSavedAddresses] = useState<CatalogSavedAddress[]>(
    [],
  );

  const catalog = preview?.catalog ?? catalogQuery.data;
  const website = preview?.design ?? catalog?.website;
  const destinations = website ? getWebsiteDestinations(website, catalog?.settings.shoppingEnabled ?? false) : null;
  const requestedPage = preview?.page ?? searchParams.get("pagina") ?? "inicio";
  const sitePage = destinations?.has(requestedPage) ? requestedPage : "inicio";
  const publicMenu = website?.menu?.filter(({ target }) => destinations?.has(target));
  const homeProductsVisible = website?.sections.some(({ id, visible }) => id === "products" && visible) ?? true;
  const productsVisible = sitePage === "productos" || (sitePage === "inicio" && homeProductsVisible);
  const canBrowseProducts = homeProductsVisible || productsVisible
    || publicMenu?.some(({ target }) => target === "productos") || website?.modules?.categorias;
  const categoryChoice = sitePage === "productos" ? searchParams.get("categoria") ?? allCategoriesId : selectedCategoryId;
  const inspectedProduct = productsVisible || sitePage === "favoritos"
    ? catalog?.products.find(({ id }) => id === inspectedProductId) : undefined;
  const categories = useMemo(
    () =>
      buildVisibleCategories(
        catalog?.categories ?? [],
        catalog?.products ?? [],
      ),
    [catalog?.categories, catalog?.products],
  );
  const categoryId = categories.some((category) => category.id === categoryChoice)
    ? categoryChoice
    : allCategoriesId;
  const filteredProducts = useMemo(() => {
    const matches = filterProducts(catalog?.products ?? [], categories, categoryId, searchTerm);
    if (orderBy === "catalog") return matches;
    return matches.sort((first, second) =>
      orderBy === "price-low" ? first.price - second.price : second.price - first.price,
    );
  }, [catalog?.products, categories, categoryId, searchTerm, orderBy]);
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of catalog?.products ?? []) {
      if (product.categoryId) counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
    }
    return counts;
  }, [catalog?.products]);
  const resultCount = filteredProducts.length;
  const pageCount = Math.max(1, Math.ceil(resultCount / catalogPageSize));
  const currentPage = Math.min(page, pageCount);
  const startIndex = (currentPage - 1) * catalogPageSize;
  const pageProducts = filteredProducts.slice(startIndex, startIndex + catalogPageSize);
  const hasFilters = categoryId !== allCategoriesId || searchTerm.length > 0;
  const firstResult = catalogNumberFormatter.format(startIndex + 1);
  const resultRange = pageProducts.length > 1
    ? `${firstResult}–${catalogNumberFormatter.format(startIndex + pageProducts.length)}`
    : firstResult;

  function updateFilters(search: string, category: string) {
    setSearchTerm(search);
    if (sitePage === "productos" && !preview) {
      if (categoryChoice !== category) {
        const next = new URLSearchParams(searchParams);
        if (category === allCategoriesId) next.delete("categoria");
        else next.set("categoria", category);
        setSearchParams(next, { replace: true, preventScrollReset: true });
      }
    } else {
      setSelectedCategoryId(category);
    }
    setPage(1);
  }

  function showProducts() {
    resultsRef.current?.focus({ preventScroll: true });
    resultsRef.current?.scrollIntoView({ block: "start" });
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    showProducts();
  }

  useEffect(() => {
    setPage(1);
  }, [sitePage, categoryChoice]);

  useEffect(() => {
    if (preview) return;
    if (focusSearchResults.current && resultsRef.current) {
      focusSearchResults.current = false;
      showProducts();
      return;
    }
    setSearchTerm("");
    storefrontRef.current?.scrollIntoView({ block: "start" });
  }, [sitePage, preview]);

  useEffect(() => {
    setSearchTerm("");
    setOrderBy("catalog");
    setInspectedProductId(null);
    setSelectedCategoryId(allCategoriesId);
    setPage(1);
  }, [normalizedSlug]);

  useEffect(() => {
    setPage((previous) => Math.min(previous, pageCount));
  }, [pageCount]);
  const groupedHours = useMemo(
    () => groupBusinessHours(catalog?.settings.businessHours),
    [catalog?.settings.businessHours],
  );
  const catalogKey = preview ? "" : catalog?.slug ?? normalizedSlug ?? "";
  const cartItems = usePublicCartStore(
    (state) => state.carts[catalogKey] ?? emptyCartItems,
  );
  const addItem = usePublicCartStore((state) => state.addItem);
  const reconcileCart = usePublicCartStore((state) => state.reconcileCart);
  const setQuantity = usePublicCartStore((state) => state.setQuantity);
  const removeItem = usePublicCartStore((state) => state.removeItem);
  const clearCart = usePublicCartStore((state) => state.clearCart);
  const replaceFromOrder = usePublicCartStore(
    (state) => state.replaceFromOrder,
  );
  const customerSession = useCustomerSessionStore(
    (state) => state.sessions[catalogKey],
  );
  const customerAvatarSrc = usePrivateAvatar(
    customerSession?.customer.avatarUrl,
    customerSession?.accessToken ?? null,
  );
  const setCustomerSession = useCustomerSessionStore(
    (state) => state.setSession,
  );
  const clearCustomerSession = useCustomerSessionStore(
    (state) => state.clearSession,
  );
  const updateCustomerSession = useCustomerSessionStore(
    (state) => state.updateCustomer,
  );
  const storedCheckout = useCatalogCheckoutStore(
    (state) => state.checkouts[catalogKey],
  );
  const checkout = useMemo(
    () => ({ ...emptyCatalogCheckout, ...(storedCheckout ?? {}) }),
    [storedCheckout],
  );
  const initializeCheckoutContact = useCatalogCheckoutStore(
    (state) => state.initializeContact,
  );
  const updateCheckout = useCatalogCheckoutStore(
    (state) => state.updateCheckout,
  );
  const cartItemCount = cartItems.reduce(
    (total, item) => total + item.quantity,
    0,
  );
  const cartSubtotal = cartItems.reduce(
    (total, item) => total + item.price * item.quantity,
    0,
  );

  const handleCreateOrder = async () => {
    if (
      !catalog?.settings.shoppingEnabled ||
      !customerSession ||
      !checkout.method ||
      cartItems.length === 0
    ) {
      return;
    }
    setIsCreatingOrder(true);
    setFulfillmentNotice(null);
    try {
      const order = await createCatalogOrder(
        catalogKey,
        customerSession.accessToken,
        {
          fulfillmentMethod:
            checkout.method === "delivery" ? "DELIVERY" : "PICKUP",
          paymentMethod: checkout.paymentMethod,
          contactName: checkout.contactName,
          email: checkout.email || customerSession.customer.email,
          phone: checkout.phone,
          address:
            checkout.method === "delivery" ? checkout.address : undefined,
          instructions: checkout.instructions || undefined,
          items: cartItems.map((item) => ({
            productId: Number(item.productId),
            quantity: item.quantity,
          })),
        },
      );
      if (
        checkout.method === "delivery" &&
        checkout.saveAddress &&
        checkout.addressLabel.trim().length >= 2
      ) {
        void saveCatalogAddress(catalogKey, customerSession.accessToken, {
          label: checkout.addressLabel,
          address: checkout.address,
          instructions: checkout.instructions || undefined,
        })
          .then((savedAddress) =>
            setSavedAddresses((current) => [
              savedAddress,
              ...current.filter((address) => address.id !== savedAddress.id),
            ]),
          )
          .catch(() => undefined);
      }
      clearCart(catalogKey);
      setCreatedOrder(order);
      setIsFulfillmentOpen(false);
      setIsCartOpen(false);
      setIsOrdersOpen(true);
    } catch (error) {
      setFulfillmentNotice(
        getApiErrorMessage(
          error,
          "No pudimos crear el pedido. Intenta nuevamente.",
        ),
      );
    } finally {
      setIsCreatingOrder(false);
    }
  };

  useEffect(() => {
    if (!catalogKey || !catalog) {
      return;
    }

    reconcileCart(catalogKey, catalog.products);
  }, [catalog, catalogKey, reconcileCart]);

  useEffect(() => {
    if (!customerSession || !catalogKey) {
      return;
    }

    initializeCheckoutContact(catalogKey, {
      email: customerSession.customer.email,
      name: customerSession.customer.name,
    });
  }, [catalogKey, customerSession, initializeCheckoutContact]);

  useEffect(() => {
    if (!catalogKey) {
      return;
    }

    return subscribeToCustomerSessionExpired((expiredCatalogSlug) => {
      if (expiredCatalogSlug !== catalogKey) {
        return;
      }

      clearCustomerSession(catalogKey);
      setIsAccountOpen(false);
      setIsOrdersOpen(false);
      setIsFulfillmentOpen(false);
      setIsCartOpen(false);
      setPageNotice(
        'Tu sesión expiró. Inicia sesión nuevamente para continuar.',
      );
      setIsCustomerAuthOpen(true);
    });
  }, [catalogKey, clearCustomerSession]);

  useEffect(() => {
    if (!customerSession || !catalogKey) {
      setSavedAddresses([]);
      return;
    }
    void getCatalogSavedAddresses(catalogKey, customerSession.accessToken)
      .then((addresses) => {
        setSavedAddresses(addresses);
        const defaultAddress = addresses.find((address) => address.isDefault);
        const currentAddress =
          useCatalogCheckoutStore.getState().checkouts[catalogKey]?.address;
        if (defaultAddress && !currentAddress) {
          updateCheckout(catalogKey, {
            address: defaultAddress.address,
            instructions: defaultAddress.instructions,
          });
        }
      })
      .catch(() => setSavedAddresses([]));
  }, [catalogKey, customerSession, updateCheckout]);

  useEffect(() => {
    let active = true;
    setFavoriteIds(new Set());
    setFavoritesStatus("loading");
    if (!customerSession || !catalogKey) {
      return;
    }
    void getCatalogCustomerFavorites(catalogKey, customerSession.accessToken)
      .then((items) => {
        if (!active) return;
        setFavoriteIds(new Set(items.map((item) => item.product.id)));
        setFavoritesStatus("ready");
      })
      .catch(() => {
        if (active) setFavoritesStatus("error");
      });
    return () => { active = false; };
  }, [catalogKey, customerSession]);

  useEffect(() => {
    if (!catalogKey || customerSession) return;
    const parameters = new URLSearchParams(window.location.search);
    const token = parameters.get("verificar-correo");
    if (!token) return;
    setPageNotice("Estamos verificando tu correo…");
    void verifyCatalogCustomerEmail(catalogKey, token)
      .then((response) => {
        setCustomerSession(catalogKey, response);
        setPageNotice("Correo verificado. Tu cuenta ya está activa.");
        parameters.delete("verificar-correo");
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${parameters.size ? `?${parameters}` : ""}`,
        );
        setIsAccountOpen(true);
      })
      .catch((error) =>
        setPageNotice(
          getApiErrorMessage(
            error,
            "El enlace de verificación no es válido o venció.",
          ),
        ),
      );
  }, [catalogKey, customerSession, setCustomerSession]);

  const isOverlayOpen = Boolean(inspectedProduct || isCartOpen || isCustomerAuthOpen || isAccountOpen || isOrdersOpen);
  useEffect(() => {
    if (!isOverlayOpen) return;
    document.body.classList.add(styles.cartOpen);
    return () => document.body.classList.remove(styles.cartOpen);
  }, [isOverlayOpen]);

  useEffect(() => {
    if (!customerSession) return;
    const parameters = new URLSearchParams(window.location.search);
    if (parameters.get("pago") === "retorno") {
      setCreatedOrder(null);
      setIsOrdersOpen(true);
    }
  }, [customerSession]);

  if (catalogQuery.isLoading) {
    return <PageLoadingState title="Cargando catálogo…" />;
  }

  if (!catalog) {
    const notFound = !normalizedSlug || normalizeApiError(catalogQuery.error).status === 404;
    return (
      <main className={styles.page}>
        <section className={styles.statePanel}>
          <PackageSearch aria-hidden="true" />
          <h1>{notFound ? "Catálogo no disponible" : "No pudimos cargar la tienda"}</h1>
          <p>{notFound
            ? "El enlace no existe o el negocio todavía no tiene catálogo activo."
            : "Revisa tu conexión y vuelve a intentarlo."}
          </p>
          {!notFound && (
            <button className={styles.retryButton} disabled={catalogQuery.isFetching}
              onClick={() => void catalogQuery.refetch()} type="button">
              {catalogQuery.isFetching ? "Cargando…" : "Reintentar"}
            </button>
          )}
        </section>
      </main>
    );
  }


  function addProduct(product: PublicCatalogProduct) {
    if (!preview) addItem(catalogKey, product, resolveProductImageUrl(product.imageUrls));
  }

  function closeCart() {
    setIsFulfillmentOpen(false);
    setIsCartOpen(false);
  }

  const logoUrl = resolveApiAssetUrl(website?.logoImage) ?? catalog.business.logoUrl;
  const websiteStyle = website ? {
    "--catalog-accent": website.accent,
    "--catalog-accent-text": contrastingText(website.accent),
    "--catalog-background": website.background,
    "--catalog-background-text": contrastingText(website.background),
  } as CSSProperties : undefined;
  const coverImage = resolveApiAssetUrl(website?.heroImage) ?? storefrontCover;
  const businessCategory = catalog.business.businessCategory;
  const storefrontLabel = isBusinessCategoryOption(businessCategory)
    ? appDictionary.es.categories[businessCategory]
    : businessCategory || "Tienda en línea";
  const heroContent = (
    <section className={styles.storefrontHero}
      data-custom-cover-background={website?.heroBackground ? "" : undefined}
      style={website?.heroBackground ? {
        "--website-hero-bg": website.heroBackground,
        "--website-hero-ink": contrastingText(website.heroBackground),
      } as CSSProperties : undefined}>
      <div className={styles.heroCopy}>
        <p className={styles.kicker}>{storefrontLabel}</p>
        <h1 data-custom-title-size={website?.heroTitleSize ? "" : undefined}
          style={website?.heroTitleSize ? { "--website-title-size": `${website.heroTitleSize}px` } as CSSProperties : undefined}>
          {website?.heroTitle.trim() || catalog.business.businessName}
        </h1>
        {website?.heroText.trim() ? <p className={styles.websiteText}>{website.heroText}</p> : null}
        {catalog.business.serviceRatingAverage !== null ? (
          <p className={styles.serviceRating}>
            <Star aria-hidden="true" />
            <strong>{catalog.business.serviceRatingAverage.toFixed(1)}</strong>
            <span>
              ({catalog.business.serviceRatingCount}{" "}
              {catalog.business.serviceRatingCount === 1 ? "opinión" : "opiniones"})
            </span>
          </p>
        ) : null}
        {productsVisible && catalog.products.length > 0 ? (
          <button className={styles.browseButton} onClick={showProducts} type="button">
            Explorar productos <ArrowRight aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <img
        alt=""
        className={styles.coverImage}
        data-default-cover={website?.heroImage ? undefined : ""}
        decoding="async"
        src={coverImage}
      />
    </section>
  );
  const contactContent = (
    <>
      <div className={styles.infoGrid}>
          {catalog.business.address || catalog.business.city ? (
            <InfoChip
              icon={<MapPin aria-hidden="true" />}
              label={[catalog.business.address, catalog.business.city]
                .filter(Boolean)
                .join(", ")}
            />
          ) : null}
          {catalog.business.phone ? (
            <InfoChip
              href={`tel:${catalog.business.phone}`}
              icon={<Phone aria-hidden="true" />}
              label={catalog.business.phone}
            />
          ) : null}
          {catalog.business.email ? (
            <InfoChip
              href={`mailto:${catalog.business.email}`}
              icon={<Mail aria-hidden="true" />}
              label={catalog.business.email}
            />
          ) : null}
        </div>

    </>
  );
  const { deliveryEnabled, deliveryFee, pickupEnabled, shoppingEnabled } = catalog.settings;
  const serviceContent = shoppingEnabled && (pickupEnabled || deliveryEnabled) ? (
    <ul aria-label="Formas de recibir tu pedido" className={styles.serviceStrip}>
      {pickupEnabled && (
        <li>
          <ShoppingBag aria-hidden="true" />
          <div><strong>Retiro en tienda</strong>
            <span>{catalog.business.address || "Coordina el retiro al hacer tu pedido."}</span>
          </div>
        </li>
      )}
      {deliveryEnabled && (
        <li>
          <Truck aria-hidden="true" />
          <div><strong>Entrega a domicilio</strong>
            <span>{deliveryFee > 0 ? currencyFormatter.format(deliveryFee) : "Consulta la cobertura al hacer tu pedido."}</span>
          </div>
        </li>
      )}
    </ul>
  ) : null;
  const hoursContent = (
    <section className={styles.hoursPanel}>
          <div className={styles.sectionTitle}>
            <Clock3 aria-hidden="true" />
            <h2>{website?.hoursTitle.trim() || "Horarios de atención"}</h2>
          </div>
          {groupedHours.length > 0 ? (
            <div className={styles.hoursGrid}>
              {groupedHours.map((businessHour) => (
                <span key={`${businessHour.firstDay}-${businessHour.lastDay}`}>
                  <strong>{businessHour.label}</strong>
                  <small>
                    {formatTime12Hour(businessHour.opensAt)} –{" "}
                    {formatTime12Hour(businessHour.closesAt)}
                  </small>
                </span>
              ))}
            </div>
          ) : (
            <p>Horarios por confirmar.</p>
          )}
        </section>
  );
  const productsContent = (
    <section
        aria-label="Productos del catálogo"
        className={styles.catalogShell}
        data-cart-bar={(catalog.settings.shoppingEnabled && cartItemCount > 0) || undefined}
      >
        {categories.length > 0 ? (
          <nav aria-label="Categorías de la tienda" className={styles.categoryRail}>
            <h2><LayoutGrid aria-hidden="true" /> Categorías</h2>
            <ul>
              {[{ id: allCategoriesId, name: "Todos los productos" }, ...categories].map((category) => (
                <li key={category.id}>
                  <button
                    aria-pressed={categoryId === category.id}
                    onClick={() => updateFilters(searchTerm, category.id)}
                    type="button"
                  >
                    <span>{category.name}</span>
                    <small>{category.id === allCategoriesId ? catalog.products.length : categoryCounts.get(category.id)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className={styles.productResults}>
          <div className={styles.productResultsTitle}>
            <h2 className={styles.websiteHeading}>{website?.productsTitle.trim() || "Productos"}</h2>
            <label className={styles.sortControl}>
              <span>Ordenar por</span>
              <select value={orderBy} onChange={(event) => {
                setOrderBy(event.target.value as CatalogOrderBy);
                setPage(1);
              }}>
                <option value="catalog">Orden del catálogo</option>
                <option value="price-low">Menor precio</option>
                <option value="price-high">Mayor precio</option>
              </select>
            </label>
          </div>
          <div className={styles.resultsBar}>
            <p aria-live="polite" className={styles.resultsCount} ref={resultsRef} tabIndex={-1}>
              {resultCount > 0
                ? `${resultRange} de ${catalogNumberFormatter.format(resultCount)} ${resultCount === 1 ? "producto" : "productos"}`
                : "0 productos"}
            </p>
            {hasFilters ? (
              <button className={styles.clearFilters} onClick={() => updateFilters("", allCategoriesId)} type="button">
                <X aria-hidden="true" /> Limpiar filtros
              </button>
            ) : null}
          </div>

          {resultCount > 0 ? (
            <div className={styles.productGrid}>
              {pageProducts.map(renderProduct)}
            </div>
          ) : (
            <section className={styles.statePanel}>
              <PackageSearch aria-hidden="true" />
              <h2>No hay productos para mostrar</h2>
              <p>{hasFilters ? "Prueba con otra búsqueda o categoría." : "Este catálogo todavía no tiene productos."}</p>
            </section>
          )}
          {pageCount > 1 ? (
            <CatalogPagination currentPage={currentPage} pageCount={pageCount} onChange={changePage} />
          ) : null}
        </div>
      </section>
  );
  function renderProduct(product: PublicCatalogProduct) {
    return (
      <ProductCard
        cartItem={cartItems.find(
          (item) => item.productId === product.id,
        )}
        isFavorite={favoriteIds.has(Number(product.id))}
        key={product.id}
        onAdd={() => addProduct(product)}
        onInspect={() => setInspectedProductId(product.id)}
        previewOnly={Boolean(preview)}
        onQuantityChange={(quantity) =>
          setQuantity(catalogKey, product.id, quantity)
        }
        onToggleFavorite={() => {
          if (!customerSession) {
            setIsCustomerAuthOpen(true);
            return;
          }
          const productId = Number(product.id);
          const wasFavorite = favoriteIds.has(productId);
          setFavoriteIds((current) => {
            const next = new Set(current);
            if (wasFavorite) {
              next.delete(productId);
            } else {
              next.add(productId);
            }
            return next;
          });
          void (
            wasFavorite
              ? removeCatalogCustomerFavorite
              : addCatalogCustomerFavorite
          )(catalogKey, customerSession.accessToken, productId).catch(
            () => {
              setFavoriteIds((current) => {
                const next = new Set(current);
                if (wasFavorite) {
                  next.add(productId);
                } else {
                  next.delete(productId);
                }
                return next;
              });
            },
          );
        }}
        product={product}
        shoppingEnabled={shoppingEnabled}
      />
    );
  }
  const sections: Record<WebsiteSectionId, ReactNode> | null = website ? {
    hero: heroContent,
    products: productsContent,
    about: <section className={`${styles.hero} ${styles.aboutSection}`}>
      <div>
        <h2 className={styles.websiteHeading}>{website.aboutTitle.trim() || "Sobre nosotros"}</h2>
        {website.aboutText.trim() ? <p className={styles.websiteText}>{website.aboutText}</p> : null}
      </div>
      {website.aboutImage ? <img src={resolveApiAssetUrl(website.aboutImage) ?? undefined} alt="" loading="lazy" /> : null}
    </section>,
    contact: <section className={styles.hero}>
      <h2 className={styles.websiteHeading}>{website.contactTitle.trim() || "Contacto"}</h2>
      {contactContent}
      {serviceContent}
    </section>,
    hours: <div className={styles.hero}>{hoursContent}</div>,
  } : null;
  const standaloneSection = standaloneSections.get(sitePage);
  const customPage = website?.pages?.find(({ slug: pageSlug }) => pageSlug === sitePage);
  function renderSection(id: WebsiteSectionId) {
    const height = website?.sections.find((section) => section.id === id)?.minHeight;
    const content = (
      <div data-website-section={id} className={height ? styles.resizedSection : undefined}
        style={height ? { "--website-section-height": `${height}px` } as CSSProperties : undefined}>
        {sections?.[id]}
      </div>
    );
    return preview?.decorate ? preview.decorate({ kind: "section", id }, content) : content;
  }
  function renderBlocks(pageSlug: string, blocks: WebsiteBlock[]) {
    return blocks.map(({ id, image, type, title, text, width, target, color }, index) => {
      const src = type === "image" ? resolveApiAssetUrl(image) : null;
      let content: ReactNode;
      if (type === "image") {
        content = src ? <img className={styles.pageImage} src={src} alt={title} loading="lazy" /> : null;
      } else if (type === "button") {
        content = title.trim() && target && destinations?.has(target) ? (
          <Link to={websitePageUrl(target)} className={styles.contentButton}>{title}</Link>
        ) : null;
      } else {
        content = title.trim() || text.trim() || type === "strip" ? (
          <div className={type === "strip" ? styles.contentStrip : styles.contentBlock}
            style={type === "strip" && color ? {
              "--website-strip-bg": color,
              "--website-strip-text": contrastingText(color),
            } as CSSProperties : undefined}>
            {title.trim() ? <h2>{title}</h2> : null}
            {text.trim() ? <p className={styles.websiteText}>{text}</p> : null}
          </div>
        ) : null;
      }
      if (!content && !preview?.decorate) return null;
      const block = (
        <div data-website-block={id} className={styles.pageBlock}
          style={width ? { "--website-block-width": `${width}%` } as CSSProperties : undefined}>
          {content ?? <p className={styles.emptyBlock}>Selecciona el bloque para editar su contenido.</p>}
        </div>
      );
      const position = pageSlug === "inicio" ? (website?.homeBlocks?.findIndex((item) => item.id === id) ?? index) : index;
      return <Fragment key={id}>{preview?.decorate
        ? preview.decorate({ kind: "block", id, slug: pageSlug, label: `${websiteBlockLabels[type]} ${position + 1}` }, block)
        : block}</Fragment>;
    });
  }

  let standaloneContent: ReactNode;
  if (standaloneSection && sections) {
    standaloneContent = (
      <div className={styles.websiteSections}>
        <h1 className={styles.visuallyHidden}>{destinations?.get(sitePage)}</h1>
        {renderSection(standaloneSection)}
      </div>
    );
  } else if (sitePage === "categorias") {
    standaloneContent = (
      <section className={styles.siteContent}>
        <h1>Categorías</h1>
        {categories.length ? (
          <ul className={styles.categoryTiles}>
            {categories.map(({ id, name }) => (
              <li key={id}>
                <Link to={websitePageUrl("productos", id)}>
                  <LayoutGrid aria-hidden="true" />
                  <strong>{name}</strong>
                  <small>{catalogNumberFormatter.format(categoryCounts.get(id) ?? 0)} productos</small>
                  <ArrowRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : <p>Este catálogo todavía no tiene categorías disponibles.</p>}
      </section>
    );
  } else if (sitePage === "favoritos") {
    const favorites = catalog.products.filter(({ id }) => favoriteIds.has(Number(id)));
    standaloneContent = (
      <section className={styles.siteContent}>
        <h1>Favoritos</h1>
        {customerSession && favoritesStatus === "loading" ? <p role="status">Cargando tus favoritos…</p> : null}
        {customerSession && favoritesStatus === "error" ? <p role="alert">No pudimos cargar tus favoritos. Recarga la página para reintentar.</p> : null}
        {customerSession && favoritesStatus === "ready" ? (
          favorites.length ? <div className={styles.productGrid}>{favorites.map(renderProduct)}</div>
            : <p>Guarda los productos que te interesan con el ícono de corazón.</p>
        ) : null}
        {!customerSession ? <>
          <p>Ingresa para ver los productos que guardaste.</p>
          <button className={styles.browseButton} type="button" disabled={Boolean(preview)}
            onClick={() => setIsCustomerAuthOpen(true)}>Ingresar a mi cuenta</button>
        </> : null}
      </section>
    );
  } else if (sitePage === "pqrs") {
    standaloneContent = (
      <section className={`${styles.siteContent} ${styles.readingPage}`}>
        <h1>PQRS</h1>
        <p>Envía una petición, queja, reclamo o sugerencia a {catalog.business.businessName}.</p>
        <CatalogPqrsForm email={website?.modules?.pqrsEmail ?? ""} businessName={catalog.business.businessName} />
      </section>
    );
  } else if (customPage) {
    standaloneContent = (
      <article className={`${styles.siteContent} ${styles.readingPage}`}>
        {preview?.decorate
          ? preview.decorate({ kind: "page-title", id: customPage.slug }, <h1>{customPage.title || customPage.slug}</h1>)
          : <h1>{customPage.title || customPage.slug}</h1>}
        {renderBlocks(customPage.slug, customPage.blocks)}
      </article>
    );
  }
  const CatalogRoot = preview ? "div" : "main";

  return (
    <CatalogRoot
      className={styles.page}
      data-website-preview={preview ? "" : undefined}
      data-website-template={website?.template}
      ref={(element) => { storefrontRef.current = element; }}
      style={websiteStyle}
    >
      <header className={styles.storefrontHeader} ref={(element) => { if (element) element.inert = Boolean(preview); }}>
        <div className={styles.stickyCommerceBar}>
          <button
            className={styles.stickyBrand}
            aria-label={`${catalog.business.businessName}, inicio de la tienda`}
            onClick={() => {
              if (sitePage === "inicio") storefrontRef.current?.scrollIntoView({ block: "start" });
              else setSearchParams({}, { preventScrollReset: true });
            }}
            type="button"
          >
            <span>
              {logoUrl ? (
                <img alt="" src={logoUrl} />
              ) : (
                <Store aria-hidden="true" />
              )}
            </span>
            <strong>{catalog.business.businessName}</strong>
          </button>
          {canBrowseProducts ? (
            <form className={styles.headerSearch} role="search" onSubmit={(event) => {
              event.preventDefault();
              if (productsVisible) showProducts();
              else {
                focusSearchResults.current = true;
                setSearchParams({ pagina: "productos" }, { preventScrollReset: true });
              }
            }}>
              <input
                aria-label="Buscar productos"
                onChange={(event) => updateFilters(event.target.value, categoryId)}
                placeholder="Buscar por nombre o código"
                type="search"
                value={searchTerm}
              />
              <button aria-label="Ver resultados" type="submit"><Search aria-hidden="true" /></button>
            </form>
          ) : null}
          {catalog.settings.shoppingEnabled ? <div className={styles.stickyActions}>
            {customerSession ? (
              <button
                aria-label={`Mi cuenta ${customerSession.customer.name.split(" ")[0]}`}
                className={styles.accountButton}
                disabled={Boolean(preview)}
                onClick={() => setIsAccountOpen(true)}
                type="button"
              >
                <span>
                  {customerAvatarSrc ? (
                    <img alt="" src={customerAvatarSrc} />
                  ) : (
                    <UserRound aria-hidden="true" />
                  )}
                </span>
                <span>
                  <small>Mi cuenta</small>
                  {customerSession.customer.name.split(" ")[0]}
                </span>
              </button>
            ) : (
              <button
                aria-label="Ingresar"
                className={styles.customerAccessButton}
                disabled={Boolean(preview)}
                onClick={() => setIsCustomerAuthOpen(true)}
                type="button"
              >
                <UserRound aria-hidden="true" /> <span>Ingresar</span>
              </button>
            )}
            <button
              aria-label={`Abrir carrito con ${cartItemCount} ${cartItemCount === 1 ? "producto" : "productos"}`}
              className={styles.cartButton}
              disabled={Boolean(preview)}
              onClick={() => setIsCartOpen(true)}
              type="button"
            >
              <ShoppingCart aria-hidden="true" />
              <span>Mi carrito</span>
              {cartItemCount > 0 ? <strong>{cartItemCount}</strong> : null}
            </button>
          </div> : null}
        </div>
        {publicMenu?.length ? (
          <nav className={styles.siteNav} aria-label="Menú de la tienda">
            <ul>
              {publicMenu.map(({ id, label, target }) => (
                <li key={id}>
                  <Link to={websitePageUrl(target)} preventScrollReset aria-current={sitePage === target ? "page" : undefined}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </header>
      {pageNotice ? (
        <div className={styles.pageNotice} role="status">
          {pageNotice}
          <button
            aria-label="Cerrar aviso"
            onClick={() => setPageNotice(null)}
            type="button"
          >
            <X />
          </button>
        </div>
      ) : null}
      {standaloneContent && preview?.decorate && !customPage && !standaloneSection
        ? <div ref={(element) => { if (element) element.inert = true; }}>{standaloneContent}</div>
        : standaloneContent ?? (website && sections ? (
        <div className={styles.websiteSections}>
          {website.sections.some(({ id, visible }) => id === "hero" && visible) ? null : (
            <h1 className={styles.visuallyHidden}>{website.heroTitle.trim() || catalog.business.businessName}</h1>
          )}
          {website.sections.map(({ id, visible }) => {
            const blocks = website.homeBlocks?.filter(({ after }) => after === id);
            return <Fragment key={id}>
              {visible ? renderSection(id) : null}
              {blocks?.length ? <div className={styles.homeBlocks}>{renderBlocks("inicio", blocks)}</div> : null}
            </Fragment>;
          })}
          {website.homeBlocks?.some(({ after }) => !after) ? (
            <div className={styles.homeBlocks}>{renderBlocks("inicio", website.homeBlocks.filter(({ after }) => !after))}</div>
          ) : null}
        </div>
      ) : (
        <>
          {heroContent}
          {serviceContent}
          {productsContent}
          <footer className={`${styles.hero} ${styles.storefrontFooter}`}>
            {contactContent}
            {hoursContent}
          </footer>
        </>
      ))}


      {catalog.settings.shoppingEnabled && cartItemCount > 0 ? (
        <button
          className={styles.mobileCartBar}
          onClick={() => setIsCartOpen(true)}
          type="button"
        >
          <span>
            <ShoppingCart aria-hidden="true" />
            {cartItemCount} {cartItemCount === 1 ? "producto" : "productos"}
          </span>
          <strong>{currencyFormatter.format(cartSubtotal)}</strong>
        </button>
      ) : null}

      {inspectedProduct ? (
        <ProductDetails
          cartItem={cartItems.find(({ productId }) => productId === inspectedProduct.id)}
          key={inspectedProduct.id}
          onAdd={() => addProduct(inspectedProduct)}
          onClose={() => setInspectedProductId(null)}
          onQuantityChange={(quantity) => setQuantity(catalogKey, inspectedProduct.id, quantity)}
          previewOnly={Boolean(preview)}
          product={inspectedProduct}
          shoppingEnabled={catalog.settings.shoppingEnabled}
        />
      ) : null}

      {catalog.settings.shoppingEnabled && isCartOpen ? (
        <CartDrawer
          itemCount={cartItemCount}
          items={cartItems}
          businessAddress={[catalog.business.address, catalog.business.city]
            .filter(Boolean)
            .join(", ")}
          checkout={checkout}
          deliveryEnabled={catalog.settings.deliveryEnabled}
          deliveryFee={catalog.settings.deliveryFee}
          fulfillmentNotice={fulfillmentNotice}
          isCreatingOrder={isCreatingOrder}
          isFulfillmentOpen={isFulfillmentOpen}
          manualPaymentEnabled={catalog.settings.manualPayment.enabled}
          onClear={() => clearCart(catalogKey)}
          onClose={closeCart}
          onQuantityChange={(productId, quantity) =>
            setQuantity(catalogKey, productId, quantity)
          }
          onRemove={(productId) => removeItem(catalogKey, productId)}
          checkoutNotice={checkoutNotice}
          customerName={customerSession?.customer.name ?? null}
          onContinue={() => {
            setCheckoutNotice(null);
            if (!customerSession) {
              setIsCustomerAuthOpen(true);
              return;
            }
            setIsFulfillmentOpen(true);
          }}
          onContinueOrder={() => void handleCreateOrder()}
          onBackToCart={() => setIsFulfillmentOpen(false)}
          onUpdateCheckout={(patch) => {
            setFulfillmentNotice(null);
            updateCheckout(catalogKey, patch);
          }}
          pickupEnabled={catalog.settings.pickupEnabled}
          savedAddresses={savedAddresses}
          subtotal={cartSubtotal}
        />
      ) : null}

      {catalog.settings.shoppingEnabled && isCustomerAuthOpen ? (
        <CustomerAuthModal
          businessName={catalog.business.businessName}
          catalogSlug={catalogKey}
          onAuthenticated={(response) => {
            setCustomerSession(catalogKey, response);
            setIsCustomerAuthOpen(false);
            initializeCheckoutContact(catalogKey, {
              email: response.customer.email,
              name: response.customer.name,
            });
            setCheckoutNotice(null);
            setIsFulfillmentOpen(isCartOpen);
          }}
          onClose={() => setIsCustomerAuthOpen(false)}
        />
      ) : null}

      {catalog.settings.shoppingEnabled && isOrdersOpen && customerSession ? (
        <CustomerOrdersModal
          accessToken={customerSession.accessToken}
          catalogSlug={catalogKey}
          initialOrder={createdOrder}
          manualPayment={catalog.settings.manualPayment}
          onReorder={(order) => {
            const availableCount = order.items.filter((item) =>
              catalog.products.some(
                (product) =>
                  Number(product.id) === item.productId &&
                  product.isAvailable &&
                  product.stock > 0,
              ),
            ).length;
            replaceFromOrder(catalogKey, order.items, catalog.products);
            setCheckoutNotice(
              availableCount === order.items.length
                ? "Agregamos nuevamente los productos con sus precios actuales."
                : "Agregamos los productos disponibles; algunos ya no están en el catálogo.",
            );
            setCreatedOrder(null);
            setIsOrdersOpen(false);
            setIsFulfillmentOpen(false);
            setIsCartOpen(true);
          }}
          onClose={() => {
            setCreatedOrder(null);
            setIsOrdersOpen(false);
          }}
        />
      ) : null}

      {catalog.settings.shoppingEnabled && isAccountOpen && customerSession ? (
        <CustomerAccountModal
          accessToken={customerSession.accessToken}
          catalogSlug={catalogKey}
          customer={customerSession.customer}
          onClose={() => setIsAccountOpen(false)}
          onLogout={() => {
            clearCustomerSession(catalogKey);
            setIsAccountOpen(false);
          }}
          onOpenOrders={() => {
            setIsAccountOpen(false);
            setCreatedOrder(null);
            setIsOrdersOpen(true);
          }}
          onProfileUpdated={(patch) => updateCustomerSession(catalogKey, patch)}
          onShop={() => {
            setIsAccountOpen(false);
            if (productsVisible) showProducts();
            else if (canBrowseProducts) {
              focusSearchResults.current = true;
              setSearchParams({ pagina: "productos" }, { preventScrollReset: true });
            }
            else storefrontRef.current?.scrollIntoView({ block: "start" });
          }}
        />
      ) : null}
    </CatalogRoot>
  );
}

function CatalogPagination({ currentPage, pageCount, onChange }: {
  currentPage: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  const pageNumbers = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, pageCount])]
    .filter((number) => number >= 1 && number <= pageCount)
    .sort((left, right) => left - right);

  return (
    <nav aria-label="Paginación de productos" className={styles.pagination}>
      <button disabled={currentPage === 1} onClick={() => onChange(currentPage - 1)} type="button">
        <ChevronLeft aria-hidden="true" /> Anterior
      </button>
      <div className={styles.pageNumbers}>
        {pageNumbers.map((number, index) => (
          <span key={number}>
            {index > 0 && number - pageNumbers[index - 1] > 1 ? <span aria-hidden="true">…</span> : null}
            <button
              aria-current={number === currentPage ? "page" : undefined}
              aria-label={`Página ${number}`}
              onClick={() => {
                if (number !== currentPage) onChange(number);
              }}
              type="button"
            >
              {number}
            </button>
          </span>
        ))}
      </div>
      <span className={styles.pagePosition}>Página {currentPage} de {pageCount}</span>
      <button disabled={currentPage === pageCount} onClick={() => onChange(currentPage + 1)} type="button">
        Siguiente <ChevronRight aria-hidden="true" />
      </button>
    </nav>
  );
}

function InfoChip({
  href,
  icon,
  label,
}: {
  href?: string;
  icon: ReactNode;
  label: string;
}) {
  const content = (
    <>
      {icon}
      <span>{label}</span>
    </>
  );

  return href ? (
    <a className={styles.infoChip} href={href}>
      {content}
    </a>
  ) : (
    <span className={styles.infoChip}>{content}</span>
  );
}

function ProductCard({
  cartItem,
  isFavorite,
  onAdd,
  onInspect,
  onQuantityChange,
  onToggleFavorite,
  previewOnly,
  product,
  shoppingEnabled,
}: {
  cartItem?: PublicCartItem;
  isFavorite: boolean;
  onAdd: () => void;
  onInspect: () => void;
  onQuantityChange: (quantity: number) => void;
  onToggleFavorite: () => void;
  previewOnly: boolean;
  product: PublicCatalogProduct;
  shoppingEnabled: boolean;
}) {
  return (
    <article
      className={`${styles.productCard} ${
        product.isAvailable ? "" : styles.unavailableCard
      }`}
    >
      {shoppingEnabled ? (
        <button
          aria-label={
            isFavorite
              ? `Quitar ${product.name} de favoritos`
              : `Guardar ${product.name} en favoritos`
          }
          className={`${styles.favoriteButton} ${
            isFavorite ? styles.favoriteActive : ""
          }`}
          aria-pressed={isFavorite}
          disabled={previewOnly}
          onClick={onToggleFavorite}
          type="button"
        >
          <Heart aria-hidden="true" />
        </button>
      ) : null}
      <button aria-label={`Ver detalle de ${product.name}`} aria-haspopup="dialog"
        className={`${styles.productImage} ${styles.productImageButton}`} onClick={onInspect} type="button">
        <ProductPhoto src={resolveProductImageUrl(product.imageUrls)} />
        <span className={styles.detailHint}>Ver detalle</span>
      </button>
      <div className={styles.productInfo}>
        <h3>{product.name}</h3>
        {product.description ? <p>{product.description}</p> : null}
        {product.ratingAverage !== null ? (
          <span className={styles.productRating}>
            <Star aria-hidden="true" />
            <strong>{product.ratingAverage.toFixed(1)}</strong>
            <small>({product.ratingCount})</small>
          </span>
        ) : null}
      </div>
      <ProductPrice product={product} />
      <ProductPurchase cartItem={cartItem} onAdd={onAdd} onQuantityChange={onQuantityChange}
        previewOnly={previewOnly} product={product} shoppingEnabled={shoppingEnabled} />
    </article>
  );
}

function ProductPhoto({ src, alt = "" }: { src?: string | null; alt?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src
    ? <img alt={alt} decoding="async" loading="lazy" onError={() => setFailedSrc(src)} src={src} />
    : <ShoppingBag aria-hidden="true" />;
}

function ProductPrice({ product }: { product: PublicCatalogProduct }) {
  return (
    <div className={styles.productFooter}>
      <strong>{currencyFormatter.format(product.price)}</strong>
      <span className={product.isAvailable ? styles.stockPill : styles.unavailablePill}>
        {product.isAvailable ? `${product.stock} disponibles` : "No disponible"}
      </span>
    </div>
  );
}

type ProductPurchaseProps = {
  cartItem?: PublicCartItem;
  onAdd: () => void;
  onQuantityChange: (quantity: number) => void;
  previewOnly: boolean;
  product: PublicCatalogProduct;
  shoppingEnabled: boolean;
};

function ProductPurchase({
  cartItem, onAdd, onQuantityChange, previewOnly, product, shoppingEnabled,
}: ProductPurchaseProps) {
  if (!shoppingEnabled) return null;
  if (cartItem && product.isAvailable && !previewOnly) {
    return <QuantityControl label={`Cantidad de ${product.name}`} max={product.stock}
      onChange={onQuantityChange} quantity={cartItem.quantity} />;
  }
  return (
    <button className={styles.addButton} disabled={previewOnly || !product.isAvailable}
      onClick={onAdd} type="button">
      {product.isAvailable ? <><Plus aria-hidden="true" /> Agregar</> : "No disponible"}
    </button>
  );
}

function ProductDetails({ onClose, ...purchase }: ProductPurchaseProps & { onClose: () => void }) {
  const [photo, setPhoto] = useState(0);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { product } = purchase;
  const imageUrls = [...new Set(product.imageUrls)];
  return (
    <ModalShell ariaLabelledBy="catalog-product-name" className={styles.productDialogBackdrop}
      closeLabel="Cerrar detalle" isOpen onClose={onClose} panelClassName={styles.productDialog}>
      <div className={styles.gallery}>
        <div className={styles.galleryPhoto}>
          <ProductPhoto src={imageUrls[photo]} alt={product.name} />
        </div>
        {imageUrls.length > 1 ? (
          <div aria-label="Fotos del producto" className={styles.thumbnailList} role="group">
            {imageUrls.map((imageUrl, index) => (
              <button aria-label={`Ver foto ${index + 1}`} aria-pressed={index === photo}
                key={imageUrl} onClick={() => setPhoto(index)} type="button">
                <ProductPhoto src={imageUrl} />
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <div className={styles.detailCopy}>
        <h2 id="catalog-product-name" ref={titleRef} tabIndex={-1}>{product.name}</h2>
        <ProductPrice product={product} />
        {product.description ? <p>{product.description}</p> : null}
        {product.sku ? <small>Código: {product.sku}</small> : null}
        <ProductPurchase {...purchase} onAdd={() => {
          titleRef.current?.focus();
          purchase.onAdd();
        }} onQuantityChange={(quantity) => {
          if (quantity <= 0) titleRef.current?.focus();
          purchase.onQuantityChange(quantity);
        }} />
      </div>
    </ModalShell>
  );
}

function QuantityControl({
  label,
  max,
  onChange,
  quantity,
}: {
  label: string;
  max: number;
  onChange: (quantity: number) => void;
  quantity: number;
}) {
  return (
    <div aria-label={label} className={styles.quantityControl} role="group">
      <button
        aria-label="Disminuir cantidad"
        onClick={() => onChange(quantity - 1)}
        type="button"
      >
        <Minus aria-hidden="true" />
      </button>
      <output aria-live="polite">{quantity}</output>
      <button
        aria-label="Aumentar cantidad"
        disabled={quantity >= max}
        onClick={() => onChange(quantity + 1)}
        type="button"
      >
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}

function CartDrawer({
  businessAddress,
  checkout,
  checkoutNotice,
  customerName,
  deliveryEnabled,
  deliveryFee,
  fulfillmentNotice,
  isCreatingOrder,
  isFulfillmentOpen,
  itemCount,
  items,
  manualPaymentEnabled,
  onClear,
  onClose,
  onContinue,
  onContinueOrder,
  onBackToCart,
  onQuantityChange,
  onRemove,
  onUpdateCheckout,
  pickupEnabled,
  savedAddresses,
  subtotal,
}: {
  businessAddress: string;
  checkout: typeof emptyCatalogCheckout;
  checkoutNotice: string | null;
  customerName: string | null;
  deliveryEnabled: boolean;
  deliveryFee: number;
  fulfillmentNotice: string | null;
  isCreatingOrder: boolean;
  isFulfillmentOpen: boolean;
  itemCount: number;
  items: PublicCartItem[];
  manualPaymentEnabled: boolean;
  onClear: () => void;
  onClose: () => void;
  onContinue: () => void;
  onContinueOrder: () => void;
  onBackToCart: () => void;
  onQuantityChange: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onUpdateCheckout: (patch: Partial<typeof emptyCatalogCheckout>) => void;
  pickupEnabled: boolean;
  savedAddresses: CatalogSavedAddress[];
  subtotal: number;
}) {
  const { panelRef, onKeyDown } = useDialogFocus<HTMLElement>(true, onClose);
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, [isFulfillmentOpen, panelRef]);

  return (
    <div className={styles.cartLayer}>
      <button
        aria-label="Cerrar carrito"
        className={styles.cartBackdrop}
        tabIndex={-1}
        onClick={onClose}
        type="button"
      />
      <aside
        aria-label="Resumen de compra"
        aria-modal="true"
        className={`${styles.cartDrawer} ${
          isFulfillmentOpen ? styles.fulfillmentDrawer : ""
        }`}
        onKeyDown={onKeyDown}
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className={styles.cartHeader}>
          <div>
            <p>Tu compra</p>
            <h2>Mi carrito</h2>
          </div>
          <button aria-label="Cerrar carrito" onClick={onClose} type="button">
            <X aria-hidden="true" />
          </button>
        </header>

        {items.length > 0 && !isFulfillmentOpen ? (
          <>
            <div className={styles.cartItems}>
              {items.map((item) => (
                <article className={styles.cartItem} key={item.productId}>
                  <div className={styles.cartItemImage}>
                    <ProductPhoto src={item.imageUrl} />
                  </div>
                  <div className={styles.cartItemInfo}>
                    <h3>{item.name}</h3>
                    <span>{currencyFormatter.format(item.price)} c/u</span>
                    <QuantityControl
                      label={`Cantidad de ${item.name}`}
                      max={item.stock}
                      onChange={(quantity) =>
                        onQuantityChange(item.productId, quantity)
                      }
                      quantity={item.quantity}
                    />
                  </div>
                  <div className={styles.cartItemTotal}>
                    <button
                      aria-label={`Eliminar ${item.name}`}
                      onClick={() => onRemove(item.productId)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                    <strong>
                      {currencyFormatter.format(item.price * item.quantity)}
                    </strong>
                  </div>
                </article>
              ))}
            </div>
            <button
              className={styles.clearButton}
              onClick={onClear}
              type="button"
            >
              Vaciar carrito
            </button>
          </>
        ) : items.length === 0 ? (
          <div className={styles.emptyCart}>
            <ShoppingCart aria-hidden="true" />
            <h3>Tu carrito está vacío</h3>
            <p>Agrega productos del catálogo para comenzar tu compra.</p>
            <button onClick={onClose} type="button">
              Ver productos
            </button>
          </div>
        ) : null}

        {items.length > 0 ? (
          <footer className={styles.cartSummary}>
            {customerName ? (
              <div className={styles.customerReady}>
                <CircleCheck aria-hidden="true" />
                <span>
                  Compra como <strong>{customerName}</strong>
                </span>
              </div>
            ) : null}
            {isFulfillmentOpen && customerName ? (
              <CheckoutDeliveryPanel
                businessAddress={businessAddress}
                checkout={checkout}
                deliveryEnabled={deliveryEnabled}
                deliveryFee={deliveryFee}
                isSubmitting={isCreatingOrder}
                manualPaymentEnabled={manualPaymentEnabled}
                notice={fulfillmentNotice}
                onBack={onBackToCart}
                onContinue={onContinueOrder}
                onUpdate={onUpdateCheckout}
                pickupEnabled={pickupEnabled}
                savedAddresses={savedAddresses}
                subtotal={subtotal}
              />
            ) : (
              <>
                <div className={styles.summaryTotalRow}>
                  <span>
                    Subtotal ({itemCount}{" "}
                    {itemCount === 1 ? "producto" : "productos"})
                  </span>
                  <strong>{currencyFormatter.format(subtotal)}</strong>
                </div>
                <small>
                  Los costos de entrega se calcularán en el siguiente paso.
                </small>
                {checkoutNotice ? (
                  <p className={styles.checkoutNotice} role="status">
                    {checkoutNotice}
                  </p>
                ) : null}
                <button onClick={onContinue} type="button">
                  {customerName
                    ? "Continuar con la entrega"
                    : "Ingresar para continuar"}
                  <ChevronRight aria-hidden="true" />
                </button>
                {!customerName ? (
                  <p>Inicia sesión o crea tu cuenta sin perder el carrito.</p>
                ) : null}
              </>
            )}
          </footer>
        ) : null}
      </aside>
    </div>
  );
}

function buildVisibleCategories(
  categories: PublicCatalogCategory[],
  products: PublicCatalogProduct[],
) {
  const usedCategoryIds = new Set(
    products
      .map((product) => product.categoryId)
      .filter((categoryId): categoryId is string => Boolean(categoryId)),
  );

  return categories.filter((category) => usedCategoryIds.has(category.id));
}

function filterProducts(
  products: PublicCatalogProduct[],
  categories: PublicCatalogCategory[],
  selectedCategoryId: string,
  searchTerm: string,
) {
  const searchWords = normalizeSearchValue(searchTerm).split(/\s+/).filter(Boolean);
  const categoryById = new Map(
    categories.map((category) => [category.id, category.name]),
  );

  return products.filter((product) => {
    const matchesCategory =
      selectedCategoryId === allCategoriesId ||
      product.categoryId === selectedCategoryId;
    const searchableText = normalizeSearchValue(
      [
        product.name,
        product.description,
        product.sku,
        product.barcode,
        product.categoryId ? categoryById.get(product.categoryId) : "",
      ]
        .filter(Boolean)
        .join(" "),
    );

    return (
      matchesCategory &&
      searchWords.every((word) => searchableText.includes(word))
    );
  });
}

function normalizeSearchValue(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function groupBusinessHours(
  businessHours: CatalogBusinessHour[] | null | undefined,
) {
  const businessHoursByDay = new Map(
    (businessHours ?? []).map((businessHour) => [
      businessHour.day,
      businessHour,
    ]),
  );
  const groups: Array<{
    closesAt: string;
    firstDay: CatalogBusinessHour["day"];
    label: string;
    lastDay: CatalogBusinessHour["day"];
    opensAt: string;
  }> = [];

  catalogWeekdayIds.forEach((day, dayIndex) => {
    const businessHour = businessHoursByDay.get(day);
    if (!businessHour?.enabled) {
      return;
    }

    const previousGroup = groups[groups.length - 1];
    const previousDayIndex = previousGroup
      ? catalogWeekdayIds.indexOf(previousGroup.lastDay)
      : -1;
    const canJoinPreviousGroup =
      previousGroup &&
      previousDayIndex === dayIndex - 1 &&
      previousGroup.opensAt === businessHour.opensAt &&
      previousGroup.closesAt === businessHour.closesAt;

    if (canJoinPreviousGroup) {
      previousGroup.lastDay = day;
      previousGroup.label = `${weekdayLabels[previousGroup.firstDay]} a ${weekdayLabels[
        day
      ].toLocaleLowerCase("es")}`;
      return;
    }

    groups.push({
      closesAt: businessHour.closesAt,
      firstDay: day,
      label: weekdayLabels[day],
      lastDay: day,
      opensAt: businessHour.opensAt,
    });
  });

  return groups;
}
