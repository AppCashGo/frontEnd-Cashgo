import { useEffect } from "react";
import {
  ArrowDown, ArrowRight, BookOpen, ChartNoAxesCombined, ClipboardList, Download,
  Globe, MessageCircle, Package, Printer, ReceiptText, ShoppingCart, Users, Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import { getApiBaseUrl } from "@/shared/services/api-client";
import { routePaths } from "@/routes/route-paths";
import devicesImage from "@/shared/assets/animations/cashgo-devices-still.webp";
import { BrandLogo } from "@/shared/components/brand/BrandLogo";
import styles from "./ProductCatalogPage.module.css";
import { CatalogDemos } from "./CatalogDemos";

const modules = [
  {
    icon: ShoppingCart, title: "Ventas y punto de venta",
    description: "Atiende en mostrador y registra ventas en efectivo, con pagos mixtos o a crédito.",
    details: ["Escanea códigos de barras y consulta el historial.", "Registra ventas sin conexión y sincronízalas al recuperar internet, después de preparar el POS."],
  },
  {
    icon: Package, title: "Inventario y compras",
    description: "Consulta existencias y organiza el abastecimiento desde el pedido hasta la recepción.",
    details: ["Importa productos desde Excel y asigna categorías.", "Registra compras, ajustes, devoluciones y movimientos de stock."],
  },
  {
    icon: Wallet, title: "Caja y gastos",
    description: "Abre turnos, controla entradas y salidas y revisa cuánto efectivo debe haber al cierre.",
    details: ["Compara el saldo esperado con el efectivo contado.", "Consulta movimientos, gastos y cierres anteriores."],
  },
  {
    icon: ReceiptText, title: "Facturación y cotizaciones",
    description: "Prepara cotizaciones compartibles y emite factura electrónica en Colombia cuando tu negocio esté habilitado.",
    details: ["Consulta el estado de tus documentos y descarga los archivos disponibles.", "Conserva el historial de documentos y cotizaciones."],
  },
  {
    icon: Users, title: "Clientes, proveedores y equipo",
    description: "Organiza los contactos del negocio, da seguimiento a la cartera y asigna permisos al personal.",
    details: ["Consulta saldos y registra abonos de clientes.", "Invita al equipo y delimita su acceso por rol."],
  },
  {
    icon: Globe, title: "Catálogo web y pedidos",
    description: "Publica tus productos, horarios y datos de contacto en un enlace que puedas compartir.",
    details: ["Edita secciones, colores y textos antes de publicar.", "Consulta pedidos del catálogo y su estado desde CashGo."],
  },
  {
    icon: ChartNoAxesCombined, title: "Reportes y auditoría",
    description: "Consulta ventas, inventario y caja para entender qué pasó durante la operación.",
    details: ["Exporta reportes a Excel.", "Revisa quién hizo cada cambio registrado, con filtros de fecha y usuario."],
  },
  {
    icon: ClipboardList, title: "Varios negocios",
    description: "Cambia entre los negocios a los que tienes acceso desde tu cuenta.",
    details: ["Cada negocio tiene su propio inventario, caja y equipo.", "Los permisos y módulos se administran por negocio."],
  },
];

const steps = [
  { title: "Configura tu negocio", description: "Completa tus datos, agrega el logo y carga los primeros productos." },
  { title: "Abre la caja y vende", description: "Registra el monto inicial de caja, elige los productos y confirma el medio de pago." },
  { title: "Revisa el día", description: "Haz el arqueo, compara el saldo con lo contado y consulta el reporte de ventas." },
];

const publicRegistration = import.meta.env.VITE_PUBLIC_REGISTRATION_ENABLED !== "false";
const loginPath = `${routePaths.auth}?modo=ingreso`;
const localCatalogPdf = import.meta.env.DEV ? import.meta.env.VITE_CASHGO_DEMO_PDF_URL?.trim() : undefined;
const catalogPdf = localCatalogPdf || `${import.meta.env.BASE_URL}cashgo-catalogo.pdf`;
const demoNumber = (import.meta.env.VITE_CASHGO_DEMO_WHATSAPP ?? "").trim().replace(/^\+/, "");
const demoUrl = /^[1-9]\d{7,14}$/.test(demoNumber)
  ? `${getApiBaseUrl().replace(/\/+$/, "")}/demo-whatsapp/web`
  : null;
const startPath = publicRegistration ? `${routePaths.auth}?modo=registro` : loginPath;

export function ProductCatalogPage() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Qué ofrece CashGo | Catálogo de funciones";
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <div className={styles.page}>
      <a className={styles.skip} href="#contenido-cashgo">Ir al contenido</a>
      <header className={styles.header}>
        <div className={styles.headerContent}>
          <Link to={routePaths.auth} aria-label="CashGo, página de acceso">
            <BrandLogo brand="CashGo" size="sm" decorative />
          </Link>
          <nav aria-label="Catálogo de CashGo">
            <a href="#funciones">Funciones</a>
            <a href="#demostraciones">Videos</a>
            <a href="#primeros-pasos">Primeros pasos</a>
            <a href="#preguntas">Preguntas frecuentes</a>
          </nav>
          <Link className={styles.outlineButton} to={loginPath}>Iniciar sesión</Link>
        </div>
      </header>

      <main id="contenido-cashgo" tabIndex={-1} className={styles.container}>
        <section className={styles.hero} aria-labelledby="catalog-title">
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}><BookOpen size={16} aria-hidden="true" /> Catálogo de funciones</p>
            <h1 id="catalog-title">Ventas, inventario y caja en un solo lugar</h1>
            <p>CashGo reúne el punto de venta y la gestión comercial de tu negocio. Registra lo que vendes, controla lo que tienes en stock y cierra la caja con tus movimientos a la mano.</p>
            <div className={styles.heroActions}>
              {demoUrl && (
                <a className={styles.primaryButton} href={demoUrl} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={18} aria-hidden="true" /> Solicitar demo por WhatsApp
                </a>
              )}
              <a className={demoUrl ? styles.outlineButton : styles.primaryButton} href="#funciones">Explorar funciones <ArrowDown size={18} aria-hidden="true" /></a>
              <a className={styles.outlineButton} href={catalogPdf} download="CashGo-Catalogo.pdf">
                <Download size={18} aria-hidden="true" /> Descargar PDF
              </a>
              <button className={styles.printButton} type="button" onClick={() => window.print()}><Printer size={17} aria-hidden="true" /> Imprimir</button>
            </div>
          </div>
          <div className={styles.heroVisual}>
            <img src={devicesImage} width="358" height="358" alt="Ilustración de CashGo en un computador, un celular y un terminal de venta" />
            <div className={styles.deviceCaption}>Para tiendas, minimercados y otros comercios</div>
          </div>
        </section>

        <section id="funciones" aria-labelledby="features-heading" className={styles.section}>
          <div className={styles.sectionHeading}>
            <h2 id="features-heading">¿Qué puedes hacer con CashGo?</h2>
            <p>Explora las herramientas para operar tu negocio en el local y en línea.</p>
          </div>
          <div className={styles.featureGrid}>
            {modules.map(({ icon: Icon, title, description, details }) => (
              <article key={title} className={styles.feature}>
                <span className={styles.featureIcon}><Icon size={22} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{description}</p>
                <ul>{details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
              </article>
            ))}
          </div>
        </section>

        <CatalogDemos />

        <section id="primeros-pasos" aria-labelledby="steps-heading" className={styles.steps}>
          <h2 id="steps-heading">De la primera venta al cierre de caja</h2>
          <ol>
            {steps.map(({ title, description }) => (
              <li key={title}><h3>{title}</h3><p>{description}</p></li>
            ))}
          </ol>
        </section>

        <section id="preguntas" aria-labelledby="faq-heading" className={styles.section}>
          <div className={styles.sectionHeading}><h2 id="faq-heading">Preguntas frecuentes</h2></div>
          <div className={styles.faq}>
            <details>
              <summary>¿Cómo puedo empezar?</summary>
              <p>Abre el enlace que recibiste para activar tu acceso por invitación. Si el registro directo está disponible, también puedes crear tu cuenta desde la página de acceso.</p>
            </details>
            <details>
              <summary>¿La facturación electrónica y el editor con IA vienen activados?</summary>
              <p>La facturación electrónica requiere habilitación y configuración para cada negocio. El editor con IA requiere autorización de CashGo y sus cambios se guardan en el borrador de tu propio sitio.</p>
            </details>
            <details>
              <summary>¿Necesito estar conectado para vender?</summary>
              <p>Prepara el POS mientras tienes conexión. Cuando se interrumpe internet, las ventas compatibles quedan en cola y se sincronizan al reconectar con el negocio y el cajero de origen.</p>
            </details>
            <details>
              <summary>¿Qué opciones puedo ofrecer en mi catálogo web?</summary>
              <p>Puedes publicar productos, recibir pedidos y configurar las modalidades disponibles para tu negocio. Los pagos en línea dependen de las integraciones habilitadas.</p>
            </details>
          </div>
        </section>

        <section className={styles.end} aria-labelledby="start-heading">
          <div>
            <h2 id="start-heading">Empieza con CashGo</h2>
            <p>{publicRegistration ? "Crea tu cuenta para configurar tu negocio." : "Si ya tienes acceso, entra al espacio de trabajo de tu negocio."}</p>
          </div>
          <Link className={styles.primaryButton} to={startPath}>{publicRegistration ? "Crear cuenta" : "Ir a iniciar sesión"} <ArrowRight size={18} aria-hidden="true" /></Link>
        </section>
      </main>
      <footer className={styles.footer}><span>CashGo</span><a href="#contenido-cashgo">Volver arriba</a></footer>
    </div>
  );
}
