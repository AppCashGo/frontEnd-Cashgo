import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppButton } from "@/shared/components/ui/AppButton";
import { getErrorMessage } from "@/shared/utils/get-error-message";
import { enrollPlatformMfa, listPlatformSessions, revokePlatformSession, verifyPlatformMfa } from "./platform-admin-api";
import styles from "./PlatformAdminPage.module.css";

export function PlatformMfaChallenge({ setup, onVerified }: { setup: boolean; onVerified: () => Promise<unknown> }) {
  const [activationCode, setActivationCode] = useState("");
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsActivation = setup && !secret;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (needsActivation) {
        const enrollment = await enrollPlatformMfa(activationCode.trim());
        setSecret(enrollment.secret);
      } else {
        await verifyPlatformMfa(code, setup ? activationCode.trim() : undefined);
        setActivationCode("");
        setCode("");
        setSecret("");
        await onVerified();
      }
    } catch (cause) {
      setError(getErrorMessage(cause, "No pudimos verificar el acceso. Inténtalo nuevamente."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${styles.card} ${styles.accessState}`} aria-labelledby="platform-mfa">
      <h2 id="platform-mfa">{setup ? "Configura la autenticación en dos pasos" : "Verifica tu identidad"}</h2>
      <p className={styles.secondary}>
        {needsActivation
          ? "Ingresa el código de activación que te entregó el responsable de CashGo."
          : "Escribe el código de seis dígitos de tu aplicación autenticadora."}
      </p>
      {secret && (
        <p className={styles.secondary}>Agrega una cuenta de tipo «Basada en tiempo» en tu aplicación e ingresa esta clave manual. <code className={styles.mfaSecret}>{secret}</code></p>
      )}
      <form className={styles.securityForm} onSubmit={(event) => void submit(event)}>
        {needsActivation ? (
          <label>Código de activación
            <input type="password" autoComplete="off" required maxLength={64} pattern="[0-9a-f]{64}"
              value={activationCode} onChange={(event) => setActivationCode(event.target.value.trim())} />
          </label>
        ) : (
          <label>Código de seis dígitos
            <input type="text" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6}" maxLength={6}
              value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <AppButton type="submit" disabled={busy}>{busy ? "Verificando…" : needsActivation ? "Mostrar clave de configuración" : "Verificar acceso"}</AppButton>
      </form>
    </section>
  );
}

export function PlatformSessions({ currentSession, onAccessChanged }: {
  currentSession: string;
  onAccessChanged: () => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const sessions = useQuery({ queryKey: ["platform-sessions", currentSession], queryFn: listPlatformSessions, enabled: open });
  const dateTime = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short" });

  async function revoke(id: string) {
    setBusy(id);
    setError("");
    try {
      await revokePlatformSession(id);
      if (id === currentSession) await onAccessChanged();
      else await sessions.refetch();
    } catch (cause) {
      setError(getErrorMessage(cause, "No pudimos cerrar la sesión."));
    } finally {
      setBusy("");
    }
  }

  return (
    <details className={`${styles.card} ${styles.securitySessions}`} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Sesiones de superadministración</summary>
      {error && <p role="alert">{error}</p>}
      {sessions.isLoading && <p role="status">Cargando sesiones…</p>}
      {sessions.isError && <AppButton variant="secondary" onClick={() => void sessions.refetch()}>Reintentar cargar sesiones</AppButton>}
      {sessions.data && (
        <ul>
          {sessions.data.map(({ id, createdAt, expiresAt }) => (
            <li key={id}>
              <div>
                <strong>{id === currentSession ? "Sesión actual" : "Otra sesión"}</strong>
                <small>Inició {dateTime.format(new Date(createdAt))} · Vence {dateTime.format(new Date(expiresAt))}</small>
              </div>
              <AppButton variant="secondary" size="sm" disabled={Boolean(busy)} onClick={() => void revoke(id)}>
                {busy === id ? "Cerrando…" : id === currentSession ? "Cerrar sesión del panel" : "Revocar sesión"}
              </AppButton>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
