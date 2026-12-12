import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Play } from "lucide-react";
import demos from "./catalog-demos.json";
import styles from "./ProductCatalogPage.module.css";


export function CatalogDemos() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const selected = demos.find(({ id }) => hash === `#demo-${id}`) ?? demos[0];
  const base = `${import.meta.env.BASE_URL}demos-cashgo/`;
  const poster = (id: string) => `${base}${id}.webp`;

  useEffect(() => {
    // Direct links may arrive before this lazy route has rendered its anchors.
    const target = window.location.hash;
    if (target === "#demostraciones" || demos.some(({ id }) => target === `#demo-${id}`)) {
      document.getElementById("demostraciones")?.scrollIntoView();
    }
  }, []);

  return (
    <section id="demostraciones" aria-labelledby="demo-heading" className={`${styles.section} ${styles.demoSection}`}>
      <div className={styles.sectionHeading}>
        <h2 id="demo-heading">Mira CashGo en acción</h2>
        <p>Sigue el caso de Mercado Demo en la interfaz de CashGo, desde el cobro hasta el cierre de caja.</p>
      </div>
      <div className={styles.demoLayout}>
        <div className={styles.demoPicker} role="group" aria-label="Elegir demostración">
          {demos.map((guide) => (
            <button
              key={guide.id}
              type="button"
              aria-pressed={guide.id === selected.id}
              aria-controls="cashgo-demo-player"
              id={`demo-${guide.id}`}
              onClick={() => { void navigate({ hash: `#demo-${guide.id}` }, { preventScrollReset: true }); }}
            >
              <img src={poster(guide.id)} alt="" width="128" height="72" loading="lazy" decoding="async" />
              <span><strong>{guide.title}</strong><small>4 pasos</small></span>
              <Play aria-hidden="true" size={17} />
            </button>
          ))}
        </div>
        <div id="cashgo-demo-player" className={styles.demoPlayer} key={selected.id}>
          <video
            aria-label={selected.title}
            controls
            playsInline
            preload="none"
            poster={poster(selected.id)}
            src={`${base}${selected.id}.mp4`}
          >
            <track
              kind="captions"
              src={`${base}${selected.id}.vtt`}
              srcLang="es"
              label="Español"
            />
            Tu navegador no puede reproducir este video.
          </video>
          <div className={styles.demoCopy}>
            <h3>{selected.title}</h3>
            <p>{selected.description}</p>
            <details>
              <summary>Leer los pasos</summary>
              <ol>
                {selected.steps.map(({ title, body }) => (
                  <li key={title}><strong>{title}.</strong> {body}</li>
                ))}
              </ol>
            </details>
          </div>
        </div>
      </div>
    </section>
  );
}
