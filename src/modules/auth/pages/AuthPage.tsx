import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, CircleHelp, Volume2, VolumeX } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { LoginForm } from "@/modules/auth/components/LoginForm";
import { GoogleRegistration } from "@/modules/auth/components/GoogleRegistration";
import { AppButton } from "@/shared/components/ui/AppButton";
import { RegistrationWizard } from "@/modules/auth/components/RegistrationWizard";
import devicesMotion from "@/shared/assets/animations/cashgo-devices.webp";
import devicesStill from "@/shared/assets/animations/cashgo-devices-still.webp";
import welcomeMotion from "@/shared/assets/animations/cashgo-login-welcome.webp";
import welcomeStill from "@/shared/assets/animations/cashgo-login-welcome-still.webp";
import posMotion from "@/shared/assets/animations/cashgo-pos-login.webp";
import posStill from "@/shared/assets/animations/cashgo-pos-login-still.webp";
import { BrandLogo } from "@/shared/components/brand/BrandLogo";
import { LanguageSelect } from "@/shared/components/ui/LanguageSelect";
import { useTranslationsQuery } from "@/shared/hooks/use-translations-query";
import { prepareWorkspaceSound, useWorkspaceSound } from "@/shared/hooks/use-workspace-sound";
import { useAppTranslation } from "@/shared/i18n/use-app-translation";
import type { TranslationRecord } from "@/shared/types/translation";
import { routePaths } from "@/routes/route-paths";
import styles from "./AuthPage.module.css";

type AuthMode = "landing" | "login" | "register";

export function AuthPage() {
  const { dictionary, languageCode, translationId, setLanguagePreference } =
    useAppTranslation();
  const { data: translations = [], isLoading: isTranslationsLoading } =
    useTranslationsQuery();
  const registrationEnabled = import.meta.env.VITE_PUBLIC_REGISTRATION_ENABLED !== "false";
  const [searchParams] = useSearchParams();
  const initialMethod = searchParams.get("method") === "password" ? "password" : undefined;
  const requestedMode = searchParams.get("modo");
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialMethod || requestedMode === "ingreso") return "login";
    if (registrationEnabled && requestedMode === "registro") return "register";
    return "landing";
  });
  const [registerStep, setRegisterStep] = useState(0);
  const [registrationMethod, setRegistrationMethod] = useState<"email" | "google">("email");
  const { soundEnabled, toggleSound } = useWorkspaceSound();

  const activeTranslation = useMemo(() => {
    return (
      translations.find((translation) => translation.id === translationId) ??
      translations.find((translation) => translation.isDefault) ??
      translations[0] ??
      null
    );
  }, [translations, translationId]);

  useEffect(() => {
    if (
      activeTranslation &&
      (translationId !== activeTranslation.id ||
        languageCode !== activeTranslation.code)
    ) {
      setLanguagePreference({
        code: activeTranslation.code,
        translationId: activeTranslation.id,
      });
    }
  }, [activeTranslation, languageCode, setLanguagePreference, translationId]);

  const isSpanish = languageCode === "es";
  const authCopy =
    isSpanish
      ? {
          brandTagline: "Punto de venta y gestión del negocio",
          landingTitle: "Tu negocio, estés donde estés",
          landingDescription: "Consulta tus ventas, inventario y caja desde el celular o el computador.",
          registerBenefitsTitle: "Al registrarte en Cashgo podrás:",
          helpTitle: "Ayuda para iniciar sesión",
          helpCode: "Si el código no llega, revisa la carpeta de spam y vuelve a solicitarlo con tu correo registrado.",
          helpAccess: "Si es tu primer acceso, abre la invitación de tu negocio o pide a tu administrador que confirme tus datos.",
          interfaceSound: "Sonido de la interfaz",
        }
      : {
          brandTagline: "Point of sale and business management",
          landingTitle: "Your business, wherever you are",
          landingDescription: "Check sales, inventory and cash activity from your phone or computer.",
          registerBenefitsTitle: "When you sign up in Cashgo you can:",
          helpTitle: "Sign-in help",
          helpCode: "If your code doesn’t arrive, check your spam folder and request it again using your registered email.",
          helpAccess: "If it’s your first time signing in, open your business invitation or ask your administrator to confirm your details.",
          interfaceSound: "Interface sound",
        };

  const accessControls = (
    <div className={styles.accessControls}>
      <button aria-label={authCopy.interfaceSound} aria-pressed={soundEnabled} className={styles.soundControl} onClick={toggleSound} title={authCopy.interfaceSound} type="button">
        {soundEnabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
      </button>
      {!isTranslationsLoading && activeTranslation ? (
        <LanguageSelect
          id="auth-language"
          label={dictionary.common.language}
          options={translations}
          value={activeTranslation.id}
          onChange={(translation: TranslationRecord) =>
            setLanguagePreference({
              code: translation.code,
              translationId: translation.id,
            })
          }
        />
      ) : null}
    </div>
  );

  const accessHelp = (
    <details className={styles.accessHelp}>
      <summary>
        <CircleHelp aria-hidden="true" />
        {authCopy.helpTitle}
        <ChevronDown aria-hidden="true" className={styles.helpChevron} />
      </summary>
      <ul>
        <li>{authCopy.helpCode}</li>
        <li>{authCopy.helpAccess}</li>
      </ul>
    </details>
  );

  return (
    <main
      onClickCapture={prepareWorkspaceSound}
      onSubmitCapture={prepareWorkspaceSound}
      className={
        mode === "login"
          ? `${styles.page} ${styles.pageLogin}`
          : styles.page
      }
    >
      {mode === "landing" ? (
        <div className={styles.landingLayout}>
          <aside className={styles.showcasePanel}>
            <picture className={isSpanish ? `${styles.showcaseFrame} ${styles.welcomeFrame}` : styles.showcaseFrame}>
              <source
                media="(prefers-reduced-motion: no-preference)"
                srcSet={isSpanish ? welcomeMotion : devicesMotion}
              />
              <img
                alt=""
                className={styles.showcaseImage}
                decoding="async"
                src={isSpanish ? welcomeStill : devicesStill}
              />
            </picture>

            <div className={styles.showcaseCopy}>
              <h1 className={styles.heroTitle}>{authCopy.landingTitle}</h1>
              <p className={styles.heroDescription}>
                {authCopy.landingDescription}
              </p>
            </div>

          </aside>

          <section className={styles.landingContent}>
            {accessControls}

            <div className={styles.centeredPanel}>
              <BrandLogo
                brand={dictionary.auth.brand}
                size="lg"
                tagline={authCopy.brandTagline}
              />

              <div className={styles.ctaBlock}>
                {registrationEnabled ? (
                  <p className={styles.ctaLabel}>
                    {dictionary.auth.landing.existingLabel}
                  </p>
                ) : null}
                <button
                  className={styles.primaryButton}
                  type="button"
                  onClick={() => setMode("login")}
                >
                  {dictionary.auth.landing.signInCta}
                  <ArrowRight aria-hidden="true" />
                </button>
              </div>

              {registrationEnabled ? (
                <div className={styles.ctaBlock}>
                  <p className={styles.ctaLabel}>
                    {dictionary.auth.landing.firstTimeLabel}
                  </p>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    onClick={() => setMode("register")}
                  >
                    {dictionary.auth.landing.registerCta}
                  </button>
                </div>
              ) : null}
              <Link className={styles.catalogLink} to={routePaths.productCatalog}>
                {isSpanish ? "Conoce lo que ofrece CashGo" : "Explore CashGo features"}
                <ArrowRight aria-hidden="true" size={18} />
              </Link>
              {accessHelp}
            </div>
          </section>
        </div>
      ) : null}

      {mode === "login" ? (
        <div className={styles.loginLayout}>
          {accessControls}
          <div className={styles.loginStage}>
            <picture aria-hidden="true" className={styles.loginArtwork}>
              <source media="(min-width: 901px) and (prefers-reduced-motion: no-preference)" srcSet={posMotion} />
              <img alt="" decoding="async" loading="lazy" src={posStill} />
            </picture>
            <div className={styles.loginFormColumn}>
              <LoginForm
                initialMethod={initialMethod}
                onBack={() => setMode("landing")}
                onGoToRegister={registrationEnabled ? () => setMode("register") : undefined}
              />
              {accessHelp}
            </div>
          </div>
        </div>
      ) : null}

      {registrationEnabled && mode === "register" ? (
        <div className={styles.registerLayout}>
          <aside className={styles.registerRail}>
            <div className={styles.registerRailInner}>
              <BrandLogo
                brand={dictionary.auth.brand}
                size="md"
                tagline={authCopy.brandTagline}
              />

              <div className={styles.decorativeCircleLarge} />
              <div className={styles.decorativeCircleSmall} />

              <div className={styles.stepList}>
                {dictionary.auth.register.stepLabels.map((stepLabel, index) => {
                  const state =
                    index < registerStep
                      ? "completed"
                      : index === registerStep
                        ? "active"
                        : "upcoming";

                  return (
                    <div key={stepLabel} className={styles.stepRow}>
                      <div
                        className={
                          state === "completed"
                            ? styles.stepMarkerCompleted
                            : state === "active"
                              ? styles.stepMarkerActive
                              : styles.stepMarker
                        }
                      >
                        {state === "completed" ? "✓" : index + 1}
                      </div>

                      <div className={styles.stepTextBlock}>
                        <span
                          className={
                            state === "active"
                              ? styles.stepLabelActive
                              : state === "completed"
                                ? styles.stepLabelCompleted
                                : styles.stepLabel
                          }
                        >
                          {stepLabel}
                        </span>
                      </div>

                      {index <
                      dictionary.auth.register.stepLabels.length - 1 ? (
                        <span className={styles.stepConnector} />
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className={styles.registerBenefits}>
                <div className={styles.registerBenefitsDivider} />
                <h2 className={styles.registerBenefitsTitle}>
                  {authCopy.registerBenefitsTitle}
                </h2>

                <div className={styles.benefitList}>
                  {dictionary.auth.landing.highlights.map((benefit) => (
                    <div key={benefit} className={styles.benefitItem}>
                      <span className={styles.benefitCheck}>✓</span>
                      <span>{benefit}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>

          <section className={styles.registerContent}>
            {accessControls}
            <div className={styles.registerContentInner}>
              <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1rem" }}>
                <AppButton variant={registrationMethod === "email" ? "primary" : "secondary"} onClick={() => { setRegistrationMethod("email"); setRegisterStep(0); }}>Correo electrónico</AppButton>
                <AppButton variant={registrationMethod === "google" ? "primary" : "secondary"} onClick={() => { setRegistrationMethod("google"); setRegisterStep(0); }}>Google</AppButton>
              </div>
              {registrationMethod === "google" ? <GoogleRegistration translationId={activeTranslation?.id ?? null} onStepChange={setRegisterStep} /> : <RegistrationWizard
                selectedTranslationId={activeTranslation?.id ?? null}
                translations={translations}
                onGoToLanding={() => setMode("landing")}
                onGoToLogin={() => setMode("login")}
                onStepChange={setRegisterStep}
              />}
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
