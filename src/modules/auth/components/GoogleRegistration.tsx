import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  getGoogleClientId,
  loadGoogleIdentityScript,
} from "@/shared/services/google-identity";
import { registerWithGoogle } from "@/modules/auth/services/auth-api";
import { useAuthSessionStore } from "@/modules/auth/hooks/use-auth-session-store";
import { useLanguageStore } from "@/shared/i18n/use-language-store";
import { businessCategoryOptions } from "@/shared/constants/business-categories";
import { appDictionary } from "@/shared/i18n/app-dictionary";
import { routePaths } from "@/routes/route-paths";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import styles from "./RegistrationWizard.module.css";
import { BusinessLocationFields } from "./BusinessLocationFields";

export function GoogleRegistration({
  translationId,
  onStepChange,
}: {
  translationId: string | null;
  onStepChange: (step: number) => void;
}) {
  const button = useRef<HTMLDivElement>(null);
  const [credential, setCredential] = useState("");
  const [terms, setTerms] = useState(false);
  const [error, setError] = useState("");
  const [city, setCity] = useState("");
  const navigate = useNavigate();
  const setSession = useAuthSessionStore((state) => state.setSession);
  const setLanguage = useLanguageStore((state) => state.setLanguagePreference);
  const registration = useMutation({
    mutationFn: registerWithGoogle,
    onSuccess: (response) => {
      setSession({ accessToken: response.accessToken, user: response.user });
      setLanguage({
        code: response.user.translation.code,
        translationId: response.user.translation.id,
      });
      navigate(routePaths.plans, { replace: true });
    },
  });
  useEffect(() => {
    if (!terms || credential || !button.current) return;
    const element = button.current;
    let active = true;
    void loadGoogleIdentityScript()
      .then(() => {
        if (!active || !window.google?.accounts?.id) return;
        element.replaceChildren();
        window.google.accounts.id.initialize({
          client_id: getGoogleClientId(),
          callback: (response) => {
            if (active && response.credential) {
              setCredential(response.credential);
              onStepChange(2);
            }
          },
        });
        window.google.accounts.id.renderButton(element, {
          shape: "pill",
          size: "large",
          text: "continue_with",
          theme: "outline",
          width: Math.max(200, Math.floor(element.clientWidth)),
        });
      })
      .catch(() => {
        if (active)
          setError("No pudimos cargar Google. Puedes registrarte por correo.");
      });
    return () => {
      active = false;
    };
  }, [terms, credential, onStepChange]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!translationId || !credential || !terms || !city || registration.isPending)
      return;
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    registration.mutate({
      credential,
      acceptedTerms: terms,
      translationId,
      fullName: text("fullName"),
      businessName: text("businessName"),
      businessCategory: text("businessCategory"),
      city,
    });
  }
  return (
    <section className={styles.section}>
      <h2 className={styles.title}>
        {credential
          ? "Cuéntanos sobre tu negocio"
          : "Crea tu cuenta con Google"}
      </h2>
      {!credential ? (
        <>
          <p className={styles.description}>
            Usa tu correo de Google para verificar tu identidad y crear tu
            negocio en CashGo.
          </p>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={terms}
              onChange={(event) => setTerms(event.target.checked)}
            />
            <span>
              Acepto los{" "}
              <Link to={routePaths.terms} target="_blank">
                Términos y condiciones
              </Link>{" "}
              y la{" "}
              <Link to={routePaths.privacy} target="_blank">
                Política de privacidad
              </Link>
              .
            </span>
          </label>
          {terms ? (
            <div ref={button} />
          ) : (
            <AppButton disabled fullWidth>
              Continuar con Google
            </AppButton>
          )}
        </>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          <label className={styles.field}>
            Nombre completo
            <input
              className={styles.input}
              name="fullName"
              required
              minLength={2}
              maxLength={120}
              autoComplete="name"
            />
          </label>
          <label className={styles.field}>
            Nombre del negocio
            <input
              className={styles.input}
              name="businessName"
              required
              minLength={2}
              maxLength={120}
            />
          </label>
          <label className={styles.field}>
            Tipo de negocio
            <select
              className={styles.input}
              name="businessCategory"
              required
              defaultValue=""
            >
              <option value="" disabled>
                Selecciona una categoría
              </option>
              {businessCategoryOptions.map((value) => (
                <option key={value} value={value}>
                  {appDictionary.es.categories[value]}
                </option>
              ))}
            </select>
          </label>
          <BusinessLocationFields value={city} onChange={setCity} />
          <AppButton
            type="submit"
            fullWidth
            isLoading={registration.isPending}
            disabled={!translationId || !city}
          >
            Crear cuenta y ver planes
          </AppButton>
          <AppButton
            variant="secondary"
            fullWidth
            onClick={() => {
              setCredential("");
              onStepChange(0);
              registration.reset();
            }}
          >
            Cambiar cuenta de Google
          </AppButton>
        </form>
      )}
      {error || registration.isError ? (
        <p role="alert" className={styles.errorMessage}>
          {error ||
            getErrorMessage(registration.error, "No pudimos crear la cuenta.")}
        </p>
      ) : null}
    </section>
  );
}
