import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ReceiptText,
  Sparkles,
  X,
  PackagePlus,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import {
  dismissPlanOffer,
  listPlanOffers,
  planNames,
  useBusinessPlan,
  type PlanCode,
} from "@/modules/auth/hooks/use-business-plan";
import { BrandLogo } from "@/shared/components/brand/BrandLogo";
import { AppButton } from "@/shared/components/ui/AppButton";
import { useEffect, useState } from "react";
import { CommerceCheckout } from "./CommerceCheckout";
import {
  commerceCatalog,
  formatMoney,
  purchaseLabels,
  downloadProof,
  type CheckoutTarget,
} from "./commerce-api";
import commerceStyles from "./Commerce.module.css";
import { getModuleLandingPath } from "@/routes/module-navigation-routes";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import styles from "./PlansPage.module.css";

const features = [
  "Punto de venta y control de caja",
  "Inventario y compras",
  "Recetas y producción",
  "Clientes y proveedores",
];
const optionalFeatures = {
  quotes: "Cotizaciones",
  reports: "Estadísticas del negocio",
  assistant: "Asistente de IA",
  deliveries: "Pedidos y domicilios",
} as const;
const intro = {
  BASIC:
    "Todo lo que necesitas para organizar tu negocio y vender con confianza.",
  PRO: "Haz crecer tu negocio con facturación electrónica y herramientas inteligentes.",
};
const order: PlanCode[] = ["BASIC", "PRO"];
const currency = (amount: number) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(amount);

export function PlansPage() {
  const user = useAuthSessionStore((state) => state.user);
  const token = useAuthSessionStore((state) => state.accessToken);
  const { languageCode } = useAppTranslation();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const queryClient = useQueryClient();
  const current = useBusinessPlan();
  const plans = useQuery({
    queryKey: ["plan-offers"],
    queryFn: listPlanOffers,
  });
  const commerceKey = ["business-commerce", user?.id, user?.businessId];
  const commerce = useQuery({
    queryKey: commerceKey,
    queryFn: commerceCatalog,
    enabled: Boolean(user),
    refetchInterval: 15_000,
  });
  const [checkout, setCheckout] = useState<CheckoutTarget>();
  const [proofError, setProofError] = useState("");
  const hasPromotion = plans.data?.some(
    (offer) =>
      offer.introductoryMonths > 0 &&
      offer.introductoryPrice !== null &&
      (offer.monthlyPrice === null ||
        offer.introductoryPrice < offer.monthlyPrice) &&
      commerce.data?.prices[offer.code] === offer.introductoryPrice,
  );
  useEffect(() => {
    if (hash === "#paquetes" && commerce.data?.packages.length) {
      document
        .getElementById("paquetes")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [hash, commerce.data?.packages.length]);
  const pendingPlan = commerce.data?.purchases.some(
    (item) => item.kind === "PLAN" && item.status === "PENDING",
  );
  const plan = current.data?.plan;
  const quota = current.data?.quota;
  const requested = current.data?.requestedPlanCode;
  function close() {
    if (token && user) dismissPlanOffer(token, user.businessId);
    navigate(
      getModuleLandingPath(languageCode, user?.businessCategory, user?.role),
      { replace: true },
    );
  }
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <BrandLogo />
        <button
          type="button"
          className={styles.close}
          onClick={close}
          aria-label="Cerrar planes"
        >
          <X size={22} />
        </button>
      </header>
      <div className={styles.intro}>
        {hasPromotion ? (
          <span className={styles.kicker}>
            <Sparkles size={16} /> OFERTA DE LANZAMIENTO
          </span>
        ) : null}
        <h1>
          {hasPromotion
            ? "Impulsa tu negocio, pagando menos"
            : "Un plan para cada etapa de tu negocio"}
        </h1>
        <p>
          {hasPromotion
            ? "Empieza con CashGo y disfruta un precio especial durante tus primeros meses."
            : "Elige las herramientas que necesitas para gestionar y hacer crecer tu negocio."}
        </p>
      </div>
      <section className={styles.current} aria-label="Plan actual">
        <div>
          <strong>
            {plan?.blocked === "unsubscribed"
              ? "Sin plan activo"
              : plan?.blocked === "expired"
                ? "Plan vencido"
                : plan?.blocked === "suspended"
                  ? "Empresa suspendida"
                  : (plan?.planName ?? "Plan actual")}
          </strong>
          <p>
            {plan?.validUntil
              ? `Vigencia hasta ${plan.validUntil}`
              : "Administra las funciones de tu negocio."}
          </p>
        </div>
        {quota && plan?.planCode !== "NONE" && quota.limit > 0 ? (
          <div className={styles.usage}>
            <ReceiptText size={18} />
            <div>
              <strong>
                {quota.used} de {quota.limit} facturas
              </strong>
              <progress
                max={quota.limit}
                value={Math.min(quota.used, quota.limit)}
              />
              <small>{quota.remaining} disponibles este mes</small>
            </div>
          </div>
        ) : null}
      </section>
      {requested ? (
        <p className={styles.pending} role="status">
          Solicitud del plan {planNames[requested]} recibida. Administración de
          CashGo confirmará la activación.
        </p>
      ) : null}
      {commerce.isError ? (
        <p role="alert" className={styles.pending}>
          No pudimos consultar los métodos de pago.{" "}
          <button onClick={() => void commerce.refetch()}>Reintentar</button>
        </p>
      ) : null}
      {plans.isLoading ? (
        <p role="status">Cargando planes…</p>
      ) : plans.isError ? (
        <AppButton onClick={() => void plans.refetch()}>
          Reintentar cargar planes
        </AppButton>
      ) : (
        <section className={styles.cards} aria-label="Planes disponibles">
          {order.map((code) => {
            const offer = plans.data?.find((item) => item.code === code);
            if (!offer) return null;
            const active = plan?.planCode === code && !plan.blocked;
            const promotional =
              offer.introductoryPrice !== null &&
              offer.introductoryMonths > 0 &&
              (offer.monthlyPrice === null ||
                offer.introductoryPrice < offer.monthlyPrice) &&
              commerce.data?.prices[code] === offer.introductoryPrice;
            const regularPrice = offer.monthlyPrice;
            const promotionalPrice = offer.introductoryPrice;
            const monthlySavings =
              promotional && regularPrice !== null && promotionalPrice !== null
                ? Math.max(0, regularPrice - promotionalPrice)
                : 0;
            const displayedPrice = promotional
              ? promotionalPrice
              : regularPrice;
            const paidMonths = commerce.data?.paidMonths ?? 0;
            const remainingPromoMonths = Math.max(
              0,
              offer.introductoryMonths - paidMonths,
            );
            return (
              <article
                key={code}
                className={`${styles.card} ${code === "PRO" ? styles.featured : ""}`}
              >
                <div className={styles.cardHeading}>
                  <h2>Plan {planNames[code]}</h2>
                  {code === "PRO" ? (
                    <span className={styles.badge}>Recomendado</span>
                  ) : null}
                </div>
                <p className={styles.description}>{intro[code]}</p>
                <div className={styles.priceBlock}>
                  {monthlySavings > 0 && regularPrice !== null ? (
                    <div className={styles.promotionRow}>
                      <span>
                        Precio normal <s>{currency(regularPrice)}</s>
                      </span>
                      <span className={styles.discount}>
                        {Math.floor((monthlySavings / regularPrice) * 100)}% de
                        descuento
                      </span>
                    </div>
                  ) : null}
                  <div className={styles.price}>
                    {displayedPrice !== null
                      ? currency(displayedPrice)
                      : "Consultar"}
                    {displayedPrice !== null ? <small> COP / mes</small> : null}
                  </div>
                  {promotional ? (
                    <p className={styles.promoDuration}>
                      {paidMonths > 0
                        ? `Te quedan ${remainingPromoMonths} ${remainingPromoMonths === 1 ? "mes" : "meses"} de promoción`
                        : `Durante tus primeros ${offer.introductoryMonths} ${offer.introductoryMonths === 1 ? "mes" : "meses"}`}
                    </p>
                  ) : null}
                  {promotional && regularPrice !== null ? (
                    <div className={styles.renewal}>
                      <span>Desde el mes {offer.introductoryMonths + 1}</span>
                      <strong>{currency(regularPrice)}/mes</strong>
                    </div>
                  ) : (
                    <p className={styles.priceNote}>
                      {regularPrice === null
                        ? "Consulta el precio con nuestro equipo"
                        : "Precio mensual"}
                    </p>
                  )}
                  {monthlySavings > 0 ? (
                    <div className={styles.savings}>
                      <Sparkles size={16} /> Ahorra{" "}
                      {currency(monthlySavings * remainingPromoMonths)} durante
                      la promoción
                    </div>
                  ) : null}
                </div>
                <div className={styles.invoice}>
                  <ReceiptText size={23} />
                  <strong>
                    {offer.monthlyInvoiceLimit === 0
                      ? "Sin facturación electrónica"
                      : `${offer.monthlyInvoiceLimit} facturas electrónicas al mes`}
                  </strong>
                </div>
                <ul className={styles.features}>
                  {features.map((label) => (
                    <li key={label}>
                      <Check size={17} />
                      {label}
                    </li>
                  ))}
                  {(
                    Object.entries(optionalFeatures) as [
                      keyof typeof optionalFeatures,
                      string,
                    ][]
                  )
                    .filter(([module]) => offer.modules.includes(module))
                    .map(([module, label]) => (
                      <li key={module}>
                        <Check size={17} />
                        {label}
                      </li>
                    ))}
                  {offer.maxUsers !== null ? (
                    <li>
                      <Check size={17} />
                      {offer.maxUsers} usuarios por negocio
                    </li>
                  ) : null}
                </ul>
                <AppButton
                  fullWidth
                  variant={code === "PRO" ? "primary" : "secondary"}
                  disabled={
                    pendingPlan ||
                    user?.role !== "OWNER" ||
                    commerce.isLoading ||
                    commerce.data?.prices[code] == null
                  }
                  onClick={() => {
                    const amount = commerce.data?.prices[code];
                    if (amount != null)
                      setCheckout({
                        kind: "PLAN",
                        planCode: code,
                        title: `Plan ${planNames[code]}`,
                        amount,
                      });
                  }}
                >
                  {pendingPlan
                    ? "Pago en revisión"
                    : user?.role !== "OWNER"
                      ? "Consultar al propietario"
                      : active
                        ? "Solicitar renovación"
                        : `Elegir plan ${planNames[code]}`}
                </AppButton>
              </article>
            );
          })}
        </section>
      )}
      {commerce.data && commerce.data.packages.length > 0 ? (
        <section
          id="paquetes"
          className={commerceStyles.section}
          aria-label="Paquetes adicionales"
        >
          <h2>Amplía tu cupo de facturación</h2>
          <p>
            Adquiere facturas adicionales para este mes con tu plan de
            facturación activo.
          </p>
          <div className={commerceStyles.packageGrid}>
            {commerce.data.packages.map((pack) => {
              const eligible =
                user?.role === "OWNER" &&
                plan &&
                !plan.blocked &&
                plan.modules.includes("billing") &&
                (quota?.limit ?? 0) > 0;
              const pending = commerce.data?.purchases.some(
                (item) =>
                  item.kind === "PACKAGE" &&
                  item.packageId === pack.id &&
                  item.status === "PENDING",
              );
              return (
                <article key={pack.id} className={commerceStyles.package}>
                  <PackagePlus />
                  <h3>{pack.name}</h3>
                  <strong className={commerceStyles.packageQuantity}>
                    +{pack.invoices} facturas electrónicas
                  </strong>
                  <p>{pack.description}</p>
                  {pack.endsOn && <small>Oferta hasta {pack.endsOn}</small>}
                  <strong className={commerceStyles.packagePrice}>
                    {formatMoney(pack.price)} <small>COP</small>
                  </strong>
                  <AppButton
                    disabled={!eligible || pending}
                    onClick={() =>
                      setCheckout({
                        kind: "PACKAGE",
                        packageId: pack.id,
                        title: pack.name,
                        amount: pack.price,
                      })
                    }
                  >
                    {pending
                      ? "Pago en revisión"
                      : eligible
                        ? "Adquirir paquete"
                        : "Disponible con facturación"}
                  </AppButton>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}
      {commerce.data && commerce.data.purchases.length > 0 ? (
        <section
          className={commerceStyles.section}
          aria-label="Historial de pagos"
        >
          <h2>Mis pagos</h2>
          <div className={commerceStyles.history}>
            {commerce.data.purchases.map((purchase) => (
              <article className={commerceStyles.purchase} key={purchase.id}>
                <div>
                  <strong>
                    {purchase.title} · {formatMoney(purchase.amount)}
                  </strong>
                  <small>
                    {purchase.paymentSnapshot.name} ·{" "}
                    {new Date(purchase.createdAt).toLocaleDateString("es-CO")}
                  </small>
                  <span
                    className={commerceStyles.status}
                    data-status={purchase.status}
                  >
                    {purchaseLabels[purchase.status]}
                  </span>
                  {purchase.grantMonth && (
                    <small>Facturas asignadas a {purchase.grantMonth}</small>
                  )}
                  {purchase.reviewNote && <small>{purchase.reviewNote}</small>}
                </div>
                <AppButton
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setProofError("");
                    void downloadProof(purchase.id, false).catch(() =>
                      setProofError("No pudimos descargar el comprobante."),
                    );
                  }}
                >
                  Comprobante
                </AppButton>
              </article>
            ))}
          </div>
          {proofError && <p role="alert">{proofError}</p>}
        </section>
      ) : null}
      {checkout && commerce.data && (
        <CommerceCheckout
          key={checkout.planCode ?? checkout.packageId}
          target={checkout}
          methods={commerce.data.methods}
          onClose={() => setCheckout(undefined)}
          onSubmitted={() => {
            void queryClient.invalidateQueries({ queryKey: commerceKey });
          }}
        />
      )}
      <button type="button" className={styles.back} onClick={close}>
        <ArrowLeft size={18} /> Continuar a CashGo
      </button>
    </main>
  );
}
